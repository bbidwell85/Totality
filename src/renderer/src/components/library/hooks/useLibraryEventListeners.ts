import { useEffect, useRef, useCallback } from 'react'
import { SETTING_KEYS } from '../../../../../shared/settingKeys'
import type { AnalysisProgress } from '../types'

interface UseLibraryEventListenersOptions {
  activeSourceId: string | null
  scanProgressSize: number
  loadMedia: () => Promise<void>
  loadStats: (sourceId?: string) => Promise<void>
  loadCompletenessData: () => Promise<void>
  loadMusicData: () => Promise<void>
  loadMusicCompletenessData: (overrideEps?: boolean, overrideSingles?: boolean) => Promise<void>
  loadActiveSourceLibraries: () => Promise<void>
  loadEpSingleSettings: () => Promise<void>
  setIsAnalyzing: (analyzing: boolean) => void
  setAnalysisType: (type: 'series' | 'collections' | 'music' | null) => void
  setAnalysisProgress: (progress: AnalysisProgress | null) => void
  setTmdbApiKeySet: (set: boolean) => void
  setIsAutoRefreshing: (refreshing: boolean) => void
  setActiveSource: (sourceId: string) => void
  markLibraryAsNew: (key: string, count: number) => void
  addToast: (toast: {
    type: 'success' | 'error' | 'info'
    title: string
    message: string
    action?: { label: string; onClick: () => void }
  }) => void
}

/**
 * Hook to manage library IPC event listeners
 *
 * Sets up all the event listeners for library updates, analysis progress,
 * auto-refresh, task queue updates, and scan completion notifications.
 *
 * @param options Event listener callbacks
 */
