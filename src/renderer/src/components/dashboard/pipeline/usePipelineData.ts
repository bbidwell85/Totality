// Shared hook for loading pipeline data — used by Dashboard to avoid duplicate IPC calls

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTheme } from '../../../contexts/ThemeContext'
import { UPGRADE_WINDOW_DAYS } from './pipelineConstants'
import { arr, parseList, tmdbPoster, buildUpgrade, buildMissing } from './pipelineData'
import type { AnyItem, PipelineResult } from './pipelineData'

export interface PipelineModel {
  upgrade: PipelineResult
  missing: PipelineResult
}

export function usePipelineData(sourceId?: string) {
  const { effectiveIsDark } = useTheme()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rawData, setRawData] = useState<AnyItem | null>(null)
  const requestRef = useRef(0)

  const loadData = useCallback(async () => {
    const request = ++requestRef.current
    setLoading(true)
    setError(null)
    try {
      const [upgradeMovies, upgradeTv, upgradeWishlist, upgraded,
        musicUpgrades, musicUpgraded,
        missingWishlistActive, missingWishlistCompleted,
        collIncomplete, serIncomplete, mediaIssuesData] = await Promise.all([
        window.electronAPI.getMediaItems({ needsUpgrade: true, type: 'movie', sourceId }),
        window.electronAPI.getMediaItems({ needsUpgrade: true, type: 'episode', sourceId }),
        window.electronAPI.wishlistGetAll({ reason: 'upgrade', status: 'active' }),
        window.electronAPI.getRecentlyUpgraded(UPGRADE_WINDOW_DAYS, sourceId),
        window.electronAPI.musicGetAlbumsNeedingUpgrade(undefined, sourceId),
        window.electronAPI.musicGetRecentlyUpgradedMusic(UPGRADE_WINDOW_DAYS, sourceId),
        window.electronAPI.wishlistGetAll({ reason: 'missing', status: 'active' }),
        window.electronAPI.wishlistGetAll({ reason: 'missing', status: 'completed' }),
        window.electronAPI.collectionsGetIncomplete(sourceId),
        window.electronAPI.seriesGetIncomplete(sourceId),
        window.electronAPI.getMediaIssues(sourceId),
      ])
      if (request !== requestRef.current) return

      const missingCollectionItems = arr(collIncomplete).flatMap(c =>
        parseList(c.missing_movies).map(m => ({
          id: `col_${m.tmdb_id}`,
          tmdb_id: m.tmdb_id,
          title: m.title,
          year: m.year || null,
          poster_url: tmdbPoster(m.poster_path),
          parent: c.collection_name,
          type: 'movie',
          source: 'collection',
        })))
      const missingSeriesItems = arr(serIncomplete).flatMap(s =>
        parseList(s.missing_episodes).map(e => ({
          id: `ser_${s.series_title}_S${e.season_number}E${e.episode_number}`,
          title: e.title || `S${e.season_number}E${e.episode_number}`,
          year: null,
          poster_url: s.poster_url,
          parent: s.series_title,
          season_number: e.season_number,
          episode_number: e.episode_number,
          type: 'episode',
          source: 'series',
        })))

      setRawData({
        upgrades: [...arr(upgradeMovies), ...arr(upgradeTv)],
        upgradeWishlist, upgraded,
        musicUpgrades: arr(musicUpgrades),
        musicUpgraded: arr(musicUpgraded),
        mediaIssues: arr(mediaIssuesData),
        missingWishlistActive, missingWishlistCompleted,
        missingCollectionItems, missingSeriesItems,
        collectionGaps: missingCollectionItems.length,
        seriesGaps: missingSeriesItems.length,
      })
    } catch (err) {
      if (request !== requestRef.current) return
      console.error('Pipeline load error:', err)
      setRawData(null)
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      if (request === requestRef.current) setLoading(false)
    }
  }, [sourceId])

  useEffect(() => { void loadData() }, [loadData])

  // Reload when wishlist, library, or scan events fire
  useEffect(() => {
    const reloadDebounced = (() => {
      let timer: ReturnType<typeof setTimeout> | null = null
      return () => { if (timer) clearTimeout(timer); timer = setTimeout(() => loadData(), 300) }
    })()

    const cleanups = [
      window.electronAPI.onLibraryUpdated?.(() => reloadDebounced()),
      window.electronAPI.onScanCompleted?.(() => reloadDebounced()),
    ].filter(Boolean) as Array<() => void>

    const wishlistHandler = () => reloadDebounced()
    const exclusionsHandler = () => reloadDebounced()
    window.addEventListener('wishlist-changed', wishlistHandler)
    window.addEventListener('exclusions-changed', exclusionsHandler)

    return () => {
      cleanups.forEach(c => c())
      window.removeEventListener('wishlist-changed', wishlistHandler)
      window.removeEventListener('exclusions-changed', exclusionsHandler)
    }
  }, [loadData])

  const model = useMemo<PipelineModel | null>(() => {
    if (!rawData) return null
    return { upgrade: buildUpgrade(rawData, effectiveIsDark), missing: buildMissing(rawData, effectiveIsDark) }
  }, [rawData, effectiveIsDark])

  return { model, loading, error, reload: loadData }
}
