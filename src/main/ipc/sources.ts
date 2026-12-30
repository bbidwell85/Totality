/**
 * IPC Handlers for Source Management
 *
 * Handles all source-related IPC calls from the renderer process.
 */

import { ipcMain, shell } from 'electron'
import path from 'path'
import { getSourceManager } from '../services/SourceManager'
import { getWishlistCompletionService } from '../services/WishlistCompletionService'
import { getDatabase } from '../database/getDatabase'
import { getPlexService } from '../services/PlexService'
import { getMediaFileAnalyzer } from '../services/MediaFileAnalyzer'
import { safeSend, getWindowFromEvent } from './utils/safeSend'
import { getErrorMessage } from './utils'
import { createProgressUpdater } from './utils/progressUpdater'
import {
  validateInput,
  AddSourceSchema,
  UpdateSourceSchema,
  SafeUrlSchema,
  SourceIdSchema,
  PositiveIntSchema,
  NonEmptyStringSchema,
  BooleanSchema,
  FilePathSchema,
  OptionalProviderTypeSchema,
} from '../validation/schemas'

/**
 * Register all source-related IPC handlers
 */
export function registerSourceHandlers(): void {
  const manager = getSourceManager()

  // ============================================================================
  // GENERAL
  // ============================================================================

  /**
   * Open a URL in the default browser
   * SECURITY: Only allows https:// and http:// URLs
   */
  ipcMain.handle('app:openExternal', async (_event, url: unknown) => {
    const validUrl = validateInput(SafeUrlSchema, url, 'app:openExternal')
    console.log('[IPC app:openExternal]', validUrl)
    await shell.openExternal(validUrl)
  })

  ipcMain.handle('app:showInFolder', async (_event, filePath: unknown) => {
    const validPath = validateInput(FilePathSchema, filePath, 'app:showInFolder')
    shell.showItemInFolder(validPath)
  })

  // ============================================================================
  // SOURCE CRUD
  // ============================================================================

  /**
   * Add a new media source
   */
  ipcMain.handle('sources:add', async (_event, config: unknown) => {
    try {
      const validatedConfig = validateInput(AddSourceSchema, config, 'sources:add')
      console.log('[IPC sources:add] Adding source:', validatedConfig.displayName, `(${validatedConfig.sourceType})`)
      return await manager.addSource(validatedConfig)
    } catch (error: unknown) {
      console.error('Error adding source:', error)
      throw error
    }
  })

  /**
   * Update an existing media source
   */
  ipcMain.handle('sources:update', async (_event, sourceId: unknown, updates: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:update')
      const validatedUpdates = validateInput(UpdateSourceSchema, updates, 'sources:update')
      console.log('[IPC sources:update] Updating source:', validSourceId)
      await manager.updateSource(validSourceId, validatedUpdates)
    } catch (error: unknown) {
      console.error('Error updating source:', error)
      throw error
    }
  })

  /**
   * Remove a media source
   */
  ipcMain.handle('sources:remove', async (_event, sourceId: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:remove')
      console.log('[IPC sources:remove] Removing source:', validSourceId)
      await manager.removeSource(validSourceId)
    } catch (error: unknown) {
      console.error('Error removing source:', error)
      throw error
    }
  })

  /**
   * Get all sources (optionally filtered by type)
   */
  ipcMain.handle('sources:list', async (_event, type?: unknown) => {
    try {
      const validType = type !== undefined ? validateInput(OptionalProviderTypeSchema, type, 'sources:list') : undefined
      return await manager.getSources(validType)
    } catch (error: unknown) {
      console.error('Error listing sources:', error)
      throw error
    }
  })

  /**
   * Get a single source by ID
   */
  ipcMain.handle('sources:get', async (_event, sourceId: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:get')
      return await manager.getSource(validSourceId)
    } catch (error: unknown) {
      console.error('Error getting source:', error)
      throw error
    }
  })

  /**
   * Get enabled sources only
   */
  ipcMain.handle('sources:getEnabled', async () => {
    try {
      return await manager.getEnabledSources()
    } catch (error: unknown) {
      console.error('Error getting enabled sources:', error)
      throw error
    }
  })

  /**
   * Toggle source enabled status
   */
  ipcMain.handle('sources:toggle', async (_event, sourceId: unknown, enabled: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:toggle')
      const validEnabled = validateInput(BooleanSchema, enabled, 'sources:toggle')
      await manager.toggleSource(validSourceId, validEnabled)
    } catch (error: unknown) {
      console.error('Error toggling source:', error)
      throw error
    }
  })

  // ============================================================================
  // CONNECTION TESTING
  // ============================================================================

  /**
   * Test connection for a source
   */
  ipcMain.handle('sources:testConnection', async (_event, sourceId: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:testConnection')
      return await manager.testConnection(validSourceId)
    } catch (error: unknown) {
      console.error('Error testing connection:', error)
      throw error
    }
  })

  // ============================================================================
  // PLEX-SPECIFIC AUTH
  // ============================================================================

  /**
   * Start Plex OAuth flow
   */
  ipcMain.handle('plex:startAuth', async () => {
    try {
      return await manager.plexStartAuth()
    } catch (error: unknown) {
      console.error('Error starting Plex auth:', error)
      throw error
    }
  })

  /**
   * Check Plex auth PIN (poll for completion)
   */
  ipcMain.handle('plex:checkAuth', async (_event, pinId: unknown) => {
    try {
      const validPinId = validateInput(PositiveIntSchema, pinId, 'plex:checkAuth')
      return await manager.plexCompleteAuth(validPinId)
    } catch (error: unknown) {
      console.error('Error checking Plex auth:', error)
      throw error
    }
  })

  /**
   * Authenticate with token and discover servers
   */
  ipcMain.handle('plex:authenticateAndDiscover', async (_event, token: unknown, displayName: unknown) => {
    try {
      const validToken = validateInput(NonEmptyStringSchema, token, 'plex:authenticateAndDiscover')
      const validName = validateInput(NonEmptyStringSchema, displayName, 'plex:authenticateAndDiscover')
      return await manager.plexAuthenticateAndDiscover(validToken, validName)
    } catch (error: unknown) {
      console.error('Error authenticating Plex:', error)
      throw error
    }
  })

  /**
   * Select a Plex server for a source
   * Supports both:
   *   - Legacy: (serverId) - uses first Plex source or PlexService
   *   - New: (sourceId, serverId) - uses specified source
   */
  ipcMain.handle('plex:selectServer', async (_event, sourceIdOrServerId: unknown, serverId?: unknown) => {
    const validSourceIdOrServerId = validateInput(NonEmptyStringSchema, sourceIdOrServerId, 'plex:selectServer')
    // New API: both sourceId and serverId provided
    if (serverId) {
      const validServerId = validateInput(NonEmptyStringSchema, serverId, 'plex:selectServer')
      return await manager.plexSelectServer(validSourceIdOrServerId, validServerId)
    }

    // Legacy API: only serverId provided
    const resolvedServerId = validSourceIdOrServerId

    // Try to find first Plex source
    const plexSources = await manager.getSources('plex')
    if (plexSources.length > 0) {
      const resolvedSourceId = plexSources[0].source_id
      console.log(`[plex:selectServer] Using first Plex source: ${resolvedSourceId}`)
      return await manager.plexSelectServer(resolvedSourceId, resolvedServerId)
    }

    // Fallback to legacy PlexService for old auth flow
    console.log('[plex:selectServer] No sources found, using legacy PlexService')
    const plex = getPlexService()
    const success = await plex.selectServer(resolvedServerId)
    return { success }
  })

  /**
   * Get Plex servers for a source
   * If no sourceId is provided, falls back to:
   *   1. The first Plex source in SourceManager
   *   2. The legacy PlexService (for backward compatibility)
   */
  ipcMain.handle('plex:getServers', async (_event, sourceId?: unknown) => {
    try {
      // If sourceId provided, use SourceManager
      if (sourceId) {
        const validSourceId = validateInput(SourceIdSchema, sourceId, 'plex:getServers')
        return await manager.plexGetServers(validSourceId)
      }

      // Try to find first Plex source
      const plexSources = await manager.getSources('plex')
      if (plexSources.length > 0) {
        const resolvedSourceId = plexSources[0].source_id
        console.log(`[plex:getServers] Using first Plex source: ${resolvedSourceId}`)
        return await manager.plexGetServers(resolvedSourceId)
      }

      // Fallback to legacy PlexService for old auth flow
      console.log('[plex:getServers] No sources found, using legacy PlexService')
      const plex = getPlexService()
      return await plex.getServers()
    } catch (error: unknown) {
      console.error('Error getting Plex servers:', error)
      throw error
    }
  })

  // ============================================================================
  // LIBRARY OPERATIONS
  // ============================================================================

  /**
   * Get libraries for a source
   */
  ipcMain.handle('sources:getLibraries', async (_event, sourceId: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:getLibraries')
      return await manager.getLibraries(validSourceId)
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      console.warn(`[IPC] sources:getLibraries failed for ${sourceId}: ${msg}`)
      return []
    }
  })

  /**
   * Get libraries for a source with enabled status from database
   */
  ipcMain.handle('sources:getLibrariesWithStatus', async (_event, sourceId: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:getLibrariesWithStatus')
      const db = getDatabase()
      const manager = getSourceManager()

      // Get libraries from the provider
      const libraries = await manager.getLibraries(validSourceId)

      // Get stored library settings from database
      const storedLibraries = db.getSourceLibraries(validSourceId) as Array<{
        libraryId: string; libraryName: string; libraryType: string
        isEnabled: boolean; lastScanAt: string | null; itemsScanned: number; upgradeMinTier: string | null
      }>
      const storedMap = new Map(storedLibraries.map(l => [l.libraryId, l]))

      // Merge: libraries from provider + enabled status + upgrade targets from DB
      return libraries.map(lib => {
        const stored = storedMap.get(lib.id)
        return {
          ...lib,
          isEnabled: stored ? stored.isEnabled : true, // Default to enabled
          lastScanAt: stored?.lastScanAt || null,
          itemsScanned: stored?.itemsScanned || 0,
          upgradeMinTier: stored?.upgradeMinTier ?? null,
        }
      })
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error)
      console.warn(`[IPC] sources:getLibrariesWithStatus failed for ${sourceId}: ${msg}`)
      return []
    }
  })

  /**
   * Toggle a library's enabled status
   */
  ipcMain.handle('sources:toggleLibrary', async (event, sourceId: unknown, libraryId: unknown, enabled: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:toggleLibrary')
      const validLibraryId = validateInput(SourceIdSchema, libraryId, 'sources:toggleLibrary')
      const validEnabled = validateInput(BooleanSchema, enabled, 'sources:toggleLibrary')
      console.log('[IPC sources:toggleLibrary]', validSourceId, validLibraryId, validEnabled ? 'enabled' : 'disabled')
      const db = getDatabase()
      await db.toggleLibrary(validSourceId, validLibraryId, validEnabled)

      // Notify renderer that library settings changed
      const win = getWindowFromEvent(event)
      safeSend(win, 'library:updated', { type: 'libraryToggle', sourceId: validSourceId, libraryId: validLibraryId, enabled: validEnabled })

      return { success: true }
    } catch (error: unknown) {
      console.error('Error toggling library:', error)
      throw error
    }
  })

  /**
   * Set or clear per-library upgrade minimum tier
   */
  ipcMain.handle('sources:setLibraryUpgradeTier', async (_event, sourceId: unknown, libraryId: unknown, minTier: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:setLibraryUpgradeTier')
      const validLibraryId = validateInput(SourceIdSchema, libraryId, 'sources:setLibraryUpgradeTier')
      const validMinTier = (minTier === null || minTier === '' || minTier === undefined)
        ? null
        : String(minTier)
      if (validMinTier !== null && !['SD', '720p', '1080p', '4K'].includes(validMinTier)) {
        throw new Error(`Invalid upgrade_min_tier: ${validMinTier}`)
      }
      getDatabase().setLibraryUpgradeTier(validSourceId, validLibraryId, validMinTier)
      return { success: true }
    } catch (error: unknown) {
      console.error('Error setting library upgrade tier:', error)
      throw error
    }
  })

  /**
   * Set multiple libraries' enabled status at once (used during source setup)
   */
  ipcMain.handle('sources:setLibrariesEnabled', async (_event, sourceId: unknown, libraries: Array<{
    id: string
    name: string
    type: string
    enabled: boolean
  }>) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:setLibrariesEnabled')
      const db = getDatabase()
      await db.setLibrariesEnabled(validSourceId, libraries)
      return { success: true }
    } catch (error: unknown) {
      console.error('Error setting libraries enabled:', error)
      throw error
    }
  })

  /**
   * Get only enabled library IDs for a source
   */
  ipcMain.handle('sources:getEnabledLibraryIds', async (_event, sourceId: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:getEnabledLibraryIds')
      const db = getDatabase()
      return db.getEnabledLibraryIds(validSourceId)
    } catch (error: unknown) {
      console.error('Error getting enabled library IDs:', error)
      throw error
    }
  })

  /**
   * Stop current scan
   */
  ipcMain.handle('sources:stopScan', async () => {
    try {
      console.log('[IPC] Stopping scan...')
      manager.stopScan()
      return { success: true }
    } catch (error: unknown) {
      console.error('Error stopping scan:', error)
      return { success: false, error: getErrorMessage(error) }
    }
  })

  /**
   * Scan a library
   */
  ipcMain.handle('sources:scanLibrary', async (event, sourceId: unknown, libraryId: unknown) => {
    const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:scanLibrary')
    const validLibraryId = validateInput(SourceIdSchema, libraryId, 'sources:scanLibrary')
    const win = getWindowFromEvent(event)
    console.log(`[IPC sources:scanLibrary] Starting scan for ${validSourceId}/${validLibraryId}, win exists: ${!!win}`)
    const { onProgress, flush } = createProgressUpdater(win, 'sources:scanProgress', 'media')
    let progressCount = 0

    try {
      const result = await manager.scanLibrary(validSourceId, validLibraryId, (progress) => {
        progressCount++
        if (progressCount <= 3 || progressCount % 50 === 0) {
          console.log(`[IPC sources:scanLibrary] Progress #${progressCount}: ${progress.percentage?.toFixed(1)}% - ${progress.currentItem}`)
        }
        onProgress(progress, { sourceId: validSourceId, libraryId: validLibraryId })
      })

      console.log(`[IPC sources:scanLibrary] Scan complete, sent ${progressCount} progress events`)
      getWishlistCompletionService().checkAndComplete().catch(err => console.error('[sources:scanLibrary] Wishlist check failed:', err))
      return result
    } catch (error: unknown) {
      console.error('Error scanning library:', error)
      throw error
    } finally {
      flush()
    }
  })

  /**
   * Scan all enabled sources
   */
  ipcMain.handle('sources:scanAll', async (event) => {
    const win = getWindowFromEvent(event)
    const { onProgress, flush } = createProgressUpdater(win, 'sources:scanProgress', 'media')

    try {
      const results = await manager.scanAllSources((sourceId, sourceName, progress) => {
        onProgress(progress, { sourceId, sourceName })
      })

      // Convert Map to array for IPC
      return Array.from(results.entries()).map(([key, value]) => ({
        key,
        ...value,
      }))
    } catch (error: unknown) {
      console.error('Error scanning all sources:', error)
      throw error
    } finally {
      flush()
    }
  })

  // ============================================================================
  // INCREMENTAL SCANNING
  // ============================================================================

  /**
   * Scan a single media item by file path
   * If libraryId is not provided, attempts to auto-detect from file path
   */
  ipcMain.handle('sources:scanItem', async (event, sourceId: unknown, libraryId: unknown, filePath: unknown) => {
    const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:scanItem')
    const validLibraryId = libraryId != null ? validateInput(SourceIdSchema, libraryId, 'sources:scanItem') : null
    const validFilePath = validateInput(FilePathSchema, filePath, 'sources:scanItem')
    const win = getWindowFromEvent(event)
    console.log(`[IPC sources:scanItem] Starting single item scan for ${path.basename(validFilePath)}`)

    // If libraryId not provided, use default
    let resolvedLibraryId = validLibraryId
    if (!resolvedLibraryId) {
      resolvedLibraryId = 'movie'
      console.log(`[IPC sources:scanItem] No libraryId provided, using default: ${resolvedLibraryId}`)
    }

    const { onProgress, flush } = createProgressUpdater(win, 'sources:scanProgress', 'media')

    try {
      const result = await manager.scanTargetedFiles(validSourceId, resolvedLibraryId, [validFilePath], (progress) => {
        onProgress(progress, { sourceId: validSourceId, libraryId: resolvedLibraryId })
      })

      console.log(`[IPC sources:scanItem] Scan complete: ${result.itemsScanned} items`)
      getWishlistCompletionService().checkAndComplete().catch(err => console.error('[sources:scanItem] Wishlist check failed:', err))
      return result
    } catch (error: unknown) {
      console.error('Error scanning single item:', error)
      throw error
    } finally {
      flush()
    }
  })

  /**
   * Incremental scan of a single library (only new/changed items since last scan)
   */
  ipcMain.handle('sources:scanLibraryIncremental', async (event, sourceId: unknown, libraryId: unknown) => {
    const validSourceId = validateInput(SourceIdSchema, sourceId, 'sources:scanLibraryIncremental')
    const validLibraryId = validateInput(SourceIdSchema, libraryId, 'sources:scanLibraryIncremental')
    const win = getWindowFromEvent(event)
    console.log(`[IPC sources:scanLibraryIncremental] Starting incremental scan for ${validSourceId}/${validLibraryId}`)
    const { onProgress, flush } = createProgressUpdater(win, 'sources:scanProgress', 'media')

    try {
      const result = await manager.scanLibraryIncremental(validSourceId, validLibraryId, (progress) => {
        onProgress(progress, { sourceId: validSourceId, libraryId: validLibraryId })
      })

      console.log(`[IPC sources:scanLibraryIncremental] Scan complete: ${result.itemsScanned} items`)
      getWishlistCompletionService().checkAndComplete().catch(err => console.error('[sources:scanLibraryIncremental] Wishlist check failed:', err))
      return result
    } catch (error: unknown) {
      console.error('Error in incremental library scan:', error)
      throw error
    } finally {
      flush()
    }
  })

  /**
   * Incremental scan of all enabled sources (only new/changed items since last scan)
   */
  ipcMain.handle('sources:scanAllIncremental', async (event) => {
    const win = getWindowFromEvent(event)
    console.log('[IPC sources:scanAllIncremental] Starting incremental scan of all sources')
    const { onProgress, flush } = createProgressUpdater(win, 'sources:scanProgress', 'media')

    try {
      const results = await manager.scanAllIncremental((sourceId, sourceName, progress) => {
        onProgress(progress, { sourceId, sourceName })
      })

      console.log('[IPC sources:scanAllIncremental] Incremental scan complete')
      getWishlistCompletionService().checkAndComplete().catch(err => console.error('[sources:scanAllIncremental] Wishlist check failed:', err))

      // Convert Map to array for IPC
      return Array.from(results.entries()).map(([key, value]) => ({
        key,
        ...value,
      }))
    } catch (error: unknown) {
      console.error('Error in incremental scan all:', error)
      throw error
    } finally {
      flush()
    }
  })

  // ============================================================================
  // STATISTICS
  // ============================================================================

  /**
   * Get aggregated stats across all sources
   */
  ipcMain.handle('sources:getStats', async () => {
    try {
      return await manager.getAggregatedStats()
    } catch (error: unknown) {
      console.error('Error getting stats:', error)
      throw error
    }
  })

  /**
   * Get supported provider types
   */
  ipcMain.handle('sources:getSupportedProviders', async () => {
    try {
      return manager.getSupportedProviders()
    } catch (error: unknown) {
      console.error('Error getting supported providers:', error)
      throw error
    }
  })

  // ============================================================================
  // FFPROBE FILE ANALYSIS
  // ============================================================================

  /**
   * Check if FFprobe is available on the system
   */
  ipcMain.handle('ffprobe:isAvailable', async () => {
    try {
      const analyzer = getMediaFileAnalyzer()
      return await analyzer.isAvailable()
    } catch (error: unknown) {
      console.error('Error checking FFprobe availability:', error)
      return false
    }
  })

  /**
   * Get FFprobe version
   */
  ipcMain.handle('ffprobe:getVersion', async () => {
    try {
      const analyzer = getMediaFileAnalyzer()
      return await analyzer.getVersion()
    } catch (error: unknown) {
      console.error('Error getting FFprobe version:', error)
      return null
    }
  })

  /**
   * Analyze a media file with FFprobe
   */
  ipcMain.handle('ffprobe:analyzeFile', async (_event, filePath: unknown) => {
    try {
      const validFilePath = validateInput(FilePathSchema, filePath, 'ffprobe:analyzeFile')
      const analyzer = getMediaFileAnalyzer()
      return await analyzer.analyzeFile(validFilePath)
    } catch (error: unknown) {
      console.error('Error analyzing file:', error)
      return {
        success: false,
        error: getErrorMessage(error) || 'Failed to analyze file',
        filePath,
        audioTracks: [],
        subtitleTracks: [],
      }
    }
  })

  /**
   * Check if FFprobe can be auto-installed on this platform
   */
  ipcMain.handle('ffprobe:canInstall', async () => {
    try {
      const analyzer = getMediaFileAnalyzer()
      return analyzer.canInstall()
    } catch (error: unknown) {
      console.error('Error checking FFprobe install capability:', error)
      return false
    }
  })

  /**
   * Install FFprobe automatically
   */
  ipcMain.handle('ffprobe:install', async (event) => {
    try {
      const analyzer = getMediaFileAnalyzer()
      const win = getWindowFromEvent(event)

      const result = await analyzer.installFFprobe((progress) => {
        // Send progress updates to renderer
        safeSend(win, 'ffprobe:installProgress', progress)
      })

      return result
    } catch (error: unknown) {
      console.error('Error installing FFprobe:', error)
      return {
        success: false,
        error: getErrorMessage(error) || 'Installation failed',
      }
    }
  })

  /**
   * Uninstall bundled FFprobe
   */
  ipcMain.handle('ffprobe:uninstall', async () => {
    try {
      const analyzer = getMediaFileAnalyzer()
      const success = await analyzer.uninstallFFprobe()
      return { success }
    } catch (error: unknown) {
      console.error('Error uninstalling FFprobe:', error)
      return { success: false, error: getErrorMessage(error) }
    }
  })

  /**
   * Check for FFprobe updates
   */
  ipcMain.handle('ffprobe:checkForUpdate', async () => {
    try {
      const analyzer = getMediaFileAnalyzer()
      return await analyzer.checkForUpdate()
    } catch (error: unknown) {
      console.error('Error checking for FFprobe update:', error)
      return {
        currentVersion: null,
        latestVersion: null,
        updateAvailable: false,
        error: getErrorMessage(error),
      }
    }
  })

  /**
   * Check if current FFprobe is the bundled version
   */
  ipcMain.handle('ffprobe:isBundled', async () => {
    try {
      const analyzer = getMediaFileAnalyzer()
      return await analyzer.isBundledVersion()
    } catch (error: unknown) {
      console.error('Error checking FFprobe bundle status:', error)
      return false
    }
  })

  /**
   * Check if FFmpeg is available (needed for embedded artwork extraction)
   */
  ipcMain.handle('ffmpeg:isAvailable', async () => {
    try {
      const analyzer = getMediaFileAnalyzer()
      await analyzer.isAvailable()
      return analyzer.isFFmpegAvailable()
    } catch {
      return false
    }
  })

  console.log('[IPC] Source handlers registered')
}
