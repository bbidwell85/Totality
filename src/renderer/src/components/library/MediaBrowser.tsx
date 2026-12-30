import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { createPortal } from 'react-dom'
import { SETTING_KEYS } from '../../../../shared/settingKeys'
import { isWebMode as isWebModeCheck } from '../../services/webTransport'
import { stateToHash, replaceHash } from '../../services/hashRouting'
import { MobileScanBanner } from '../mobile/MobileScanBanner'
import MobileAlphabetScrubber from '../mobile/MobileAlphabetScrubber'
import { MobileScanButton } from '../mobile/MobileScanButton'
import { MediaDetails } from './MediaDetails'
import { CompletenessPanel } from './CompletenessPanel'
import { MissingItemPopup } from './MissingItemPopup'
import { CollectionModal } from './CollectionModal'
import { MatchFixModal } from './MatchFixModal'
import { WishlistPanel } from '../wishlist/WishlistPanel'
import { ActivityPanel } from '../ui/ActivityPanel'
import { MoviesView } from './MoviesView'
import { TVShowsView } from './TVShowsView'
import { MusicView } from './MusicView'
import { Grid3x3, List, Search, X, Library, Layers, Music, Disc3, User, RefreshCw, Film, Tv, CircleFadingArrowUp, Settings, Star, Home, SlidersHorizontal } from 'lucide-react'
import { useSources } from '../../contexts/SourceContext'
import { useNavigation } from '../../contexts/NavigationContext'
import { useWishlist } from '../../contexts/WishlistContext'
import { useToast } from '../../contexts/ToastContext'
import logoImage from '../../assets/totality_header_logo.png'
import { MoviePlaceholder, TvPlaceholder, EpisodePlaceholder } from '../ui/MediaPlaceholders'
import { Select } from '../ui/Input'

// Import extracted hooks (more hooks available in ./hooks for gradual migration)
import {
  useThemeAccent,
  usePanelState,
  useLibraryFilters,
  useCollections,
  useMediaActions,
  useAnalysisManager,
  useDismissHandlers,
  useLibraryEventListeners,
  useViewPreferences,
  useMoviePagination,
  useTVShowPagination,
} from './hooks'
import { usePagination } from './hooks/usePagination'
import {
  emitDismissUpgrade,
} from '../../utils/dismissEvents'
import { applyCollectionFilters, applySeriesFilters, buildTheatricalCutoff } from '../../utils/completenessFilters'

// Import types from shared types file
import type {
  MusicArtist,
  MusicAlbum,
  MusicTrack,
  MusicStats,
  MediaItem,
  TVShow,
  TVSeason,
  LibraryStats,
  SeriesCompletenessData,
  MovieCollectionData,
  SeriesStats,
  CollectionStats,
  MusicCompletenessStats,
  ArtistCompletenessData,
  AlbumCompletenessData,
  MediaBrowserProps,
} from './types'

