import { ipcMain, BrowserWindow, dialog, shell } from 'electron'
import * as path from 'path'
import { z } from 'zod'
import { getDatabase } from '../database/getDatabase'
import { getQualityAnalyzer } from '../services/QualityAnalyzer'
import { getTMDBService } from '../services/TMDBService'
import { invalidateNfsMappingsCache } from '../providers/kodi/KodiDatabaseSchema'
import { getErrorMessage, isNodeError } from './utils'
import { safeSend } from './utils/safeSend'
import fs from 'fs/promises'
import type { MediaItem } from '../types/database'
import { validateInput, PositiveIntSchema, NonEmptyStringSchema, SettingKeySchema, SettingValueSchema, MediaItemFiltersSchema, TVShowFiltersSchema, MediaItemSchema, QualityScoreSchema, NfsMappingsSchema, ExportCSVOptionsSchema, AddExclusionSchema, OptionalSourceIdSchema, FilePathSchema, LetterOffsetSchema } from '../validation/schemas'
import { SETTING_KEYS } from '../../shared/settingKeys'

/**
 * Register all database-related IPC handlers
 */
export function registerDatabaseHandlers() {
  const db = getDatabase()

  // ============================================================================
  // MEDIA ITEMS
  // ============================================================================

  ipcMain.handle('db:getMediaItems', async (_event, filters?: unknown) => {
    try {
      const validFilters = filters !== undefined ? validateInput(MediaItemFiltersSchema, filters, 'db:getMediaItems') : undefined
      const items = db.getMediaItems(validFilters) as MediaItem[]
      // Debug logging for movies without year data
      const moviesWithoutYear = items.filter((i: MediaItem) => i.type === 'movie' && !i.year)
      if (moviesWithoutYear.length > 0) {
        console.log(`[IPC] Warning: ${moviesWithoutYear.length} movies without year data`)
        // Log first few for debugging
        moviesWithoutYear.slice(0, 5).forEach(m => {
          console.log(`[IPC]   - "${m.title}" (id: ${m.id})`)
        })
      }
      return items
    } catch (error) {
      console.error('Error getting media items:', error)
      throw error
    }
  })

  ipcMain.handle('db:getMediaItemsSlim', async (_event, filters?: unknown) => {
    try {
      const validFilters = filters !== undefined ? validateInput(MediaItemFiltersSchema, filters, 'db:getMediaItemsSlim') : undefined
      return db.getMediaItemsSlim(validFilters)
    } catch (error) {
      console.error('Error getting slim media items:', error)
      throw error
    }
  })

  ipcMain.handle('db:countMediaItems', async (_event, filters?: unknown) => {
    try {
      const validFilters = filters !== undefined ? validateInput(MediaItemFiltersSchema, filters, 'db:countMediaItems') : undefined
      return db.countMediaItems(validFilters)
    } catch (error) {
      console.error('Error counting media items:', error)
      throw error
    }
  })

  // ============================================================================
  // TV SHOWS (grouped by series_title)
  // ============================================================================

  ipcMain.handle('db:getTVShows', async (_event, filters?: unknown) => {
    try {
      const validFilters = validateInput(TVShowFiltersSchema, filters, 'db:getTVShows')
      return db.getTVShows(validFilters)
    } catch (error) {
      console.error('Error getting TV shows:', error)
      throw error
    }
  })

  ipcMain.handle('db:countTVShows', async (_event, filters?: unknown) => {
    try {
      const validFilters = validateInput(TVShowFiltersSchema, filters, 'db:countTVShows')
      return db.countTVShows(validFilters)
    } catch (error) {
      console.error('Error counting TV shows:', error)
      throw error
    }
  })

  ipcMain.handle('db:countTVEpisodes', async (_event, filters?: unknown) => {
    try {
      const validFilters = validateInput(TVShowFiltersSchema, filters, 'db:countTVEpisodes')
      return db.countTVEpisodes(validFilters)
    } catch (error) {
      console.error('Error counting TV episodes:', error)
      throw error
    }
  })

  ipcMain.handle('db:getLetterOffset', async (_event, params: unknown) => {
    try {
      const { table, letter, sourceId, libraryId } = validateInput(LetterOffsetSchema, params, 'db:getLetterOffset')
      return db.getLetterOffset(table, letter, { sourceId, libraryId })
    } catch (error) {
      console.error('Error getting letter offset:', error)
      throw error
    }
  })

  ipcMain.handle('db:getMediaItemById', async (_event, id: unknown) => {
    try {
      const validId = validateInput(PositiveIntSchema, id, 'db:getMediaItemById')
      return db.getMediaItemById(validId)
    } catch (error) {
      console.error('Error getting media item:', error)
      throw error
    }
  })

  ipcMain.handle('db:upsertMediaItem', async (_event, item: unknown) => {
    try {
      const validItem = validateInput(MediaItemSchema, item, 'db:upsertMediaItem')
      return await db.upsertMediaItem(validItem)
    } catch (error) {
      console.error('Error upserting media item:', error)
      throw error
    }
  })

  ipcMain.handle('db:getMediaItemVersions', async (_event, mediaItemId: unknown) => {
    try {
      const validId = validateInput(PositiveIntSchema, mediaItemId, 'db:getMediaItemVersions')
      return db.getMediaItemVersions(validId)
    } catch (error) {
      console.error('Error getting media item versions:', error)
      throw error
    }
  })

  ipcMain.handle('db:deleteMediaItem', async (_event, id: unknown) => {
    try {
      const validId = validateInput(PositiveIntSchema, id, 'db:deleteMediaItem')
      await db.deleteMediaItem(validId)
      return true
    } catch (error) {
      console.error('Error deleting media item:', error)
      throw error
    }
  })

  // ============================================================================
  // QUALITY SCORES
  // ============================================================================

  ipcMain.handle('db:getQualityScores', async () => {
    try {
      return db.getQualityScores()
    } catch (error) {
      console.error('Error getting quality scores:', error)
      throw error
    }
  })

  ipcMain.handle('db:getQualityScoreByMediaId', async (_event, mediaItemId: unknown) => {
    try {
      const validMediaItemId = validateInput(PositiveIntSchema, mediaItemId, 'db:getQualityScoreByMediaId')
      return db.getQualityScoreByMediaId(validMediaItemId)
    } catch (error) {
      console.error('Error getting quality score:', error)
      throw error
    }
  })

  ipcMain.handle('db:upsertQualityScore', async (_event, score: unknown) => {
    try {
      const validScore = validateInput(QualityScoreSchema, score, 'db:upsertQualityScore')
      return await db.upsertQualityScore(validScore)
    } catch (error) {
      console.error('Error upserting quality score:', error)
      throw error
    }
  })

  // ============================================================================
  // SETTINGS
  // ============================================================================

  ipcMain.handle('db:getSetting', async (_event, key: unknown) => {
    try {
      const validKey = validateInput(SettingKeySchema, key, 'db:getSetting')
      return db.getSetting(validKey)
    } catch (error) {
      console.error('Error getting setting:', error)
      throw error
    }
  })

  const sensitiveSettingKeys = new Set(['plex_token', 'tmdb_api_key', 'musicbrainz_api_token'])

  ipcMain.handle('db:setSetting', async (event, key: unknown, value: unknown) => {
    try {
      const validKey = validateInput(SettingKeySchema, key, 'db:setSetting')
      const validValue = validateInput(SettingValueSchema, value, 'db:setSetting')
      console.log('[IPC db:setSetting]', validKey, sensitiveSettingKeys.has(validKey) ? '(redacted)' : validValue)
      await db.setSetting(validKey, validValue)

      // Invalidate quality analyzer cache when quality settings change
      if (validKey.startsWith('quality_')) {
        getQualityAnalyzer().invalidateThresholdsCache()
      }

      // Refresh TMDB API key when it changes (no restart needed)
      if (validKey === 'tmdb_api_key') {
        getTMDBService().refreshApiKey()
      }

      // Broadcast settings change event to all windows
      const win = BrowserWindow.fromWebContents(event.sender)
      safeSend(win, 'settings:changed', { key: validKey, hasValue: !!validValue })

      return true
    } catch (error) {
      console.error('Error setting setting:', error)
      throw error
    }
  })

  ipcMain.handle('db:getAllSettings', async () => {
    try {
      return db.getAllSettings()
    } catch (error) {
      console.error('Error getting all settings:', error)
      throw error
    }
  })

  // NFS Mount Mappings (for Kodi NFS path conversion)
  ipcMain.handle('settings:getNfsMappings', async () => {
    try {
      const json = db.getSetting(SETTING_KEYS.nfs_mount_mappings)
      return json ? JSON.parse(json) : {}
    } catch (error) {
      console.error('Error getting NFS mappings:', error)
      return {}
    }
  })

  ipcMain.handle('settings:setNfsMappings', async (_event, mappings: unknown) => {
    try {
      const validMappings = validateInput(NfsMappingsSchema, mappings, 'settings:setNfsMappings')
      await db.setSetting(SETTING_KEYS.nfs_mount_mappings, JSON.stringify(validMappings))
      invalidateNfsMappingsCache()
      return true
    } catch (error) {
      console.error('Error setting NFS mappings:', error)
      throw error
    }
  })

  ipcMain.handle('settings:testNfsMapping', async (_event, nfsPath: unknown, localPath: unknown) => {
    validateInput(NonEmptyStringSchema, nfsPath, 'settings:testNfsMapping')
    const validLocalPath = validateInput(FilePathSchema, localPath, 'settings:testNfsMapping')
    try {
      const stats = await fs.stat(validLocalPath)
      if (!stats.isDirectory()) {
        return { success: false, error: `Path is not a directory: ${validLocalPath}` }
      }

      const entries = await fs.readdir(validLocalPath, { withFileTypes: true })
      const folderCount = entries.filter(e => e.isDirectory()).length
      const fileCount = entries.filter(e => e.isFile()).length

      return {
        success: true,
        folderCount,
        fileCount,
        message: `Found ${entries.length} items (${folderCount} folders, ${fileCount} files)`
      }
    } catch (error: unknown) {
      // Provide user-friendly error messages
      let errorMessage = getErrorMessage(error) || `Unable to access: ${validLocalPath}`
      if (isNodeError(error)) {
        if (error.code === 'ENOENT') {
          errorMessage = `Path does not exist: ${validLocalPath}`
        } else if (error.code === 'EACCES') {
          errorMessage = `Permission denied: ${validLocalPath}`
        } else if (error.code === 'ENOTDIR') {
          errorMessage = `Not a directory: ${validLocalPath}`
        }
      }
      return { success: false, error: errorMessage }
    }
  })

  // ============================================================================
  // STATISTICS
  // ============================================================================

  ipcMain.handle('db:getLibraryStats', async (_event, sourceId?: unknown) => {
    try {
      const validSourceId = validateInput(OptionalSourceIdSchema, sourceId, 'db:getLibraryStats')
      return db.getLibraryStats(validSourceId)
    } catch (error) {
      console.error('Error getting library stats:', error)
      throw error
    }
  })

  ipcMain.handle('db:getStorageAnalytics', async (_event, sourceId?: unknown) => {
    try {
      const validSourceId = sourceId !== undefined ? validateInput(OptionalSourceIdSchema, sourceId, 'db:getStorageAnalytics') : undefined
      return db.getStorageAnalytics(validSourceId)
    } catch (error) {
      console.error('Error getting storage analytics:', error)
      throw error
    }
  })

  ipcMain.handle('db:getDuplicateMedia', async (_event, sourceId?: unknown) => {
    try {
      const validSourceId = sourceId !== undefined ? validateInput(OptionalSourceIdSchema, sourceId, 'db:getDuplicateMedia') : undefined
      return db.getDuplicateMedia(validSourceId)
    } catch (error) {
      console.error('Error getting duplicate media:', error)
      throw error
    }
  })

  ipcMain.handle('db:getLibraryHealthScores', async () => {
    try {
      return db.getLibraryHealthScores()
    } catch (error) {
      console.error('Error getting library health scores:', error)
      throw error
    }
  })

  ipcMain.handle('db:getRecentlyUpgraded', async (_event, days?: unknown, sourceId?: unknown) => {
    try {
      const validDays = days !== undefined ? validateInput(z.number().int().min(1).max(365), days, 'db:getRecentlyUpgraded') : 30
      const validSourceId = sourceId !== undefined ? validateInput(OptionalSourceIdSchema, sourceId, 'sourceId') : undefined
      return db.getRecentlyUpgraded(validDays, validSourceId)
    } catch (error) {
      console.error('Error getting recently upgraded items:', error)
      throw error
    }
  })

  ipcMain.handle('db:getRecentlyAdded', async (_event, days?: unknown, limit?: unknown) => {
    try {
      const validDays = days !== undefined ? validateInput(z.number().int().min(1).max(365), days, 'db:getRecentlyAdded') : 14
      const validLimit = limit !== undefined ? validateInput(z.number().int().min(1).max(500), limit, 'db:getRecentlyAdded') : 50
      return db.getRecentlyAdded(validDays, validLimit)
    } catch (error) {
      console.error('Error getting recently added items:', error)
      throw error
    }
  })

  // ============================================================================
  // PERSON FILMOGRAPHY COMPLETENESS
  // ============================================================================

  ipcMain.handle('person:getCompleteness', async (_event, personType?: unknown, sourceId?: unknown) => {
    try {
      const validType = personType ? validateInput(z.enum(['director', 'actor', 'writer', 'composer', 'cinematographer', 'editor']), personType, 'person:getCompleteness') : undefined
      const validSourceId = sourceId !== undefined ? validateInput(OptionalSourceIdSchema, sourceId, 'sourceId') : undefined
      return db.getPersonCompleteness(validType, validSourceId)
    } catch (error) {
      console.error('Error getting person completeness:', error)
      throw error
    }
  })

  ipcMain.handle('person:searchTMDB', async (_event, query: unknown) => {
    try {
      const name = validateInput(z.string().min(1).max(200), query, 'person:searchTMDB')
      const tmdb = getTMDBService()
      await tmdb.initialize()
      const results = await tmdb.searchPerson(name)
      const persons = (results.results || []).slice(0, 6)

      // Fetch credits for each person to determine available roles
      const enriched = await Promise.all(persons.map(async (p: { id: number; name: string; profile_path: string | null; known_for_department: string }) => {
        try {
          const credits = await tmdb.getPersonMovieCredits(p.id)
          const roles: string[] = []
          if (credits.cast.length > 0) roles.push('actor')
          const crewJobs = new Set(credits.crew.map(c => c.job))
          if (crewJobs.has('Director')) roles.push('director')
          if (crewJobs.has('Writer') || crewJobs.has('Screenplay') || crewJobs.has('Story')) roles.push('writer')
          if (crewJobs.has('Original Music Composer') || crewJobs.has('Music')) roles.push('composer')
          if (crewJobs.has('Director of Photography')) roles.push('cinematographer')
          if (crewJobs.has('Editor')) roles.push('editor')
          return {
            id: p.id,
            name: p.name,
            profile_url: p.profile_path ? tmdb.buildImageUrl(p.profile_path, 'w300') : null,
            known_for: p.known_for_department,
            roles,
          }
        } catch {
          return {
            id: p.id,
            name: p.name,
            profile_url: p.profile_path ? tmdb.buildImageUrl(p.profile_path, 'w300') : null,
            known_for: p.known_for_department,
            roles: [p.known_for_department === 'Directing' ? 'director' : 'actor'],
          }
        }
      }))
      return enriched
    } catch (error) {
      console.error('Error searching TMDB persons:', error)
      return []
    }
  })

  ipcMain.handle('person:analyze', async (_event, personName: unknown, personType: unknown) => {
    try {
      const name = validateInput(z.string().min(1).max(200), personName, 'person:analyze')
      const type = validateInput(z.enum(['director', 'actor', 'writer', 'composer', 'cinematographer', 'editor']), personType, 'person:analyze')

      const tmdb = getTMDBService()
      await tmdb.initialize()

      // Search for the person
      const searchResults = await tmdb.searchPerson(name)
      if (!searchResults.results || searchResults.results.length === 0) {
        throw new Error(`Person "${name}" not found on TMDB`)
      }

      const person = searchResults.results[0]
      const credits = await tmdb.getPersonMovieCredits(person.id)

      // Map person type to crew job filter
      const crewJobMap: Record<string, string[]> = {
        director: ['Director'],
        writer: ['Writer', 'Screenplay', 'Story'],
        composer: ['Original Music Composer', 'Music'],
        cinematographer: ['Director of Photography'],
        editor: ['Editor'],
      }

      // Get the relevant credits based on type
      const filmography = type === 'actor'
        ? credits.cast
        : credits.crew.filter(c => (crewJobMap[type] || []).includes(c.job))

      // Filter to released movies only (no future releases, no TV specials)
      const validMovies = filmography.filter(m =>
        m.title && m.release_date && m.release_date <= new Date().toISOString().split('T')[0]
      )

      // Check which movies we own (by TMDB ID) — use getMediaItems with tmdb_id filter
      const allOwnedMovies = db.getMediaItems({ type: 'movie' })
      const ownedTmdbSet = new Set(allOwnedMovies.filter(m => m.tmdb_id).map(m => m.tmdb_id as string))
      const ownedTmdbIds = new Set<string>()
      for (const movie of validMovies) {
        if (ownedTmdbSet.has(movie.id.toString())) ownedTmdbIds.add(movie.id.toString())
      }

      const missingMovies = validMovies
        .filter(m => !ownedTmdbIds.has(m.id.toString()))
        .map(m => ({
          tmdb_id: m.id.toString(),
          title: m.title,
          year: m.release_date ? parseInt(m.release_date.split('-')[0], 10) : null,
          poster_path: m.poster_path,
        }))

      const totalMovies = validMovies.length
      const ownedMovies = totalMovies - missingMovies.length
      const pct = totalMovies > 0 ? Math.round((ownedMovies / totalMovies) * 100) : 100

      db.upsertPersonCompleteness({
        person_type: type,
        person_name: person.name,
        tmdb_person_id: person.id,
        total_movies: totalMovies,
        owned_movies: ownedMovies,
        missing_movies: JSON.stringify(missingMovies),
        owned_movie_ids: JSON.stringify(Array.from(ownedTmdbIds)),
        completeness_percentage: pct,
        profile_url: person.profile_path
          ? `https://image.tmdb.org/t/p/w185${person.profile_path}`
          : undefined,
      })

      return { name: person.name, totalMovies, ownedMovies, missingCount: missingMovies.length, percentage: pct }
    } catch (error) {
      console.error('Error analyzing person filmography:', error)
      throw error
    }
  })

  ipcMain.handle('person:delete', async (_event, id: unknown) => {
    try {
      const validId = validateInput(PositiveIntSchema, id, 'person:delete')
      db.deletePersonCompleteness(validId)
    } catch (error) {
      console.error('Error deleting person completeness:', error)
      throw error
    }
  })

  // ============================================================================
  // WATCHLIST SYNC (Trakt / Letterboxd)
  // ============================================================================

  ipcMain.handle('sync:plex-watchlist', async () => {
    try {
      // Get Plex token from saved settings
      const plexToken = db.getSetting(SETTING_KEYS.plex_token)
      if (!plexToken) throw new Error('No Plex account connected. Add a Plex source first.')
      const { getWatchlistSyncService } = await import('../services/WatchlistSyncService')
      return await getWatchlistSyncService().syncPlex(plexToken)
    } catch (error) {
      console.error('Error syncing Plex watchlist:', error)
      throw error
    }
  })

  ipcMain.handle('sync:trakt', async (_event, username: unknown) => {
    try {
      const validUsername = validateInput(z.string().min(1).max(100), username, 'sync:trakt')
      const { getWatchlistSyncService } = await import('../services/WatchlistSyncService')
      return await getWatchlistSyncService().syncTrakt(validUsername)
    } catch (error) {
      console.error('Error syncing Trakt watchlist:', error)
      throw error
    }
  })



  ipcMain.handle('sync:fetchPlex', async () => {
    try {
      const plexToken = db.getSetting(SETTING_KEYS.plex_token)
      if (!plexToken) throw new Error('No Plex account connected.')
      const { getWatchlistSyncService } = await import('../services/WatchlistSyncService')
      return await getWatchlistSyncService().fetchPlex(plexToken)
    } catch (error) {
      console.error('Error fetching Plex watchlist:', error)
      throw error
    }
  })

  ipcMain.handle('sync:fetchTrakt', async (_event, username: unknown) => {
    try {
      const validUsername = validateInput(z.string().min(1).max(100), username, 'sync:fetchTrakt')
      const { getWatchlistSyncService } = await import('../services/WatchlistSyncService')
      return await getWatchlistSyncService().fetchTrakt(validUsername)
    } catch (error) {
      console.error('Error fetching Trakt watchlist:', error)
      throw error
    }
  })

  // ============================================================================
  // RELEASE ALERTS
  // ============================================================================

  ipcMain.handle('release-alerts:check', async () => {
    try {
      const { getReleaseAlertService } = await import('../services/ReleaseAlertService')
      return await getReleaseAlertService().checkForReleases()
    } catch (error) {
      console.error('Error checking release alerts:', error)
      throw error
    }
  })

  // ============================================================================
  // MATCH FIXING - Fix incorrect TMDB matches for movies
  // ============================================================================

  /**
   * Search TMDB for movies to fix a match
   */
  const OptionalYearSchema = z.number().int().min(1800).max(2100).optional()

  ipcMain.handle('movie:searchTMDB', async (_event, query: unknown, year?: unknown) => {
    try {
      const validQuery = validateInput(NonEmptyStringSchema, query, 'movie:searchTMDB')
      const validYear = validateInput(OptionalYearSchema, year, 'movie:searchTMDB')
      console.log('[movie:searchTMDB] Searching for:', validQuery, 'year:', validYear)
      const tmdb = getTMDBService()
      await tmdb.initialize()
      const response = await tmdb.searchMovie(validQuery, validYear)
      console.log('[movie:searchTMDB] Got response:', JSON.stringify(response).substring(0, 500))

      // Handle null/undefined results
      if (!response || !response.results) {
        console.log('[movie:searchTMDB] No results in response')
        return []
      }

      console.log('[movie:searchTMDB] Got', response.results.length, 'results')

      // Transform results and enrich with physical/digital release dates
      const region = (db.getSetting(SETTING_KEYS.store_region) || 'US').toUpperCase()
      const results = await Promise.all(response.results.slice(0, 10).map(async movie => {
        let physical_release_date: string | null = null
        try {
          const releaseDates = await tmdb.getMovieReleaseDates(movie.id.toString())
          let countryReleases = releaseDates.results.find(r => r.iso_3166_1 === region)
          if (!countryReleases && region !== 'US') countryReleases = releaseDates.results.find(r => r.iso_3166_1 === 'US')
          if (countryReleases) {
            // Prefer Physical (5), fall back to Digital (4)
            const physical = countryReleases.release_dates.find(r => r.type === 5)
            const digital = countryReleases.release_dates.find(r => r.type === 4)
            const best = physical || digital
            if (best) physical_release_date = best.release_date.split('T')[0]
          }
        } catch { /* continue without release date */ }
        return {
          id: movie.id,
          title: movie.title,
          release_date: movie.release_date,
          physical_release_date,
          overview: movie.overview,
          poster_url: tmdb.buildImageUrl(movie.poster_path, 'w500'),
          vote_average: movie.vote_average,
        }
      }))
      console.log('[movie:searchTMDB] Returning', results.length, 'transformed results')
      return results
    } catch (error) {
      console.error('Error searching TMDB for movies:', error)
      throw error
    }
  })

  /**
   * Fix the TMDB match for a movie
   */
  ipcMain.handle('movie:fixMatch', async (event, mediaItemId: unknown, tmdbId: unknown) => {
    try {
      const validMediaItemId = validateInput(PositiveIntSchema, mediaItemId, 'movie:fixMatch')
      const validTmdbId = validateInput(PositiveIntSchema, tmdbId, 'movie:fixMatch')
      const tmdb = getTMDBService()
      const win = BrowserWindow.fromWebContents(event.sender)

      // Get movie details from TMDB for the poster, title, and year
      await tmdb.initialize()
      const movieDetails = await tmdb.getMovieDetails(validTmdbId.toString())
      const posterUrl = tmdb.buildImageUrl(movieDetails.poster_path, 'w500') || undefined
      const title = movieDetails.title
      const year = movieDetails.release_date
        ? parseInt(movieDetails.release_date.split('-')[0], 10)
        : undefined

      // Update the movie with the new TMDB ID, poster, title, and year
      await db.updateMovieMatch(validMediaItemId, validTmdbId.toString(), posterUrl, title, year)

      // Send library update for live refresh
      safeSend(win, 'library:updated', { type: 'media' })

      return {
        success: true,
        tmdbId: validTmdbId,
        posterUrl,
        title,
        year,
      }
    } catch (error) {
      console.error('Error fixing movie match:', error)
      throw error
    }
  })

  // ============================================================================
  // DATA MANAGEMENT - Export/Import/Reset
  // ============================================================================

  /**
   * Get the database file path
   */
  ipcMain.handle('db:getPath', async () => {
    try {
      return db.getDbPath()
    } catch (error) {
      console.error('Error getting database path:', error)
      throw error
    }
  })

  ipcMain.handle('db:openFolder', async () => {
    try {
      const dbPath = db.getDbPath()
      const folder = path.dirname(dbPath)
      await shell.openPath(folder)
      return { success: true }
    } catch (error) {
      console.error('Error opening database folder:', error)
      return { success: false }
    }
  })

  /**
   * Export database to JSON file
   */
  ipcMain.handle('db:export', async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender)
      if (!win) throw new Error('No window found')

      // Show save dialog
      const result = await dialog.showSaveDialog(win, {
        title: 'Export Database',
        defaultPath: `totality-backup-${new Date().toISOString().split('T')[0]}.json`,
        filters: [
          { name: 'JSON Files', extensions: ['json'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      })

      if (result.canceled || !result.filePath) {
        return { success: false, cancelled: true }
      }

      // Export data
      const data = db.exportData()
      await fs.writeFile(result.filePath, JSON.stringify(data, null, 2), 'utf-8')

      return { success: true, path: result.filePath }
    } catch (error: unknown) {
      console.error('Error exporting database:', error)
      throw error
    }
  })

  /**
   * Export working document CSV for tracking upgrades and completions
   */
  ipcMain.handle('db:exportCSV', async (event, options: unknown) => {
    try {
      const validOptions = validateInput(ExportCSVOptionsSchema, options, 'db:exportCSV')
      const win = BrowserWindow.fromWebContents(event.sender)
      if (!win) throw new Error('No window found')

      // Show save dialog
      const result = await dialog.showSaveDialog(win, {
        title: 'Export Working Document',
        defaultPath: `totality-working-${new Date().toISOString().split('T')[0]}.csv`,
        filters: [
          { name: 'CSV Files', extensions: ['csv'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      })

      if (result.canceled || !result.filePath) {
        return { success: false, cancelled: true }
      }

      // Export data as CSV
      const csv = await db.exportWorkingCSV(validOptions)
      await fs.writeFile(result.filePath, csv, 'utf-8')

      return { success: true, path: result.filePath }
    } catch (error: unknown) {
      console.error('Error exporting CSV:', error)
      throw error
    }
  })

  /**
   * Import database from JSON file
   */
  ipcMain.handle('db:import', async (event) => {
    try {
      const win = BrowserWindow.fromWebContents(event.sender)
      if (!win) throw new Error('No window found')

      // Show open dialog
      const result = await dialog.showOpenDialog(win, {
        title: 'Import Database',
        filters: [
          { name: 'JSON Files', extensions: ['json'] },
          { name: 'All Files', extensions: ['*'] },
        ],
        properties: ['openFile'],
      })

      if (result.canceled || result.filePaths.length === 0) {
        return { success: false, cancelled: true }
      }

      // Read and parse file
      const content = await fs.readFile(result.filePaths[0], 'utf-8')
      const data = JSON.parse(content)

      // Validate it looks like our export format
      if (!data._meta || !Array.isArray(data._meta)) {
        throw new Error('Invalid export file format')
      }

      // Import data
      const importResult = await db.importData(data)

      return {
        success: true,
        imported: importResult.imported,
        errors: importResult.errors,
      }
    } catch (error: unknown) {
      console.error('Error importing database:', error)
      throw error
    }
  })

  /**
   * Reset the database (delete all data)
   */
  ipcMain.handle('db:reset', async () => {
    try {
      await db.resetDatabase()
      return { success: true }
    } catch (error: unknown) {
      console.error('Error resetting database:', error)
      throw error
    }
  })

  ipcMain.handle('db:resetLibraryData', async () => {
    try {
      await db.resetLibraryData()
      return { success: true }
    } catch (error: unknown) {
      console.error('Error resetting library data:', error)
      throw error
    }
  })

  // ============================================================================
  // GLOBAL SEARCH
  // ============================================================================

  /**
   * Search across all media types for global search bar
   */
  ipcMain.handle('media:search', async (_event, query: unknown) => {
    try {
      const validQuery = validateInput(NonEmptyStringSchema, query, 'media:search')
      return db.globalSearch(validQuery)
    } catch (error) {
      console.error('Error in global search:', error)
      return { movies: [], tvShows: [], episodes: [], artists: [], albums: [], tracks: [] }
    }
  })

  /**
   * Check ownership + quality for a batch of TMDB IDs
   */
  ipcMain.handle('media:checkOwnership', async (_event, searchItems: unknown) => {
    try {
      const items = validateInput(
        z.array(z.object({
          tmdb_id: z.string(),
          title: z.string(),
          year: z.number().optional(),
          type: z.enum(['movie', 'tv']),
        })),
        searchItems,
        'media:checkOwnership'
      )
      if (items.length === 0) return {}

      // Split by type — movies match tmdb_id, TV shows match series_tmdb_id
      const movieIds = items.filter(i => i.type === 'movie').map(i => i.tmdb_id)
      const tvIds = items.filter(i => i.type === 'tv').map(i => i.tmdb_id)
      const matched = db.checkOwnershipByTmdbIds(movieIds, tvIds)

      const result: Record<string, { quality_tier?: string; tier_quality?: string }> = {}
      for (const [searchId, item] of matched) {
        const score = db.getQualityScore(item.id!)
        result[searchId] = {
          quality_tier: score?.quality_tier || undefined,
          tier_quality: score?.tier_quality || undefined,
        }
      }

      // Title+year fallback for unmatched items (handles cross-type mismatches)
      const unmatched = items.filter(i => !result[i.tmdb_id])
      for (const item of unmatched) {
        const found = db.findMediaItemByTitle(item.title, item.year)
        if (found) {
          const score = db.getQualityScore(found.id!)
          result[item.tmdb_id] = {
            quality_tier: score?.quality_tier || undefined,
            tier_quality: score?.tier_quality || undefined,
          }
        }
      }

      return result
    } catch (error) {
      console.error('Error checking ownership:', error)
      return {}
    }
  })

  // ============================================================================
  // EXCLUSIONS
  // ============================================================================

  ipcMain.handle('db:addExclusion', async (_event, exclusionType: unknown, referenceId?: unknown, referenceKey?: unknown, parentKey?: unknown, title?: unknown) => {
    try {
      const validArgs = validateInput(AddExclusionSchema, { exclusionType, referenceId, referenceKey, parentKey, title }, 'db:addExclusion')
      console.log('[IPC db:addExclusion]', validArgs.exclusionType, validArgs.title || validArgs.referenceKey || '')
      const result = db.addExclusion(validArgs.exclusionType, validArgs.referenceId, validArgs.referenceKey, validArgs.parentKey, validArgs.title)
      safeSend(BrowserWindow.getAllWindows()[0] || null, 'library:updated', { type: 'media' })
      return result
    } catch (error) {
      console.error('Error adding exclusion:', error)
      throw error
    }
  })

  ipcMain.handle('db:removeExclusion', async (_event, id: unknown) => {
    try {
      const validId = validateInput(PositiveIntSchema, id, 'db:removeExclusion')
      console.log('[IPC db:removeExclusion] id:', validId)
      db.removeExclusion(validId)
      safeSend(BrowserWindow.getAllWindows()[0] || null, 'library:updated', { type: 'media' })
      return true
    } catch (error) {
      console.error('Error removing exclusion:', error)
      throw error
    }
  })

  const OptionalStringSchema = z.string().max(500).optional()

  ipcMain.handle('db:getExclusions', async (_event, exclusionType?: unknown, parentKey?: unknown) => {
    try {
      const validExclusionType = validateInput(OptionalStringSchema, exclusionType, 'db:getExclusions')
      const validParentKey = validateInput(OptionalStringSchema, parentKey, 'db:getExclusions')
      return db.getExclusions(validExclusionType, validParentKey)
    } catch (error) {
      console.error('Error getting exclusions:', error)
      return []
    }
  })

  console.log('Database IPC handlers registered')
}
