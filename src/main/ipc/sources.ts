/**
 * IPC Handlers for Source Management
 *
 * Handles all source-related IPC calls from the renderer process.
 */

import { ipcMain, dialog, shell } from 'electron'
import fs from 'fs/promises'
import path from 'path'
import { getSourceManager } from '../services/SourceManager'
import { getWishlistCompletionService } from '../services/WishlistCompletionService'
import { getDatabase } from '../database/getDatabase'
import { getPlexService } from '../services/PlexService'
import { getKodiLocalDiscoveryService } from '../services/KodiLocalDiscoveryService'
import { getKodiMySQLConnectionService, type KodiMySQLConfig } from '../services/KodiMySQLConnectionService'
import { getMediaMonkeyDiscoveryService } from '../services/MediaMonkeyDiscoveryService'
import { getMediaFileAnalyzer } from '../services/MediaFileAnalyzer'
import type { ProviderType } from '../providers/base/MediaProvider'
import type { KodiLocalProvider } from '../providers/kodi/KodiLocalProvider'
import { KodiMySQLProvider } from '../providers/kodi/KodiMySQLProvider'
import { safeSend, getWindowFromEvent } from './utils/safeSend'
import { getErrorMessage } from './utils'
import { createProgressUpdater } from './utils/progressUpdater'
import {
  validateInput,
  AddSourceSchema,
  UpdateSourceSchema,
  KodiMySQLConfigSchema,
  KodiMySQLTestConfigSchema,
  SafeUrlSchema,
  SourceIdSchema,
  PositiveIntSchema,
  NonEmptyStringSchema,
  BooleanSchema,
  FilePathSchema,
  OptionalProviderTypeSchema,
  LocalFolderConfigSchema,
  LocalFolderWithLibrariesSchema,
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

    // If libraryId not provided, determine the appropriate default based on provider type
    let resolvedLibraryId = validLibraryId
    if (!resolvedLibraryId) {
      // Get the provider to determine its type
      const provider = manager.getProvider(validSourceId)
      if (provider?.providerType === 'kodi-local' || provider?.providerType === 'kodi-mysql') {
        // Kodi uses 'movies' and 'tvshows' as library IDs
        resolvedLibraryId = 'movies'
      } else {
        // LocalFolderProvider uses 'movie' and 'tvshows'
        resolvedLibraryId = 'movie'
      }
      console.log(`[IPC sources:scanItem] No libraryId provided, using default for ${provider?.providerType || 'unknown'}: ${resolvedLibraryId}`)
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
  // KODI LOCAL DETECTION
  // ============================================================================

  /**
   * Detect local Kodi installation
   * Returns installation info or null if not found
   */
  ipcMain.handle('kodi:detectLocal', async () => {
    try {
      const discovery = getKodiLocalDiscoveryService()
      return await discovery.detectLocalInstallation()
    } catch (error: unknown) {
      console.error('Error detecting local Kodi:', error)
      return null
    }
  })

  /**
   * Check if Kodi process is currently running
   */
  ipcMain.handle('kodi:isRunning', async () => {
    try {
      const discovery = getKodiLocalDiscoveryService()
      return await discovery.isKodiRunning()
    } catch (error: unknown) {
      console.error('Error checking if Kodi is running:', error)
      return false
    }
  })

  /**
   * Open file picker for Kodi database (portable/non-standard installations)
   */
  ipcMain.handle('kodi:selectDatabase', async () => {
    try {
      const result = await dialog.showOpenDialog({
        title: 'Select Kodi Video Database',
        filters: [{ name: 'SQLite Database', extensions: ['db'] }],
        properties: ['openFile'],
      })
      if (result.canceled || result.filePaths.length === 0) {
        return null
      }
      return result.filePaths[0]
    } catch (error: unknown) {
      console.error('Error opening file dialog:', error)
      return null
    }
  })

  /**
   * Detect local MediaMonkey installation
   * Returns detection result with found installations
   */
  ipcMain.handle('mediamonkey:detectLocal', async () => {
    try {
      const discovery = getMediaMonkeyDiscoveryService()
      return await discovery.detect()
    } catch (error: unknown) {
      console.error('Error detecting local MediaMonkey:', error)
      return null
    }
  })

  /**
   * Open file picker for MediaMonkey database
   */
  ipcMain.handle('mediamonkey:selectDatabase', async () => {
    try {
      const result = await dialog.showOpenDialog({
        title: 'Select MediaMonkey Database',
        filters: [{ name: 'SQLite Database', extensions: ['db', 'DB'] }],
        properties: ['openFile'],
      })
      if (result.canceled || result.filePaths.length === 0) {
        return null
      }
      return result.filePaths[0]
    } catch (error: unknown) {
      console.error('Error opening file dialog:', error)
      return null
    }
  })

  /**
   * Check if MediaMonkey process is currently running
   */
  ipcMain.handle('mediamonkey:isRunning', async () => {
    try {
      const discovery = getMediaMonkeyDiscoveryService()
      return await discovery.isMediaMonkeyRunning()
    } catch (error: unknown) {
      console.error('Error checking if MediaMonkey is running:', error)
      return false
    }
  })

  /**
   * Import collections from Kodi local database
   */
  ipcMain.handle('kodi:importCollections', async (event, sourceId: unknown) => {
    const validSourceId = validateInput(SourceIdSchema, sourceId, 'kodi:importCollections')
    const provider = manager.getProvider(validSourceId)
    if (!provider) {
      throw new Error(`Source not found: ${sourceId}`)
    }

    // Check if it's a Kodi local provider
    if (provider.providerType !== 'kodi-local') {
      throw new Error('Collection import is only supported for Kodi local sources')
    }

    const win = getWindowFromEvent(event)
    const { onProgress, flush } = createProgressUpdater(win, 'kodi:collectionProgress', 'media')

    try {
      // Import collections
      const kodiProvider = provider as KodiLocalProvider
      const result = await kodiProvider.importCollections((progress: { current: number; total: number; currentItem: string }) => {
        onProgress(progress)
      })

      return result
    } catch (error: unknown) {
      console.error('Error importing Kodi collections:', error)
      throw error
    } finally {
      flush()
    }
  })

  /**
   * Get collections from Kodi local database (without importing)
   */
  ipcMain.handle('kodi:getCollections', async (_event, sourceId: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'kodi:getCollections')
      const provider = manager.getProvider(validSourceId)
      if (!provider) {
        throw new Error(`Source not found: ${sourceId}`)
      }

      if (provider.providerType !== 'kodi-local') {
        throw new Error('This operation is only supported for Kodi local sources')
      }

      const kodiProvider = provider as KodiLocalProvider
      return await kodiProvider.getCollections()
    } catch (error: unknown) {
      console.error('Error getting Kodi collections:', error)
      throw error
    }
  })

  // ============================================================================
  // KODI MYSQL/MARIADB CONNECTION
  // ============================================================================

  /**
   * Test MySQL/MariaDB connection and detect Kodi databases
   */
  ipcMain.handle('kodi:testMySQLConnection', async (_event, config: unknown) => {
    try {
      const validConfig = validateInput(KodiMySQLTestConfigSchema, config, 'kodi:testMySQLConnection')
      const connectionService = getKodiMySQLConnectionService()
      const mysqlConfig: KodiMySQLConfig = {
        host: validConfig.host,
        port: validConfig.port || 3306,
        username: validConfig.username,
        password: validConfig.password,
        databasePrefix: validConfig.databasePrefix || 'kodi_',
        ssl: validConfig.ssl,
        connectionTimeout: validConfig.connectionTimeout || 10000,
      }
      return await connectionService.testConnection(mysqlConfig)
    } catch (error: unknown) {
      console.error('Error testing MySQL connection:', error)
      return {
        success: false,
        error: getErrorMessage(error) || 'Connection test failed',
      }
    }
  })

  /**
   * Detect Kodi databases on MySQL server
   */
  ipcMain.handle('kodi:detectMySQLDatabases', async (_event, config: unknown) => {
    try {
      const validConfig = validateInput(KodiMySQLTestConfigSchema, config, 'kodi:detectMySQLDatabases')
      const connectionService = getKodiMySQLConnectionService()
      const mysqlConfig: KodiMySQLConfig = {
        host: validConfig.host,
        port: validConfig.port || 3306,
        username: validConfig.username,
        password: validConfig.password,
        databasePrefix: validConfig.databasePrefix || 'kodi_',
      }
      return await connectionService.detectDatabases(mysqlConfig)
    } catch (error: unknown) {
      console.error('Error detecting MySQL databases:', error)
      return {
        videoDatabase: null,
        videoVersion: null,
        musicDatabase: null,
        musicVersion: null,
      }
    }
  })

  /**
   * Add a Kodi MySQL source with authentication
   */
  ipcMain.handle('kodi:authenticateMySQL', async (_event, config: unknown) => {
    try {
      const validatedConfig = validateInput(KodiMySQLConfigSchema, config, 'kodi:authenticateMySQL')

      const provider = new KodiMySQLProvider({
        sourceType: 'kodi-mysql' as ProviderType,
        displayName: validatedConfig.displayName,
        connectionConfig: {},
      })

      const authResult = await provider.authenticate({
        host: validatedConfig.host,
        port: validatedConfig.port || 3306,
        username: validatedConfig.username,
        password: validatedConfig.password,
        videoDatabaseName: validatedConfig.videoDatabaseName,
        musicDatabaseName: validatedConfig.musicDatabaseName,
        databasePrefix: validatedConfig.databasePrefix || 'kodi_',
        ssl: validatedConfig.ssl,
      })

      if (!authResult.success) {
        return {
          success: false,
          error: authResult.error,
        }
      }

      // Add the source to the database
      const manager = getSourceManager()
      const source = await manager.addSource({
        sourceType: 'kodi-mysql' as ProviderType,
        displayName: validatedConfig.displayName,
        connectionConfig: provider.getConnectionConfig(),
        isEnabled: true,
      })

      return {
        success: true,
        source,
        serverName: authResult.serverName,
        serverVersion: authResult.serverVersion,
      }
    } catch (error: unknown) {
      console.error('Error authenticating Kodi MySQL:', error)
      return {
        success: false,
        error: getErrorMessage(error) || 'Authentication failed',
      }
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
   * Enable/disable FFprobe analysis for a Kodi source
   */
  ipcMain.handle('ffprobe:setEnabled', async (_event, sourceId: unknown, enabled: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'ffprobe:setEnabled')
      const validEnabled = validateInput(BooleanSchema, enabled, 'ffprobe:setEnabled')
      const provider = manager.getProvider(validSourceId)
      if (!provider) {
        throw new Error(`Source not found: ${sourceId}`)
      }

      if (provider.providerType !== 'kodi-local') {
        throw new Error('FFprobe analysis is only supported for Kodi local sources')
      }

      const kodiProvider = provider as KodiLocalProvider
      kodiProvider.setFFprobeAnalysis(validEnabled)
      return { success: true, enabled: validEnabled }
    } catch (error: unknown) {
      console.error('Error setting FFprobe analysis:', error)
      throw error
    }
  })

  /**
   * Check if FFprobe analysis is enabled for a source
   */
  ipcMain.handle('ffprobe:isEnabled', async (_event, sourceId: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'ffprobe:isEnabled')
      const provider = manager.getProvider(validSourceId)
      if (!provider) {
        return false
      }

      if (provider.providerType !== 'kodi-local') {
        return false
      }

      const kodiProvider = provider as KodiLocalProvider
      return kodiProvider.isFFprobeAnalysisEnabled()
    } catch (error: unknown) {
      console.error('Error checking FFprobe status:', error)
      return false
    }
  })

  /**
   * Check if FFprobe is available for a specific Kodi source
   * (combines system check with provider support)
   */
  ipcMain.handle('ffprobe:isAvailableForSource', async (_event, sourceId: unknown) => {
    try {
      const validSourceId = validateInput(SourceIdSchema, sourceId, 'ffprobe:isAvailableForSource')
      const provider = manager.getProvider(validSourceId)
      if (!provider || provider.providerType !== 'kodi-local') {
        return { available: false, reason: 'Source is not a Kodi local source' }
      }

      const kodiProvider = provider as KodiLocalProvider
      const isAvailable = await kodiProvider.isFFprobeAvailable()
      const version = isAvailable ? await kodiProvider.getFFprobeVersion() : null

      return {
        available: isAvailable,
        version,
        reason: isAvailable ? null : 'FFprobe not found on system. Install FFmpeg to enable file analysis.',
      }
    } catch (error: unknown) {
      console.error('Error checking FFprobe for source:', error)
      return { available: false, reason: getErrorMessage(error) }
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

  // ============================================================================
  // LOCAL FOLDER SOURCE
  // ============================================================================

  /**
   * Open folder picker dialog for selecting a local media folder
   */
  ipcMain.handle('local:selectFolder', async (event) => {
    try {
      const win = getWindowFromEvent(event)
      if (!win) {
        return { cancelled: true }
      }

      const result = await dialog.showOpenDialog(win, {
        title: 'Select Media Folder',
        properties: ['openDirectory'],
        buttonLabel: 'Select Folder',
      })

      if (result.canceled || result.filePaths.length === 0) {
        return { cancelled: true }
      }

      return {
        cancelled: false,
        folderPath: result.filePaths[0],
      }
    } catch (error: unknown) {
      console.error('Error opening folder dialog:', error)
      return { cancelled: true, error: getErrorMessage(error) }
    }
  })

  /**
   * Detect subfolders in a local folder and guess their media type
   */
  ipcMain.handle('local:detectSubfolders', async (_event, folderPath: unknown) => {
    try {
      const validFolderPath = validateInput(FilePathSchema, folderPath, 'local:detectSubfolders')
      const entries = await fs.readdir(validFolderPath, { withFileTypes: true })
      const subfolders: Array<{
        name: string
        path: string
        suggestedType: 'movies' | 'tvshows' | 'music' | 'unknown'
      }> = []

      // Known folder name patterns
      const moviePatterns = ['movies', 'films', 'movie', 'film']
      const tvPatterns = ['tv shows', 'tv', 'shows', 'series', 'television', 'tvshows']
      const musicPatterns = ['music', 'audio', 'songs', 'albums', 'artists']

      // System folders to skip
      const skipFolders = ['@eadir', '.ds_store', 'thumbs', 'metadata', '$recycle.bin', 'system volume information']

      for (const entry of entries) {
        if (!entry.isDirectory()) continue

        const folderName = entry.name.toLowerCase()

        // Skip system/hidden folders
        if (skipFolders.includes(folderName) || folderName.startsWith('.')) continue

        // Detect media type from folder name
        let suggestedType: 'movies' | 'tvshows' | 'music' | 'unknown' = 'unknown'

        if (moviePatterns.includes(folderName)) {
          suggestedType = 'movies'
        } else if (tvPatterns.includes(folderName)) {
          suggestedType = 'tvshows'
        } else if (musicPatterns.includes(folderName)) {
          suggestedType = 'music'
        }

        subfolders.push({
          name: entry.name,
          path: path.join(validFolderPath, entry.name),
          suggestedType,
        })
      }

      // Sort: known types first, then alphabetically
      subfolders.sort((a, b) => {
        if (a.suggestedType !== 'unknown' && b.suggestedType === 'unknown') return -1
        if (a.suggestedType === 'unknown' && b.suggestedType !== 'unknown') return 1
        return a.name.localeCompare(b.name)
      })

      return { subfolders }
    } catch (error: unknown) {
      console.error('Error detecting subfolders:', error)
      return { subfolders: [], error: getErrorMessage(error) }
    }
  })

  /**
   * Add a local folder as a media source with specific library configurations
   */
  ipcMain.handle('local:addSourceWithLibraries', async (_event, config: unknown) => {
    const validated = validateInput(LocalFolderWithLibrariesSchema, config, 'local:addSourceWithLibraries')
    try {
      // Create the source with 'mixed' type - we'll handle library creation manually
      const source = await manager.addSource({
        sourceType: 'local',
        displayName: validated.displayName,
        connectionConfig: {
          folderPath: validated.folderPath,
          mediaType: 'mixed',
          name: validated.displayName,
          // Store the custom library config
          customLibraries: validated.libraries,
        },
        isEnabled: true,
      })

      return source
    } catch (error: unknown) {
      console.error('Error adding local folder source with libraries:', error)
      throw error
    }
  })

  /**
   * Add a local folder as a media source
   */
  ipcMain.handle('local:addSource', async (_event, config: unknown) => {
    const validated = validateInput(LocalFolderConfigSchema, config, 'local:addSource')
    try {
      return await manager.addSource({
        sourceType: 'local',
        displayName: validated.displayName,
        connectionConfig: {
          folderPath: validated.folderPath,
          mediaType: validated.mediaType,
          name: validated.displayName,
        },
        isEnabled: true,
      })
    } catch (error: unknown) {
      console.error('Error adding local folder source:', error)
      throw error
    }
  })

  console.log('[IPC] Source handlers registered')
}