export function useLibraryEventListeners({
  activeSourceId,
  scanProgressSize: _scanProgressSize,
  loadMedia,
  loadStats: _loadStats,
  loadCompletenessData,
  loadMusicData,
  loadMusicCompletenessData,
  loadActiveSourceLibraries,
  loadEpSingleSettings,
  setIsAnalyzing,
  setAnalysisType,
  setAnalysisProgress,
  setTmdbApiKeySet,
  setIsAutoRefreshing,
  setActiveSource,
  markLibraryAsNew,
  addToast,
}: UseLibraryEventListenersOptions): void {
  // Debounced library update handler for live refresh during scans/analysis
  const pendingUpdateRef = useRef<NodeJS.Timeout | null>(null)

  const handleLibraryUpdate = useCallback(
    (data: { type: 'media' | 'music' | 'libraryToggle'; sourceId?: string }) => {
      // Debounce updates to avoid excessive refreshes
      if (pendingUpdateRef.current) {
        clearTimeout(pendingUpdateRef.current)
      }
      pendingUpdateRef.current = setTimeout(() => {
        // Only refresh if it's the active source or no sourceId specified
        if (data.sourceId && data.sourceId !== activeSourceId) return

        if (data.type === 'libraryToggle') {
          // Refresh enabled libraries when a library is toggled
          loadActiveSourceLibraries().then(() => {
            loadMedia()
            loadCompletenessData()
          })
        } else if (data.type === 'media') {
          // Refresh media data when items are added/removed/updated
          loadMedia()
          loadCompletenessData()
        } else if (data.type === 'music') {
          // Refresh music data when tracks are added/removed/updated
          loadMusicData()
          loadMusicCompletenessData()
        }
        pendingUpdateRef.current = null
      }, 500) // 500ms debounce for live updates
    },
    [
      activeSourceId,
      loadActiveSourceLibraries,
      loadMedia,
      loadCompletenessData,
      loadMusicData,
      loadMusicCompletenessData,
    ]
  )

  useEffect(() => {
    // Shape guard for IPC event payloads
    const isProgressLike = (v: unknown): v is AnalysisProgress =>
      v != null && typeof v === 'object' && 'current' in v && 'total' in v

    // Listen for completeness analysis progress
    const cleanupSeriesProgress = window.electronAPI.onSeriesProgress((prog: unknown) => {
      if (isProgressLike(prog)) setAnalysisProgress(prog)
    })
    const cleanupCollectionsProgress = window.electronAPI.onCollectionsProgress(
      (prog: unknown) => {
        if (isProgressLike(prog)) setAnalysisProgress(prog)
      }
    )
    const cleanupMusicAnalysisProgress = window.electronAPI.onMusicAnalysisProgress(
      (prog: unknown) => {
        if (isProgressLike(prog)) setAnalysisProgress(prog)
      }
    )

    // Listen for library updates (live refresh during scans/analysis)
    const cleanupLibraryUpdated = window.electronAPI.onLibraryUpdated(handleLibraryUpdate)

    // Listen for auto-refresh events (incremental scan on app start)
    const cleanupAutoRefreshStarted = window.electronAPI.onAutoRefreshStarted(() => {
      setIsAutoRefreshing(true)
    })
    const cleanupAutoRefreshComplete = window.electronAPI.onAutoRefreshComplete(() => {
      setIsAutoRefreshing(false)
    })

    // Listen for task queue task completion
    const cleanupTaskComplete = window.electronAPI.onTaskQueueTaskComplete?.((task: unknown) => {
      if (task == null || typeof task !== 'object') return
      const t = task as { type?: string; status?: string }
      // Refresh completeness data after completeness tasks (not scans — scans don't auto-reload)
      if (t.status === 'completed') {
        if (t.type === 'series-completeness' || t.type === 'collection-completeness') {
          loadCompletenessData()
        }
        if (t.type === 'music-completeness') {
          loadMusicCompletenessData()
        }
      }
    })

    // Listen for task queue state updates to sync analyzing state
    const cleanupTaskQueueUpdated = window.electronAPI.onTaskQueueUpdated?.((state: unknown) => {
      if (state == null || typeof state !== 'object') return
      const s = state as { currentTask: { type: string; progress?: AnalysisProgress } | null }
      if (s.currentTask) {
        const taskType = s.currentTask.type
        if (taskType === 'series-completeness') {
          setIsAnalyzing(true)
          setAnalysisType('series')
          if (s.currentTask.progress) {
            setAnalysisProgress(s.currentTask.progress)
          }
        } else if (taskType === 'collection-completeness') {
          setIsAnalyzing(true)
          setAnalysisType('collections')
          if (s.currentTask.progress) {
            setAnalysisProgress(s.currentTask.progress)
          }
        } else if (taskType === 'music-completeness') {
          setIsAnalyzing(true)
          setAnalysisType('music')
          if (s.currentTask.progress) {
            setAnalysisProgress(s.currentTask.progress)
          }
        } else {
          // Non-completeness task running, reset completeness analyzing state
          setIsAnalyzing(false)
          setAnalysisType(null)
        }
      } else {
        // No task running
        setIsAnalyzing(false)
        setAnalysisType(null)
        setAnalysisProgress(null)
      }
    })

    // Listen for settings changes (e.g., API key added/removed in Settings)
    const cleanupSettingsChanged = window.electronAPI.onSettingsChanged?.(async (data) => {
      if (data.key === SETTING_KEYS.tmdb_api_key) {
        setTmdbApiKeySet(data.hasValue)
      }
      if (data.key === SETTING_KEYS.completeness_include_eps || data.key === SETTING_KEYS.completeness_include_singles) {
        // Read fresh settings to avoid stale state race condition
        const [epsVal, singlesVal] = await Promise.all([
          window.electronAPI.getSetting(SETTING_KEYS.completeness_include_eps),
          window.electronAPI.getSetting(SETTING_KEYS.completeness_include_singles),
        ])
        const freshEps = (epsVal as string) !== 'false'
        const freshSingles = (singlesVal as string) !== 'false'
        loadEpSingleSettings()
        loadMusicData()
        loadMusicCompletenessData(freshEps, freshSingles)
      }
      if (data.key === SETTING_KEYS.exclude_empty_seasons || data.key === SETTING_KEYS.collection_theatrical_lag_days) {
        loadCompletenessData()
      }
    })

    // Listen for exclusion changes (from Settings > Library tab)
    const handleExclusionsChanged = () => {
      loadCompletenessData()
      loadMusicCompletenessData()
      _loadStats(activeSourceId || undefined)
    }
    window.addEventListener('exclusions-changed', handleExclusionsChanged)

    // Listen for wishlist auto-completion
    const cleanupWishlistAutoCompleted = window.electronAPI.onWishlistAutoCompleted?.((items) => {
      if (items.length === 1) {
        const item = items[0]
        const message = item.reason === 'upgrade'
          ? `"${item.title}" upgraded`
          : `"${item.title}" found in your library`
        addToast({ type: 'success', title: 'Wishlist item completed', message })
      } else if (items.length > 1) {
        const found = items.filter((i) => i.reason !== 'upgrade')
        const upgraded = items.filter((i) => i.reason === 'upgrade')
        const parts: string[] = []
        if (found.length > 0) parts.push(`${found.length} found in your library`)
        if (upgraded.length > 0) parts.push(`${upgraded.length} upgraded`)
        addToast({
          type: 'success',
          title: `${items.length} wishlist items completed`,
          message: `${parts.join(', ')} — ${items.map((i) => i.title).join(', ')}`,
        })
      }
    })

    // Listen for scan completion to show toast notification
    const cleanupScanCompleted = window.electronAPI.onScanCompleted?.((data) => {
      // Show toast notification
      const itemsChanged = data.itemsAdded + data.itemsUpdated
      const message =
        itemsChanged > 0
          ? `Added ${data.itemsAdded}, updated ${data.itemsUpdated}`
          : `${data.itemsScanned} items scanned, no changes`

      addToast({
        type: 'success',
        title: `${data.libraryName} complete`,
        message,
        action: data.sourceId
          ? {
              label: 'View Library',
              onClick: () => {
                if (data.sourceId) {
                  setActiveSource(data.sourceId)
                }
              },
            }
          : undefined,
      })

      // Mark library as having new items (for sidebar badge)
      if (data.sourceId && data.libraryId && data.itemsAdded > 0) {
        markLibraryAsNew(`${data.sourceId}:${data.libraryId}`, data.itemsAdded)
      }

      // Reload library data after scan completes with changes (debounced via handleLibraryUpdate)
      if (data.itemsAdded > 0 || data.itemsUpdated > 0 || ((data as { itemsRemoved?: number })?.itemsRemoved ?? 0) > 0) {
        handleLibraryUpdate({ type: 'media', sourceId: data.sourceId })
        handleLibraryUpdate({ type: 'music', sourceId: data.sourceId })
      }
    })

    // Cleanup all listeners on unmount
    return () => {
      if (pendingUpdateRef.current) {
        clearTimeout(pendingUpdateRef.current)
      }
      cleanupSeriesProgress?.()
      cleanupCollectionsProgress?.()
      cleanupMusicAnalysisProgress?.()
      cleanupLibraryUpdated?.()
      cleanupAutoRefreshStarted?.()
      cleanupAutoRefreshComplete?.()
      cleanupTaskComplete?.()
      cleanupTaskQueueUpdated?.()
      cleanupSettingsChanged?.()
      cleanupWishlistAutoCompleted?.()
      cleanupScanCompleted?.()
      window.removeEventListener('exclusions-changed', handleExclusionsChanged)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- loadMedia is stable via parent; adding it causes re-subscription loops
  }, [
    handleLibraryUpdate,
    addToast,
    setActiveSource,
    markLibraryAsNew,
    setIsAnalyzing,
    setAnalysisType,
    setAnalysisProgress,
    setTmdbApiKeySet,
    setIsAutoRefreshing,
    loadEpSingleSettings,
    loadCompletenessData,
    loadMusicCompletenessData,
    loadMusicData,
  ])
}
