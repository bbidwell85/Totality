import { ipcMain } from 'electron'
import { getBarcodeLookupService } from '../services/BarcodeLookupService'
import type { BarcodeResult } from '../services/BarcodeLookupService'
import { getDatabase } from '../database/getDatabase'
import { validateInput } from '../validation/schemas'
import { z } from 'zod'

const BarcodeSchema = z.string().min(8).max(20).regex(/^\d+$/)

export function registerBarcodeHandlers(): void {
  ipcMain.handle('barcode:lookup', async (_event, barcode: unknown) => {
    try {
      const validBarcode = validateInput(BarcodeSchema, barcode, 'barcode:lookup')
      const service = getBarcodeLookupService()
      const results = await service.lookup(validBarcode)

      // Enrich results with ownership and quality data
      const db = getDatabase()
      for (const result of results) {
        enrichWithOwnership(db, result)
      }

      return results
    } catch (error) {
      console.error('[barcode:lookup] Error:', error)
      throw error
    }
  })
}

function enrichWithOwnership(db: ReturnType<typeof getDatabase>, result: BarcodeResult): void {
  try {
    if ((result.type === 'movie' || result.type === 'tv') && result.tmdb_id) {
      const tmdbId = String(result.tmdb_id)
      // Movies match by tmdb_id, TV shows match by series_tmdb_id
      const movieIds = result.type === 'movie' ? [tmdbId] : []
      const tvIds = result.type === 'tv' ? [tmdbId] : []
      const items = db.checkOwnershipByTmdbIds(movieIds, tvIds)
      const item = items.get(tmdbId)
      if (item) {
        result.owned = true
        const score = db.getQualityScore(item.id!)
        result.quality_tier = score?.quality_tier || undefined
        result.tier_quality = score?.tier_quality || undefined
      } else {
        // Title+year fallback for cross-type mismatches (e.g., TMDB movie stored as TV episode)
        const found = db.findMediaItemByTitle(result.title, result.year)
        if (found) {
          result.owned = true
          const score = db.getQualityScore(found.id!)
          result.quality_tier = score?.quality_tier || undefined
          result.tier_quality = score?.tier_quality || undefined
        }
      }
    } else if (result.type === 'album' && result.musicbrainz_id) {
      const albums = db.getMusicAlbumsByMusicbrainzIds([result.musicbrainz_id])
      const album = albums.get(result.musicbrainz_id)
      if (album) {
        result.owned = true
        const qualityScore = db.getMusicQualityScore(album.id!)
        if (qualityScore) {
          result.quality_tier = qualityScore.quality_tier || undefined
        }
      }
    }
  } catch (err) {
    console.warn('[barcode:lookup] Ownership check failed:', (err as Error).message)
  }
}