export function MediaBrowser({
  onAddSource: _onAddSource,
  onOpenSettings,
  sidebarCollapsed = false,
  onNavigateHome,
  initialTab,
  hideHeader = false,
  showCompletenessPanel: externalShowCompletenessPanel,
  showWishlistPanel: externalShowWishlistPanel,
  onToggleCompleteness: externalToggleCompleteness,
  onToggleWishlist: externalToggleWishlist,
  libraryTab,
  onLibraryTabChange,
  onAutoRefreshChange,
  onBackdropChange,
  isMobile = false,
  isTablet = false,
  taskQueueState,
  isScanActive = false,
}: MediaBrowserProps) {
  const { sources, activeSourceId, scanProgress, setActiveSource, markLibraryAsNew } = useSources()
  const { addToast } = useToast()
  const { count: wishlistCount } = useWishlist()
  const { pendingNavigation, clearNavigation, pushNavState } = useNavigation()

  // Use extracted hooks
  const themeAccentColor = useThemeAccent()

  // Panel state (completeness/wishlist panels)
  const {
    showCompletenessPanel,
    showWishlistPanel,
    setShowCompletenessPanel,
    setShowWishlistPanel,
  } = usePanelState({
    externalShowCompletenessPanel,
    externalShowWishlistPanel,
    onToggleCompleteness: externalToggleCompleteness,
    onToggleWishlist: externalToggleWishlist,
  })

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const isRefreshing = false // Placeholder: set to true during source switching for dimmed UI
  const [isAutoRefreshing, setIsAutoRefreshing] = useState(false) // For background incremental scan on app start
  const hasInitialLoadRef = useRef(false) // Track if initial load is complete
  const hasAutoSwitchedRef = useRef(false) // Track if auto-switch has been done (to prevent loop)
  const mountedRef = useRef(true)
  const isWebModeFlag = useMemo(() => isWebModeCheck(), [])
  useEffect(() => { return () => { mountedRef.current = false } }, [])

  const [stats, setStats] = useState<LibraryStats | null>(null)
  const [view, setView] = useState<'movies' | 'tv' | 'music'>('movies')

  // Music state (artists, albums, tracks pagination provided by usePagination hooks below)
  const [musicStats, setMusicStats] = useState<MusicStats | null>(null)
  const [selectedArtist, setSelectedArtist] = useState<MusicArtist | null>(null)
  const [selectedAlbum, setSelectedAlbum] = useState<MusicAlbum | null>(null)
  const [albumTracks, setAlbumTracks] = useState<MusicTrack[]>([])
  const [selectedAlbumCompleteness, setSelectedAlbumCompleteness] = useState<AlbumCompletenessData | null>(null)
  const [musicViewMode, setMusicViewMode] = useState<'artists' | 'albums' | 'tracks'>('artists')
  const [trackSortColumn, setTrackSortColumn] = useState<'title' | 'artist' | 'album' | 'codec' | 'duration'>('title')
  const [trackSortDirection, setTrackSortDirection] = useState<'asc' | 'desc'>('asc')
  const [albumSortColumn, setAlbumSortColumn] = useState<'title' | 'artist'>('title')
  const [albumSortDirection, setAlbumSortDirection] = useState<'asc' | 'desc'>('asc')
  const [searchInput, setSearchInput] = useState('')

  // Filters (extracted to useLibraryFilters hook)
  const {
    tierFilter, setTierFilter,
    qualityFilter, setQualityFilter,
    alphabetFilter, setAlphabetFilter,
    getAlphabetFilter, setAlphabetFilterForView,
    debouncedTierFilter, debouncedQualityFilter,
  } = useLibraryFilters(searchInput)
   
  // Centralized view switcher — resets filters to prevent cross-tab contamination
  const switchView = useCallback((newView: 'movies' | 'tv' | 'music') => {
    setView(newView)
    setTierFilter('all')
    setQualityFilter('all')
    setAlphabetFilter(getAlphabetFilter(newView))
    setSelectedShow(null)
    setSelectedSeason(null)
    setSelectedArtist(null)
    setSelectedAlbum(null)
    setAlbumTracks([])
  }, [setTierFilter, setQualityFilter, setAlphabetFilter, getAlphabetFilter])

  // Compute search dropdown position from the search container ref
  const getSearchDropdownStyle = useCallback((): React.CSSProperties => {
    const rect = searchContainerRef.current?.getBoundingClientRect()
    if (!rect) return { position: 'fixed', top: 0, left: 0 }
    return {
      position: 'fixed',
      top: rect.bottom + 8,
      left: rect.left,
      width: '24rem',
      minWidth: '24rem',
      zIndex: 9999,
    }
  }, [])

  const [searchQuery, _setSearchQuery] = useState('')
  const [showSearchResults, setShowSearchResults] = useState(false)
  const [searchResultIndex, setSearchResultIndex] = useState(-1)
  const [searchTrackResults, setSearchTrackResults] = useState<Array<{ id: number; title: string; album_id: number; album_title?: string; artist_name?: string; thumb_url?: string; needs_upgrade: boolean; type: 'track' }>>([])
  const searchTrackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchContainerRef = useRef<HTMLDivElement>(null)
  const searchDropdownRef = useRef<HTMLDivElement>(null)
  const searchPortalRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const moviesTabRef = useRef<HTMLButtonElement>(null)
  const tvTabRef = useRef<HTMLButtonElement>(null)
  const musicTabRef = useRef<HTMLButtonElement>(null)
  const completenessButtonRef = useRef<HTMLButtonElement>(null)
  const wishlistButtonRef = useRef<HTMLButtonElement>(null)
  const settingsButtonRef = useRef<HTMLButtonElement>(null)
  // Filter refs - using Map for dynamic buttons
  const tierFilterRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const qualityFilterRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const gridViewRef = useRef<HTMLButtonElement>(null)
  const listViewRef = useRef<HTMLButtonElement>(null)
  const [selectedMediaId, setSelectedMediaId] = useState<number | null>(null)
  const [detailRefreshKey, setDetailRefreshKey] = useState(0) // Increment to force detail view refresh
  const { viewType, gridScale, setViewType, setGridScale, viewPrefsLoadedRef, loadViewPrefs } = useViewPreferences(view)

  // Library filter within current view (declared early — needed by pagination hooks)
  const [activeLibraryId, setActiveLibraryId] = useState<string | null>(null)

  // Movie and TV show pagination (extracted hooks)
  const {
    paginatedMovies, setPaginatedMovies, totalMovieCount, moviesLoading,
    movieSortBy, setMovieSortBy, loadPaginatedMovies, loadMoreMovies,
  } = useMoviePagination({ activeSourceId, activeLibraryId, tierFilter: debouncedTierFilter, qualityFilter: debouncedQualityFilter, searchQuery, alphabetFilter, isMobile })

  const {
    paginatedShows, totalShowCount, totalEpisodeCount, showsLoading,
    tvSortBy, setTvSortBy,
    selectedShowEpisodes, setSelectedShowEpisodes, selectedShowEpisodesLoading,
    loadPaginatedShows, loadMoreShows, loadSelectedShowEpisodes,
  } = useTVShowPagination({ activeSourceId, activeLibraryId, searchQuery, alphabetFilter, isMobile })

  // Music pagination (artists, tracks, albums via generic hook)
  const {
    items: musicArtists,
    totalCount: totalArtistCount, loading: artistsLoading,
    load: loadPaginatedArtists, loadMore: loadMoreArtists,
  } = usePagination<MusicArtist>({
    pageSize: isMobile ? 100 : 200,
    fetchItems: (f) => window.electronAPI.musicGetArtists(f) as Promise<MusicArtist[]>,
    fetchCount: (f) => window.electronAPI.musicCountArtists(f) as Promise<number>,
    buildFilters: () => {
      const f: Record<string, unknown> = { sortBy: 'name', sortOrder: 'asc' }
      if (activeSourceId) f.sourceId = activeSourceId
      if (activeLibraryId) f.libraryId = activeLibraryId
      if (searchQuery.trim()) f.searchQuery = searchQuery.trim()
      if (alphabetFilter) f.alphabetFilter = alphabetFilter
      return f
    },
    deps: [activeSourceId, activeLibraryId, searchQuery, alphabetFilter],
  })

  const {
    items: allMusicTracks,
    totalCount: totalTrackCount, loading: tracksLoading,
    load: loadPaginatedTracks, loadMore: loadMoreTracks,
  } = usePagination<MusicTrack>({
    pageSize: isMobile ? 100 : 500,
    fetchItems: (f) => window.electronAPI.musicGetTracks(f) as Promise<MusicTrack[]>,
    fetchCount: (f) => window.electronAPI.musicCountTracks(f) as Promise<number>,
    buildFilters: () => {
      const f: Record<string, unknown> = { sortBy: trackSortColumn, sortOrder: trackSortDirection }
      if (activeSourceId) f.sourceId = activeSourceId
      if (activeLibraryId) f.libraryId = activeLibraryId
      if (searchQuery.trim()) f.searchQuery = searchQuery.trim()
      return f
    },
    deps: [activeSourceId, activeLibraryId, searchQuery, trackSortColumn, trackSortDirection],
  })

  const {
    items: musicAlbums,
    totalCount: totalAlbumCount, loading: albumsLoading,
    load: loadPaginatedAlbums, loadMore: loadMoreAlbums,
  } = usePagination<MusicAlbum>({
    pageSize: isMobile ? 50 : 200,
    fetchItems: (f) => window.electronAPI.musicGetAlbums(f) as Promise<MusicAlbum[]>,
    fetchCount: (f) => window.electronAPI.musicCountAlbums(f) as Promise<number>,
    buildFilters: () => {
      const f: Record<string, unknown> = {
        sortBy: albumSortColumn === 'artist' ? 'artist' : 'title',
        sortOrder: albumSortDirection,
      }
      if (activeSourceId) f.sourceId = activeSourceId
      if (activeLibraryId) f.libraryId = activeLibraryId
      if (searchQuery.trim()) f.searchQuery = searchQuery.trim()
      if (selectedArtist) {
        f.artistId = selectedArtist.id
        f.artistName = selectedArtist.name
      }
      if (alphabetFilter && !selectedArtist) f.alphabetFilter = alphabetFilter
      return f
    },
    deps: [activeSourceId, activeLibraryId, searchQuery, albumSortColumn, albumSortDirection, selectedArtist, alphabetFilter],
  })

  const [collectionsOnly, setCollectionsOnly] = useState(false)
  const [showMobileFilters, setShowMobileFilters] = useState(false)

  // TV Show navigation
  const [selectedShow, setSelectedShow] = useState<string | null>(null)
  const [selectedSeason, setSelectedSeason] = useState<number | null>(null)

  // Completeness state
  const [seriesCompleteness, setSeriesCompleteness] = useState<Map<string, SeriesCompletenessData>>(new Map())
  const [movieCollections, setMovieCollections] = useState<MovieCollectionData[]>([])
  const [seriesStats, setSeriesStats] = useState<SeriesStats | null>(null)
  const [collectionStats, setCollectionStats] = useState<CollectionStats | null>(null)
  const [musicCompletenessStats, setMusicCompletenessStats] = useState<MusicCompletenessStats | null>(null)
  const [artistCompleteness, setArtistCompleteness] = useState<Map<string, ArtistCompletenessData>>(new Map())
  const [allAlbumCompleteness, setAllAlbumCompleteness] = useState<Map<number, AlbumCompletenessData>>(new Map())
  // EP/Singles inclusion settings (for real-time filtering)
  const [includeEps, setIncludeEps] = useState(true)
  const [includeSingles, setIncludeSingles] = useState(true)
  // isAnalyzing, analysisProgress, analysisType, tmdbApiKeySet, analysis handlers: see useAnalysisManager hook below

  // Sync drill-down state to URL hash (web mode only)
  useEffect(() => {
    if (!isWebModeFlag) return
    replaceHash(stateToHash({
      view: 'library',
      tab: view,
      showTitle: selectedShow || undefined,
      seasonNumber: selectedSeason ?? undefined,
      artistId: selectedArtist?.id,
      albumId: selectedAlbum?.id,
      mediaId: selectedMediaId ?? undefined,
    }))
  }, [isWebModeFlag, view, selectedShow, selectedSeason, selectedArtist?.id, selectedAlbum?.id, selectedMediaId])

  // Collection modal state + helpers (extracted hook)
  const {
    showCollectionModal, setShowCollectionModal,
    selectedCollection, setSelectedCollection,
    getCollectionForMovie,
    ownedMoviesForSelectedCollection,
  } = useCollections(paginatedMovies, movieCollections)

  // matchFixModal, selectedMissingItem, handleRescanItem provided by useMediaActions hook (below pagination functions)

  // Active source libraries (to determine which library types exist)
  const [activeSourceLibraries, setActiveSourceLibraries] = useState<Array<{ id: string; name: string; type: string }>>([])
   
  const [_librariesLoading, setLibrariesLoading] = useState(false)

  // Libraries of the current view type (for library filter dropdown)
  const currentTypeLibraries = useMemo(() =>
    activeSourceLibraries.filter(lib =>
      view === 'movies' ? lib.type === 'movie' :
      view === 'tv' ? lib.type === 'show' :
      lib.type === 'music'
    ), [activeSourceLibraries, view])

  // Reset library filter when view or source changes
  useEffect(() => {
    setActiveLibraryId(null)
  }, [view, activeSourceId])

  // Handle navigation state restore (back/forward from history stack)
  useEffect(() => {
    const handleRestore = (e: Event) => {
      const state = (e as CustomEvent).detail
      if (!state || state.view !== 'library') return

      // Restore TV state
      setSelectedShow(state.selectedShow ?? null)
      setSelectedSeason(state.selectedSeason ?? null)

      // Restore Music state
      if (state.selectedArtist?.id) {
        const artist = musicArtists.find((a: { id?: number }) => a.id === state.selectedArtist.id)
        setSelectedArtist(artist || null)
      } else {
        setSelectedArtist(null)
      }

      if (state.selectedAlbum?.id) {
        const album = musicAlbums.find((a: { id?: number }) => a.id === state.selectedAlbum.id)
        setSelectedAlbum(album || null)
        if (album?.id) {
          window.electronAPI.musicGetTracksByAlbum(album.id).then((tracks: unknown[]) => { if (mountedRef.current) setAlbumTracks(tracks as never[]) })
        }
      } else {
        setSelectedAlbum(null)
        setAlbumTracks([])
        setSelectedAlbumCompleteness(null)
      }
    }
    window.addEventListener('navigate-restore', handleRestore)
    return () => window.removeEventListener('navigate-restore', handleRestore)
  }, [musicArtists, musicAlbums, selectedArtist, selectedAlbum])

  // Handle initialTab prop from dashboard navigation
  useEffect(() => {
    if (initialTab) {
      switchView(initialTab)
    }
  }, [initialTab, switchView])

  // Sync view with external libraryTab prop (one-way: prop → state)
  // Only set the view — don't call switchView() which clears selections,
  // because pendingNavigation may have just set them (race condition).
  useEffect(() => {
    if (libraryTab && libraryTab !== view) {
      setView(libraryTab)
      setAlphabetFilter(getAlphabetFilter(libraryTab))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libraryTab])
  // Note: Removed auto-notify effect to break bidirectional sync loop
  // Parent is notified only via explicit user tab clicks (see handleTabClick)

  // Notify parent when auto-refresh state changes
  useEffect(() => {
    onAutoRefreshChange?.(isAutoRefreshing)
  }, [isAutoRefreshing, onAutoRefreshChange])

  // Load libraries for active source - only include enabled libraries
  // This ensures unchecked libraries don't appear in the top menu bar
  const loadActiveSourceLibraries = useCallback(async () => {
    if (activeSourceId) {
      setLibrariesLoading(true)
      try {
        // Use getLibrariesWithStatus to get enabled status, then filter
        const libsWithStatus = await window.electronAPI.sourcesGetLibrariesWithStatus(activeSourceId)
        const enabledLibs = libsWithStatus.filter(lib => lib.isEnabled)
        setActiveSourceLibraries(enabledLibs)
      } catch (err) {
        console.error('Failed to load active source libraries:', err)
        // Don't reset to empty on error - keep previous libraries visible
        // This prevents buttons from disappearing when a connection check fails
      } finally {
        setLibrariesLoading(false)
      }
    } else {
      setActiveSourceLibraries([])
      setLibrariesLoading(false)
    }
  }, [activeSourceId])

  useEffect(() => {
    loadActiveSourceLibraries()
  }, [loadActiveSourceLibraries])

  // Event listeners and initial data load placed after pagination functions (see below)


  // Compute which library types exist for the active source
  // When a source is selected, check its actual library types
  // When no source is selected (all sources), check global stats
  const hasMovies = activeSourceId
    ? activeSourceLibraries.some(lib => lib.type === 'movie')
    : (stats?.totalMovies ?? 0) > 0
  const hasTV = activeSourceId
    ? activeSourceLibraries.some(lib => lib.type === 'show')
    : (stats?.totalShows ?? 0) > 0
  const hasMusic = activeSourceId
    ? activeSourceLibraries.some(lib => lib.type === 'music')
    : (musicStats?.totalArtists ?? 0) > 0

  // Auto-switch view if current view has no content (only on initial load)
  useEffect(() => {
    // Only auto-switch once to prevent loops
    if (!loading && !hasAutoSwitchedRef.current) {
      if (view === 'movies' && !hasMovies) {
        if (hasTV) switchView('tv')
        else if (hasMusic) switchView('music')
      } else if (view === 'tv' && !hasTV) {
        if (hasMovies) switchView('movies')
        else if (hasMusic) switchView('music')
      } else if (view === 'music' && !hasMusic) {
        if (hasMovies) switchView('movies')
        else if (hasTV) switchView('tv')
      }
      // Mark as done after checking (even if no switch needed)
      if (hasMovies || hasTV || hasMusic) {
        hasAutoSwitchedRef.current = true
      }
    }
  }, [hasMovies, hasTV, hasMusic, view, loading, switchView])

  const loadStats = async (sourceId?: string) => {
    try {
      const libraryStats = await window.electronAPI.getLibraryStats(sourceId || undefined)
      setStats(libraryStats)
      setLoadError(null)
    } catch (err) {
      console.warn('Failed to load library stats:', err)
      setLoadError('Failed to load library data. Check your source connection.')
    }
  }

  // Load completeness data (non-blocking background load)
  const loadCompletenessData = async () => {
    try {
      const [seriesData, collectionsData, , , collectionExclusions, seriesExclusions, emptySeasonsSetting, theatricalLagSetting] = await Promise.all([
        window.electronAPI.seriesGetAll(activeSourceId || undefined),
        window.electronAPI.collectionsGetAll(activeSourceId || undefined),
        window.electronAPI.seriesGetStats(),
        window.electronAPI.collectionsGetStats(),
        window.electronAPI.getExclusions('collection_movie'),
        window.electronAPI.getExclusions('series_episode'),
        window.electronAPI.getSetting(SETTING_KEYS.exclude_empty_seasons),
        window.electronAPI.getSetting(SETTING_KEYS.collection_theatrical_lag_days),
      ])
      const excludeEmptySeasons = emptySeasonsSetting === 'true'
      const theatricalLagDays = parseInt((theatricalLagSetting as string) || '0', 10) || 0

      // Build exclusion lookup sets
      const excludedCollectionMovies = new Set(collectionExclusions.map((e: { parent_key: string | null; reference_key: string | null }) => `${e.parent_key}:${e.reference_key}`))
      const excludedSeriesEpisodes = new Set(seriesExclusions.map((e: { parent_key: string | null; reference_key: string | null }) => `${e.parent_key}:${e.reference_key}`))

      // Filter collections using shared utility
      const theatricalCutoff = buildTheatricalCutoff(theatricalLagDays)
      const filteredCollections = (collectionsData as MovieCollectionData[])
        .map(c => applyCollectionFilters(c, excludedCollectionMovies, theatricalCutoff))
        .filter(c => c.total_movies > 1)
      setMovieCollections(filteredCollections)

      // Filter series using shared utility
      const seriesMap = new Map<string, SeriesCompletenessData>()
      ;(seriesData as SeriesCompletenessData[]).forEach(s => {
        seriesMap.set(s.series_title, applySeriesFilters(s, excludedSeriesEpisodes, excludeEmptySeasons))
      })
      setSeriesCompleteness(seriesMap)

      // Compute stats from filtered data so dismissed items are excluded
      const seriesEntries = Array.from(seriesMap.values())
      setSeriesStats({
        totalSeries: seriesEntries.length,
        completeSeries: seriesEntries.filter(s => (s.missing_episodes || []).length === 0).length,
        incompleteSeries: seriesEntries.filter(s => (s.missing_episodes || []).length > 0).length,
        totalMissingEpisodes: seriesEntries.reduce((sum, s) => sum + (s.missing_episodes || []).length, 0),
        averageCompleteness: seriesEntries.length > 0
          ? Math.round(seriesEntries.reduce((sum, s) => sum + (s.completeness_percentage || 0), 0) / seriesEntries.length)
          : 0,
      })
      setCollectionStats({
        total: filteredCollections.length,
        complete: filteredCollections.filter(c => c.completeness_percentage >= 100).length,
        incomplete: filteredCollections.filter(c => c.completeness_percentage < 100).length,
        totalMissing: filteredCollections.reduce((sum, c) => sum + (c.missing_movies || []).length, 0),
        avgCompleteness: filteredCollections.length > 0
          ? Math.round(filteredCollections.reduce((sum, c) => sum + c.completeness_percentage, 0) / filteredCollections.length)
          : 0,
      })
    } catch (err) {
      console.warn('Failed to load completeness data:', err)
    }
  }

  // Analysis state + handlers (extracted hook)
  const {
    isAnalyzing, setIsAnalyzing,
    analysisProgress, setAnalysisProgress,
    analysisType, setAnalysisType,
    tmdbApiKeySet, setTmdbApiKeySet,
    handleAnalyzeSeries, handleAnalyzeCollections, handleAnalyzeMusic,
    handleAnalyzeSingleSeries, handleCancelAnalysis, checkTmdbApiKey,
  } = useAnalysisManager({ sources, activeSourceId, activeSourceLibraries, loadCompletenessData })

  // Load music stats (non-blocking background load)
  const loadMusicData = async () => {
    try {
      const mStats = await window.electronAPI.musicGetStats(activeSourceId || undefined, activeLibraryId || undefined)
      setMusicStats(mStats as MusicStats)
    } catch (err) {
      console.warn('Failed to load music stats:', err)
    }
    // Reload paginated artists and albums when music data refreshes
    loadPaginatedArtists(true)
    loadPaginatedAlbums(true)

    // Refresh selected artist to update track/album counts in subtitle
    if (selectedArtist?.id) {
      try {
        const artists = await window.electronAPI.musicGetArtists({ sourceId: activeSourceId || undefined })
        const fresh = (artists as MusicArtist[]).find(a => a.id === selectedArtist.id)
        if (fresh) setSelectedArtist(fresh)
      } catch { /* ignore */ }
    }
  }

  // Trigger server-side track loading when tracks tab is active and filters change
  useEffect(() => {
    if (view === 'music' && musicViewMode === 'tracks') {
      loadPaginatedTracks(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, musicViewMode, activeSourceId, activeLibraryId, searchQuery, trackSortColumn, trackSortDirection])

  // Trigger server-side artist loading when artists tab is active and filters change
  useEffect(() => {
    if (view === 'music' && musicViewMode === 'artists') {
      loadPaginatedArtists(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, musicViewMode, activeSourceId, activeLibraryId, searchQuery, alphabetFilter])

  // Trigger server-side album loading when albums tab is active and filters change
  useEffect(() => {
    if (view === 'music' && (musicViewMode === 'albums' || selectedArtist)) {
      loadPaginatedAlbums(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, musicViewMode, activeSourceId, activeLibraryId, searchQuery, albumSortColumn, albumSortDirection, selectedArtist, alphabetFilter])

  // Trigger server-side movie loading when movies view is active and filters change
  useEffect(() => {
    if (view === 'movies') {
      loadPaginatedMovies(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, activeSourceId, activeLibraryId, debouncedTierFilter, debouncedQualityFilter, searchQuery, alphabetFilter])

  // Trigger server-side TV show loading when TV view is active and filters change
  useEffect(() => {
    if (view === 'tv') {
      loadPaginatedShows(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, activeSourceId, activeLibraryId, searchQuery, alphabetFilter])

  // Load episodes when a show is selected
  useEffect(() => {
    if (selectedShow) {
      loadSelectedShowEpisodes(selectedShow)
    } else {
      setSelectedShowEpisodes([])
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedShow, loadSelectedShowEpisodes])

  // Event listeners and initial data load placed after loadMusicCompletenessData (see below)

  // Load tracks for a specific album
  const loadAlbumTracks = async (albumId: number) => {
    try {
      const tracks = await window.electronAPI.musicGetTracksByAlbum(albumId)
      setAlbumTracks(tracks as MusicTrack[])
    } catch (err) {
      console.warn('Failed to load album tracks:', err)
      setAlbumTracks([])
    }
  }

  // Load album completeness data
  const loadAlbumCompleteness = async (albumId: number) => {
    try {
      const completeness = await window.electronAPI.musicGetAlbumCompleteness(albumId)
      setSelectedAlbumCompleteness(completeness as AlbumCompletenessData | null)
    } catch (err) {
      console.warn('Failed to load album completeness:', err)
      setSelectedAlbumCompleteness(null)
    }
  }

  // Analyze a single album for missing tracks
  const analyzeAlbumCompleteness = async (albumId: number) => {
    try {
      console.log(`[MediaBrowser] Analyzing album ${albumId} for missing tracks...`)
      const result = await window.electronAPI.musicAnalyzeAlbumTrackCompleteness(albumId)
      console.log(`[MediaBrowser] Analysis result:`, result)

      // Reload selected album completeness if this is the selected album
      await loadAlbumCompleteness(albumId)

      // Also reload the all album completeness map for the grid view badges
      const albumCompletenessData = await window.electronAPI.musicGetAllAlbumCompleteness() as AlbumCompletenessData[]
      const albumCompletenessMap = new Map<number, AlbumCompletenessData>()
      albumCompletenessData.forEach(c => {
        albumCompletenessMap.set(c.album_id, c)
      })
      setAllAlbumCompleteness(albumCompletenessMap)
    } catch (err) {
      console.error('Failed to analyze album completeness:', err)
    }
  }

  // Analyze a single artist for missing albums (queued via task queue)
  const analyzeArtistCompleteness = async (artistId: number) => {
    try {
      // Look up artist name for the task label
      const artist = musicArtists.find(a => a.id === artistId)
      const artistName = artist?.name || `Artist #${artistId}`
      await window.electronAPI.taskQueueAddTask({
        type: 'music-completeness',
        label: `Analyze ${artistName}`,
        artistId,
      })
    } catch (err) {
      console.error('Failed to queue artist completeness analysis:', err)
    }
  }

  // Media actions (match fix modal, missing item popup, rescan) — extracted hook
  const reloadAfterRescan = useCallback(async () => {
    loadPaginatedMovies(true)
    loadPaginatedShows(true)
    if (selectedShow) await loadSelectedShowEpisodes(selectedShow)
  }, [loadPaginatedMovies, loadPaginatedShows, selectedShow, loadSelectedShowEpisodes])

  const {
    matchFixModal, setMatchFixModal,
    selectedMissingItem, setSelectedMissingItem,
    handleRescanItem,
  } = useMediaActions({ selectedMediaId, loadMedia: reloadAfterRescan, setDetailRefreshKey })

  // Dismiss handlers (extracted hook)
  const {
    handleDismissUpgrade,
    handleDismissMissingEpisode,
    handleDismissMissingSeason,
    handleDismissCollectionMovie,
    handleDismissAllMissingInCollection,
    handleDismissMissingAlbum,
    handleDismissMissingItem,
  } = useDismissHandlers({
    setPaginatedMovies, setSelectedShowEpisodes,
    seriesCompleteness, setSeriesCompleteness,
    selectedCollection, setSelectedCollection, setMovieCollections,
    setArtistCompleteness,
    selectedMissingItem, setSelectedMissingItem, addToast,
  })

  // Load music completeness data
  // Optional overrides allow callers to pass fresh EP/Singles values to avoid stale state
  const loadMusicCompletenessData = async (overrideEps?: boolean, overrideSingles?: boolean) => {
    try {
      const [completenessData, albumExclusions] = await Promise.all([
        window.electronAPI.musicGetAllArtistCompleteness() as Promise<ArtistCompletenessData[]>,
        window.electronAPI.getExclusions('artist_album'),
      ])

      // Build exclusion lookup set (by musicbrainz_id stored as ref_key)
      const excludedAlbumIds = new Set(albumExclusions.map((e: { reference_key: string | null }) => e.reference_key ?? null))

      // Filter excluded albums from missing lists
      const filterMissingJson = (json: string | undefined): string => {
        try {
          const parsed = JSON.parse(json || '[]') as Array<{ musicbrainz_id?: string }>
          return JSON.stringify(parsed.filter(item => !excludedAlbumIds.has(item.musicbrainz_id ?? null)))
        } catch { return json || '[]' }
      }

      // Index by artist name, filtering exclusions
      const completenessMap = new Map<string, ArtistCompletenessData>()
      completenessData.forEach(c => {
        completenessMap.set(c.artist_name, {
          ...c,
          missing_albums: filterMissingJson(c.missing_albums),
          missing_eps: filterMissingJson(c.missing_eps),
          missing_singles: filterMissingJson(c.missing_singles),
        })
      })
      setArtistCompleteness(completenessMap)

      // Load album completeness data
      const albumCompletenessData = await window.electronAPI.musicGetAllAlbumCompleteness() as AlbumCompletenessData[]
      const albumCompletenessMap = new Map<number, AlbumCompletenessData>()
      albumCompletenessData.forEach(c => {
        albumCompletenessMap.set(c.album_id, c)
      })
      setAllAlbumCompleteness(albumCompletenessMap)

      // Calculate stats with real-time EP/Singles filtering
      const effectiveEps = overrideEps ?? includeEps
      const effectiveSingles = overrideSingles ?? includeSingles
      const freshStats = await window.electronAPI.musicGetStats(activeSourceId || undefined, activeLibraryId || undefined) as MusicStats | null
      const totalArtists = freshStats?.totalArtists ?? completenessData.length
      const analyzedArtists = completenessData.length

      // Recalculate completeness from raw counts using current settings
      let completeArtists = 0
      let totalMissingAlbums = 0
      let totalPctSum = 0
      for (const c of completenessData) {
        const totalItems = (c.total_albums || 0) * 3
          + (effectiveEps ? (c.total_eps || 0) * 2 : 0)
          + (effectiveSingles ? (c.total_singles || 0) : 0)
        const ownedItems = (c.owned_albums || 0) * 3
          + (effectiveEps ? (c.owned_eps || 0) * 2 : 0)
          + (effectiveSingles ? (c.owned_singles || 0) : 0)
        const pct = totalItems > 0 ? Math.round((ownedItems / totalItems) * 100) : 100
        totalPctSum += pct
        if (pct >= 100) completeArtists++

        const missingAlbumCount = Math.max(0, (c.total_albums || 0) - (c.owned_albums || 0))
        const missingEpCount = effectiveEps ? Math.max(0, (c.total_eps || 0) - (c.owned_eps || 0)) : 0
        const missingSingleCount = effectiveSingles ? Math.max(0, (c.total_singles || 0) - (c.owned_singles || 0)) : 0
        totalMissingAlbums += missingAlbumCount + missingEpCount + missingSingleCount
      }
      const incompleteArtists = analyzedArtists - completeArtists

      const avgCompleteness = analyzedArtists > 0
        ? Math.round(totalPctSum / analyzedArtists)
        : 0

      setMusicCompletenessStats({
        totalArtists,
        analyzedArtists,
        completeArtists,
        incompleteArtists,
        totalMissingAlbums,
        averageCompleteness: avgCompleteness,
      })
    } catch (err) {
      console.warn('Failed to load music completeness data:', err)
    }
  }

  // Reload media callback for event-driven updates
  const reloadMediaForEvents = useCallback(async () => {
    loadPaginatedMovies(true)
    loadPaginatedShows(true)
    if (selectedShow) loadSelectedShowEpisodes(selectedShow)
  }, [loadPaginatedMovies, loadPaginatedShows, selectedShow, loadSelectedShowEpisodes])

  // Load EP/Singles inclusion settings
  const loadEpSingleSettings = useCallback(async () => {
    const [epsVal, singlesVal] = await Promise.all([
      window.electronAPI.getSetting(SETTING_KEYS.completeness_include_eps),
      window.electronAPI.getSetting(SETTING_KEYS.completeness_include_singles),
    ])
    setIncludeEps((epsVal as string) !== 'false')
    setIncludeSingles((singlesVal as string) !== 'false')
  }, [])

  // Event listeners: analysis progress, library updates, auto-refresh, task queue, scan completion (extracted hook)
  useLibraryEventListeners({
    activeSourceId,
    scanProgressSize: scanProgress.size,
    loadMedia: reloadMediaForEvents,
    loadStats,
    loadCompletenessData,
    loadMusicData,
    loadMusicCompletenessData,
    loadActiveSourceLibraries,
    loadEpSingleSettings,
    setIsAnalyzing, setAnalysisType, setAnalysisProgress,
    setTmdbApiKeySet, setIsAutoRefreshing,
    setActiveSource, markLibraryAsNew, addToast,
  })

  // Initial data load + reload on source change
  useEffect(() => {
    loadStats(activeSourceId || undefined).then(() => {
      hasInitialLoadRef.current = true
    }).catch(() => { /* error already set in loadStats */ }).finally(() => {
      setLoading(false)
    })
    loadCompletenessData()
    loadMusicData()
    // Defer music completeness to music tab — saves ~1.4MB on movies/TV views
    if (view === 'music') {
      loadMusicCompletenessData()
    }
    loadEpSingleSettings()
    checkTmdbApiKey()
    // Load per-tab view preferences (delegated to useViewPreferences hook)
    if (!viewPrefsLoadedRef.current) {
      loadViewPrefs(view)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSourceId])

  // Apply per-tab view preferences when switching tabs
  useEffect(() => {
    if (!viewPrefsLoadedRef.current) return
    loadViewPrefs(view)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  // Load music completeness on-demand when switching to music tab
  useEffect(() => {
    if (view === 'music' && artistCompleteness.size === 0) {
      loadMusicCompletenessData()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  // getCollectionForMovie, getOwnedMoviesForCollection, ownedMoviesForSelectedCollection
  // provided by useCollections hook above

  // Organize selected show's episodes into seasons (on-demand when show is clicked)
  const selectedShowData = useMemo((): TVShow | null => {
    if (!selectedShow || selectedShowEpisodes.length === 0) return null

    const seasons = new Map<number, TVSeason>()
    selectedShowEpisodes.forEach(episode => {
      const seasonNum = episode.season_number || 0
      if (!seasons.has(seasonNum)) {
        seasons.set(seasonNum, {
          seasonNumber: seasonNum,
          episodes: [],
          posterUrl: episode.season_poster_url
        })
      }
      const season = seasons.get(seasonNum)!
      if (!season.posterUrl && episode.season_poster_url) {
        season.posterUrl = episode.season_poster_url
      }
      season.episodes.push(episode)
    })
    // Sort episodes within seasons
    seasons.forEach(season => {
      season.episodes.sort((a, b) => (a.episode_number || 0) - (b.episode_number || 0))
    })

    // Get art_url from episodes first, fall back to show summary
    const showSummary = paginatedShows.find(s => s.series_title === selectedShow)
    const artUrl = selectedShowEpisodes[0]?.art_url || showSummary?.art_url

    return {
      title: selectedShow,
      poster_url: selectedShowEpisodes[0]?.poster_url,
      art_url: artUrl,
      seasons
    }
  }, [selectedShow, selectedShowEpisodes, paginatedShows])

  // Desktop backdrop: notify parent of active backdrop URL
  useEffect(() => {
    if (isMobile || !onBackdropChange) return
    const url = selectedShow
      ? (selectedShowData?.art_url || selectedShowData?.poster_url || null)
      : selectedArtist
        ? (selectedArtist.art_url || selectedArtist.thumb_url || null)
        : null
    onBackdropChange(url)
  }, [isMobile, selectedShow, selectedShowData, selectedArtist, onBackdropChange])

  const filterItem = useCallback((item: MediaItem): boolean => {
    // Search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      const title = item.title.toLowerCase()
      const seriesTitle = (item.series_title || '').toLowerCase()
      if (!title.includes(query) && !seriesTitle.includes(query)) {
        return false
      }
    }

    // Tier filter (use debounced value)
    if (debouncedTierFilter !== 'all' && item.quality_tier !== debouncedTierFilter) return false

    // Quality filter (use debounced value)
    if (debouncedQualityFilter !== 'all') {
      const tierQuality = (item.tier_quality || 'MEDIUM').toLowerCase()
      if (tierQuality !== debouncedQualityFilter) return false
    }

    return true
  }, [searchQuery, debouncedTierFilter, debouncedQualityFilter])

  // Alphabet navigation — server-side filter for desktop, offset-jump for mobile
  const scrollToLetter = useCallback((letter: string | null) => {
    setAlphabetFilterForView(view, letter)
    const container = scrollContainerRef.current
    if (container) container.scrollTop = 0
  }, [setAlphabetFilterForView, view])

  // Mobile scrubber: jump to letter offset without filtering
  const handleMobileScrubLetter = useCallback(async (letter: string | null) => {
    if (!letter) {
      // Reset to beginning
      if (view === 'movies') loadPaginatedMovies(true, 0)
      else if (view === 'tv') loadPaginatedShows(true, 0)
      else if (view === 'music') {
        if (musicViewMode === 'albums') loadPaginatedAlbums(true, 0)
        else loadPaginatedArtists(true, 0)
      }
      const container = scrollContainerRef.current
      if (container) container.scrollTop = 0
      return
    }

    const tableMap = { movies: 'movies', tv: 'tvshows', music: musicViewMode === 'albums' ? 'albums' : 'artists' } as const
    const table = tableMap[view]

    try {
      const offset = await window.electronAPI.getLetterOffset({
        table,
        letter,
        sourceId: activeSourceId || undefined,
      })

      // Load from that offset
      if (view === 'movies') await loadPaginatedMovies(true, offset)
      else if (view === 'tv') await loadPaginatedShows(true, offset)
      else if (view === 'music') {
        if (musicViewMode === 'albums') await loadPaginatedAlbums(true, offset)
        else await loadPaginatedArtists(true, offset)
      }

      // Scroll to top since we just loaded from the letter's position
      const container = scrollContainerRef.current
      if (container) container.scrollTop = 0
    } catch {
      // Fallback: just scroll to top
      const container = scrollContainerRef.current
      if (container) container.scrollTop = 0
    }
  }, [view, musicViewMode, activeSourceId, loadPaginatedMovies, loadPaginatedShows, loadPaginatedArtists, loadPaginatedAlbums])

  // Compute which letters have items for the current view (to dim empty letters)
  // Movies are now loaded from the server pre-filtered/sorted/paginated
  const movies = paginatedMovies

  // Global search results for live preview (searches all content types)
  const globalSearchResults = useMemo(() => {
    if (!searchInput.trim() || searchInput.length < 2) return { movies: [], tvShows: [], episodes: [], artists: [], albums: [], tracks: [] }

    const query = searchInput.toLowerCase()
    const maxResults = 5 // Max results per category

    // Search movies (from loaded pages)
    const movieResults = paginatedMovies
      .filter(item => item.title.toLowerCase().includes(query))
      .slice(0, maxResults)
      .map(item => ({
        id: item.id,
        title: item.title,
        year: item.year,
        poster_url: item.poster_url,
        needs_upgrade: item.needs_upgrade || item.tier_quality === 'LOW',
        type: 'movie' as const
      }))

    // Search TV shows (from loaded pages)
    const tvResults = paginatedShows
      .filter(show => show.series_title.toLowerCase().includes(query))
      .slice(0, maxResults)
      .map(show => ({
        id: show.series_title,
        title: show.series_title,
        poster_url: show.poster_url,
        type: 'tv' as const
      }))

    // Search episodes (from currently selected show only)
    const episodeResults = selectedShowEpisodes
      .filter(item => (
        item.title.toLowerCase().includes(query) ||
        (item.series_title && item.series_title.toLowerCase().includes(query))
      ))
      .slice(0, maxResults)
      .map(item => ({
        id: item.id,
        title: item.title,
        series_title: item.series_title,
        season_number: item.season_number,
        episode_number: item.episode_number,
        thumb_url: item.episode_thumb_url || item.season_poster_url || item.poster_url,
        needs_upgrade: item.needs_upgrade || item.tier_quality === 'LOW',
        type: 'episode' as const
      }))

    // Search music artists
    const artistResults = musicArtists
      .filter(artist => artist.name.toLowerCase().includes(query))
      .slice(0, maxResults)
      .map(artist => ({
        id: artist.id,
        title: artist.name,
        thumb_url: artist.thumb_url,
        type: 'artist' as const
      }))

    // Search music albums
    const albumResults = musicAlbums
      .filter(album =>
        album.title.toLowerCase().includes(query) ||
        album.artist_name.toLowerCase().includes(query)
      )
      .slice(0, maxResults)
      .map(album => ({
        id: album.id,
        title: album.title,
        subtitle: album.artist_name,
        year: album.year,
        thumb_url: album.thumb_url,
        needs_upgrade: false,
        type: 'album' as const
      }))

    return {
      movies: movieResults,
      tvShows: tvResults,
      episodes: episodeResults,
      artists: artistResults,
      albums: albumResults,
      tracks: searchTrackResults
    }
  }, [searchInput, paginatedMovies, paginatedShows, selectedShowEpisodes, musicArtists, musicAlbums, searchTrackResults])

  // Async track search for global search dropdown (server-side query since tracks are paginated)
  useEffect(() => {
    if (searchTrackTimerRef.current) clearTimeout(searchTrackTimerRef.current)
    const query = searchInput.trim().toLowerCase()
    if (!query || query.length < 2) {
      setSearchTrackResults([])
      return
    }
    searchTrackTimerRef.current = setTimeout(async () => {
      try {
        const filters: Record<string, unknown> = { searchQuery: query, limit: 5, offset: 0 }
        if (activeSourceId) filters.sourceId = activeSourceId
        const tracks = await window.electronAPI.musicGetTracks(filters) as MusicTrack[]
        setSearchTrackResults(tracks.map(track => {
          const album = musicAlbums.find(a => a.id === track.album_id)
          return {
            id: track.id,
            title: track.title,
            album_id: track.album_id || 0,
            album_title: album?.title,
            artist_name: album?.artist_name,
            thumb_url: album?.thumb_url,
            needs_upgrade: !track.is_lossless && !track.is_hi_res,
            type: 'track' as const
          }
        }))
      } catch {
        setSearchTrackResults([])
      }
    }, 200)
    return () => { if (searchTrackTimerRef.current) clearTimeout(searchTrackTimerRef.current) }
  }, [searchInput, activeSourceId, musicAlbums])

  const hasSearchResults = globalSearchResults.movies.length > 0 ||
    globalSearchResults.tvShows.length > 0 ||
    globalSearchResults.episodes.length > 0 ||
    globalSearchResults.artists.length > 0 ||
    globalSearchResults.albums.length > 0 ||
    globalSearchResults.tracks.length > 0

  // Flatten search results for keyboard navigation
  const flattenedResults = useMemo(() => {
    const results: Array<{ type: 'movie' | 'tv' | 'episode' | 'artist' | 'album' | 'track'; id: number | string; extra?: { series_title?: string; album_id?: number } }> = []
    globalSearchResults.movies.forEach(m => results.push({ type: 'movie', id: m.id }))
    globalSearchResults.tvShows.forEach(s => results.push({ type: 'tv', id: s.id }))
    globalSearchResults.episodes.forEach(e => results.push({ type: 'episode', id: e.id, extra: { series_title: e.series_title } }))
    globalSearchResults.artists.forEach(a => results.push({ type: 'artist', id: a.id }))
    globalSearchResults.albums.forEach(a => results.push({ type: 'album', id: a.id }))
    globalSearchResults.tracks.forEach(t => results.push({ type: 'track', id: t.id, extra: { album_id: t.album_id } }))
    return results
  }, [globalSearchResults])

  // Reset search result index when search input changes
  useEffect(() => {
    setSearchResultIndex(-1)
  }, [searchInput])

  // Keyboard navigation for search results
  const handleSearchKeyDown = (e: React.KeyboardEvent) => {
    if (!showSearchResults || !hasSearchResults) return

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setSearchResultIndex(prev =>
          prev < flattenedResults.length - 1 ? prev + 1 : 0
        )
        break
      case 'ArrowUp':
        e.preventDefault()
        setSearchResultIndex(prev =>
          prev > 0 ? prev - 1 : flattenedResults.length - 1
        )
        break
      case 'Enter':
        e.preventDefault()
        if (searchResultIndex >= 0 && searchResultIndex < flattenedResults.length) {
          const result = flattenedResults[searchResultIndex]
          handleSearchResultClick(result.type, result.id, result.extra)
        }
        break
      case 'Escape':
        e.preventDefault()
        setShowSearchResults(false)
        setSearchResultIndex(-1)
        searchInputRef.current?.blur()
        break
    }
  }

  // Handle clicking outside search results to close
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node
      const inSearchBox = searchContainerRef.current?.contains(target)
      const inDropdown = searchDropdownRef.current?.contains(target)
      if (!inSearchBox && !inDropdown) {
        setShowSearchResults(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Handle search result selection
  const handleSearchResultClick = (type: 'movie' | 'tv' | 'episode' | 'artist' | 'album' | 'track', id: number | string, extra?: { series_title?: string; album_id?: number }) => {
    setShowSearchResults(false)
    setSearchInput('')

    if (type === 'movie') {
      switchView('movies')
      setSelectedMediaId(id as number)
    } else if (type === 'tv') {
      switchView('tv')
      setSelectedShow(id as string)
      setSelectedSeason(null)
    } else if (type === 'episode') {
      switchView('tv')
      if (extra?.series_title) {
        setSelectedShow(extra.series_title)
      }
      setSelectedMediaId(id as number)
    } else if (type === 'artist') {
      switchView('music')
      setMusicViewMode('artists')
      const artist = musicArtists.find(a => a.id === id)
      if (artist) setSelectedArtist(artist)
    } else if (type === 'album') {
      switchView('music')
      setMusicViewMode('albums')
      const album = musicAlbums.find(a => a.id === id)
      if (album) {
        setSelectedAlbum(album)
        loadAlbumTracks(album.id)
      }
    } else if (type === 'track') {
      switchView('music')
      setMusicViewMode('tracks')
      // If we have the album_id, select that album to show track in context
      if (extra?.album_id) {
        const album = musicAlbums.find(a => a.id === extra.album_id)
        if (album) {
          setSelectedAlbum(album)
          loadAlbumTracks(album.id)
        }
      }
    }
  }

  // Handle navigation from notifications or other sources
  useEffect(() => {
    if (!pendingNavigation) return

    const { type, id, artistName } = pendingNavigation

    console.log('[MediaBrowser] Handling navigation:', pendingNavigation)

    // Use setView() instead of switchView() — switchView clears all selections
    // (selectedArtist, selectedAlbum, etc.) which races with the async lookups below.
    if (type === 'movie') {
      setView('movies')
      setSelectedMediaId(typeof id === 'string' ? parseInt(id, 10) : id)
    } else if (type === 'tv') {
      setView('tv')
      setSelectedShow(typeof id === 'string' ? id : String(id))
      setSelectedSeason(null)
    } else if (type === 'episode') {
      setView('tv')
      if (pendingNavigation.seriesTitle) {
        setSelectedShow(pendingNavigation.seriesTitle)
      }
      if (pendingNavigation.seasonNumber !== undefined) {
        setSelectedSeason(pendingNavigation.seasonNumber)
      }
      setSelectedMediaId(typeof id === 'string' ? parseInt(id, 10) : id)
    } else if (type === 'artist') {
      setView('music')
      setMusicViewMode('artists')
      // Always fetch from server — paginated array may not contain this artist
      const numId = typeof id === 'string' ? parseInt(id, 10) : id
      window.electronAPI.musicGetArtistById(numId).then((a: unknown) => {
        if (a) {
          setSelectedArtist(a as MusicArtist)
        } else if (artistName) {
          return window.electronAPI.musicGetArtists({ searchQuery: artistName, limit: 1, offset: 0 }).then(result => {
            const artists = result as MusicArtist[]
            if (artists.length > 0) setSelectedArtist(artists[0])
          })
        }
      }).catch(err => console.error('Failed to find artist for navigation:', err))
    } else if (type === 'album') {
      setView('music')
      setMusicViewMode('albums')
      // Always fetch from server — paginated array may not contain this album
      const numId = typeof id === 'string' ? parseInt(id, 10) : id
      window.electronAPI.musicGetAlbumById(numId).then((a: unknown) => {
        if (a) { setSelectedAlbum(a as MusicAlbum); loadAlbumTracks((a as MusicAlbum).id) }
      }).catch(err => console.error('Failed to find album for navigation:', err))
    } else if (type === 'track') {
      setView('music')
      setMusicViewMode('albums')
      const numId = typeof id === 'string' ? parseInt(id, 10) : id
      window.electronAPI.musicGetTrackById(numId).then((result: unknown) => {
        const track = result as MusicTrack | null
        if (track?.album_id) {
          window.electronAPI.musicGetAlbumById(track.album_id).then((a: unknown) => {
            if (a) { setSelectedAlbum(a as MusicAlbum); loadAlbumTracks((a as MusicAlbum).id) }
          })
        }
      }).catch(err => console.error('Failed to find track for navigation:', err))
    }

    clearNavigation()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingNavigation])

  if (loading && !hasInitialLoadRef.current) {
    return (
      <div className="rounded-lg border bg-card p-6">
        <div className="flex items-center justify-center">
          <div className="text-muted-foreground">Loading media library...</div>
        </div>
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="rounded-lg border bg-card p-6">
        <div className="rounded-lg border border-destructive bg-destructive/10 p-4">
          <p className="text-destructive">{loadError}</p>
        </div>
      </div>
    )
  }

  // Check if we should show empty state (handled in content area below)
  const showEmptyState = sources.length === 0

  // Mobile detail view — hide controls bar so backdrop can fill to viewport top
  const isMobileDetail = isMobile && (
    (view === 'tv' && selectedShow) ||
    (view === 'music' && (selectedArtist || selectedAlbum))
  )

  return (
    <div className="h-screen flex flex-col">
      {/* Portal target for search dropdown — outside the dark header, inherits app theme */}
      <div ref={searchPortalRef} className="fixed z-9999" />

      {/* Fixed Control Bar - floating header with logo (hidden when global TopBar is used) */}
      {!hideHeader && (
      <header
        id="top-bar"
        className="dark fixed top-4 left-4 right-4 z-100 bg-black rounded-2xl shadow-xl px-4 py-2"
        role="banner"
        aria-label="Main navigation"
      >
        <div className="flex items-center gap-4">
          {/* Left Section: Logo + Search */}
          <div className="flex items-center gap-4 flex-1 min-w-0 overflow-visible">
            {/* Logo - Left */}
            <img src={logoImage} alt="Totality" className="h-8 shrink-0" />

          {/* Search - Flexible width with min/max constraints */}
          <div ref={searchContainerRef} className="relative shrink min-w-24 max-w-80 w-64 overflow-visible" role="combobox" aria-expanded={showSearchResults && hasSearchResults} aria-haspopup="listbox" aria-owns="search-results-listbox">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground z-10" aria-hidden="true" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search all libraries..."
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value)
                setShowSearchResults(true)
              }}
              onFocus={() => setShowSearchResults(true)}
              onKeyDown={handleSearchKeyDown}
              className="w-full pl-10 pr-8 py-2 bg-muted/50 border border-border/50 text-label placeholder:text-muted-foreground focus:outline-hidden focus:ring-2 focus:ring-primary"
              style={{ borderRadius: '9999px' }}
              aria-label="Search all libraries"
              aria-autocomplete="list"
              aria-controls="search-results-listbox"
              aria-activedescendant={searchResultIndex >= 0 ? `search-result-${searchResultIndex}` : undefined}
            />
            {searchInput && (
              <button
                onClick={() => {
                  setSearchInput('')
                  setShowSearchResults(false)
                  setSearchResultIndex(-1)
                }}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-muted-foreground hover:text-foreground z-10 focus:outline-hidden focus:ring-2 focus:ring-primary rounded"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            {/* Search Results Dropdown (portal to theme-aware container outside dark top bar) */}
            {showSearchResults && searchInput.length >= 2 && hasSearchResults && searchPortalRef.current && createPortal(
              <div
                ref={searchDropdownRef}
                id="search-results-listbox"
                role="listbox"
                aria-label="Search results"
                className="bg-card border border-border rounded-lg shadow-2xl overflow-hidden max-h-[400px] overflow-y-auto"
                style={getSearchDropdownStyle()}
              >
                {/* Movies */}
                {globalSearchResults.movies.length > 0 && (
                  <div role="group" aria-labelledby="search-movies-label">
                    <div id="search-movies-label" className="px-3 py-2 text-caption font-semibold text-foreground/70 bg-muted/50 flex items-center gap-2" role="presentation">
                      <Film className="w-3 h-3" aria-hidden="true" />
                      Movies
                    </div>
                    {globalSearchResults.movies.map((movie, idx) => {
                      const flatIndex = idx
                      return (
                        <div
                          key={`movie-${movie.id}`}
                          id={`search-result-${flatIndex}`}
                          role="option"
                          aria-selected={searchResultIndex === flatIndex}
                          onClick={() => handleSearchResultClick('movie', movie.id)}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors text-left cursor-pointer focus:outline-hidden ${
                            searchResultIndex === flatIndex
                              ? 'bg-muted ring-2 ring-inset ring-foreground/30'
                              : 'hover:bg-muted/50'
                          }`}
                        >
                          {movie.poster_url ? (
                            <img src={movie.poster_url} alt="" className="w-8 h-12 object-cover rounded" />
                          ) : (
                            <div className="w-8 h-12 bg-muted rounded flex items-center justify-center">
                              <MoviePlaceholder className="w-6 h-6 text-muted-foreground" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="text-label font-medium truncate" style={{ color: 'hsl(var(--foreground))' }}>{movie.title}</div>
                            {movie.year && <div className="text-caption text-muted-foreground">{movie.year}</div>}
                          </div>
                          {movie.needs_upgrade && (
                            <CircleFadingArrowUp className="w-5 h-5 text-destructive shrink-0" aria-label="Upgrade recommended" />
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* TV Shows */}
                {globalSearchResults.tvShows.length > 0 && (
                  <div role="group" aria-labelledby="search-tv-label">
                    <div id="search-tv-label" className="px-3 py-2 text-caption font-semibold text-foreground/70 bg-muted/50 flex items-center gap-2" role="presentation">
                      <Tv className="w-3 h-3" aria-hidden="true" />
                      TV Shows
                    </div>
                    {globalSearchResults.tvShows.map((show, idx) => {
                      const flatIndex = globalSearchResults.movies.length + idx
                      return (
                        <div
                          key={`tv-${show.id}`}
                          id={`search-result-${flatIndex}`}
                          role="option"
                          aria-selected={searchResultIndex === flatIndex}
                          onClick={() => handleSearchResultClick('tv', show.id)}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors text-left cursor-pointer focus:outline-hidden ${
                            searchResultIndex === flatIndex
                              ? 'bg-muted ring-2 ring-inset ring-foreground/30'
                              : 'hover:bg-muted/50'
                          }`}
                        >
                          {show.poster_url ? (
                            <img src={show.poster_url} alt="" className="w-8 h-12 object-cover rounded" />
                          ) : (
                            <div className="w-8 h-12 bg-muted rounded flex items-center justify-center">
                              <TvPlaceholder className="w-6 h-6 text-muted-foreground" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="text-label font-medium truncate" style={{ color: 'hsl(var(--foreground))' }}>{show.title}</div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Episodes */}
                {globalSearchResults.episodes.length > 0 && (
                  <div role="group" aria-labelledby="search-episodes-label">
                    <div id="search-episodes-label" className="px-3 py-2 text-caption font-semibold text-foreground/70 bg-muted/50 flex items-center gap-2" role="presentation">
                      <Tv className="w-3 h-3" aria-hidden="true" />
                      Episodes
                    </div>
                    {globalSearchResults.episodes.map((episode, idx) => {
                      const flatIndex = globalSearchResults.movies.length + globalSearchResults.tvShows.length + idx
                      return (
                        <div
                          key={`episode-${episode.id}`}
                          id={`search-result-${flatIndex}`}
                          role="option"
                          aria-selected={searchResultIndex === flatIndex}
                          onClick={() => handleSearchResultClick('episode', episode.id, { series_title: episode.series_title })}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors text-left cursor-pointer focus:outline-hidden ${
                            searchResultIndex === flatIndex
                              ? 'bg-muted ring-2 ring-inset ring-foreground/30'
                              : 'hover:bg-muted/50'
                          }`}
                        >
                          {episode.thumb_url ? (
                            <img src={episode.thumb_url} alt="" className="w-12 h-8 object-cover rounded" />
                          ) : (
                            <div className="w-12 h-8 bg-muted rounded flex items-center justify-center">
                              <EpisodePlaceholder className="w-6 h-6 text-muted-foreground" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="text-label font-medium truncate" style={{ color: 'hsl(var(--foreground))' }}>{episode.title}</div>
                            <div className="text-caption text-muted-foreground truncate">
                              {episode.series_title} • S{episode.season_number}E{episode.episode_number}
                            </div>
                          </div>
                          {episode.needs_upgrade && (
                            <CircleFadingArrowUp className="w-4 h-4 text-destructive shrink-0" aria-label="Upgrade recommended" />
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Artists */}
                {globalSearchResults.artists.length > 0 && (
                  <div role="group" aria-labelledby="search-artists-label">
                    <div id="search-artists-label" className="px-3 py-2 text-caption font-semibold text-foreground/70 bg-muted/50 flex items-center gap-2" role="presentation">
                      <User className="w-3 h-3" aria-hidden="true" />
                      Artists
                    </div>
                    {globalSearchResults.artists.map((artist, idx) => {
                      const flatIndex = globalSearchResults.movies.length + globalSearchResults.tvShows.length + globalSearchResults.episodes.length + idx
                      return (
                        <div
                          key={`artist-${artist.id}`}
                          id={`search-result-${flatIndex}`}
                          role="option"
                          aria-selected={searchResultIndex === flatIndex}
                          onClick={() => handleSearchResultClick('artist', artist.id)}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors text-left cursor-pointer focus:outline-hidden ${
                            searchResultIndex === flatIndex
                              ? 'bg-muted ring-2 ring-inset ring-foreground/30'
                              : 'hover:bg-muted/50'
                          }`}
                        >
                          {artist.thumb_url ? (
                            <img src={artist.thumb_url} alt="" className="w-10 h-10 object-cover rounded-full" />
                          ) : (
                            <div className="w-10 h-10 bg-muted rounded-full flex items-center justify-center">
                              <User className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="text-label font-medium truncate" style={{ color: 'hsl(var(--foreground))' }}>{artist.title}</div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Albums */}
                {globalSearchResults.albums.length > 0 && (
                  <div role="group" aria-labelledby="search-albums-label">
                    <div id="search-albums-label" className="px-3 py-2 text-caption font-semibold text-foreground/70 bg-muted/50 flex items-center gap-2" role="presentation">
                      <Disc3 className="w-3 h-3" aria-hidden="true" />
                      Albums
                    </div>
                    {globalSearchResults.albums.map((album, idx) => {
                      const flatIndex = globalSearchResults.movies.length + globalSearchResults.tvShows.length + globalSearchResults.episodes.length + globalSearchResults.artists.length + idx
                      return (
                        <div
                          key={`album-${album.id}`}
                          id={`search-result-${flatIndex}`}
                          role="option"
                          aria-selected={searchResultIndex === flatIndex}
                          onClick={() => handleSearchResultClick('album', album.id)}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors text-left cursor-pointer focus:outline-hidden ${
                            searchResultIndex === flatIndex
                              ? 'bg-muted ring-2 ring-inset ring-foreground/30'
                              : 'hover:bg-muted/50'
                          }`}
                        >
                          {album.thumb_url ? (
                            <img src={album.thumb_url} alt="" className="w-10 h-10 object-cover rounded" />
                          ) : (
                            <div className="w-10 h-10 bg-muted rounded flex items-center justify-center">
                              <Disc3 className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="text-label font-medium truncate" style={{ color: 'hsl(var(--foreground))' }}>{album.title}</div>
                            <div className="text-caption text-muted-foreground truncate">
                              {album.subtitle}{album.year ? ` • ${album.year}` : ''}
                            </div>
                          </div>
                          {album.needs_upgrade && (
                            <CircleFadingArrowUp className="w-5 h-5 text-destructive shrink-0" aria-label="Upgrade recommended" />
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                {/* Tracks */}
                {globalSearchResults.tracks.length > 0 && (
                  <div role="group" aria-labelledby="search-tracks-label">
                    <div id="search-tracks-label" className="px-3 py-2 text-caption font-semibold text-foreground/70 bg-muted/50 flex items-center gap-2" role="presentation">
                      <Music className="w-3 h-3" aria-hidden="true" />
                      Tracks
                    </div>
                    {globalSearchResults.tracks.map((track, idx) => {
                      const flatIndex = globalSearchResults.movies.length + globalSearchResults.tvShows.length + globalSearchResults.episodes.length + globalSearchResults.artists.length + globalSearchResults.albums.length + idx
                      return (
                        <div
                          key={`track-${track.id}`}
                          id={`search-result-${flatIndex}`}
                          role="option"
                          aria-selected={searchResultIndex === flatIndex}
                          onClick={() => handleSearchResultClick('track', track.id, { album_id: track.album_id })}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors text-left cursor-pointer focus:outline-hidden ${
                            searchResultIndex === flatIndex
                              ? 'bg-muted ring-2 ring-inset ring-foreground/30'
                              : 'hover:bg-muted/50'
                          }`}
                        >
                          {track.thumb_url ? (
                            <img src={track.thumb_url} alt="" className="w-10 h-10 object-cover rounded" />
                          ) : (
                            <div className="w-10 h-10 bg-muted rounded flex items-center justify-center">
                              <Music className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="text-label font-medium truncate" style={{ color: 'hsl(var(--foreground))' }}>{track.title}</div>
                            <div className="text-caption text-muted-foreground truncate">
                              {track.album_title}{track.artist_name ? ` • ${track.artist_name}` : ''}
                            </div>
                          </div>
                          {track.needs_upgrade && (
                            <CircleFadingArrowUp className="w-5 h-5 text-destructive shrink-0" aria-label="Upgrade recommended" />
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>,
              searchPortalRef.current
            )}

            {/* No results message (portal to theme-aware container) */}
            {showSearchResults && searchInput.length >= 2 && !hasSearchResults && searchPortalRef.current && createPortal(
              <div className="bg-card border border-border rounded-lg shadow-2xl p-4 text-foreground" style={getSearchDropdownStyle()}>
                <div className="text-label text-muted-foreground text-center">No results found</div>
              </div>,
              searchPortalRef.current
            )}
          </div>
          </div>

          {/* Library Buttons - Centered (hidden when no sources) */}
          {!showEmptyState && (
          <div className="shrink-0" role="tablist" aria-label="Library type">
            <div className="flex gap-1">
                {/* Home Button */}
                {onNavigateHome && (
                  <button
                    onClick={onNavigateHome}
                    className="px-3 py-2 rounded-lg text-label font-medium transition-colors focus:outline-hidden flex items-center gap-2 bg-card text-muted-foreground hover:bg-muted"
                    title="Return to Dashboard"
                    aria-label="Dashboard"
                  >
                    <Home className="w-4 h-4" />
                  </button>
                )}

                {/* Divider */}
                {onNavigateHome && (
                  <div className="w-px bg-border/50 mx-1" />
                )}

                {/* Movies Button - Always visible */}
                <button
                  ref={moviesTabRef}
                  onClick={() => {
                    if (!hasMovies) return
                    switchView('movies')
                    onLibraryTabChange?.('movies')
                    setSelectedShow(null)
                    setSelectedSeason(null)
                    setSelectedArtist(null)
                    setSelectedAlbum(null)
                  }}
                  disabled={!hasMovies}
                  className={`px-4 py-2 rounded-lg text-label font-medium transition-colors focus:outline-hidden flex items-center gap-2 ${
                    view === 'movies'
                      ? 'bg-foreground text-background'
                      : 'bg-card text-muted-foreground hover:bg-muted'
                  } disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-muted/50`}
                  role="tab"
                  aria-selected={view === 'movies'}
                  aria-controls="library-content"
                  aria-disabled={!hasMovies}
                >
                  <Film className="w-4 h-4" />
                  <span>Movies</span>
                </button>

                {/* TV Shows Button - Always visible */}
                <button
                  ref={tvTabRef}
                  onClick={() => {
                    if (!hasTV) return
                    switchView('tv')
                    onLibraryTabChange?.('tv')
                    setSelectedShow(null)
                    setSelectedSeason(null)
                    setSelectedArtist(null)
                    setSelectedAlbum(null)
                  }}
                  disabled={!hasTV}
                  className={`px-4 py-2 rounded-lg text-label font-medium transition-colors focus:outline-hidden flex items-center gap-2 ${
                    view === 'tv'
                      ? 'bg-foreground text-background'
                      : 'bg-card text-muted-foreground hover:bg-muted'
                  } disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-muted/50`}
                  role="tab"
                  aria-selected={view === 'tv'}
                  aria-controls="library-content"
                  aria-disabled={!hasTV}
                >
                  <Tv className="w-4 h-4" />
                  <span>TV Shows</span>
                </button>

                {/* Music Button - Always visible */}
                <button
                  ref={musicTabRef}
                  onClick={() => {
                    if (!hasMusic) return
                    switchView('music')
                    onLibraryTabChange?.('music')
                    setSelectedShow(null)
                    setSelectedSeason(null)
                    setSelectedArtist(null)
                    setSelectedAlbum(null)
                  }}
                  disabled={!hasMusic}
                  className={`px-4 py-2 rounded-lg text-label font-medium transition-colors focus:outline-hidden flex items-center gap-2 ${
                    view === 'music'
                      ? 'bg-foreground text-background'
                      : 'bg-card text-muted-foreground hover:bg-muted'
                  } disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-muted/50`}
                  role="tab"
                  aria-selected={view === 'music'}
                  aria-controls="library-content"
                  aria-disabled={!hasMusic}
                >
                  <Music className="w-4 h-4" />
                  <span>Music</span>
                </button>

                {/* Auto-refresh indicator */}
                {isAutoRefreshing && (
                  <div className="flex items-center gap-1.5 px-2 py-1 text-caption text-muted-foreground" title="Checking for new content...">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    <span>Syncing</span>
                  </div>
                )}
            </div>
          </div>
          )}

          {/* Right Section: Panel Toggle & Settings */}
          <div className="flex items-center justify-end flex-1 gap-2">
            <button
              ref={completenessButtonRef}
              onClick={() => {
                const newState = !showCompletenessPanel
                if (newState) setShowWishlistPanel(false)
                setShowCompletenessPanel(newState)
              }}
              className={`p-2.5 rounded-lg transition-colors flex items-center gap-1 shrink-0 focus:outline-hidden ${
                showCompletenessPanel
                  ? 'bg-foreground text-background'
                  : 'bg-card text-muted-foreground hover:bg-muted'
              }`}
              aria-label={showCompletenessPanel ? 'Hide completeness panel' : 'Show completeness panel'}
              aria-expanded={showCompletenessPanel}
              aria-controls="completeness-panel"
            >
              <Library className="w-4 h-4" aria-hidden="true" />
              {!tmdbApiKeySet && <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: themeAccentColor }} aria-label="API key not configured" />}
            </button>
            <button
              ref={wishlistButtonRef}
              onClick={() => {
                const newState = !showWishlistPanel
                if (newState) setShowCompletenessPanel(false)
                setShowWishlistPanel(newState)
              }}
              className={`p-2.5 rounded-lg transition-colors flex items-center gap-1.5 shrink-0 focus:outline-hidden ${
                showWishlistPanel
                  ? 'bg-foreground text-background'
                  : 'bg-card text-muted-foreground hover:bg-muted'
              }`}
              aria-label={showWishlistPanel ? 'Hide wishlist panel' : 'Show wishlist panel'}
              aria-expanded={showWishlistPanel}
              aria-controls="wishlist-panel"
            >
              <Star className="w-4 h-4" aria-hidden="true" />
              {wishlistCount > 0 && (
                <span
                  className={`text-caption font-medium ${showWishlistPanel ? 'text-primary-foreground' : ''}`}
                  style={showWishlistPanel ? undefined : { color: themeAccentColor }}
                >
                  {wishlistCount}
                </span>
              )}
            </button>
            <ActivityPanel />
            <button
              ref={settingsButtonRef}
              onClick={() => onOpenSettings?.()}
              className="p-2.5 rounded-lg transition-colors shrink-0 bg-card text-muted-foreground hover:bg-muted focus:outline-hidden"
              aria-label="Open settings"
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>
      )}

      {/* Library Content Container - self-contained element */}
      <main
        id="library-content"
        className={`${hideHeader ? 'absolute inset-0' : 'fixed top-[60px] bottom-4'} transition-[left,right,opacity] duration-300 ease-out flex flex-col ${isRefreshing ? 'opacity-60' : 'opacity-100'}`}
        style={hideHeader ? undefined : {
          left: sidebarCollapsed ? '96px' : '288px',
          right: '16px'
        }}
        role="tabpanel"
        aria-label={`${view === 'movies' ? 'Movies' : view === 'tv' ? 'TV Shows' : 'Music'} library`}
      >
        {/* Controls Bar — desktop: static above scroll, mobile: rendered inside scroll container */}
        {!isMobileDetail && !isMobile && <div
          className="shrink-0 py-3 px-4"
        >
          <div className="flex flex-col gap-2">
            {/* Desktop: Row 1: Filters (left) | Separator | View Controls (right) */}
            <div className="flex items-center justify-between">
              {/* Left side: Filters */}
              <div className="flex items-center gap-4">
                {/* Music View Mode Toggle — hidden when viewing artist/album detail */}
                {view === 'music' && !selectedArtist && !selectedAlbum && (
                  <div className="flex items-center gap-2">
                    <span className="text-caption text-muted-foreground">View</span>
                    <div className="flex gap-1">
                      {(['artists', 'albums', 'tracks'] as const).map((mode) => (
                        <button
                          key={mode}
                          onClick={() => {
                            setMusicViewMode(mode)
                            setSelectedArtist(null)
                            setSelectedAlbum(null)
                            setAlbumTracks([])
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-caption transition-colors ${
                            musicViewMode === mode
                              ? 'bg-foreground text-background'
                              : 'bg-card text-muted-foreground hover:bg-muted'
                          }`}
                        >
                          {mode.charAt(0).toUpperCase() + mode.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Library Filter (shown when source has 2+ libraries of current type) */}
                {activeSourceId && currentTypeLibraries.length >= 2 && (
                  <div className="flex items-center gap-2">
                    <span className="text-caption text-muted-foreground">Library</span>
                    <Select
                      inputSize="sm"
                      value={activeLibraryId || ''}
                      onChange={(e) => setActiveLibraryId(e.target.value || null)}
                      className="w-auto"
                    >
                      <option value="">All libraries</option>
                      {currentTypeLibraries.map(lib => (
                        <option key={lib.id} value={lib.id}>{lib.name}</option>
                      ))}
                    </Select>
                  </div>
                )}

                {/* Resolution Tier Filter (movies only) */}
                {view === 'movies' && (
                  <div className="flex items-center gap-2">
                    {!isMobile && <span className="text-caption text-muted-foreground">Resolution</span>}
                    <div className="flex gap-1">
                      {['all', '4K', '1080p', '720p', 'SD'].map((tier) => (
                        <button
                          key={tier}
                          ref={(el) => {
                            if (el) tierFilterRefs.current.set(tier, el)
                            else tierFilterRefs.current.delete(tier)
                          }}
                          onClick={() => setTierFilter(tier as typeof tierFilter)}
                          className={`${isMobile ? 'px-3 py-2 min-h-[44px]' : 'px-2.5 py-1'} rounded-lg text-caption transition-colors focus:outline-hidden ${
                            tierFilter === tier
                              ? 'bg-foreground text-background'
                              : 'bg-card text-muted-foreground hover:bg-muted'
                          }`}
                        >
                          {tier === 'all' ? 'All' : tier}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Divider between Resolution and Quality — desktop only */}
                {view === 'movies' && !isMobile && (
                  <div className="h-6 w-px bg-border/50" />
                )}

                {/* Quality Filter (movies + music tracks) */}
                {(view === 'movies' || (view === 'music' && musicViewMode === 'tracks')) && (
                  <div className="flex items-center gap-2">
                    {!isMobile && <span className="text-caption text-muted-foreground">Quality</span>}
                    <div className="flex gap-1">
                      {['all', 'high', 'medium', 'low'].map((quality) => (
                        <button
                          key={quality}
                          ref={(el) => {
                            if (el) qualityFilterRefs.current.set(quality, el)
                            else qualityFilterRefs.current.delete(quality)
                          }}
                          onClick={() => setQualityFilter(quality as typeof qualityFilter)}
                          className={`${isMobile ? 'px-3 py-2 min-h-[44px]' : 'px-2.5 py-1'} rounded-lg text-caption transition-colors focus:outline-hidden ${
                            qualityFilter === quality
                              ? 'bg-foreground text-background'
                              : 'bg-card text-muted-foreground hover:bg-muted'
                          }`}
                        >
                          {quality.charAt(0).toUpperCase() + quality.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Collections Filter (movies only) */}
                {view === 'movies' && movieCollections.length > 0 && (
                  <>
                    {!isMobile && <div className="h-6 w-px bg-border/50" />}
                    <button
                      onClick={() => setCollectionsOnly(!collectionsOnly)}
                      className={`${isMobile ? 'px-3 py-2 min-h-[44px]' : 'px-2.5 py-1'} rounded-lg text-caption transition-colors focus:outline-hidden flex items-center gap-1.5 ${
                        collectionsOnly
                          ? 'bg-foreground text-background'
                          : 'bg-card text-muted-foreground hover:bg-muted'
                      }`}
                      title="Show only collections"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      Collections
                    </button>
                  </>
                )}
              </div>

              {/* Right side: Scale and View Toggle — hidden on mobile */}
              <div className={`flex items-center gap-3 ml-auto ${isMobile ? 'hidden' : ''}`}>
                {/* Grid Scale Slider */}
                {!(view === 'tv' && selectedShow) &&
                 !(view === 'music' && musicViewMode === 'tracks') &&
                 viewType === 'grid' && (
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min="1"
                      max="7"
                      value={gridScale}
                      onChange={(e) => setGridScale(Number(e.target.value))}
                      className="w-20 h-1 bg-border/50 rounded-lg appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:bg-foreground [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:shadow-md"
                    />
                  </div>
                )}

                {/* View Toggle (Grid/List) */}
                {!(view === 'tv' && selectedShow) &&
                 !(view === 'music' && musicViewMode === 'tracks') && (
                  <div className="flex gap-1">
                    <button
                      ref={gridViewRef}
                      onClick={() => setViewType('grid')}
                      className={`p-1.5 rounded-lg transition-colors focus:outline-hidden ${
                        viewType === 'grid'
                          ? 'bg-foreground text-background'
                          : 'bg-card text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      <Grid3x3 className="w-4 h-4" />
                    </button>
                    <button
                      ref={listViewRef}
                      onClick={() => setViewType('list')}
                      className={`p-1.5 rounded-lg transition-colors focus:outline-hidden ${
                        viewType === 'list'
                          ? 'bg-foreground text-background'
                          : 'bg-card text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      <List className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>

          </div>

        </div>}

        {/* Scrollable Content Area with Alphabet Filter */}
        <div className="flex-1 relative min-h-0">
          {/* Main scrollable content */}
          <div
            ref={scrollContainerRef}
            className={`absolute inset-0 overflow-y-auto scrollbar-visible ${isMobile && !isTablet ? 'px-4 pb-20' : 'px-4 pb-4'} ${isMobile && !isTablet ? '' : 'pr-10'}`}
            style={isMobile && !isTablet && !isMobileDetail ? { paddingTop: 'calc(env(safe-area-inset-top, 0px) + 24px)' } : undefined}
            onScroll={isMobile && isMobileDetail ? (e) => {
              const el = e.currentTarget
              el.style.setProperty('--parallax-y', `${el.scrollTop * 0.4}px`)
            } : undefined}
          >

        {/* Mobile scan banner — shows when tasks are active */}
        {isMobile && !isTablet && !isMobileDetail && <MobileScanBanner queueState={taskQueueState as Parameters<typeof MobileScanBanner>[0]['queueState']} />}

        {/* Mobile controls bar + scan button */}
        {isMobile && !isMobileDetail && (() => {
          const hasMusicToggle = view === 'music' && !selectedArtist && !selectedAlbum
          const hasLibraryDropdown = activeSourceId && currentTypeLibraries.length >= 2
          const hasFilters = view === 'movies' || (view === 'music' && musicViewMode === 'tracks')
          return (
          <div className="pb-2">
            <div className="flex items-center gap-2">
              {/* Music view mode toggle */}
              {hasMusicToggle && (
                <div className="flex gap-1">
                  {(['artists', 'albums', 'tracks'] as const).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => {
                        setMusicViewMode(mode)
                        setSelectedArtist(null)
                        setSelectedAlbum(null)
                        setAlbumTracks([])
                      }}
                      className={`px-3 py-2 min-h-[44px] rounded-lg text-caption transition-colors ${
                        musicViewMode === mode
                          ? 'bg-foreground text-background'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {mode.charAt(0).toUpperCase() + mode.slice(1)}
                    </button>
                  ))}
                </div>
              )}

              {/* Library dropdown */}
              {hasLibraryDropdown && (
                <Select
                  inputSize="sm"
                  value={activeLibraryId || ''}
                  onChange={(e) => setActiveLibraryId(e.target.value || null)}
                  className="w-auto"
                >
                  <option value="">All libraries</option>
                  {currentTypeLibraries.map(lib => (
                    <option key={lib.id} value={lib.id}>{lib.name}</option>
                  ))}
                </Select>
              )}

              {/* Filter icon — only show when there are filter options */}
              {hasFilters && (
              <button
                onClick={() => setShowMobileFilters(!showMobileFilters)}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg transition-colors ${
                  showMobileFilters || tierFilter !== 'all' || qualityFilter !== 'all' || collectionsOnly
                    ? 'bg-foreground text-background'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                title="Filters"
              >
                <SlidersHorizontal className="w-5 h-5" />
              </button>
              )}

              {/* Scan button — phones only (tablets use TopBar) */}
              {!isTablet && (
              <div className="ml-auto">
                <MobileScanButton
                  sources={sources}
                  activeSourceId={activeSourceId}
                  currentLibraries={currentTypeLibraries}
                  activeLibraryId={activeLibraryId}
                  viewType={view}
                  isScanning={isScanActive}
                />
              </div>
              )}
            </div>

            {/* Filter options */}
            {hasFilters && showMobileFilters && (
              <div className="mt-3 flex flex-col gap-3">
                {view === 'movies' && (
                  <div>
                    <span className="text-caption text-muted-foreground mb-1.5 block">Resolution</span>
                    <div className="flex gap-1 flex-wrap">
                      {['all', '4K', '1080p', '720p', 'SD'].map((tier) => (
                        <button
                          key={tier}
                          onClick={() => setTierFilter(tier as typeof tierFilter)}
                          className={`px-3 py-2 min-h-[44px] rounded-lg text-caption transition-colors ${
                            tierFilter === tier ? 'bg-foreground text-background' : 'bg-card text-muted-foreground hover:bg-muted'
                          }`}
                        >
                          {tier === 'all' ? 'All' : tier}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {(view === 'movies' || (view === 'music' && musicViewMode === 'tracks')) && (
                  <div>
                    <span className="text-caption text-muted-foreground mb-1.5 block">Quality</span>
                    <div className="flex gap-1 flex-wrap">
                      {['all', 'high', 'medium', 'low'].map((quality) => (
                        <button
                          key={quality}
                          onClick={() => setQualityFilter(quality as typeof qualityFilter)}
                          className={`px-3 py-2 min-h-[44px] rounded-lg text-caption transition-colors ${
                            qualityFilter === quality ? 'bg-foreground text-background' : 'bg-card text-muted-foreground hover:bg-muted'
                          }`}
                        >
                          {quality.charAt(0).toUpperCase() + quality.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {view === 'movies' && movieCollections.length > 0 && (
                  <button
                    onClick={() => setCollectionsOnly(!collectionsOnly)}
                    className={`px-3 py-2 min-h-[44px] rounded-lg text-caption transition-colors flex items-center gap-1.5 self-start ${
                      collectionsOnly ? 'bg-foreground text-background' : 'bg-card text-muted-foreground hover:bg-muted'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    Collections only
                  </button>
                )}
              </div>
            )}
          </div>
          )
        })()}

        {/* Content Display */}
        {showEmptyState ? (
          <div className="h-full flex flex-col items-center justify-center px-8">
            <h2 className="text-h3 font-semibold text-foreground mb-2 text-center">No Media Sources</h2>
            <p className="text-muted-foreground text-center max-w-md">Add a media server from the sidebar to start analyzing your library</p>
          </div>
        ) : (
          view === 'movies' ? (
            <MoviesView
              movies={movies}
              onSelectMovie={(id, _movie) => setSelectedMediaId(id)}
              onSelectCollection={(collection) => {
                setSelectedCollection(collection)
                setShowCollectionModal(true)
              }}
              viewType={viewType}
              gridScale={gridScale}
              getCollectionForMovie={getCollectionForMovie}
              movieCollections={movieCollections}
              showSourceBadge={!activeSourceId && sources.length > 1}
              onFixMatch={(mediaItemId, title, year, filePath) => setMatchFixModal({ isOpen: true, type: 'movie', title, year, filePath, mediaItemId })}
              onRescan={handleRescanItem}
              onDismissUpgrade={handleDismissUpgrade}
              totalMovieCount={totalMovieCount}
              moviesLoading={moviesLoading}
              movieSortBy={movieSortBy}
              onMovieSortChange={(sort) => {
                setMovieSortBy(sort)
                // Trigger reload on next tick (after ref is updated)
                setTimeout(() => loadPaginatedMovies(true), 0)
              }}
              onLoadMoreMovies={loadMoreMovies}
              collectionsOnly={collectionsOnly}
              isMobile={isMobile}
              isTablet={isTablet}
            />
          ) : view === 'tv' ? (
          <TVShowsView
            shows={paginatedShows}
            selectedShow={selectedShow}
            selectedSeason={selectedSeason}
            selectedShowData={selectedShowData}
            selectedShowLoading={selectedShowEpisodesLoading}
            onSelectShow={(show) => {
              pushNavState({ view: 'library', tab: 'tv', selectedShow: show })
              setSelectedShow(show)
            }}
            onSelectSeason={(season) => {
              pushNavState({ view: 'library', tab: 'tv', selectedShow, selectedSeason: season })
              setSelectedSeason(season)
            }}
            onSelectEpisode={setSelectedMediaId}
            filterItem={filterItem}
            gridScale={gridScale}
            viewType={viewType}
            seriesCompleteness={seriesCompleteness}
            onMissingItemClick={setSelectedMissingItem}
            showSourceBadge={!activeSourceId && sources.length > 1}
            onAnalyzeSeries={handleAnalyzeSingleSeries}
            onFixMatch={(title, sourceId, folderPath) => setMatchFixModal({ isOpen: true, type: 'series', title, sourceId, filePath: folderPath })}
            onRescanEpisode={async (episode) => {
              if (episode.source_id && episode.file_path) {
                await handleRescanItem(episode.id, episode.source_id, episode.library_id || null, episode.file_path)
              }
            }}
            onDismissUpgrade={handleDismissUpgrade}
            onDismissMissingEpisode={handleDismissMissingEpisode}
            onDismissMissingSeason={handleDismissMissingSeason}
            totalShowCount={totalShowCount}
            totalEpisodeCount={totalEpisodeCount}
            showsLoading={showsLoading}
            onLoadMoreShows={loadMoreShows}
            tvSortBy={tvSortBy}
            onTvSortChange={(sort) => {
              setTvSortBy(sort as 'title' | 'play_count' | 'last_watched_at')
              setTimeout(() => loadPaginatedShows(true), 0)
            }}
            isMobile={isMobile}
            isTablet={isTablet}
          />
        ) : (
          <MusicView
            artists={musicArtists}
            totalArtistCount={totalArtistCount}
            artistsLoading={artistsLoading}
            onLoadMoreArtists={loadMoreArtists}
            albums={musicAlbums}
            tracks={albumTracks}
            allTracks={allMusicTracks}
            totalTrackCount={totalTrackCount}
            tracksLoading={tracksLoading}
            onLoadMoreTracks={loadMoreTracks}
            totalAlbumCount={totalAlbumCount}
            albumsLoading={albumsLoading}
            onLoadMoreAlbums={loadMoreAlbums}
            albumSortColumn={albumSortColumn}
            albumSortDirection={albumSortDirection}
            onAlbumSortChange={(col, dir) => { setAlbumSortColumn(col); setAlbumSortDirection(dir) }}
            stats={musicStats}
            selectedArtist={selectedArtist}
            selectedAlbum={selectedAlbum}
            artistCompleteness={artistCompleteness}
            albumCompleteness={selectedAlbumCompleteness}
            allAlbumCompleteness={allAlbumCompleteness}
            musicViewMode={musicViewMode}
            trackSortColumn={trackSortColumn}
            trackSortDirection={trackSortDirection}
            onTrackSortChange={(col, dir) => { setTrackSortColumn(col); setTrackSortDirection(dir) }}
            onSelectArtist={(artist) => {
              pushNavState({ view: 'library', tab: 'music', selectedArtist: artist ? { id: artist.id!, name: artist.name } : null })
              setSelectedArtist(artist)
              setSelectedAlbum(null)
              setAlbumTracks([])
              setSelectedAlbumCompleteness(null)
            }}
            onSelectAlbum={(album) => {
              pushNavState({
                view: 'library', tab: 'music',
                selectedArtist: selectedArtist ? { id: selectedArtist.id!, name: selectedArtist.name } : null,
                selectedAlbum: album ? { id: album.id!, title: album.title } : null,
              })
              setSelectedAlbum(album)
              loadAlbumTracks(album.id)
              loadAlbumCompleteness(album.id)
            }}
            onBack={() => {
              if (selectedAlbum) {
                pushNavState({ view: 'library', tab: 'music', selectedArtist: selectedArtist ? { id: selectedArtist.id!, name: selectedArtist.name } : null })
                setSelectedAlbum(null)
                setAlbumTracks([])
                setSelectedAlbumCompleteness(null)
              } else if (selectedArtist) {
                pushNavState({ view: 'library', tab: 'music' })
                setSelectedArtist(null)
              }
            }}
            gridScale={gridScale}
            viewType={viewType}
            searchQuery={searchQuery}
            qualityFilter={qualityFilter}
            showSourceBadge={!activeSourceId && sources.length > 1}
            onAnalyzeAlbum={analyzeAlbumCompleteness}
            onAnalyzeArtist={analyzeArtistCompleteness}
            onArtistCompletenessUpdated={loadMusicCompletenessData}
            onFixArtistMatch={(artistId, artistName) => setMatchFixModal({ isOpen: true, type: 'artist', title: artistName, artistId })}
            onFixAlbumMatch={(albumId, albumTitle, artistName) => setMatchFixModal({ isOpen: true, type: 'album', title: albumTitle, artistName, albumId })}
            onRescanTrack={async (track) => {
              if (track.source_id && track.file_path) {
                await handleRescanItem(0, track.source_id, track.library_id || null, track.file_path)
              }
            }}
            includeEps={includeEps}
            includeSingles={includeSingles}
            onDismissMissingAlbum={handleDismissMissingAlbum}
            isMobile={isMobile}
            isTablet={isTablet}
          />
        ))}
          </div>

          {/* Mobile alphabet scrubber — jump to letter offset */}
          {isMobile && !isMobileDetail && (
            <MobileAlphabetScrubber scrollContainerRef={scrollContainerRef} onSelectLetter={handleMobileScrubLetter} />
          )}

          {/* Vertical Alphabet Filter - positioned left of scrollbar (hidden on mobile) */}
          <div className={`absolute right-3 top-0 bottom-0 flex flex-col items-center justify-between py-2 ${isMobile ? 'hidden' : ''}`} role="group" aria-label="Filter by letter">
            <button
              onClick={() => scrollToLetter(null)}
              className={`w-5 h-5 flex items-center justify-center text-caption font-medium transition-colors focus:outline-hidden ${
                alphabetFilter === null
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              title="Show all"
              aria-label="Show all items"
              aria-pressed={alphabetFilter === null}
            >
              All
            </button>
            <button
              onClick={() => scrollToLetter('#')}
              className={`w-5 h-5 flex items-center justify-center text-caption font-medium transition-colors focus:outline-hidden ${
                alphabetFilter === '#'
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
              title="Numbers and special characters"
              aria-label="Filter by numbers and special characters"
              aria-pressed={alphabetFilter === '#'}
            >
              #
            </button>
            {Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').map((letter) => (
              <button
                key={letter}
                onClick={() => scrollToLetter(letter)}
                className={`w-5 h-5 flex items-center justify-center text-caption font-medium transition-colors focus:outline-hidden ${
                  alphabetFilter === letter
                    ? 'text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                aria-label={`Filter by letter ${letter}`}
                aria-pressed={alphabetFilter === letter}
              >
                {letter}
              </button>
            ))}
          </div>
        </div>
      </main>

      {/* Media Details Modal */}
      {selectedMediaId && (
        <MediaDetails
          key={`${selectedMediaId}-${detailRefreshKey}`}
          mediaId={selectedMediaId}
          onClose={() => setSelectedMediaId(null)}
          isMobile={isMobile}
          onRescan={handleRescanItem}
          onFixMatch={(mediaItemId, title, year, filePath) => setMatchFixModal({ isOpen: true, type: 'movie', title, year, filePath, mediaItemId })}
          onDismissUpgrade={(mediaId, title) => {
            // Find the item in current view and delegate to existing handler
            const movieItem = paginatedMovies.find(m => m.id === mediaId)
            const episodeItem = selectedShowEpisodes.find(e => e.id === mediaId)
            const item = movieItem || episodeItem
            if (item) {
              handleDismissUpgrade(item)
            } else {
              // Item not in current paginated view, call addExclusion directly
              window.electronAPI.addExclusion('media_upgrade', mediaId, undefined, undefined, title)
            }
            emitDismissUpgrade({ mediaId })
          }}
        />
      )}

      {/* Completeness Panel */}
      <CompletenessPanel
        isOpen={showCompletenessPanel}
        onClose={() => setShowCompletenessPanel(false)}
        seriesStats={seriesStats}
        collectionStats={collectionStats}
        musicStats={musicCompletenessStats}
        onAnalyzeSeries={handleAnalyzeSeries}
        onAnalyzeCollections={handleAnalyzeCollections}
        onAnalyzeMusic={handleAnalyzeMusic}
        onCancel={handleCancelAnalysis}
        isAnalyzing={isAnalyzing}
        analysisProgress={analysisProgress}
        analysisType={analysisType}
        onDataRefresh={() => {
          loadEpSingleSettings()
          loadCompletenessData()
          loadMusicCompletenessData()
        }}
        hasTV={hasTV}
        hasMovies={hasMovies}
        hasMusic={hasMusic}
        onOpenSettings={onOpenSettings}
        libraries={activeSourceLibraries}
      />

      {/* Wishlist Panel */}
      <WishlistPanel
        isOpen={showWishlistPanel}
        onClose={() => setShowWishlistPanel(false)}
      />

      {/* Collection Modal */}
      {showCollectionModal && selectedCollection && (
        <CollectionModal
          collection={selectedCollection}
          ownedMovies={ownedMoviesForSelectedCollection}
          onClose={() => {
            setShowCollectionModal(false)
            setSelectedCollection(null)
          }}
          onMovieClick={(movieId) => {
            setShowCollectionModal(false)
            setSelectedCollection(null)
            setSelectedMediaId(movieId)
          }}
          onDismissCollectionMovie={handleDismissCollectionMovie}
          onDismissAllMissingInCollection={handleDismissAllMissingInCollection}
        />
      )}

      {/* Missing Item Popup */}
      {selectedMissingItem && (
        <MissingItemPopup
          type={selectedMissingItem.type}
          title={selectedMissingItem.title}
          year={selectedMissingItem.year}
          airDate={selectedMissingItem.airDate}
          seasonNumber={selectedMissingItem.seasonNumber}
          episodeNumber={selectedMissingItem.episodeNumber}
          posterUrl={selectedMissingItem.posterUrl}
          tmdbId={selectedMissingItem.tmdbId}
          imdbId={selectedMissingItem.imdbId}
          seriesTitle={selectedMissingItem.seriesTitle}
          onClose={() => setSelectedMissingItem(null)}
          onDismiss={handleDismissMissingItem}
        />
      )}

      {/* Match Fix Modal */}
      {matchFixModal && (
        <MatchFixModal
          isOpen={matchFixModal.isOpen}
          onClose={() => setMatchFixModal(null)}
          type={matchFixModal.type}
          currentTitle={matchFixModal.title}
          currentYear={matchFixModal.year}
          filePath={matchFixModal.filePath}
          artistName={matchFixModal.artistName}
          sourceId={matchFixModal.sourceId}
          mediaItemId={matchFixModal.mediaItemId}
          artistId={matchFixModal.artistId}
          albumId={matchFixModal.albumId}
          onMatchFixed={() => {
            // Refresh the data after fixing a match
            if (matchFixModal.type === 'artist' || matchFixModal.type === 'album') {
              loadMusicData()
            } else {
              loadPaginatedMovies(true)
              loadPaginatedShows(true)
              if (selectedShow) loadSelectedShowEpisodes(selectedShow)
            }
          }}
        />
      )}
    </div>
  )
}
