// Shared hook for loading pipeline data — uses a single IPC call for consistent snapshot

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTheme } from '../../../contexts/ThemeContext'
import { arr, parseList, tmdbPoster, buildUpgrade, buildMissing } from './pipelineData'
import type { AnyItem, PipelineResult } from './pipelineData'
import { SETTING_KEYS } from '../../../../../shared/settingKeys'

export interface PipelineModel {
  upgrade: PipelineResult
  missing: PipelineResult
}

/** Raw snapshot data from pipeline:getSnapshot — shared with Dashboard to avoid double-fetching */
export interface PipelineSnapshot {
  upgrades: AnyItem[]
  musicUpgrades: AnyItem[]
  collIncomplete: AnyItem[]
  serIncomplete: AnyItem[]
  artistIncomplete: AnyItem[]
  mediaIssues: AnyItem[]
}

export function usePipelineData(sourceId?: string) {
  const { effectiveIsDark } = useTheme()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rawData, setRawData] = useState<AnyItem | null>(null)
  const [snapshot, setSnapshot] = useState<PipelineSnapshot | null>(null)
  const requestRef = useRef(0)

  const loadData = useCallback(async () => {
    const request = ++requestRef.current
    setLoading(true)
    setError(null)
    try {
      // Single IPC call — all 11 queries run synchronously in the main process
      // for a guaranteed consistent snapshot (no interleaving with scans/mutations)
      const snap = await window.electronAPI.pipelineGetSnapshot(sourceId)
      if (request !== requestRef.current) return

      // Diagnostic: log snapshot shape to help debug release-only issues
      const keys = snap ? Object.keys(snap) : []
      const counts = keys.map(k => `${k}:${Array.isArray(snap[k]) ? snap[k].length : typeof snap[k]}`)
      console.log(`[Pipeline] Snapshot loaded (${counts.join(', ')})`)
      window.electronAPI.clientLog?.('info', 'Pipeline', `Snapshot: ${counts.join(', ')}`)

      const upgrades = arr(snap.upgrades)
      const musicUpgrades = arr(snap.musicUpgrades)
      const collIncomplete = arr(snap.collIncomplete)
      const serIncomplete = arr(snap.serIncomplete)
      const artistIncomplete = arr(snap.artistIncomplete)
      const mediaIssues = arr(snap.mediaIssues)

      // Store raw snapshot for Dashboard consumption (avoids double-fetching)
      setSnapshot({ upgrades, musicUpgrades, collIncomplete, serIncomplete, artistIncomplete, mediaIssues })

      // Theatrical lag: filter out collection movies released too recently
      const lagDaysVal = await window.electronAPI.getSetting(SETTING_KEYS.collection_theatrical_lag_days).catch(() => null)
      const lagCutoff = lagDaysVal ? new Date(Date.now() - parseInt(lagDaysVal) * 86400000).toISOString().slice(0, 10) : null

      const missingCollectionItems = collIncomplete.flatMap((c: AnyItem) =>
        parseList(c.missing_movies)
          .filter(m => !lagCutoff || !m.release_date || m.release_date <= lagCutoff)
          .map(m => ({
            id: `col_${c.tmdb_collection_id || c.collection_name}_${m.tmdb_id}`,
            tmdb_id: m.tmdb_id,
            title: m.title,
            year: m.year || null,
            poster_url: tmdbPoster(m.poster_path),
            parent: c.collection_name,
            type: 'movie',
            source: 'collection',
          })))
      const missingSeriesItems = serIncomplete.flatMap((s: AnyItem) =>
        parseList(s.missing_episodes).map(e => ({
          id: `ser_${s.tmdb_id || s.series_title}_S${e.season_number}E${e.episode_number}`,
          title: e.title || `S${e.season_number}E${e.episode_number}`,
          year: null,
          poster_url: s.poster_url,
          parent: s.series_title,
          season_number: e.season_number,
          episode_number: e.episode_number,
          series_status: s.status,
          type: 'episode',
          source: 'series',
        })))

      // Build missing music items from artist completeness
      const missingMusicItems = artistIncomplete.flatMap((a: AnyItem) => {
        const items: AnyItem[] = []
        for (const field of ['missing_albums', 'missing_eps', 'missing_singles']) {
          for (const album of parseList(a[field])) {
            items.push({
              id: `mus_${a.musicbrainz_id || a.artist_name}_${album.musicbrainz_id || album.title}`,
              title: album.title,
              year: album.year || null,
              poster_url: a.thumb_url,
              parent: a.artist_name,
              artist_name: a.artist_name,
              musicbrainz_id: album.musicbrainz_id,
              type: 'album',
              source: 'music',
            })
          }
        }
        return items
      })

      setRawData({
        upgrades,
        upgradeWishlist: arr(snap.upgradeWishlist),
        upgraded: arr(snap.upgraded),
        musicUpgrades,
        musicUpgraded: arr(snap.musicUpgraded),
        mediaIssues,
        missingWishlistActive: arr(snap.missingWishlistActive),
        missingWishlistCompleted: arr(snap.missingWishlistCompleted),
        missingCollectionItems,
        missingSeriesItems,
        missingMusicItems,
        collectionGaps: missingCollectionItems.length,
        seriesGaps: missingSeriesItems.length,
        musicGaps: missingMusicItems.length,
      })
    } catch (err) {
      if (request !== requestRef.current) return
      const msg = err instanceof Error ? err.message : String(err)
      console.error('Pipeline load error:', msg)
      window.electronAPI.clientLog?.('error', 'Pipeline', `Snapshot load failed: ${msg}`)
      setRawData(null)
      setSnapshot(null)
      setError(msg)
    } finally {
      if (request === requestRef.current) setLoading(false)
    }
  }, [sourceId])

  useEffect(() => { void loadData() }, [loadData])

  // Reload when wishlist, library, or scan events fire
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    const reloadDebounced = () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = setTimeout(() => loadData(), 300)
    }

    const cleanups = [
      window.electronAPI.onLibraryUpdated?.(() => reloadDebounced()),
      window.electronAPI.onScanCompleted?.(() => reloadDebounced()),
    ].filter(Boolean) as Array<() => void>

    const wishlistHandler = () => reloadDebounced()
    const exclusionsHandler = () => reloadDebounced()
    window.addEventListener('wishlist-changed', wishlistHandler)
    window.addEventListener('exclusions-changed', exclusionsHandler)

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current)
      cleanups.forEach(c => c())
      window.removeEventListener('wishlist-changed', wishlistHandler)
      window.removeEventListener('exclusions-changed', exclusionsHandler)
    }
  }, [loadData])

  const model = useMemo<PipelineModel | null>(() => {
    if (!rawData) return null
    return { upgrade: buildUpgrade(rawData, effectiveIsDark), missing: buildMissing(rawData, effectiveIsDark) }
  }, [rawData, effectiveIsDark])

  return { model, snapshot, loading, error, reload: loadData }
}
