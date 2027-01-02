import { ipcMain, BrowserWindow } from 'electron'
import { getQualityAnalyzer } from '../services/QualityAnalyzer'
import { getDatabase } from '../database/getDatabase'
import { validateInput, PositiveIntSchema, OptionalSourceIdSchema } from '../validation/schemas'
import { z } from 'zod'
import { safeSend } from './utils/safeSend'
import { getWishlistCompletionService } from '../services/WishlistCompletionService'
import { UPGRADE_WINDOW_DAYS } from '../../shared/pipelineConstants'

/**
 * Register all quality analysis IPC handlers
 */
export function registerQualityHandlers() {
  const analyzer = getQualityAnalyzer()

  // ============================================================================
  // QUALITY ANALYSIS
  // ============================================================================

  ipcMain.handle('quality:analyzeAll', async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender)

      await analyzer.loadThresholdsFromDatabase()

      let lastUpdateTime = 0
      const UPDATE_INTERVAL = 2000 // Send library:updated every 2 seconds during analysis

      const count = await analyzer.analyzeAllMediaItems((current, total) => {
        // Send progress updates to renderer
        safeSend(win,'quality:analysisProgress', { current, total })

        // Send periodic library:updated events for live refresh
        const now = Date.now()
        if (now - lastUpdateTime >= UPDATE_INTERVAL) {
          safeSend(win,'library:updated', { type: 'media' })
          lastUpdateTime = now
        }
      })

      // Send final update when analysis completes
      safeSend(win,'library:updated', { type: 'media' })

      // Check wishlist for auto-completion
      getWishlistCompletionService().checkAndComplete().catch((err) => {
        console.error('[quality:analyzeAll] Wishlist check failed:', err)
      })

      return count
    } catch (error) {
      console.error('Error analyzing all media items:', error)
      throw error
    }
  })

  ipcMain.handle('quality:getDistribution', async (_event, sourceId?: unknown, mediaType?: unknown) => {
    try {
      const validSourceId = sourceId !== undefined ? validateInput(OptionalSourceIdSchema, sourceId, 'quality:getDistribution') : undefined
      const validMediaType = mediaType !== undefined ? validateInput(z.enum(['movie', 'episode']), mediaType, 'quality:getDistribution') : undefined
      return analyzer.getQualityDistribution(validSourceId, validMediaType)
    } catch (error) {
      console.error('Error getting quality distribution:', error)
      throw error
    }
  })

  ipcMain.handle('quality:getResolutionBreakdown', async (_event, sourceId?: unknown, mediaType?: unknown) => {
    try {
      const validSourceId = sourceId !== undefined ? validateInput(OptionalSourceIdSchema, sourceId, 'quality:getResolutionBreakdown') : undefined
      const validMediaType = mediaType !== undefined ? validateInput(z.enum(['movie', 'episode']), mediaType, 'quality:getResolutionBreakdown') : undefined
      return getDatabase().getResolutionBreakdown(validSourceId, validMediaType)
    } catch (error) {
      console.error('Error getting resolution breakdown:', error)
      throw error
    }
  })

  ipcMain.handle('quality:getRecommendedFormat', async (_event, mediaItemId: unknown) => {
    try {
      const validMediaItemId = validateInput(PositiveIntSchema, mediaItemId, 'quality:getRecommendedFormat')
      const db = getDatabase()
      const mediaItem = db.getMediaItemById(validMediaItemId)

      if (!mediaItem) {
        throw new Error('Media item not found')
      }

      const qualityScore = db.getQualityScoreByMediaId(validMediaItemId)
      const currentScore = qualityScore?.overall_score || 0

      return analyzer.getRecommendedFormat(mediaItem, currentScore)
    } catch (error) {
      console.error('Error getting recommended format:', error)
      throw error
    }
  })

  ipcMain.handle('quality:getSnapshots', async (_event, sourceId?: unknown, snapshotType?: unknown) => {
    const { z } = await import('zod')
    const validSourceId = sourceId !== undefined && sourceId !== null
      ? validateInput(OptionalSourceIdSchema, sourceId, 'quality:getSnapshots')
      : undefined
    const validType = validateInput(z.enum(['video', 'music']), snapshotType, 'quality:getSnapshots')
    return getDatabase().getQualitySnapshots(validSourceId, validType)
  })

  // Export sankey pipeline data to JSON for POC development
  ipcMain.handle('quality:exportSankeyData', async () => {
    const { app } = await import('electron')
    const fs = await import('fs/promises')
    const path = await import('path')
    const db = getDatabase()

    const upgrades = db.getMediaItems({ needsUpgrade: true }) as Array<{
      id: number; title: string; year: number | null; type: string
      poster_url: string | null; quality_tier: string; tier_quality: string
    }>
    const upgradeWishlist = db.getWishlistItems({ reason: 'upgrade', status: 'active' }) as Array<{
      id: number; title: string; poster_url: string | null
      current_quality_tier: string; media_item_id: number | null
    }>
    const upgraded = db.getRecentlyUpgraded(365) as Array<{
      id: number; title: string; year: number | null
      poster_url: string | null; quality_tier: string; previous_quality_tier: string
    }>

    // Missing content pipeline
    const missingWishlistActive = db.getWishlistItems({ reason: 'missing', status: 'active' }) as Array<{
      id: number; title: string; poster_url: string | null; media_type: string
      collection_name: string | null; series_title: string | null
    }>
    const missingWishlistCompleted = db.getWishlistItems({ reason: 'missing', status: 'completed' }) as Array<{
      id: number; title: string; poster_url: string | null; media_type: string
    }>

    // Individual missing item records with parent context
    const collections = db.getMovieCollections() as Array<{
      total_movies: number; owned_movies: number; collection_name: string; poster_url: string | null
      missing_movies: Array<{ tmdb_id: string; title: string; year?: number; poster_path?: string; release_date?: string }>
    }>
    const series = db.getSeriesCompleteness() as Array<{
      total_episodes: number; owned_episodes: number; series_title: string; poster_url: string | null
      missing_episodes: Array<{ season_number: number; episode_number: number; title?: string; air_date?: string }>
    }>

    // Flatten into individual records
    const missingCollectionItems = collections.flatMap(c =>
      (c.missing_movies || []).map(m => ({
        id: `col_${m.tmdb_id}`,
        tmdb_id: m.tmdb_id,
        title: m.title,
        year: m.year || null,
        poster_url: m.poster_path ? `https://image.tmdb.org/t/p/w92${m.poster_path}` : null,
        parent: c.collection_name,
        type: 'movie' as const,
        source: 'collection' as const,
      }))
    )
    const missingSeriesItems = series.flatMap(s =>
      (s.missing_episodes || []).map(e => ({
        id: `ser_${s.series_title}_S${e.season_number}E${e.episode_number}`,
        title: e.title || `S${e.season_number}E${e.episode_number}`,
        year: null,
        poster_url: s.poster_url,
        parent: s.series_title,
        season_number: e.season_number,
        episode_number: e.episode_number,
        type: 'episode' as const,
        source: 'series' as const,
      }))
    )

    const collectionGaps = missingCollectionItems.length
    const seriesGaps = missingSeriesItems.length

    // Quality transitions: group upgraded items by previous → current tier
    const transitions: Record<string, number> = {}
    for (const item of upgraded) {
      const key = `${item.previous_quality_tier || 'SD'}→${item.quality_tier || '1080p'}`
      transitions[key] = (transitions[key] || 0) + 1
    }

    // Normalize all IDs to numbers for consistency
    const normalizeId = (id: unknown): number | null => {
      if (typeof id === 'number') return id
      if (typeof id === 'string') { const n = parseInt(id, 10); return isNaN(n) ? null : n }
      return null
    }

    const data = {
      schemaVersion: 3,
      exportedAt: new Date().toISOString(),
      upgrades: upgrades.map(u => ({ ...u, id: normalizeId(u.id) })),
      upgradeWishlist: upgradeWishlist.map(w => ({ ...w, media_item_id: normalizeId(w.media_item_id) })),
      upgraded: upgraded.map(u => ({ ...u, id: normalizeId(u.id) })),
      transitions,
      missingWishlistActive: missingWishlistActive.map(w => ({ ...w, media_item_id: normalizeId((w as Record<string, unknown>).media_item_id) })),
      missingWishlistCompleted: missingWishlistCompleted.map(w => ({ ...w, media_item_id: normalizeId((w as Record<string, unknown>).media_item_id) })),
      missingCollectionItems,
      missingSeriesItems,
      collectionGaps,
      seriesGaps,
      collectionsAvailable: collections.length > 0,
      seriesAvailable: series.length > 0,
    }
    const outPath = path.join(app.getPath('userData'), 'sankey-data.json')
    await fs.writeFile(outPath, JSON.stringify(data, null, 2))
    console.log(`[Quality] Sankey data exported to ${outPath}`)
    return outPath
  })

  /**
   * Pipeline snapshot — returns all data needed by the Sankey charts in a single
   * synchronous database read. Guarantees a consistent snapshot (no interleaving
   * with scans or mutations between queries).
   */
  ipcMain.handle('pipeline:getSnapshot', async (_event, sourceId?: unknown) => {
    try {
      const validSourceId = sourceId != null ? validateInput(OptionalSourceIdSchema, sourceId, 'pipeline:getSnapshot') : undefined
      const db = getDatabase()
      // UPGRADE_WINDOW_DAYS imported from shared/pipelineConstants

      // All queries run synchronously on the same better-sqlite3 connection — consistent snapshot
      const upgradeMovies = db.getMediaItems({ needsUpgrade: true, type: 'movie', sourceId: validSourceId })
      const upgradeTv = db.getMediaItems({ needsUpgrade: true, type: 'episode', sourceId: validSourceId })
      const upgradeWishlist = db.getWishlistItems({ reason: 'upgrade', status: 'active' })
      const upgraded = db.getRecentlyUpgraded(UPGRADE_WINDOW_DAYS, validSourceId)
      const musicUpgrades = db.getAlbumsNeedingUpgrade(undefined, validSourceId)
      const musicUpgraded = db.getRecentlyUpgradedMusic(UPGRADE_WINDOW_DAYS, validSourceId)
      const missingWishlistActive = db.getWishlistItems({ reason: 'missing', status: 'active' })
      const missingWishlistCompleted = db.getWishlistItems({ reason: 'missing', status: 'completed' })
      const collIncomplete = db.getIncompleteMovieCollections(validSourceId)
      const serIncomplete = db.getIncompleteSeries(validSourceId)
      const mediaIssues = db.getMediaIssues(validSourceId)
      const artistIncomplete = db.getAllArtistCompleteness(validSourceId)
        .filter((a: { completeness_percentage: number }) => a.completeness_percentage < 100)

      return {
        upgrades: [...upgradeMovies, ...upgradeTv],
        upgradeWishlist,
        upgraded,
        musicUpgrades,
        musicUpgraded,
        missingWishlistActive,
        missingWishlistCompleted,
        collIncomplete,
        serIncomplete,
        artistIncomplete,
        mediaIssues,
      }
    } catch (error) {
      console.error('[pipeline:getSnapshot] Error:', error)
      throw error
    }
  })

  console.log('Quality analysis IPC handlers registered')
}
