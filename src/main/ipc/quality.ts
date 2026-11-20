import { ipcMain, BrowserWindow } from 'electron'
import { getQualityAnalyzer } from '../services/QualityAnalyzer'
import { getDatabase } from '../database/getDatabase'
import { validateInput, PositiveIntSchema, OptionalSourceIdSchema } from '../validation/schemas'
import { safeSend } from './utils/safeSend'
import { getWishlistCompletionService } from '../services/WishlistCompletionService'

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

  ipcMain.handle('quality:getDistribution', async (_event, sourceId?: unknown) => {
    try {
      const validSourceId = sourceId !== undefined ? validateInput(OptionalSourceIdSchema, sourceId, 'quality:getDistribution') : undefined
      return analyzer.getQualityDistribution(validSourceId)
    } catch (error) {
      console.error('Error getting quality distribution:', error)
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

  console.log('Quality analysis IPC handlers registered')
}
