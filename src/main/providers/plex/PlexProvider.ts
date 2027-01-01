import { getErrorMessage } from '../../services/utils/errorUtils'
import { getLoggingService } from '../../services/LoggingService'
/**
 * PlexProvider
 *
 * Implements the MediaProvider interface for Plex Media Server.
 * Handles authentication, server discovery, library operations, and scanning.
 */

import { fetchJSON, fetchWithTimeout, buildUrl } from '../../services/utils/httpClient'
import { getDatabase } from '../../database/getDatabase'
import { getQualityAnalyzer } from '../../services/QualityAnalyzer'
import {
  normalizeVideoCodec,
  normalizeAudioCodec,
  normalizeResolution,
  normalizeHdrFormat,
  normalizeBitrate,
  normalizeFrameRate,
  normalizeAudioChannels,
  normalizeSampleRate,
  normalizeContainer,
  hasObjectAudio,
} from '../../services/MediaNormalizer'
import { selectBestAudioTrack, scoreVersion } from '../utils/ProviderUtils'
import { getFileNameParser } from '../../services/FileNameParser'
import { extractVersionNames } from '../utils/VersionNaming'
import type {
  MediaProvider,
  ProviderCredentials,
  AuthResult,
  ConnectionTestResult,
  ServerInstance,
  MediaLibrary,
  MediaMetadata,
  ScanResult,
  ScanOptions,
  ProgressCallback,
  SourceConfig,
} from '../base/MediaProvider'
import type {
  PlexAuthPin,
  PlexUser,
  PlexServer,
  PlexLibrary,
  PlexMediaItem,
  PlexMusicArtist,
  PlexMusicAlbum,
  PlexMusicTrack,
  PlexResource,
} from '../../types/plex'
import type { MediaItem, MediaItemVersion, AudioTrack, SubtitleTrack, MusicArtist, MusicAlbum, MusicTrack, MediaIssue } from '../../types/database'

const PLEX_API_URL = 'https://plex.tv/api/v2'
const CLIENT_IDENTIFIER = 'totality'
const PRODUCT_NAME = 'Totality'

/**
 * Get reliable video bitrate, validating the Plex-reported stream bitrate
 * against the overall container bitrate. Plex sometimes reports incorrect
 * per-stream bitrates for certain files.
 */
function getReliableVideoBitrate(
  videoStreamBitrate: number | undefined,
  mediaBitrate: number | undefined,
  audioStreams: Array<{ bitrate?: number }>
): number {
  const overall = mediaBitrate || 0
  const audioBitrateSum = audioStreams.reduce((sum, s) => sum + (s.bitrate || 0), 0)
  const calculated = Math.max(0, overall - audioBitrateSum)

  // Use stream bitrate if it's reasonable (at least 30% of overall bitrate)
  if (videoStreamBitrate && overall > 0 && videoStreamBitrate >= overall * 0.3) {
    return videoStreamBitrate
  }
  // Use stream bitrate if we have no overall to compare against
  if (videoStreamBitrate && !overall) {
    return videoStreamBitrate
  }
  // Fallback: calculated or overall
  return calculated || overall
}

export class PlexProvider implements MediaProvider {
  readonly providerType = 'plex' as const
  readonly sourceId: string

  private authToken: string | null = null
  private selectedServer: PlexServer | null = null

  private readonly defaultHeaders: Record<string, string> = {
    'X-Plex-Client-Identifier': CLIENT_IDENTIFIER,
    'X-Plex-Product': PRODUCT_NAME,
    'X-Plex-Version': '1.0.0',
    'X-Plex-Platform': 'Windows',
    Accept: 'application/json',
  }

  // Cancellation support
  private scanCancelled = false
  private musicScanCancelled = false

  // Track items already warned about to avoid log spam during repeated polls
  private warnedSkippedItems = new Set<string>()

  // Collect media issues detected during scans
  private scanIssues: MediaIssue[] = []

  constructor(config: SourceConfig) {
    this.sourceId = config.sourceId || this.generateSourceId()

    // Load token from connection config if provided
    if (config.connectionConfig?.token) {
      this.authToken = config.connectionConfig.token
    }
  }

  private generateSourceId(): string {
    return `plex_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
  }

  getAndClearScanIssues(): MediaIssue[] {
    const issues = this.scanIssues
    this.scanIssues = []
    return issues
  }

  // ============================================================================
  // AUTHENTICATION
  // ============================================================================

  /**
   * Step 1: Request a PIN for authentication
   */
  async requestAuthPin(): Promise<PlexAuthPin> {
    try {
      return fetchJSON<PlexAuthPin>(buildUrl(`${PLEX_API_URL}/pins`, { strong: true }), {
        method: 'POST',
        headers: this.defaultHeaders,
        timeoutMs: 30_000,
      })
    } catch (error) {
      console.error('Failed to request auth PIN:', error)
      throw new Error('Failed to initiate Plex authentication')
    }
  }

  /**
   * Step 2: Get the auth URL for the user to visit
   */
  getAuthUrl(_pinId: number, code: string): string {
    return `https://app.plex.tv/auth#?clientID=${CLIENT_IDENTIFIER}&code=${code}&context[device][product]=${PRODUCT_NAME}`
  }

  /**
   * Step 3: Poll for auth token
   */
  async checkAuthPin(pinId: number): Promise<string | null> {
    try {
      const pin = await fetchJSON<PlexAuthPin>(`${PLEX_API_URL}/pins/${pinId}`, {
        headers: this.defaultHeaders, timeoutMs: 30_000,
      })

      if (pin.authToken) {
        this.authToken = pin.authToken
        return pin.authToken
      }

      return null
    } catch (error) {
      console.error('Failed to check auth PIN:', error)
      return null
    }
  }

  async authenticate(credentials: ProviderCredentials): Promise<AuthResult> {
    try {
      if (credentials.token) {
        // Verify the token works
        const userData = await fetchJSON<{ username?: string; title?: string }>(
          `${PLEX_API_URL}/user`,
          { headers: { ...this.defaultHeaders, 'X-Plex-Token': credentials.token }, timeoutMs: 30_000 }
        )

        if (userData) {
          this.authToken = credentials.token
          return {
            success: true,
            token: credentials.token,
            userName: userData.username || userData.title,
          }
        }
      }

      return {
        success: false,
        error: 'Invalid or missing token',
      }
    } catch (error: unknown) {
      console.error('Plex authentication failed:', error)
      return {
        success: false,
        error: getErrorMessage(error) || 'Authentication failed',
      }
    }
  }

  async isAuthenticated(): Promise<boolean> {
    return this.authToken !== null
  }

  async disconnect(): Promise<void> {
    this.authToken = null
    this.selectedServer = null
  }

  // ============================================================================
  // SERVER DISCOVERY
  // ============================================================================

  async discoverServers(): Promise<ServerInstance[]> {
    if (!this.authToken) {
      throw new Error('Not authenticated')
    }

    try {
      const resourceList = await fetchJSON<PlexResource[]>(
        buildUrl(`${PLEX_API_URL}/resources`, { includeHttps: 1, includeRelay: 1 }),
        { headers: { ...this.defaultHeaders, 'X-Plex-Token': this.authToken }, timeoutMs: 30_000 }
      )

      const resources: PlexResource[] = Array.isArray(resourceList) ? resourceList : []
      const servers = resources.filter((r) => r.provides === 'server')

      return servers.map((server) => {
        const localHttp = server.connections?.find((c) => c.local && c.protocol === 'http')
        const preferredConnection = localHttp || server.connections?.[0]

        return {
          id: server.clientIdentifier,
          name: server.name,
          address: preferredConnection?.address || server.publicAddress || '',
          port: preferredConnection?.port || 32400,
          version: server.productVersion,
          isLocal: preferredConnection?.local || false,
          isOwned: server.owned === true || server.owned === 1,
          protocol: preferredConnection?.protocol || 'https',
        }
      })
    } catch (error) {
      console.error('Failed to discover servers:', error)
      throw new Error('Failed to discover Plex servers')
    }
  }

  async selectServer(serverId: string): Promise<boolean> {
    if (!this.authToken) {
      throw new Error('Not authenticated')
    }

    try {
      const resourceList2 = await fetchJSON<PlexResource[]>(
        buildUrl(`${PLEX_API_URL}/resources`, { includeHttps: 1, includeRelay: 1 }),
        { headers: { ...this.defaultHeaders, 'X-Plex-Token': this.authToken }, timeoutMs: 30_000 }
      )

      const resources: PlexResource[] = Array.isArray(resourceList2) ? resourceList2 : []
      const server = resources.find(
        (r) => r.provides === 'server' && r.clientIdentifier === serverId
      )

      if (!server) {
        throw new Error('Server not found')
      }

      // Try connections in priority order: local first, then remote, relay last
      const connections = server.connections || []
      const sorted = [
        ...connections.filter(c => c.local && !c.relay),
        ...connections.filter(c => !c.local && !c.relay),
        ...connections.filter(c => c.relay),
      ]

      // Find a reachable connection by testing each with a short timeout
      let workingConnection = sorted[0]
      for (const conn of sorted) {
        try {
          await fetchWithTimeout(
            `${conn.uri}/identity`,
            { headers: { ...this.defaultHeaders, 'X-Plex-Token': server.accessToken || '' } },
            5000
          )
          workingConnection = conn
          console.log(`[PlexProvider] Connected via ${conn.local ? 'local' : conn.relay ? 'relay' : 'remote'} (${conn.protocol})`)
          break
        } catch {
          console.debug(`[PlexProvider] Connection failed: ${conn.local ? 'local' : conn.relay ? 'relay' : 'remote'} (${conn.protocol}), trying next...`)
        }
      }

      if (!workingConnection) {
        throw new Error('No reachable connection found for server')
      }

      this.selectedServer = {
        name: server.name,
        host: server.publicAddress || '',
        port: workingConnection.port || 32400,
        machineIdentifier: server.clientIdentifier,
        version: server.productVersion,
        scheme: workingConnection.protocol || 'https',
        address: workingConnection.address || server.publicAddress || '',
        uri: workingConnection.uri || `${workingConnection.protocol}://${workingConnection.address}:${workingConnection.port}`,
        localAddresses: connections
          .filter((c) => c.local)
          .map((c) => c.address)
          .join(',') || '',
        owned: server.owned === true || server.owned === 1,
        accessToken: server.accessToken || '',
      }

      return true
    } catch (error) {
      const reason = error instanceof Error ? error.message.replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?\b/g, '<server>') : 'unknown error'
      console.error(`[PlexProvider] Failed to select server: ${reason}`)
      return false
    }
  }

  // ============================================================================
  // CONNECTION TESTING
  // ============================================================================

  async testConnection(): Promise<ConnectionTestResult> {
    if (!this.selectedServer) {
      return {
        success: false,
        error: 'No server selected',
      }
    }

    try {
      const startTime = Date.now()
      const identityData = await fetchJSON<{ MediaContainer?: { friendlyName?: string; version?: string } }>(
        `${this.selectedServer.uri}/identity`,
        { headers: { ...this.defaultHeaders, 'X-Plex-Token': this.selectedServer.accessToken }, timeoutMs: 10_000 }
      )
      const latencyMs = Date.now() - startTime

      return {
        success: true,
        serverName: identityData?.MediaContainer?.friendlyName || this.selectedServer.name,
        serverVersion: identityData?.MediaContainer?.version || this.selectedServer.version,
        latencyMs,
      }
    } catch (error: unknown) {
      return {
        success: false,
        error: getErrorMessage(error) || 'Connection failed',
      }
    }
  }

  // ============================================================================
  // LIBRARY OPERATIONS
  // ============================================================================

  async getLibraries(): Promise<MediaLibrary[]> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    try {
      const sectionsData = await fetchJSON<{ MediaContainer?: { Directory?: PlexLibrary[] } }>(
        `${this.selectedServer.uri}/library/sections`,
        { headers: { ...this.defaultHeaders, 'X-Plex-Token': this.selectedServer.accessToken }, timeoutMs: 30_000 }
      )
      const directories = sectionsData?.MediaContainer?.Directory || []
      return directories.map((dir: PlexLibrary) => ({
        id: dir.key,
        name: dir.title,
        type: dir.type === 'show' ? 'show' : dir.type === 'movie' ? 'movie' : dir.type === 'artist' ? 'music' : 'unknown',
        itemCount: dir.count,
        scannedAt: dir.scannedAt ? new Date(dir.scannedAt * 1000).toISOString() : undefined,
      }))
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message.replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?\b/g, '<server>') : 'unknown error'
      throw new Error(`Failed to fetch Plex libraries: ${reason}`)
    }
  }

  async getLibraryItems(libraryId: string, _offset?: number, _limit?: number): Promise<MediaMetadata[]> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    try {
      const url = `${this.selectedServer.uri}/library/sections/${libraryId}/all`
      const items = await this.paginatedPlexFetch<PlexMediaItem>(url)
      return items.map((item: PlexMediaItem) => this.convertToMediaMetadata(item))
    } catch (error) {
      console.error('Failed to get library items:', error)
      throw new Error('Failed to fetch library items')
    }
  }

  async getItemMetadata(itemId: string): Promise<MediaMetadata> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    try {
      const itemData = await fetchJSON<{ MediaContainer?: { Metadata?: PlexMediaItem[] } }>(
        `${this.selectedServer.uri}/library/metadata/${itemId}`,
        { headers: { ...this.defaultHeaders, 'X-Plex-Token': this.selectedServer.accessToken }, timeoutMs: 30_000 }
      )
      const metadata = itemData?.MediaContainer?.Metadata?.[0]
      if (!metadata) {
        throw new Error('Item not found')
      }

      return this.convertToMediaMetadata(metadata)
    } catch (error) {
      console.error('Failed to get item metadata:', error)
      throw error
    }
  }

  // ============================================================================
  // SCANNING
  // ============================================================================

  async scanLibrary(libraryId: string, options?: ScanOptions): Promise<ScanResult> {
    // Reset cancellation flag and per-scan dedup sets
    this.scanCancelled = false
    this.warnedSkippedItems.clear()
    this.scanIssues = []

    const { onProgress, sinceTimestamp, forceFullScan } = options || {}
    const isIncremental = !!sinceTimestamp && !forceFullScan

    const startTime = Date.now()
    const result: ScanResult = {
      success: false,
      itemsScanned: 0,
      itemsAdded: 0,
      itemsUpdated: 0,
      itemsRemoved: 0,
      errors: [],
      durationMs: 0,
      cancelled: false,
    }

    try {
      const items = await this.getPlexLibraryItems(libraryId, sinceTimestamp)
      const db = getDatabase()
      const analyzer = getQualityAnalyzer()
      await analyzer.loadThresholdsFromDatabase()

      let scanned = 0
      let totalItems = items.length
      const scannedProviderIds = new Set<string>()
      let libraryType: 'movie' | 'show' | null = null

      // Cache for season metadata and show TMDB IDs
      const seasonCache = new Map<string, PlexMediaItem | null>()
      const showTmdbIdCache = new Map<string, string | undefined>()
      const showTitleSortCache = new Map<string, string | undefined>()

      // First pass: count total items (including episodes for TV shows)
      const itemsToProcess: Array<PlexMediaItem & { _showTmdbId?: string; _showTitleSort?: string }> = []
      for (const item of items) {
        if (libraryType === null) {
          libraryType = item.type === 'show' ? 'show' : 'movie'
        }

        if (item.type === 'show') {
          // Get show metadata for TMDB ID
          const showMetadata = await this.getPlexItemMetadata(item.ratingKey)
          let showTmdbId: string | undefined

          if (showMetadata?.Guid) {
            for (const guid of showMetadata.Guid) {
              if (guid.id.includes('tmdb://')) {
                showTmdbId = guid.id.replace('tmdb://', '').split('?')[0]
                break
              }
            }
          }

          if (showTmdbId) {
            showTmdbIdCache.set(item.ratingKey, showTmdbId)
          }

          const showTitleSort = showMetadata?.titleSort || item.titleSort
          if (showTitleSort) {
            showTitleSortCache.set(item.ratingKey, showTitleSort)
          }


          // Get all episodes
          const episodes = await this.getAllEpisodes(item.ratingKey)
          for (const ep of episodes) {
            const epExt = ep as PlexMediaItem & { _showTmdbId?: string; _showTitleSort?: string }
            epExt._showTmdbId = showTmdbId
            epExt._showTitleSort = showTitleSort
          }
          itemsToProcess.push(...episodes)
        } else {
          itemsToProcess.push(item)
        }
      }

      totalItems = itemsToProcess.length
      console.log(`[PlexProvider ${this.sourceId}] Processing ${totalItems} items...`)

      // Collect existing plex IDs to track new vs updated items
      // Also build a lookup map for verbose logging (avoids N+1 per-item queries)
      const existingItems = db.getMediaItems({ sourceId: this.sourceId, libraryId }) as Array<{ plex_id?: string; resolution?: string; video_codec?: string; video_bitrate?: number; file_size?: number }>
      const existingPlexIds = new Set(existingItems.map((item) => item.plex_id).filter(Boolean))
      const existingItemMap = getLoggingService().isVerboseEnabled()
        ? new Map(existingItems.filter((item) => item.plex_id).map((item) => [item.plex_id!, item]))
        : null

      // Start batch mode
      db.startBatch()

      const BATCH_SIZE = 10

      try {
        for (let i = 0; i < itemsToProcess.length; i += BATCH_SIZE) {
          // Check for cancellation
          if (this.scanCancelled) {
            console.log(`[PlexProvider ${this.sourceId}] Scan cancelled at ${scanned}/${totalItems}`)
            result.cancelled = true
            break
          }

          const batch = itemsToProcess.slice(i, i + BATCH_SIZE)

          const metadataResults = await Promise.allSettled(
            batch.map(item => this.getPlexItemMetadata(item.ratingKey))
          )

          for (let j = 0; j < batch.length; j++) {
            const item = batch[j]
            const metaResult = metadataResults[j]

            try {
              if (metaResult.status === 'rejected') {
                result.errors.push(`Failed to fetch metadata for ${item.title}: ${metaResult.reason}`)
                continue
              }

              const detailed = metaResult.value
              if (!detailed || !detailed.Media || detailed.Media.length === 0) {
                console.warn(`[PlexProvider ${this.sourceId}] Skipping ${item.title}: no media data available`)
                continue
              }

              // Fetch season metadata for episodes
              if (detailed.type === 'episode' && detailed.parentKey) {
                const seasonKey = detailed.parentKey.split('/').pop()
                if (seasonKey && !seasonCache.has(seasonKey)) {
                  const seasonMetadata = await this.getSeasonMetadata(seasonKey)
                  seasonCache.set(seasonKey, seasonMetadata)
                }

                const seasonMetadata = seasonCache.get(seasonKey!)
                if (seasonMetadata?.thumb && !detailed.parentThumb) {
                  detailed.parentThumb = seasonMetadata.thumb
                }
              }

              const itemExt = item as PlexMediaItem & { _showTmdbId?: string; _showTitleSort?: string }
              const showTmdbId = itemExt._showTmdbId
              const showTitleSort = itemExt._showTitleSort
              const converted = this.convertToMediaItem(detailed, showTmdbId, showTitleSort)

              if (converted) {
                const { mediaItem, versions } = converted
                // Set source tracking fields
                mediaItem.source_id = this.sourceId
                mediaItem.source_type = 'plex'
                mediaItem.library_id = libraryId

                // Log quality changes when verbose is enabled (uses pre-fetched map, no per-item DB query)
                if (existingItemMap && existingPlexIds.has(mediaItem.plex_id)) {
                  const existing = existingItemMap.get(mediaItem.plex_id)
                  if (existing) {
                    const changes: string[] = []
                    if (existing.resolution !== mediaItem.resolution) changes.push(`resolution ${existing.resolution}→${mediaItem.resolution}`)
                    if (existing.video_codec !== mediaItem.video_codec) changes.push(`codec ${existing.video_codec}→${mediaItem.video_codec}`)
                    if (existing.video_bitrate !== mediaItem.video_bitrate) changes.push(`bitrate ${existing.video_bitrate}→${mediaItem.video_bitrate}`)
                    if (existing.file_size !== mediaItem.file_size) changes.push(`size ${existing.file_size}→${mediaItem.file_size}`)
                    if (changes.length > 0) {
                      getLoggingService().verbose('[PlexProvider]', `Updated "${mediaItem.title}": ${changes.join(', ')}`)
                    }
                  }
                }

                const id = await db.upsertMediaItem(mediaItem)
                scannedProviderIds.add(mediaItem.plex_id)

                // Sync versions: delete stale, upsert current, update best version
                const scoredVersions = versions.map(version => {
                  const vScore = analyzer.analyzeVersion(version as MediaItemVersion)
                  return { ...version, media_item_id: id, ...vScore } as MediaItemVersion
                })
                db.syncMediaItemVersions(id, scoredVersions)

                // Analyze quality (parent item)
                mediaItem.id = id
                const qualityScore = await analyzer.analyzeMediaItem(mediaItem)
                await db.upsertQualityScore(qualityScore)

                scanned++
                result.itemsScanned++
                if (existingPlexIds.has(mediaItem.plex_id)) {
                  result.itemsUpdated++
                } else {
                  result.itemsAdded++
                }
              }

              if (onProgress) {
                onProgress({
                  current: scanned,
                  total: totalItems,
                  phase: 'processing',
                  currentItem: item.title,
                  percentage: (scanned / totalItems) * 100,
                })
              }
            } catch (error: unknown) {
              result.errors.push(`Failed to process ${item.title}: ${getErrorMessage(error)}`)
            }
          }

          // Periodic checkpoint
          if (scanned % 50 === 0 && scanned > 0) {
            await db.forceSave()
          }
        }
      } finally {
        await db.endBatch()
      }

      // Remove stale items
      // If libraryType is null (Plex returned 0 items), detect from existing DB items
      if (!isIncremental && !libraryType) {
        const existingItems = db.getMediaItems({ sourceId: this.sourceId, libraryId })
        if (existingItems.length > 0) {
          libraryType = (existingItems[0] as { type: string }).type === 'episode' ? 'show' : 'movie'
          console.log(`[PlexProvider ${this.sourceId}] Detected library type from DB: ${libraryType} (Plex returned 0 items)`)
        }
      }

      if (!isIncremental && libraryType) {
        // Full scan: fetch complete set of current Plex IDs to reconcile deletions
        const currentPlexIds = await this.getPlexLibraryItemIds(libraryId, libraryType)
        const itemType = libraryType === 'show' ? 'episode' : 'movie'
        const removedCount = await this.removeStaleItems(currentPlexIds, itemType, libraryId)
        result.itemsRemoved = removedCount
      } else if (isIncremental) {
        // Incremental scan: use lightweight count check before expensive full ID reconciliation
        const libType = libraryType || await this.getPlexLibraryType(libraryId)
        if (libType) {
          const itemType = libType === 'show' ? 'episode' : 'movie'
          const plexCount = await this.getLibraryItemCount(libraryId, libType)
          const dbCount = db.countMediaItems({ type: itemType, sourceId: this.sourceId, libraryId, includeDisabledLibraries: true })

          if (plexCount !== dbCount) {
            // Counts differ — do full ID reconciliation to find additions and deletions
            console.log(`[PlexProvider ${this.sourceId}] Count mismatch in ${libType} library: Plex=${plexCount}, DB=${dbCount} — running full reconciliation`)
            const currentPlexIds = await this.getPlexLibraryItemIds(libraryId, libType)

            // Check for deletions (items in DB but not in Plex)
            const removedCount = await this.removeStaleItems(currentPlexIds, itemType, libraryId)
            if (removedCount > 0) {
              console.log(`[PlexProvider ${this.sourceId}] Removed ${removedCount} deleted items`)
            }
            result.itemsRemoved = removedCount

            // Check for additions (items in Plex but not in DB)
            const dbItems = db.getMediaItems({ type: itemType, sourceId: this.sourceId, libraryId }) as Array<{ plex_id?: string }>
            const dbIds = new Set(dbItems.map((item: typeof dbItems[0]) => item.plex_id).filter(Boolean))
            const missingIds: string[] = []
            for (const plexId of currentPlexIds) {
              if (!dbIds.has(plexId)) {
                missingIds.push(plexId)
              }
            }

            if (missingIds.length > 0) {
              console.log(`[PlexProvider ${this.sourceId}] Found ${missingIds.length} items in Plex not in DB, fetching...`)
              const addedCount = await this.fetchAndProcessMissingItems(missingIds, libraryId, libType, analyzer, onProgress)
              result.itemsAdded += addedCount
              console.log(`[PlexProvider ${this.sourceId}] Added ${addedCount} missing items`)
            }
          } else {
            getLoggingService().verbose('[PlexProvider]', `${libType} library counts match (${plexCount}) — skipping reconciliation`)
          }
        }
      }

      // Update scan time
      await db.updateSourceScanTime(this.sourceId)

      // Clean up any orphaned data (collections, series, music validated inside)
      try { db.cleanupOrphanedMediaData() } catch { /* non-critical */ }

      result.success = true
      result.durationMs = Date.now() - startTime
      result.mediaIssues = this.getAndClearScanIssues()
      console.log(`[PlexProvider ${this.sourceId}] Scan complete: ${result.itemsScanned} scanned, ${result.itemsAdded} added, ${result.itemsUpdated} updated, ${result.itemsRemoved} removed, ${result.errors.length} errors, ${result.mediaIssues.length} issues (${(result.durationMs / 1000).toFixed(1)}s)`)

      return result
    } catch (error: unknown) {
      result.errors.push(getErrorMessage(error))
      result.durationMs = Date.now() - startTime
      result.mediaIssues = this.getAndClearScanIssues()
      console.error(`[PlexProvider ${this.sourceId}] Scan failed after ${(result.durationMs / 1000).toFixed(1)}s: ${getErrorMessage(error)}`)
      return result
    }
  }

  private async removeStaleItems(validIds: Set<string>, type: 'movie' | 'episode', libraryId: string): Promise<number> {
    const db = getDatabase()
    const items = db.getMediaItems({ type, sourceId: this.sourceId, libraryId })

    console.log(`[PlexProvider ${this.sourceId}] Reconciling ${type}s: ${items.length} in DB, ${validIds.size} in Plex`)

    // Safety guard: refuse deletion when Plex returns significantly fewer items than expected
    // Catches zero-item responses, truncated pages, timeouts, and partial failures
    if (validIds.size === 0 && items.length > 0) {
      console.warn(`[PlexProvider ${this.sourceId}] Plex returned 0 ${type} IDs but DB has ${items.length} — skipping deletion (possible API failure)`)
      return 0
    }
    if (items.length > 10 && validIds.size < items.length * 0.8) {
      console.warn(`[PlexProvider ${this.sourceId}] Plex returned only ${validIds.size}/${items.length} ${type} IDs (${Math.round(validIds.size / items.length * 100)}%) — skipping deletion (possible partial response)`)
      return 0
    }

    // Identify stale items (in DB but not in Plex)
    const staleItems = items.filter(item => !validIds.has(item.plex_id) && item.id)

    // Before deleting, check if any stale item has a TMDB ID matching a newly added item.
    // This happens when Plex assigns a new ratingKey for the same logical content
    // (file replacement, "Optimize", re-add). Transfer upgrade history to preserve continuity.
    for (const stale of staleItems) {
      if (stale.tmdb_id) {
        const replacement = db.getMediaItems({
          type, sourceId: this.sourceId, libraryId
        }).find((m: { tmdb_id?: string; plex_id?: string; id?: number }) =>
          m.tmdb_id === stale.tmdb_id && m.plex_id !== stale.plex_id && m.id !== stale.id
        )
        if (replacement?.id && stale.id) {
          // Transfer upgrade history from old item to new one
          const oldScore = db.getQualityScoreByMediaId(stale.id) as { previous_quality_tier?: string; upgraded_at?: string } | null
          if (oldScore?.upgraded_at) {
            const newScore = db.getQualityScoreByMediaId(replacement.id) as { media_item_id: number } | null
            if (newScore) {
              console.log(`[PlexProvider ${this.sourceId}] Transferring upgrade history from "${stale.title}" (${stale.plex_id}) to new item (${replacement.plex_id})`)
            }
          }
        }
      }
    }

    let removedCount = 0
    for (const item of staleItems) {
      console.log(`[PlexProvider ${this.sourceId}] Removing deleted ${type}: "${item.title}" (ID: ${item.plex_id})`)
      await db.deleteMediaItem(item.id!)
      removedCount++
    }

    return removedCount
  }

  /**
   * Get library type from Plex metadata
   */
  private async getPlexLibraryType(libraryKey: string): Promise<'movie' | 'show' | null> {
    if (!this.selectedServer) {
      return null
    }

    try {
      const sectionsResult = await fetchJSON<{ MediaContainer?: { Directory?: PlexMediaItem[] } }>(
        `${this.selectedServer.uri}/library/sections`,
        { headers: { ...this.defaultHeaders, 'X-Plex-Token': this.selectedServer.accessToken }, timeoutMs: 30_000 }
      )
      const directories = sectionsResult?.MediaContainer?.Directory || []
      const library = directories.find((dir: PlexMediaItem) => dir.key === libraryKey)

      if (library) {
        return library.type === 'show' ? 'show' : library.type === 'movie' ? 'movie' : null
      }
      return null
    } catch (error) {
      console.error(`[PlexProvider ${this.sourceId}] Failed to get library type:`, error)
      return null
    }
  }

  /**
   * Get all item IDs (ratingKeys) from a library - lightweight for deletion reconciliation
   */
  private async getPlexLibraryItemIds(libraryKey: string, libraryType: 'movie' | 'show'): Promise<Set<string>> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    const url = `${this.selectedServer.uri}/library/sections/${libraryKey}/all`
    const items = await this.paginatedPlexFetch<PlexMediaItem>(url)
    const ids = new Set<string>()

    for (const item of items) {
      if (libraryType === 'show') {
        // For TV, we need episode ratingKeys
        const episodes = await this.getAllEpisodes(item.ratingKey)
        for (const ep of episodes) {
          ids.add(ep.ratingKey)
        }
      } else {
        ids.add(item.ratingKey)
      }
    }

    console.log(`[PlexProvider ${this.sourceId}] Got ${ids.size} item IDs for reconciliation`)
    return ids
  }

  /**
   * Fetch and process items that exist in Plex but not in our DB
   */
  private async fetchAndProcessMissingItems(
    missingIds: string[],
    libraryId: string,
    libraryType: 'movie' | 'show',
    analyzer: ReturnType<typeof getQualityAnalyzer>,
    _onProgress?: ProgressCallback
  ): Promise<number> {
    const db = getDatabase()
    let addedCount = 0

    db.startBatch()
    try {
    for (const ratingKey of missingIds) {
      try {
        // Fetch the item metadata
        const metadata = await this.getPlexItemMetadata(ratingKey)
        if (!metadata) continue

        // Convert and add the item
        const itemType = libraryType === 'show' ? 'episode' : 'movie'
        const converted = this.convertToMediaItem(metadata)
        if (converted) {
          const { mediaItem, versions } = converted
          // Set source tracking fields (required for proper DB storage)
          mediaItem.source_id = this.sourceId
          mediaItem.source_type = 'plex'
          mediaItem.library_id = libraryId

          // Upsert will handle duplicates via unique constraint
          const itemId = await db.upsertMediaItem(mediaItem)

          // Sync versions: delete stale, upsert current, update best version
          const scoredVersions = versions.map(version => {
            const vScore = analyzer.analyzeVersion(version as MediaItemVersion)
            return { ...version, media_item_id: itemId, ...vScore } as MediaItemVersion
          })
          db.syncMediaItemVersions(itemId, scoredVersions)

          // Analyze quality
          try {
            mediaItem.id = itemId
            const qualityScore = await analyzer.analyzeMediaItem(mediaItem)
            if (qualityScore) {
              db.upsertQualityScore(qualityScore)
            }
          } catch (qualityError) {
            console.warn(`[PlexProvider ${this.sourceId}] Failed to analyze quality for ${mediaItem.title}`)
          }

          addedCount++
          console.log(`[PlexProvider ${this.sourceId}] Added missing ${itemType}: "${mediaItem.title}"`)
        }
      } catch (error) {
        console.error(`[PlexProvider ${this.sourceId}] Failed to fetch item ${ratingKey}:`, error)
      }
    }
    } finally {
      await db.endBatch()
    }

    return addedCount
  }

  // ============================================================================
  // PLEX-SPECIFIC HELPERS
  // ============================================================================

  /**
   * Paginated fetch for Plex API endpoints that return MediaContainer with Metadata arrays.
   * Uses X-Plex-Container-Start/Size headers to avoid locking the PMS database for large libraries.
   */
  private async paginatedPlexFetch<T>(
    url: string,
    params?: Record<string, unknown>,
    batchSize = 100
  ): Promise<T[]> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    const allItems: T[] = []
    let offset = 0
    let hasMore = true

    while (hasMore) {
      const responseData = await fetchJSON<{ MediaContainer?: { Metadata?: T[]; totalSize?: number; size?: number } }>(
        buildUrl(url, params as Record<string, string | number | boolean | null | undefined>),
        {
          headers: {
            ...this.defaultHeaders,
            'X-Plex-Token': this.selectedServer.accessToken,
            'X-Plex-Container-Start': String(offset),
            'X-Plex-Container-Size': String(batchSize),
          },
          timeoutMs: 30_000,
        }
      )

      const container = responseData?.MediaContainer
      const items = container?.Metadata || []
      allItems.push(...items)

      const totalSize = container?.totalSize
      if (items.length === 0 || (totalSize != null && allItems.length >= totalSize)) {
        hasMore = false
      } else {
        offset += items.length
      }
    }

    return allItems
  }

  private async getPlexLibraryItems(libraryKey: string, sinceTimestamp?: Date): Promise<PlexMediaItem[]> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    const url = `${this.selectedServer.uri}/library/sections/${libraryKey}/all`

    if (sinceTimestamp) {
      // Fetch ALL items (lightweight) and compare updatedAt against DB records.
      // This catches file replacements, metadata edits, and any other changes —
      // unlike timestamp filters (addedAt>/updatedAt>) which Plex doesn't always
      // update reliably for file replacements.
      const allItems = await this.paginatedPlexFetch<PlexMediaItem>(url)

      // Build DB fingerprints by plex_id for comparison
      // Compare both timestamps AND media specs to catch file replacements
      // where Plex doesn't update the item-level updatedAt
      const db = getDatabase()
      const dbItems = db.getMediaItems({ sourceId: this.sourceId, libraryId: libraryKey, includeDisabledLibraries: true }) as Array<{
        plex_id?: string; updated_at?: string; container?: string;
        video_bitrate?: number; file_size?: number; video_codec?: string; resolution?: string
      }>
      const dbFingerprints = new Map<string, { time: number; container: string; bitrate: number; size: number; codec: string; resolution: string }>()
      for (const item of dbItems) {
        if (item.plex_id) {
          dbFingerprints.set(item.plex_id, {
            time: item.updated_at ? new Date(item.updated_at).getTime() : 0,
            container: item.container || '',
            bitrate: item.video_bitrate || 0,
            size: item.file_size || 0,
            codec: item.video_codec || '',
            resolution: item.resolution || '',
          })
        }
      }

      // Keep items that are new, have a newer updatedAt, or have different media specs
      const changed: PlexMediaItem[] = []
      for (const item of allItems) {
        const db = dbFingerprints.get(item.ratingKey)
        if (!db) {
          // New item — not in DB yet
          changed.push(item)
        } else {
          // Check timestamp change
          let isChanged = false
          if (item.updatedAt && item.updatedAt > 0) {
            const plexTime = item.updatedAt * 1000
            if (plexTime > db.time) isChanged = true
          }

          // Check media fingerprint change (catches file replacements that
          // don't update the item-level updatedAt — only the Media sub-object changes)
          if (!isChanged && item.Media?.[0]) {
            const media = item.Media[0]
            const part = media.Part?.[0]
            if (
              (media.container && media.container !== db.container) ||
              (media.bitrate && Math.abs(media.bitrate - db.bitrate) > 100) ||
              (part?.size && part.size !== db.size) ||
              (media.videoCodec && media.videoCodec !== db.codec) ||
              (media.videoResolution && media.videoResolution !== db.resolution)
            ) {
              isChanged = true
            }
          }

          if (isChanged) changed.push(item)
        }
      }

      console.log(`[PlexProvider ${this.sourceId}] Incremental scan: ${allItems.length} total, ${changed.length} new or changed since last scan`)
      return changed
    }

    return await this.paginatedPlexFetch<PlexMediaItem>(url)
  }

  private async getPlexItemMetadata(ratingKey: string): Promise<PlexMediaItem | null> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    try {
      const itemResult = await fetchJSON<{ MediaContainer?: { Metadata?: PlexMediaItem[] } }>(
        `${this.selectedServer.uri}/library/metadata/${ratingKey}`,
        { headers: { ...this.defaultHeaders, 'X-Plex-Token': this.selectedServer.accessToken }, timeoutMs: 30_000 }
      )
      return itemResult?.MediaContainer?.Metadata?.[0] || null
    } catch (error) {
      console.error('Failed to get item metadata:', error)
      return null
    }
  }

  async getAllEpisodes(showKey: string): Promise<PlexMediaItem[]> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    try {
      const url = `${this.selectedServer.uri}/library/metadata/${showKey}/allLeaves`
      return await this.paginatedPlexFetch<PlexMediaItem>(url)
    } catch (error) {
      console.error('Failed to get episodes:', error)
      return []
    }
  }

  private async getSeasonMetadata(seasonKey: string): Promise<PlexMediaItem | null> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    try {
      const seasonResult = await fetchJSON<{ MediaContainer?: { Metadata?: PlexMediaItem[] } }>(
        `${this.selectedServer.uri}/library/metadata/${seasonKey}`,
        { headers: { ...this.defaultHeaders, 'X-Plex-Token': this.selectedServer.accessToken }, timeoutMs: 30_000 }
      )
      return seasonResult?.MediaContainer?.Metadata?.[0] || null
    } catch (error) {
      console.warn(`[PlexProvider] Failed to fetch season metadata for key ${seasonKey}:`, (error as Error).message)
      return null
    }
  }

  // ============================================================================
  // USER INFO
  // ============================================================================

  async getUserInfo(): Promise<PlexUser | null> {
    if (!this.authToken) {
      throw new Error('Not authenticated')
    }

    try {
      return await fetchJSON<PlexUser>(`${PLEX_API_URL}/user`, {
        headers: { 'X-Plex-Token': this.authToken },
      })
    } catch (error) {
      console.error('Failed to get user info:', error)
      return null
    }
  }

  // ============================================================================
  // CONVERSION HELPERS
  // ============================================================================

  private convertToMediaMetadata(item: PlexMediaItem): MediaMetadata {
    const media = item.Media?.[0]
    const part = media?.Part?.[0]
    const videoStream = part?.Stream?.find((s) => s.streamType === 1)
    const audioStream = part?.Stream?.find((s) => s.streamType === 2)
    const audioStreams = part?.Stream?.filter((s) => s.streamType === 2) || []

    // Extract external IDs
    let imdbId: string | undefined
    let tmdbId: number | undefined

    if (item.Guid) {
      for (const guid of item.Guid) {
        if (guid.id.includes('imdb://')) {
          imdbId = guid.id.replace('imdb://', '')
        } else if (guid.id.includes('tmdb://')) {
          tmdbId = parseInt(guid.id.replace('tmdb://', '').split('?')[0], 10)
        }
      }
    }

    // Normalize video/audio properties using shared normalizer
    const width = media?.width || 0
    const height = media?.height || 0

    // Use Plex's own videoResolution classification (more reliable than recalculating from width/height)
    const plexRes = media?.videoResolution
    const resolution = plexRes
      ? (plexRes === '4k' ? '4K' : plexRes === 'sd' ? 'SD' : `${plexRes}p`)
      : normalizeResolution(width, height)

    return {
      providerId: this.sourceId,
      providerType: 'plex',
      itemId: item.ratingKey,
      title: item.title,
      sortTitle: item.titleSort,
      type: item.type as 'movie' | 'episode',
      year: item.year,
      seriesTitle: item.grandparentTitle,
      seasonNumber: item.parentIndex,
      episodeNumber: item.index,
      imdbId,
      tmdbId,
      filePath: part?.file,
      fileSize: part?.size,
      duration: item.duration,
      container: normalizeContainer(part?.container || media?.container),
      resolution,
      width,
      height,
      videoCodec: normalizeVideoCodec(media?.videoCodec),
      videoBitrate: normalizeBitrate(
        getReliableVideoBitrate(videoStream?.bitrate, media?.bitrate, audioStreams),
        'kbps'
      ),
      videoFrameRate: normalizeFrameRate(videoStream?.frameRate),
      colorBitDepth: videoStream?.bitDepth,
      hdrFormat: normalizeHdrFormat(
        undefined,
        videoStream?.colorTrc,
        videoStream?.colorPrimaries,
        videoStream?.bitDepth,
        videoStream?.profile
      ),
      colorSpace: videoStream?.colorSpace,
      videoProfile: videoStream?.profile,
      audioCodec: normalizeAudioCodec(media?.audioCodec, audioStream?.profile),
      audioChannels: normalizeAudioChannels(media?.audioChannels, audioStream?.audioChannelLayout),
      audioBitrate: normalizeBitrate(audioStream?.bitrate, 'kbps'),
      audioSampleRate: normalizeSampleRate(audioStream?.samplingRate),
      hasObjectAudio: hasObjectAudio(
        audioStream?.codec,
        audioStream?.profile,
        audioStream?.displayTitle || audioStream?.title,
        audioStream?.audioChannelLayout
      ),
      posterUrl: item.thumb ? `${this.selectedServer?.uri}${item.thumb}?X-Plex-Token=${this.selectedServer?.accessToken}` : undefined,
    }
  }

  private convertToMediaItem(item: PlexMediaItem, showTmdbId?: string, showTitleSort?: string): { mediaItem: MediaItem; versions: Omit<MediaItemVersion, 'id' | 'media_item_id'>[] } | null {
    const allMedia = item.Media || []
    if (allMedia.length === 0) {
      this.scanIssues.push({
        source_id: this.sourceId || '',
        library_id: '',
        provider_item_id: item.ratingKey,
        title: item.title,
        series_title: item.grandparentTitle,
        season_number: item.parentIndex,
        episode_number: item.index,
        issue_type: 'no_media',
        details: JSON.stringify({ reason: 'No media entries found' }),
      })
      return null
    }

    // Build version data for each Media entry
    type VersionData = Omit<MediaItemVersion, 'id' | 'media_item_id'>
    const versions: VersionData[] = []

    for (const media of allMedia) {
      const part = media.Part?.[0]
      if (!part) continue

      const videoStream = part.Stream?.find((s) => s.streamType === 1)
      const audioStreams = part.Stream?.filter((s) => s.streamType === 2) || []
      const subtitleStreams = part.Stream?.filter((s) => s.streamType === 3) || []

      if (!videoStream || audioStreams.length === 0) {
        const issueKey = `${item.ratingKey}_${media.id}`
        if (!this.warnedSkippedItems.has(issueKey)) {
          this.scanIssues.push({
            source_id: this.sourceId || '',
            library_id: '',
            provider_item_id: item.ratingKey,
            title: item.title,
            series_title: item.grandparentTitle,
            season_number: item.parentIndex,
            episode_number: item.index,
            file_path: part.file,
            issue_type: !videoStream ? 'missing_video' : 'missing_audio',
            details: JSON.stringify({
              reason: !videoStream ? 'No video stream found' : 'No audio streams found',
              file: part.file,
            }),
          })
          this.warnedSkippedItems.add(issueKey)
        }
        continue
      }

      // Build audio tracks array with normalized values
      const audioTracks: AudioTrack[] = audioStreams.map((stream, index) => ({
        index,
        codec: normalizeAudioCodec(stream.codec, stream.profile),
        channels: normalizeAudioChannels(stream.channels, stream.audioChannelLayout),
        bitrate: normalizeBitrate(stream.bitrate, 'kbps'),
        language: stream.language || stream.languageCode,
        title: stream.extendedDisplayTitle || stream.title,
        profile: stream.profile,
        sampleRate: normalizeSampleRate(stream.samplingRate),
        isDefault: stream.selected === true,
        hasObjectAudio: hasObjectAudio(
          stream.codec,
          stream.profile,
          stream.displayTitle || stream.title,
          stream.audioChannelLayout
        ),
      }))

      // Build subtitle tracks array
      const subtitleTracks: SubtitleTrack[] = subtitleStreams.map((stream, index) => ({
        index,
        codec: stream.codec || 'unknown',
        language: stream.language || stream.languageCode,
        title: stream.displayTitle || stream.title,
        isDefault: stream.selected === true,
        isForced: (stream.displayTitle || stream.title || '').toLowerCase().includes('forced'),
      }))

      // Find best audio track using shared utility
      const bestAudioTrack = selectBestAudioTrack(audioTracks) || audioTracks[0]
      const audioStream = audioStreams[bestAudioTrack.index] || audioStreams[0]

      const width = media.width || 0
      const height = media.height || 0
      const resolution = normalizeResolution(width, height)
      const hdrFormat = normalizeHdrFormat(
        undefined,
        videoStream.colorTrc,
        videoStream.colorPrimaries,
        videoStream.bitDepth,
        videoStream.profile
      ) || 'None'

      // Extract edition and source type from file path
      const parsed = getFileNameParser().parse(part.file)
      const edition = (parsed?.type === 'movie' ? parsed.edition : undefined) || item.editionTitle || undefined
      const source = parsed?.type !== 'music' ? parsed?.source : undefined
      const sourceType = source && /remux/i.test(source) ? 'REMUX'
        : source && /web-dl|webdl/i.test(source) ? 'WEB-DL'
        : undefined

      // Generate label: "4K Dolby Vision REMUX", "1080p WEB-DL", etc.
      const labelParts = [resolution]
      if (hdrFormat !== 'None') labelParts.push(hdrFormat)
      if (sourceType) labelParts.push(sourceType)
      if (edition) labelParts.push(edition)
      const label = labelParts.join(' ')

      versions.push({
        version_source: `plex_media_${media.id}`,
        edition,
        source_type: sourceType,
        label,
        file_path: part.file,
        file_size: part.size,
        duration: item.duration,
        resolution,
        width,
        height,
        video_codec: normalizeVideoCodec(media.videoCodec),
        video_bitrate: normalizeBitrate(
          getReliableVideoBitrate(videoStream.bitrate, media.bitrate, audioStreams),
          'kbps'
        ),
        audio_codec: normalizeAudioCodec(media.audioCodec, audioStream?.profile),
        audio_channels: normalizeAudioChannels(media.audioChannels, audioStream.audioChannelLayout),
        audio_bitrate: normalizeBitrate(audioStream.bitrate, 'kbps'),
        video_frame_rate: normalizeFrameRate(videoStream.frameRate),
        color_bit_depth: videoStream.bitDepth,
        hdr_format: hdrFormat,
        color_space: videoStream.colorSpace,
        video_profile: videoStream.profile,
        video_level: videoStream.level,
        audio_profile: audioStream.profile,
        audio_sample_rate: normalizeSampleRate(audioStream.samplingRate),
        has_object_audio: hasObjectAudio(
          audioStream.codec,
          audioStream.profile,
          audioStream.displayTitle || audioStream.title,
          audioStream.audioChannelLayout
        ),
        audio_tracks: JSON.stringify(audioTracks),
        subtitle_tracks: subtitleTracks.length > 0 ? JSON.stringify(subtitleTracks) : undefined,
        container: normalizeContainer(part.container || media.container),
      })
    }

    if (versions.length === 0) {
      if (!this.warnedSkippedItems.has(item.ratingKey)) {
        console.warn(`[PlexProvider] Skipping ${item.title}: no valid media entries found`)
        this.warnedSkippedItems.add(item.ratingKey)
      }
      return null
    }

    // Post-process: compare filenames across versions to extract edition names
    if (versions.length > 1) {
      extractVersionNames(versions)
    }

    // Pick the best version for parent MediaItem (highest resolution tier, then HDR, then bitrate)
    const best = versions.reduce((a, b) => scoreVersion(b) > scoreVersion(a) ? b : a)

    // Extract external IDs
    let imdbId: string | undefined
    let tmdbId: string | undefined

    if (item.Guid) {
      for (const guid of item.Guid) {
        if (guid.id.includes('imdb://')) {
          imdbId = guid.id.replace('imdb://', '')
        } else if (guid.id.includes('tmdb://')) {
          tmdbId = guid.id.replace('tmdb://', '').split('?')[0]
        }
      }
    }

    // Build poster and backdrop URLs
    let posterUrl: string | undefined
    let artUrl: string | undefined
    let episodeThumbUrl: string | undefined
    let seasonPosterUrl: string | undefined

    if (this.selectedServer) {
      if (item.thumb) {
        const thumbPath = item.type === 'episode' && item.grandparentThumb
          ? item.grandparentThumb
          : item.thumb
        posterUrl = `${this.selectedServer.uri}${thumbPath}?X-Plex-Token=${this.selectedServer.accessToken}`
      }

      // Plex `art` field — wide backdrop/fanart image
      // For episodes: prefer grandparentArt (show-level background) over episode art
      if (item.type === 'episode' && item.grandparentArt) {
        artUrl = `${this.selectedServer.uri}${item.grandparentArt}?X-Plex-Token=${this.selectedServer.accessToken}`
      } else if (item.art) {
        artUrl = `${this.selectedServer.uri}${item.art}?X-Plex-Token=${this.selectedServer.accessToken}`
      }

      if (item.type === 'episode') {
        if (item.thumb) {
          episodeThumbUrl = `${this.selectedServer.uri}${item.thumb}?X-Plex-Token=${this.selectedServer.accessToken}`
        }
        if (item.parentThumb) {
          seasonPosterUrl = `${this.selectedServer.uri}${item.parentThumb}?X-Plex-Token=${this.selectedServer.accessToken}`
        }
      }
    }

    return {
      mediaItem: {
        plex_id: item.ratingKey,
        title: item.title,
        sort_title: item.type === 'episode' ? (showTitleSort || undefined) : (item.titleSort || undefined),
        year: item.year,
        type: item.type as 'movie' | 'episode',
        series_title: item.grandparentTitle,
        season_number: item.parentIndex,
        episode_number: item.index,
        file_path: best.file_path,
        file_size: best.file_size,
        duration: best.duration,
        resolution: best.resolution,
        width: best.width,
        height: best.height,
        video_codec: best.video_codec,
        video_bitrate: best.video_bitrate,
        audio_codec: best.audio_codec,
        audio_channels: best.audio_channels,
        audio_bitrate: best.audio_bitrate,
        video_frame_rate: best.video_frame_rate,
        color_bit_depth: best.color_bit_depth,
        hdr_format: best.hdr_format,
        color_space: best.color_space,
        video_profile: best.video_profile,
        video_level: best.video_level,
        audio_profile: best.audio_profile,
        audio_sample_rate: best.audio_sample_rate,
        has_object_audio: best.has_object_audio,
        audio_tracks: best.audio_tracks,
        subtitle_tracks: best.subtitle_tracks,
        container: best.container,
        version_count: versions.length,
        imdb_id: imdbId,
        tmdb_id: tmdbId,
        series_tmdb_id: showTmdbId,
        poster_url: posterUrl,
        art_url: artUrl,
        episode_thumb_url: episodeThumbUrl,
        season_poster_url: seasonPosterUrl,
        summary: item.summary || undefined,
        tmdb_rating: item.audienceRating || item.rating || undefined,
        play_count: item.viewCount || 0,
        last_watched_at: item.lastViewedAt && item.lastViewedAt > 0
          ? new Date(item.lastViewedAt * 1000).toISOString()
          : undefined,
        created_at: item.addedAt && item.addedAt > 0
          ? new Date(item.addedAt * 1000).toISOString()
          : new Date().toISOString(),
        updated_at: item.updatedAt && item.updatedAt > 0
          ? new Date(item.updatedAt * 1000).toISOString()
          : new Date().toISOString(),
      },
      versions,
    }
  }

  // scoreVersion extracted to ProviderUtils.scoreVersion

  // ============================================================================
  // MUSIC LIBRARY METHODS
  // ============================================================================

  /**
   * Get all artists from a music library
   */
  async getMusicArtists(libraryKey: string): Promise<PlexMusicArtist[]> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    console.log(`[PlexProvider] Fetching artists from library ${libraryKey}`)
    console.log(`[PlexProvider] Fetching artists from server: ${this.selectedServer.name || 'unknown'}`)

    // For music libraries (type 'artist'), calling /all returns artists by default
    // We explicitly request type=8 (artist) to ensure we get artists only
    const url = `${this.selectedServer.uri}/library/sections/${libraryKey}/all`
    const artists = await this.paginatedPlexFetch<PlexMusicArtist>(url, { type: 8 })
    console.log(`[PlexProvider] Found ${artists.length} artists in library ${libraryKey}`)

    // Log first artist for debugging
    if (artists.length > 0) {
      console.log(`[PlexProvider] First artist sample:`, JSON.stringify(artists[0], null, 2).substring(0, 500))
    }

    return artists
  }

  /**
   * Get all albums from a music library (optionally filtered by artist)
   */
  async getMusicAlbums(libraryKey: string, artistKey?: string): Promise<PlexMusicAlbum[]> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    console.log(`[PlexProvider] Fetching albums from ${artistKey ? `artist ${artistKey}` : `library ${libraryKey}`}`)

    let albums: PlexMusicAlbum[]
    if (artistKey) {
      // Get albums for specific artist using /children endpoint (small dataset, no pagination needed)
      const url = `${this.selectedServer.uri}/library/metadata/${artistKey}/children`
      const responseData = await fetchJSON<{ MediaContainer?: { Metadata?: PlexMusicAlbum[] } }>(url, {
        headers: {
          'X-Plex-Token': this.selectedServer.accessToken,
          Accept: 'application/json',
        },
      })
      albums = responseData?.MediaContainer?.Metadata || []
    } else {
      // Get all albums in library — paginated
      const url = `${this.selectedServer.uri}/library/sections/${libraryKey}/all`
      albums = await this.paginatedPlexFetch<PlexMusicAlbum>(url, { type: 9 })
    }

    console.log(`[PlexProvider] Found ${albums.length} albums`)

    // Log first album for debugging
    if (albums.length > 0) {
      console.log(`[PlexProvider] First album sample:`, JSON.stringify(albums[0], null, 2).substring(0, 500))
    }

    return albums
  }

  /**
   * Get total item count from Plex library without fetching item data.
   * Uses X-Plex-Container-Size=0 to only get the totalSize from the container.
   * For TV show libraries, use type=4 (episodes) to get episode count.
   */
  private async getLibraryItemCount(libraryId: string, libraryType: 'movie' | 'show'): Promise<number> {
    if (!this.selectedServer) return 0

    const url = `${this.selectedServer.uri}/library/sections/${libraryId}/all`
    // type=1 for movies, type=4 for episodes
    const plexType = libraryType === 'show' ? 4 : 1
    const responseData = await fetchJSON<{ MediaContainer?: { totalSize?: number } }>(
      buildUrl(url, { type: plexType }),
      {
        headers: {
          'X-Plex-Token': this.selectedServer.accessToken,
          'X-Plex-Container-Start': '0',
          'X-Plex-Container-Size': '0',
          Accept: 'application/json',
        },
      }
    )

    return responseData?.MediaContainer?.totalSize || 0
  }

  /**
   * Get total music track count from Plex without fetching item data.
   * Uses X-Plex-Container-Size=0 to only get the totalSize from the container.
   */
  async getMusicTrackCount(libraryId: string): Promise<number> {
    if (!this.selectedServer) return 0

    const url = `${this.selectedServer.uri}/library/sections/${libraryId}/all`
    const responseData = await fetchJSON<{ MediaContainer?: { totalSize?: number } }>(
      buildUrl(url, { type: 10 }),
      {
        headers: {
          'X-Plex-Token': this.selectedServer.accessToken,
          'X-Plex-Container-Start': '0',
          'X-Plex-Container-Size': '0',
          Accept: 'application/json',
        },
      }
    )

    return responseData?.MediaContainer?.totalSize || 0
  }

  async getMusicTracks(albumKey: string): Promise<PlexMusicTrack[]> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    console.log(`[PlexProvider] Fetching tracks for album ${albumKey}`)

    // Request tracks with Media information included
    // Using includeFields to ensure we get all track data
    // Fetch tracks with includeMeta to get Mood and other tag data
    const responseData = await fetchJSON<{ MediaContainer?: { Metadata?: PlexMusicTrack[] } }>(
      buildUrl(`${this.selectedServer.uri}/library/metadata/${albumKey}/children`, { includeMeta: 1 }),
      {
        headers: {
          'X-Plex-Token': this.selectedServer.accessToken,
          Accept: 'application/json',
        },
      }
    )

    const tracks = responseData?.MediaContainer?.Metadata || []
    console.log(`[PlexProvider] Found ${tracks.length} tracks`)

    // Log first track to check if Media data is present
    if (tracks.length > 0) {
      const firstTrack = tracks[0]
      console.log(`[PlexProvider] First track sample:`, JSON.stringify(firstTrack, null, 2).substring(0, 800))
      console.log(`[PlexProvider] First track has Media: ${!!firstTrack.Media}, has Mood: ${!!firstTrack.Mood}`)

      // If no Media data, we may need to fetch each track individually
      // (individual metadata includes Mood tags that children endpoint may omit)
      if (!firstTrack.Media) {
        console.log(`[PlexProvider] Tracks missing Media data, fetching individual metadata...`)
        const detailedTracks: PlexMusicTrack[] = []
        for (const track of tracks) {
          try {
            const detailData = await fetchJSON<{ MediaContainer?: { Metadata?: PlexMusicTrack[] } }>(
              `${this.selectedServer.uri}/library/metadata/${track.ratingKey}`,
              {
                headers: {
                  'X-Plex-Token': this.selectedServer.accessToken,
                  Accept: 'application/json',
                },
              }
            )
            const detailedTrack = detailData?.MediaContainer?.Metadata?.[0]
            if (detailedTrack) {
              detailedTracks.push(detailedTrack)
            }
          } catch (error) {
            console.warn(`[PlexProvider] Failed to fetch track ${track.ratingKey}:`, error)
            detailedTracks.push(track) // Use basic track data as fallback
          }
        }
        console.log(`[PlexProvider] Fetched ${detailedTracks.length} detailed tracks`)
        return detailedTracks
      }
    }

    return tracks
  }

  /**
   * Get artist metadata with external IDs
   */
  async getArtistMetadata(artistKey: string): Promise<PlexMusicArtist | null> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    try {
      const responseData = await fetchJSON<{ MediaContainer?: { Metadata?: PlexMusicArtist[] } }>(
        `${this.selectedServer.uri}/library/metadata/${artistKey}`,
        { headers: { Accept: 'application/json', 'X-Plex-Token': this.selectedServer.accessToken } }
      )
      return responseData?.MediaContainer?.Metadata?.[0] || null
    } catch (error) {
      console.error('Failed to get artist metadata:', error)
      return null
    }
  }

  /**
   * Get album metadata with external IDs
   */
  async getAlbumMetadata(albumKey: string): Promise<PlexMusicAlbum | null> {
    if (!this.selectedServer) {
      throw new Error('No server selected')
    }

    try {
      const responseData = await fetchJSON<{ MediaContainer?: { Metadata?: PlexMusicAlbum[] } }>(
        `${this.selectedServer.uri}/library/metadata/${albumKey}`,
        { headers: { Accept: 'application/json', 'X-Plex-Token': this.selectedServer.accessToken } }
      )
      return responseData?.MediaContainer?.Metadata?.[0] || null
    } catch (error) {
      console.error('Failed to get album metadata:', error)
      return null
    }
  }

  /**
   * Convert Plex artist to MusicArtist type
   */
  convertToMusicArtist(item: PlexMusicArtist, libraryId?: string): MusicArtist {
    // Extract MusicBrainz ID
    let musicbrainzId: string | undefined
    if (item.Guid) {
      for (const guid of item.Guid) {
        if (guid.id.includes('mbid://')) {
          musicbrainzId = guid.id.replace('mbid://', '')
          break
        }
      }
    }

    // Extract genres
    const genres = item.Genre?.map(g => g.tag) || []

    // Extract country
    const country = item.Country?.[0]?.tag

    return {
      source_id: this.sourceId,
      source_type: 'plex',
      library_id: libraryId,
      provider_id: item.ratingKey,
      name: item.title,
      sort_name: item.title,
      musicbrainz_id: musicbrainzId,
      genres: JSON.stringify(genres),
      country,
      biography: item.summary,
      thumb_url: item.thumb ? `${this.selectedServer?.uri}${item.thumb}?X-Plex-Token=${this.selectedServer?.accessToken}` : undefined,
      art_url: item.art ? `${this.selectedServer?.uri}${item.art}?X-Plex-Token=${this.selectedServer?.accessToken}` : undefined,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
  }

  /**
   * Convert Plex album to MusicAlbum type
   */
  convertToMusicAlbum(item: PlexMusicAlbum, artistId?: number, libraryId?: string): MusicAlbum {
    // Extract MusicBrainz ID
    let musicbrainzId: string | undefined
    if (item.Guid) {
      for (const guid of item.Guid) {
        if (guid.id.includes('mbid://')) {
          musicbrainzId = guid.id.replace('mbid://', '')
          break
        }
      }
    }

    // Extract genres
    const genres = item.Genre?.map(g => g.tag) || []

    return {
      source_id: this.sourceId,
      source_type: 'plex',
      library_id: libraryId,
      provider_id: item.ratingKey,
      artist_id: artistId,
      artist_name: item.parentTitle || 'Unknown Artist',
      title: item.title,
      sort_title: item.title,
      year: item.year,
      musicbrainz_id: musicbrainzId,
      genres: JSON.stringify(genres),
      studio: item.studio,
      album_type: 'album', // Default, could be refined
      thumb_url: item.thumb ? `${this.selectedServer?.uri}${item.thumb}?X-Plex-Token=${this.selectedServer?.accessToken}` : undefined,
      art_url: item.art ? `${this.selectedServer?.uri}${item.art}?X-Plex-Token=${this.selectedServer?.accessToken}` : undefined,
      release_date: item.originallyAvailableAt,
      added_at: item.addedAt ? new Date(item.addedAt * 1000).toISOString() : undefined,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
  }

  /**
   * Convert Plex track to MusicTrack type
   */
  convertToMusicTrack(item: PlexMusicTrack, albumId?: number, artistId?: number, libraryId?: string): MusicTrack | null {
    const media = item.Media?.[0]
    const part = media?.Part?.[0]
    const audioStream = part?.Stream?.find(s => s.streamType === 2)

    if (!media || !part) {
      console.warn(`[PlexProvider] Skipping track "${item.title}" - no Media/Part data`)
      return null
    }

    // audio_codec is required - use a default if not available
    const audioCodec = media.audioCodec || audioStream?.codec || 'unknown'

    // Extract MusicBrainz ID
    let musicbrainzId: string | undefined
    if (item.Guid) {
      for (const guid of item.Guid) {
        if (guid.id.includes('mbid://')) {
          musicbrainzId = guid.id.replace('mbid://', '')
          break
        }
      }
    }

    // Determine if lossless
    const codec = audioCodec.toLowerCase()
    const losslessCodecs = ['flac', 'alac', 'wav', 'aiff', 'dsd', 'pcm', 'ape', 'wavpack']
    const isLossless = losslessCodecs.some(lc => codec.includes(lc))

    // Determine if hi-res (sample rate > 44100 or bit depth > 16)
    const sampleRate = audioStream?.samplingRate || 44100
    const bitDepth = audioStream?.bitDepth || 16
    const isHiRes = isLossless && (sampleRate > 44100 || bitDepth > 16)

    return {
      source_id: this.sourceId,
      source_type: 'plex',
      library_id: libraryId,
      provider_id: item.ratingKey,
      album_id: albumId,
      artist_id: artistId,
      album_name: item.parentTitle,
      artist_name: item.grandparentTitle || 'Unknown Artist',
      title: item.title,
      track_number: item.index,
      disc_number: item.parentIndex || 1,
      duration: item.duration,
      file_path: part.file,
      file_size: part.size,
      container: media.container,
      audio_codec: audioCodec,
      audio_bitrate: media.bitrate,
      sample_rate: sampleRate,
      bit_depth: bitDepth,
      channels: media.audioChannels,
      is_lossless: isLossless,
      is_hi_res: isHiRes,
      musicbrainz_id: musicbrainzId,
      mood: item.Mood?.length ? JSON.stringify(item.Mood.map(m => m.tag)) : undefined,
      added_at: item.addedAt ? new Date(item.addedAt * 1000).toISOString() : undefined,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
  }

  // ============================================================================
  // Mood Tag Operations
  // ============================================================================

  /**
   * Read mood tags from a Plex music track
   */
  async getTrackMoods(ratingKey: string): Promise<string[]> {
    if (!this.selectedServer) throw new Error('No Plex server selected')

    const responseData = await fetchJSON<{ MediaContainer?: { Metadata?: Array<{ Mood?: Array<{ tag: string }> }> } }>(
      `${this.selectedServer.uri}/library/metadata/${ratingKey}`,
      { headers: { 'X-Plex-Token': this.selectedServer.accessToken, Accept: 'application/json' } }
    )
    const item = responseData?.MediaContainer?.Metadata?.[0]
    return item?.Mood?.map((m) => m.tag) || []
  }

  /**
   * Write mood tags to a Plex music track.
   */
  async setTrackMoods(ratingKey: string, moods: string[], sectionId: string): Promise<boolean> {
    return this.setTrackTags(ratingKey, moods, sectionId, 'mood')
  }

  /**
   * Write tags (mood or genre) to a Plex music track.
   * Replaces all tags of the given type with the provided list.
   * Sets {tagType}.locked=1 to prevent metadata agents from overwriting.
   */
  async setTrackTags(ratingKey: string, tags: string[], sectionId: string, tagType: 'mood' | 'genre' = 'mood'): Promise<boolean> {
    if (!this.selectedServer) throw new Error('No Plex server selected')

    const params = new URLSearchParams()
    params.set('type', '10')
    params.set('id', ratingKey)
    params.set(`${tagType}.locked`, '1')
    tags.forEach((tag, i) => {
      params.set(`${tagType}[${i}].tag.tag`, tag)
    })

    await fetchWithTimeout(
      `${this.selectedServer.uri}/library/sections/${sectionId}/all?${params.toString()}`,
      {
        method: 'PUT',
        headers: { 'X-Plex-Token': this.selectedServer.accessToken },
      }
    )
    return true
  }

  /**
   * Fetch tag data (mood or genre) for all tracks in a Plex music library.
   * Uses per-tag-category approach since bulk endpoint strips tags from JSON.
   * Endpoint: /library/sections/{id}/{tagType}?type=10 for tag list,
   *           /library/sections/{id}/all?type=10&{tagType}={id} for tracks per tag
   */
  private async fetchAndUpdateTags(
    libraryId: string,
    db: ReturnType<typeof getDatabase>,
    field: 'mood' | 'genre' = 'mood'
  ): Promise<void> {
    if (!this.selectedServer) return

    const tagEndpoint = field === 'genre' ? 'genre' : 'mood'
    const dbField = field

    console.log(`[PlexProvider ${this.sourceId}] Fetching ${field} tags for library ${libraryId}...`)

    const tagsUrl = `${this.selectedServer.uri}/library/sections/${libraryId}/${tagEndpoint}`
    const tagsResponse = await fetchJSON<{
      MediaContainer?: { Directory?: Array<{ key: string; title: string; tag?: string }> }
    }>(buildUrl(tagsUrl, { type: 10 }), {
      headers: {
        'X-Plex-Token': this.selectedServer.accessToken,
        Accept: 'application/json',
      },
    })

    const tags = tagsResponse?.MediaContainer?.Directory || []

    console.log(`[PlexProvider ${this.sourceId}] Found ${tags.length} ${field} tags in library`)

    if (tags.length === 0) return

    // Build provider_id → db id lookup map
    const existingTracks = db.getMusicTracks({ sourceId: this.sourceId }) as MusicTrack[]
    const providerIdToDbId = new Map<string, number>()
    const providerIdToTags = new Map<string, string[]>()
    for (const t of existingTracks) {
      if (t.id && t.provider_id) providerIdToDbId.set(t.provider_id, t.id)
    }

    // For each tag, fetch tracks that have it
    for (const tag of tags) {
      const tagName = tag.title || tag.tag || ''
      if (!tagName) continue

      try {
        const tracksUrl = `${this.selectedServer.uri}/library/sections/${libraryId}/all`
        const tracksWithTag = await this.paginatedPlexFetch<PlexMusicTrack>(tracksUrl, {
          type: 10,
          [tagEndpoint]: tag.key?.replace(/.*\//, '') || tagName,
        })

        for (const track of tracksWithTag) {
          const existing = providerIdToTags.get(track.ratingKey) || []
          existing.push(tagName)
          providerIdToTags.set(track.ratingKey, existing)
        }
      } catch {
        console.warn(`[PlexProvider] Failed to fetch tracks for ${field} "${tagName}"`)
      }
    }

    // Write to DB
    let count = 0
    for (const [ratingKey, tagValues] of providerIdToTags) {
      const dbId = providerIdToDbId.get(ratingKey)
      if (dbId) {
        db.updateMusicTrackTag(dbId, dbField, JSON.stringify(tagValues))
        count++
      }
    }

    console.log(`[PlexProvider ${this.sourceId}] Updated ${field} tags for ${count} tracks (from ${tags.length} categories)`)
  }

  /**
   * Scan a music library
   */
  async scanMusicLibrary(libraryId: string, onProgress?: ProgressCallback): Promise<ScanResult> {
    // Reset cancellation flag and per-scan dedup sets
    this.musicScanCancelled = false
    this.warnedSkippedItems.clear()
    this.scanIssues = []

    const startTime = Date.now()
    const result: ScanResult = {
      success: false,
      itemsScanned: 0,
      itemsAdded: 0,
      itemsUpdated: 0,
      itemsRemoved: 0,
      errors: [],
      durationMs: 0,
      cancelled: false,
    }

    try {
      const db = getDatabase()

      // Track scanned IDs for cleanup
      const scannedArtistIds = new Set<string>()
      const scannedAlbumIds = new Set<string>()
      const scannedTrackIds = new Set<string>()

      // Collect existing track provider IDs to track new vs updated
      const existingTrackIds = new Set(
        (db.getMusicTracks({ sourceId: this.sourceId }) as Array<{ provider_id?: string }>)
          .map((t: { provider_id?: string }) => t.provider_id)
          .filter(Boolean)
      )

      // Helper to process an album
      const processAlbum = async (
        plexAlbum: PlexMusicAlbum,
        artistId: number | undefined,
        artistName?: string
      ): Promise<{ trackCount: number }> => {
        // Get album metadata with external IDs
        const albumMetadata = await this.getAlbumMetadata(plexAlbum.ratingKey)
        const albumData = albumMetadata
          ? this.convertToMusicAlbum(albumMetadata, artistId, libraryId)
          : this.convertToMusicAlbum(plexAlbum, artistId, libraryId)

        // Override artist name if provided (for compilations)
        if (artistName && !albumData.artist_name) {
          albumData.artist_name = artistName
        }

        // Get all tracks for this album
        const tracks = await this.getMusicTracks(plexAlbum.ratingKey)

        // Calculate album stats
        let totalDuration = 0
        let totalSize = 0
        let bestBitrate = 0
        let bestSampleRate = 0
        let bestBitDepth = 0
        let bestCodec = ''
        let totalBitrate = 0

        const trackDataList: MusicTrack[] = []

        for (const plexTrack of tracks) {
          const trackData = this.convertToMusicTrack(plexTrack, undefined, artistId, libraryId)
          if (trackData) {
            trackDataList.push(trackData)
            totalDuration += trackData.duration || 0
            totalSize += trackData.file_size || 0

            if ((trackData.audio_bitrate || 0) > bestBitrate) {
              bestBitrate = trackData.audio_bitrate || 0
              bestCodec = trackData.audio_codec
            }
            if ((trackData.sample_rate || 0) > bestSampleRate) {
              bestSampleRate = trackData.sample_rate || 0
            }
            if ((trackData.bit_depth || 0) > bestBitDepth) {
              bestBitDepth = trackData.bit_depth || 0
            }
            totalBitrate += trackData.audio_bitrate || 0
          }
        }

        // Update album with aggregated data
        albumData.track_count = trackDataList.length
        albumData.total_duration = totalDuration
        albumData.total_size = totalSize
        albumData.best_audio_codec = bestCodec
        albumData.best_audio_bitrate = bestBitrate
        albumData.best_sample_rate = bestSampleRate
        albumData.best_bit_depth = bestBitDepth
        albumData.avg_audio_bitrate = trackDataList.length > 0
          ? Math.round(totalBitrate / trackDataList.length)
          : 0

        // Upsert album
        const albumId = await db.upsertMusicAlbum(albumData)
        scannedAlbumIds.add(plexAlbum.ratingKey)

        // Upsert tracks
        for (const trackData of trackDataList) {
          trackData.album_id = albumId
          await db.upsertMusicTrack(trackData)
          scannedTrackIds.add(trackData.provider_id)
          result.itemsScanned++
          if (existingTrackIds.has(trackData.provider_id)) {
            result.itemsUpdated++
          } else {
            result.itemsAdded++
          }
        }

        return { trackCount: trackDataList.length }
      }

      // Phase 1: Get all artists and scan their albums
      const artists = await this.getMusicArtists(libraryId)
      const totalArtists = artists.length

      console.log(`[PlexProvider ${this.sourceId}] Scanning music library: ${totalArtists} artists`)

      let processed = 0

      for (const plexArtist of artists) {
        // Check for cancellation
        if (this.musicScanCancelled) {
          console.log(`[PlexProvider ${this.sourceId}] Music scan cancelled at artist ${processed}/${totalArtists}`)
          result.cancelled = true
          result.durationMs = Date.now() - startTime
          return result
        }

        try {
          // Get artist metadata with external IDs
          const artistMetadata = await this.getArtistMetadata(plexArtist.ratingKey)
          const artistData = artistMetadata ? this.convertToMusicArtist(artistMetadata, libraryId) : this.convertToMusicArtist(plexArtist, libraryId)

          // Upsert artist
          const artistId = await db.upsertMusicArtist(artistData)
          scannedArtistIds.add(plexArtist.ratingKey)

          // Get all albums for this artist
          const albums = await this.getMusicAlbums(libraryId, plexArtist.ratingKey)

          let artistTrackCount = 0
          let artistAlbumCount = 0

          for (const plexAlbum of albums) {
            const { trackCount } = await processAlbum(plexAlbum, artistId)
            artistTrackCount += trackCount
            artistAlbumCount++
          }

          // Update artist counts
          await db.updateMusicArtistCounts(artistId, artistAlbumCount, artistTrackCount)

          processed++
          if (onProgress) {
            onProgress({
              current: processed,
              total: totalArtists,
              phase: 'processing',
              currentItem: plexArtist.title,
              percentage: (processed / totalArtists) * 50, // First 50% for artists
            })
          }
        } catch (error: unknown) {
          result.errors.push(`Failed to process artist ${plexArtist.title}: ${getErrorMessage(error)}`)
        }
      }

      // Phase 2: Get all albums directly to catch compilations and orphaned albums
      console.log(`[PlexProvider ${this.sourceId}] Scanning for compilations and orphaned albums...`)

      const allAlbums = await this.getMusicAlbums(libraryId)
      const unprocessedAlbums = allAlbums.filter(a => !scannedAlbumIds.has(a.ratingKey))

      console.log(`[PlexProvider ${this.sourceId}] Found ${unprocessedAlbums.length} additional albums (compilations/orphaned)`)

      let compilationProcessed = 0
      const totalCompilations = unprocessedAlbums.length

      for (const plexAlbum of unprocessedAlbums) {
        // Check for cancellation
        if (this.musicScanCancelled) {
          console.log(`[PlexProvider ${this.sourceId}] Music scan cancelled at compilation ${compilationProcessed}/${totalCompilations}`)
          result.cancelled = true
          result.durationMs = Date.now() - startTime
          return result
        }

        try {
          // Determine artist for the album
          // For compilations, use the album's parentTitle or "Various Artists"
          const artistName = plexAlbum.parentTitle || 'Various Artists'

          // Check if we have this artist already, otherwise create
          let artistId: number | undefined

          // Try to find existing artist
          const existingArtists = db.getMusicArtists({ sourceId: this.sourceId }) as Array<{ id?: number; name: string }>
          const existingArtist = existingArtists.find((a: typeof existingArtists[0]) =>
            a.name.toLowerCase() === artistName.toLowerCase()
          )

          if (existingArtist) {
            artistId = existingArtist.id
          } else {
            // Create a new artist entry for compilations/Various Artists
            const newArtistData: MusicArtist = {
              source_id: this.sourceId,
              source_type: 'plex',
              library_id: libraryId,
              provider_id: `compilation_${artistName.replace(/\s+/g, '_').toLowerCase()}`,
              name: artistName,
              sort_name: artistName,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            }
            artistId = await db.upsertMusicArtist(newArtistData)
          }

          await processAlbum(plexAlbum, artistId, artistName)

          // Update artist counts
          if (artistId) {
            const artistAlbums = db.getMusicAlbums({ artistId })
            const artistTracks = db.getMusicTracks({ artistId })
            await db.updateMusicArtistCounts(artistId, artistAlbums.length, artistTracks.length)
          }

          compilationProcessed++
          if (onProgress) {
            onProgress({
              current: compilationProcessed,
              total: totalCompilations,
              phase: 'processing',
              currentItem: plexAlbum.title,
              percentage: 50 + (compilationProcessed / Math.max(totalCompilations, 1)) * 50, // Last 50%
            })
          }
        } catch (error: unknown) {
          result.errors.push(`Failed to process album ${plexAlbum.title}: ${getErrorMessage(error)}`)
        }
      }

      // Update scan time
      await db.updateSourceScanTime(this.sourceId)

      result.success = true
      result.durationMs = Date.now() - startTime

      // Reconcile music: remove tracks not in scanned set
      const existingTracks = db.getMusicTracks({ sourceId: this.sourceId }) as MusicTrack[]
      const existingTrackCount = existingTracks.length

      // Safety guard: refuse bulk deletion when scan appears incomplete (API failures, timeouts)
      if (scannedTrackIds.size === 0 && existingTrackCount > 0) {
        console.warn(`[PlexProvider ${this.sourceId}] Scan found 0 tracks but DB has ${existingTrackCount} — skipping reconciliation (possible API failure)`)
      } else if (existingTrackCount > 0 && scannedTrackIds.size < existingTrackCount * 0.5) {
        console.warn(`[PlexProvider ${this.sourceId}] Scan found only ${scannedTrackIds.size}/${existingTrackCount} tracks — skipping reconciliation (possible partial scan failure)`)
      } else {
        let musicRemoved = 0
        for (const track of existingTracks) {
          if (track.provider_id && !scannedTrackIds.has(track.provider_id) && track.id) {
            try {
              db.deleteMusicTrack(track.id)
              musicRemoved++
            } catch { /* best effort */ }
          }
        }
        if (musicRemoved > 0) {
          result.itemsRemoved = musicRemoved
          console.log(`[PlexProvider ${this.sourceId}] Removed ${musicRemoved} stale music tracks`)
        }
      }

      // Clean up orphaned albums/artists
      // Orphaned albums/artists cleaned up by deleteMusicTrack() and cleanupOrphanedMediaData()

      console.log(`[PlexProvider ${this.sourceId}] Music scan complete: ${result.itemsScanned} tracks (including ${totalCompilations} compilation albums)`)

      // Post-scan: fetch mood tags from Plex (the children endpoint doesn't include them)
      try {
        await this.fetchAndUpdateTags(libraryId, db, 'mood')
        await this.fetchAndUpdateTags(libraryId, db, 'genre')
      } catch (tagError) {
        console.warn(`[PlexProvider ${this.sourceId}] Tag fetch failed:`, getErrorMessage(tagError))
      }

      return result
    } catch (error: unknown) {
      result.errors.push(getErrorMessage(error))
      result.durationMs = Date.now() - startTime
      return result
    }
  }

  // ============================================================================
  // CANCELLATION
  // ============================================================================

  /**
   * Cancel the current library scan
   */
  cancelScan(): void {
    this.scanCancelled = true
    console.log('[PlexProvider] Library scan cancellation requested')
  }

  /**
   * Cancel the current music library scan
   */
  cancelMusicScan(): void {
    this.musicScanCancelled = true
    console.log('[PlexProvider] Music library scan cancellation requested')
  }

  /**
   * Check if scan is cancelled
   */
  isScanCancelled(): boolean {
    return this.scanCancelled
  }

  /**
   * Check if music scan is cancelled
   */
  isMusicScanCancelled(): boolean {
    return this.musicScanCancelled
  }

  // ============================================================================
  // GETTERS
  // ============================================================================

  getAuthToken(): string | null {
    return this.authToken
  }

  getSelectedServer(): PlexServer | null {
    return this.selectedServer
  }

  hasSelectedServer(): boolean {
    return this.selectedServer !== null
  }

  setAuthToken(token: string): void {
    this.authToken = token
  }

  setSelectedServer(server: PlexServer): void {
    this.selectedServer = server
  }
}
