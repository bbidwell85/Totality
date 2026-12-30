/**
 * TopBar - Shared top navigation bar across the application
 *
 * Contains logo, search, library tabs, and panel toggles.
 */

import { useState, useEffect, useRef, useCallback, type ReactNode } from 'react'
import { SETTING_KEYS } from '../../../../shared/settingKeys'
import { Search, X, Home, Film, Tv, Music, Tags, ListChecks, Star, Settings, RefreshCw, Disc3, User, ArrowLeft, ArrowRight, Activity, Loader2, Minus, Square, Copy } from 'lucide-react'
import { useSources } from '../../contexts/SourceContext'
import { useWishlist } from '../../contexts/WishlistContext'
import { useNavigation } from '../../contexts/NavigationContext'
import { NotificationBell } from '../ui/NotificationBell'
import logoImage from '../../assets/totality_header_logo.png'
import type { MediaViewType } from '../library/types'

// Search results type
interface SearchResults {
  movies: Array<{ id: number; title: string; year?: number; poster_url?: string }>
  tvShows: Array<{ id: number; title: string; poster_url?: string }>
  episodes: Array<{ id: number; title: string; series_title: string; season_number: number; episode_number: number; poster_url?: string }>
  artists: Array<{ id: number; name: string; thumb_url?: string }>
  albums: Array<{ id: number; title: string; artist_name: string; year?: number; thumb_url?: string }>
  tracks: Array<{ id: number; title: string; album_id?: number; album_title?: string; artist_name?: string; album_thumb_url?: string }>
}

interface TopBarProps {
  currentView: 'dashboard' | 'library'
  libraryTab: MediaViewType
  onNavigateHome: () => void
  onNavigateToLibrary: (tab: MediaViewType) => void
  onOpenSettings: () => void
  onToggleCompleteness: () => void
  onToggleWishlist: () => void
  onToggleMoodSync: () => void
  onToggleTaskQueue: () => void
  showCompletenessPanel: boolean
  showWishlistPanel: boolean
  showMoodSyncPanel: boolean
  showTaskQueuePanel: boolean
  isAutoRefreshing?: boolean
  hasMovies?: boolean
  hasTV?: boolean
  hasMusic?: boolean
  onBack?: () => void
  canGoBack?: boolean
  onForward?: () => void
  canGoForward?: boolean
  isMobile?: boolean
}

// Small delayed tooltip for icon-only buttons
function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  const [visible, setVisible] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current) }, [])

  const show = () => { timerRef.current = setTimeout(() => setVisible(true), 400) }
  const hide = () => { if (timerRef.current) clearTimeout(timerRef.current); setVisible(false) }

  return (
    <div className="relative" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {children}
      {visible && (
        <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1.5 px-2 py-1 bg-popover border border-border text-caption text-popover-foreground rounded shadow-md whitespace-nowrap z-50 pointer-events-none">
          {label}
        </div>
      )}
    </div>
  )
}

export function TopBar({
  currentView,
  libraryTab,
  onNavigateHome,
  onNavigateToLibrary,
  onOpenSettings,
  onToggleCompleteness,
  onToggleWishlist,
  onToggleMoodSync,
  onToggleTaskQueue,
  showCompletenessPanel,
  showWishlistPanel,
  showMoodSyncPanel,
  showTaskQueuePanel,
  isAutoRefreshing = false,
  hasMovies = false,
  hasTV = false,
  hasMusic = false,
  onBack,
  canGoBack = false,
  onForward,
  canGoForward = false,
  isMobile = false,
}: TopBarProps) {
  const { sources } = useSources()
  const { count: wishlistCount } = useWishlist()
  const { navigateTo } = useNavigation()

  // Window maximize state (frameless window controls)
  const [isMaximized, setIsMaximized] = useState(false)
  useEffect(() => {
    window.electronAPI.windowIsMaximized?.().then(setIsMaximized)
    const unsubscribe = window.electronAPI.onWindowMaximizeChanged?.(setIsMaximized)
    return () => unsubscribe?.()
  }, [])

  // Theme accent color for alerts
  const [themeAccentColor, setThemeAccentColor] = useState('')
  useEffect(() => {
    const updateAccentColor = () => {
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
      setThemeAccentColor(accent ? `hsl(${accent})` : '')
    }
    updateAccentColor()
    const observer = new MutationObserver(updateAccentColor)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  // Check TMDB API key status
  const [tmdbApiKeySet, setTmdbApiKeySet] = useState(false)
  useEffect(() => {
    window.electronAPI.getSetting(SETTING_KEYS.tmdb_api_key).then(value => {
      setTmdbApiKeySet(!!value)
    })
    const unsubscribe = window.electronAPI.onSettingsChanged(({ key, hasValue }) => {
      if (key === SETTING_KEYS.tmdb_api_key) setTmdbApiKeySet(hasValue)
    })
    return unsubscribe
  }, [])

  // Track task queue pending count for badge
  const [taskPendingCount, setTaskPendingCount] = useState(0)
  const [hasRunningTask, setHasRunningTask] = useState(false)
  useEffect(() => {
    const unsubscribe = window.electronAPI.onTaskQueueUpdated?.((state: { currentTask: unknown; queue: unknown[] }) => {
      setTaskPendingCount(state.queue.length + (state.currentTask ? 1 : 0))
      setHasRunningTask(!!state.currentTask)
    })
    window.electronAPI.taskQueueGetState?.().then((state: { currentTask: unknown; queue: unknown[] }) => {
      setTaskPendingCount(state.queue.length + (state.currentTask ? 1 : 0))
      setHasRunningTask(!!state.currentTask)
    })
    return () => unsubscribe?.()
  }, [])

  const showEmptyState = sources.length === 0

  // Search state
  const [searchInput, setSearchInput] = useState('')
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null)
  const [showSearchResults, setShowSearchResults] = useState(false)
  const [searchResultIndex, setSearchResultIndex] = useState(-1)
  const [isSearching, setIsSearching] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const searchContainerRef = useRef<HTMLDivElement>(null)
  const searchDebounceRef = useRef<NodeJS.Timeout>()

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable

      // Ctrl/Cmd+K — focus search (works even from inputs)
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
        return
      }

      // Ctrl/Cmd+, — open settings (works even from inputs)
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault()
        onOpenSettings()
        return
      }

      // Don't trigger letter shortcuts when typing in inputs
      if (isInput) return

      // Escape — close any open panel
      if (e.key === 'Escape') {
        if (showCompletenessPanel) { onToggleCompleteness(); return }
        if (showWishlistPanel) { onToggleWishlist(); return }
        if (showMoodSyncPanel) { onToggleMoodSync(); return }
        if (showTaskQueuePanel) { onToggleTaskQueue(); return }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onOpenSettings, onToggleCompleteness, onToggleWishlist, onToggleMoodSync, onToggleTaskQueue, showCompletenessPanel, showWishlistPanel, showMoodSyncPanel, showTaskQueuePanel])

  // Clear search debounce on unmount
  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
    }
  }, [])

  // Debounced search
  const performSearch = useCallback(async (query: string) => {
    if (!query || query.length < 2) {
      setSearchResults(null)
      return
    }

    setIsSearching(true)
    try {
      const results = await window.electronAPI.mediaSearch(query)
      setSearchResults(results)
    } catch (error) {
      console.error('Search failed:', error)
      setSearchResults(null)
    } finally {
      setIsSearching(false)
    }
  }, [])

  // Handle search input change with debounce
  const handleSearchInputChange = (value: string) => {
    setSearchInput(value)
    setShowSearchResults(true)
    setSearchResultIndex(-1)

    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current)
    }

    searchDebounceRef.current = setTimeout(() => {
      performSearch(value)
    }, 200)
  }

  // Check if we have any results
  const hasResults = searchResults && (
    searchResults.movies.length > 0 ||
    searchResults.tvShows.length > 0 ||
    searchResults.episodes.length > 0 ||
    searchResults.artists.length > 0 ||
    searchResults.albums.length > 0 ||
    searchResults.tracks.length > 0
  )

  // Flatten results for keyboard navigation
  const flattenedResults = searchResults ? [
    ...searchResults.movies.map(m => ({ type: 'movie' as const, id: m.id })),
    ...searchResults.tvShows.map(s => ({ type: 'tv' as const, id: s.id, title: s.title })),
    ...searchResults.episodes.map(e => ({ type: 'episode' as const, id: e.id, series_title: e.series_title, season_number: e.season_number })),
    ...searchResults.artists.map(a => ({ type: 'artist' as const, id: a.id, name: a.name })),
    ...searchResults.albums.map(a => ({ type: 'album' as const, id: a.id })),
    ...searchResults.tracks.map(t => ({ type: 'track' as const, id: t.id, album_id: t.album_id })),
  ] : []

  // Handle result selection
  const handleResultClick = (type: 'movie' | 'tv' | 'episode' | 'artist' | 'album' | 'track', id: number, extra?: { series_title?: string; season_number?: number; album_id?: number; title?: string; name?: string }) => {
    setShowSearchResults(false)
    setSearchInput('')
    setSearchResults(null)

    // Navigate to appropriate library tab and item
    if (type === 'movie') {
      onNavigateToLibrary('movies')
      navigateTo({ type: 'movie', id })
    } else if (type === 'tv') {
      onNavigateToLibrary('tv')
      navigateTo({ type: 'tv', id: extra?.title || String(id) })
    } else if (type === 'episode') {
      onNavigateToLibrary('tv')
      navigateTo({ type: 'episode', id, seriesTitle: extra?.series_title, seasonNumber: extra?.season_number })
    } else if (type === 'artist') {
      onNavigateToLibrary('music')
      navigateTo({ type: 'artist', id, artistName: extra?.name })
    } else if (type === 'album') {
      onNavigateToLibrary('music')
      navigateTo({ type: 'album', id })
    } else if (type === 'track') {
      onNavigateToLibrary('music')
      navigateTo({ type: 'track', id, albumId: extra?.album_id })
    }
  }

  // Keyboard navigation
  const handleSearchKeyDown = (e: React.KeyboardEvent) => {
    if (!showSearchResults || !hasResults) {
      if (e.key === 'Escape') {
        setShowSearchResults(false)
        searchInputRef.current?.blur()
      }
      return
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        setSearchResultIndex(prev => prev < flattenedResults.length - 1 ? prev + 1 : 0)
        break
      case 'ArrowUp':
        e.preventDefault()
        setSearchResultIndex(prev => prev > 0 ? prev - 1 : flattenedResults.length - 1)
        break
      case 'Enter':
        e.preventDefault()
        if (searchResultIndex >= 0 && searchResultIndex < flattenedResults.length) {
          const result = flattenedResults[searchResultIndex]
          handleResultClick(result.type, result.id, result as { series_title?: string; album_id?: number; title?: string })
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

  // Click outside to close
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setShowSearchResults(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const isDashboard = currentView === 'dashboard'

  // Get actual theme from document (to escape TopBar's forced dark mode)


  return (
    <header
      id="top-bar"
      className="fixed top-0 left-0 right-0 z-100 bg-black/90 backdrop-blur-xl text-white shadow-xl flex items-stretch"
      role="banner"
      aria-label="Main navigation"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
    >
      <div className="flex-1 flex items-center gap-4 pl-4 py-2 min-w-0">
        {/* Left Section: Logo + Search */}
        <div className="flex items-center gap-4 flex-1 min-w-0">
          {/* Logo */}
          <img src={logoImage} alt="Totality" className="h-8 shrink-0" />

          {/* Search */}
          <div ref={searchContainerRef} className="relative shrink min-w-24 max-w-80 w-80">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-white/50 z-10" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder={`Search all libraries...${!isMobile ? '  ⌘K' : ''}`}
              value={searchInput}
              onChange={(e) => handleSearchInputChange(e.target.value)}
              onFocus={() => setShowSearchResults(true)}
              onKeyDown={handleSearchKeyDown}
              className="w-full pl-10 pr-8 py-2 bg-white/10 border border-white/15 rounded-lg text-label text-white placeholder:text-white/40 focus:outline-hidden focus:ring-2 focus:ring-white/30 focus:border-white/25 transition-colors"
              aria-label="Search all libraries"
            />
            {searchInput && (
              <button
                onClick={() => {
                  setSearchInput('')
                  setSearchResults(null)
                  setShowSearchResults(false)
                }}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-white/50 hover:text-white z-10"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            {/* Search Results Dropdown */}
            {showSearchResults && searchInput.length >= 2 && (
              <div className="absolute top-full left-0 mt-2 w-96 bg-popover text-popover-foreground border border-border rounded-2xl shadow-xl z-50 max-h-[400px] overflow-y-auto overflow-x-hidden">
                {isSearching && (
                  <div className="px-3 py-4 text-label text-muted-foreground text-center">Searching...</div>
                )}

                {!isSearching && !hasResults && (
                  <div className="px-3 py-4 text-label text-muted-foreground text-center">No results found</div>
                )}

                {!isSearching && hasResults && searchResults && (
                  <>
                    {/* Movies */}
                    {searchResults.movies.length > 0 && (
                      <div>
                        <div className="px-3 py-2 text-caption font-semibold text-foreground/70 bg-muted/50 flex items-center gap-2">
                          <Film className="w-3 h-3" />
                          Movies
                        </div>
                        {searchResults.movies.map((movie, idx) => {
                          const flatIndex = idx
                          return (
                            <button
                              key={`movie-${movie.id}`}
                              onClick={() => handleResultClick('movie', movie.id)}
                              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors text-left ${
                                searchResultIndex === flatIndex ? 'bg-muted' : 'hover:bg-muted/50'
                              }`}
                            >
                              <div className="w-8 h-12 bg-muted rounded overflow-hidden shrink-0">
                                {movie.poster_url ? (
                                  <img src={movie.poster_url} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Film className="w-4 h-4 text-muted-foreground/50" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-label font-medium truncate">{movie.title}</div>
                                {movie.year && <div className="text-caption text-muted-foreground">{movie.year}</div>}
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}

                    {/* TV Shows */}
                    {searchResults.tvShows.length > 0 && (
                      <div>
                        <div className="px-3 py-2 text-caption font-semibold text-foreground/70 bg-muted/50 flex items-center gap-2">
                          <Tv className="w-3 h-3" />
                          TV Shows
                        </div>
                        {searchResults.tvShows.map((show, idx) => {
                          const flatIndex = searchResults.movies.length + idx
                          return (
                            <button
                              key={`tv-${show.id}`}
                              onClick={() => handleResultClick('tv', show.id, { title: show.title })}
                              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors text-left ${
                                searchResultIndex === flatIndex ? 'bg-muted' : 'hover:bg-muted/50'
                              }`}
                            >
                              <div className="w-8 h-12 bg-muted rounded overflow-hidden shrink-0">
                                {show.poster_url ? (
                                  <img src={show.poster_url} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Tv className="w-4 h-4 text-muted-foreground/50" />
                                  </div>
                                )}
                              </div>
                              <div className="text-label font-medium truncate">{show.title}</div>
                            </button>
                          )
                        })}
                      </div>
                    )}

                    {/* Episodes */}
                    {searchResults.episodes.length > 0 && (
                      <div>
                        <div className="px-3 py-2 text-caption font-semibold text-foreground/70 bg-muted/50 flex items-center gap-2">
                          <Tv className="w-3 h-3" />
                          Episodes
                        </div>
                        {searchResults.episodes.map((episode, idx) => {
                          const flatIndex = searchResults.movies.length + searchResults.tvShows.length + idx
                          return (
                            <button
                              key={`episode-${episode.id}`}
                              onClick={() => handleResultClick('episode', episode.id, { series_title: episode.series_title, season_number: episode.season_number })}
                              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors text-left ${
                                searchResultIndex === flatIndex ? 'bg-muted' : 'hover:bg-muted/50'
                              }`}
                            >
                              <div className="w-8 h-12 bg-muted rounded overflow-hidden shrink-0">
                                {episode.poster_url ? (
                                  <img src={episode.poster_url} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Tv className="w-4 h-4 text-muted-foreground/50" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-label font-medium truncate">{episode.title}</div>
                                <div className="text-caption text-muted-foreground truncate">
                                  {episode.series_title} · S{episode.season_number}E{episode.episode_number}
                                </div>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}

                    {/* Artists */}
                    {searchResults.artists.length > 0 && (
                      <div>
                        <div className="px-3 py-2 text-caption font-semibold text-foreground/70 bg-muted/50 flex items-center gap-2">
                          <User className="w-3 h-3" />
                          Artists
                        </div>
                        {searchResults.artists.map((artist, idx) => {
                          const flatIndex = searchResults.movies.length + searchResults.tvShows.length + searchResults.episodes.length + idx
                          return (
                            <button
                              key={`artist-${artist.id}`}
                              onClick={() => handleResultClick('artist', artist.id, { name: artist.name })}
                              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors text-left ${
                                searchResultIndex === flatIndex ? 'bg-muted' : 'hover:bg-muted/50'
                              }`}
                            >
                              <div className="w-10 h-10 bg-muted rounded-full overflow-hidden shrink-0">
                                {artist.thumb_url ? (
                                  <img src={artist.thumb_url} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <User className="w-4 h-4 text-muted-foreground/50" />
                                  </div>
                                )}
                              </div>
                              <div className="text-label font-medium truncate">{artist.name}</div>
                            </button>
                          )
                        })}
                      </div>
                    )}

                    {/* Albums */}
                    {searchResults.albums.length > 0 && (
                      <div>
                        <div className="px-3 py-2 text-caption font-semibold text-foreground/70 bg-muted/50 flex items-center gap-2">
                          <Disc3 className="w-3 h-3" />
                          Albums
                        </div>
                        {searchResults.albums.map((album, idx) => {
                          const flatIndex = searchResults.movies.length + searchResults.tvShows.length + searchResults.episodes.length + searchResults.artists.length + idx
                          return (
                            <button
                              key={`album-${album.id}`}
                              onClick={() => handleResultClick('album', album.id)}
                              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors text-left ${
                                searchResultIndex === flatIndex ? 'bg-muted' : 'hover:bg-muted/50'
                              }`}
                            >
                              <div className="w-10 h-10 bg-muted rounded overflow-hidden shrink-0">
                                {album.thumb_url ? (
                                  <img src={album.thumb_url} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Disc3 className="w-4 h-4 text-muted-foreground/50" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-label font-medium truncate">{album.title}</div>
                                <div className="text-caption text-muted-foreground truncate">
                                  {album.artist_name}{album.year && ` · ${album.year}`}
                                </div>
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}

                    {/* Tracks */}
                    {searchResults.tracks.length > 0 && (
                      <div>
                        <div className="px-3 py-2 text-caption font-semibold text-foreground/70 bg-muted/50 flex items-center gap-2">
                          <Music className="w-3 h-3" />
                          Tracks
                        </div>
                        {searchResults.tracks.map((track, idx) => {
                          const flatIndex = searchResults.movies.length + searchResults.tvShows.length + searchResults.episodes.length + searchResults.artists.length + searchResults.albums.length + idx
                          return (
                            <button
                              key={`track-${track.id}`}
                              onClick={() => handleResultClick('track', track.id, { album_id: track.album_id })}
                              className={`w-full flex items-center gap-3 px-3 py-2.5 transition-colors text-left ${
                                searchResultIndex === flatIndex ? 'bg-muted' : 'hover:bg-muted/50'
                              }`}
                            >
                              <div className="w-10 h-10 bg-muted rounded overflow-hidden shrink-0">
                                {track.album_thumb_url ? (
                                  <img src={track.album_thumb_url} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Music className="w-4 h-4 text-muted-foreground/50" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="text-label font-medium truncate">{track.title}</div>
                                {track.artist_name && (
                                  <div className="text-caption text-muted-foreground truncate">{track.artist_name}</div>
                                )}
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Back/Forward — hidden on mobile */}
          {!isMobile && (
            <>
              <button
                onClick={canGoBack && onBack ? onBack : undefined}
                disabled={!canGoBack}
                className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                  canGoBack
                    ? 'text-white hover:bg-white/10 cursor-pointer'
                    : 'text-neutral-600 cursor-default'
                }`}
                title="Go back (Alt+Left)"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <button
                onClick={canGoForward && onForward ? onForward : undefined}
                disabled={!canGoForward}
                className={`p-1.5 rounded-lg transition-colors shrink-0 ${
                  canGoForward
                    ? 'text-white hover:bg-white/10 cursor-pointer'
                    : 'text-neutral-600 cursor-default'
                }`}
                title="Go forward (Alt+Right)"
              >
                <ArrowRight className="w-5 h-5" />
              </button>
              <button
                onClick={() => window.location.reload()}
                className="p-1.5 rounded-lg transition-colors shrink-0 text-neutral-400 hover:text-white hover:bg-white/10 cursor-pointer"
                title="Refresh UI"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </>
          )}

        </div>

        {/* Library Buttons - Centered */}
        {!showEmptyState && (
          <div className="shrink-0" role="tablist" aria-label="Navigation">
            <div className="flex gap-1">
              {/* Home Button */}
              <button
                onClick={onNavigateHome}
                className={`px-3 py-2 rounded-lg text-label font-medium transition-colors focus:outline-hidden flex items-center gap-2 ${
                  isDashboard
                    ? 'bg-white text-black'
                    : 'text-white hover:bg-white/10'
                }`}
                role="tab"
                aria-selected={isDashboard}
                aria-label="Dashboard"
              >
                <Home className="w-4 h-4" />
              </button>

              {/* Divider - only show if any library buttons will render */}
              {(hasMovies || hasTV || hasMusic) && (
                <div className="w-px bg-white/20 mx-1" />
              )}

              {/* Movies Button - only render if movies library exists */}
              {hasMovies && (
                <button
                  onClick={() => onNavigateToLibrary('movies')}
                  className={`px-4 py-2 rounded-lg text-label font-medium transition-colors focus:outline-hidden flex items-center gap-2 ${
                    !isDashboard && libraryTab === 'movies'
                      ? 'bg-white text-black'
                      : 'text-white hover:bg-white/10'
                  }`}
                  role="tab"
                  aria-selected={!isDashboard && libraryTab === 'movies'}
                >
                  <Film className="w-4 h-4" />
                  {!isMobile && <span className="hidden xl:inline">Movies</span>}
                </button>
              )}

              {/* TV Shows Button - only render if TV library exists */}
              {hasTV && (
                <button
                  onClick={() => onNavigateToLibrary('tv')}
                  className={`px-4 py-2 rounded-lg text-label font-medium transition-colors focus:outline-hidden flex items-center gap-2 ${
                    !isDashboard && libraryTab === 'tv'
                      ? 'bg-white text-black'
                      : 'text-white hover:bg-white/10'
                  }`}
                  role="tab"
                  aria-selected={!isDashboard && libraryTab === 'tv'}
                >
                  <Tv className="w-4 h-4" />
                  {!isMobile && <span className="hidden xl:inline">TV Shows</span>}
                </button>
              )}

              {/* Music Button - only render if music library exists */}
              {hasMusic && (
                <button
                  onClick={() => onNavigateToLibrary('music')}
                  className={`px-4 py-2 rounded-lg text-label font-medium transition-colors focus:outline-hidden flex items-center gap-2 ${
                    !isDashboard && libraryTab === 'music'
                      ? 'bg-white text-black'
                      : 'text-white hover:bg-white/10'
                  }`}
                  role="tab"
                  aria-selected={!isDashboard && libraryTab === 'music'}
                >
                  <Music className="w-4 h-4" />
                  {!isMobile && <span className="hidden xl:inline">Music</span>}
                </button>
              )}

              {/* Auto-refresh indicator */}
              {isAutoRefreshing && (
                <div className="flex items-center gap-1.5 px-2 py-1 text-caption text-white/50" title="Checking for new content...">
                  <RefreshCw className="w-3 h-3 animate-spin" />
                  <span>Syncing</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Right Section: Panel Toggles & Settings — hidden on mobile (accessible from bottom tab) */}
        <div className={`flex items-center justify-end flex-1 gap-2 ${isMobile ? 'hidden' : ''}`}>
          {/* Completeness Panel Toggle */}
          <Tooltip label={!tmdbApiKeySet ? 'Completeness — TMDB key needed' : 'Completeness'}>
            <button
              onClick={onToggleCompleteness}
              className={`relative p-2 rounded-lg transition-colors ${
                showCompletenessPanel
                  ? 'bg-white text-black'
                  : 'text-white hover:bg-white/10'
              }`}
              aria-label="Toggle completeness panel"
              aria-pressed={showCompletenessPanel}
            >
              <ListChecks className="w-5 h-5" />
              {!tmdbApiKeySet && (
                <span
                  className="absolute top-1 right-1 w-2 h-2 rounded-full"
                  style={{ backgroundColor: themeAccentColor }}
                />
              )}
            </button>
          </Tooltip>

          {/* Tag Sync Panel Toggle */}
          <Tooltip label="Tag Sync">
            <button
              onClick={onToggleMoodSync}
              className={`relative p-2 rounded-lg transition-colors ${
                showMoodSyncPanel
                  ? 'bg-white text-black'
                  : 'text-white hover:bg-white/10'
              }`}
              aria-label="Toggle tag sync panel"
              aria-pressed={showMoodSyncPanel}
            >
              <Tags className="w-5 h-5" />
            </button>
          </Tooltip>

          {/* Wishlist Panel Toggle */}
          <Tooltip label="Wishlist">
            <button
              onClick={onToggleWishlist}
              className={`relative p-2 rounded-lg transition-colors ${
                showWishlistPanel
                  ? 'bg-white text-black'
                  : 'text-white hover:bg-white/10'
              }`}
              aria-label="Toggle wishlist panel"
              aria-pressed={showWishlistPanel}
            >
              <Star className="w-5 h-5" />
              {wishlistCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-white text-black text-caption font-medium rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1">
                  {wishlistCount > 99 ? '99+' : wishlistCount}
                </span>
              )}
            </button>
          </Tooltip>

          {/* Task Queue */}
          <Tooltip label="Task Queue">
            <button
              onClick={onToggleTaskQueue}
              className={`relative p-2 rounded-lg transition-colors ${
                showTaskQueuePanel
                  ? 'bg-white text-black'
                  : 'text-white hover:bg-white/10'
              }`}
              aria-label="Toggle task queue"
              aria-pressed={showTaskQueuePanel}
            >
              {hasRunningTask ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Activity className="w-5 h-5" />
              )}
              {taskPendingCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-white text-black text-caption font-medium rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-1">
                  {taskPendingCount > 99 ? '99+' : taskPendingCount}
                </span>
              )}
            </button>
          </Tooltip>

          {/* Notifications */}
          <NotificationBell />

          {/* Settings */}
          <Tooltip label="Settings">
            <button
              onClick={onOpenSettings}
              className="p-2 rounded-lg transition-colors text-white hover:bg-white/10"
              aria-label="Open settings"
            >
              <Settings className="w-5 h-5" />
            </button>
          </Tooltip>
        </div>

      </div>

        {/* Window Controls (frameless) */}
        {!isMobile && (
          <div className="flex items-stretch shrink-0">
            <button
              onClick={() => window.electronAPI.windowMinimize?.()}
              className="w-11 flex items-center justify-center text-white/70 hover:bg-white/10 hover:text-white transition-colors"
              aria-label="Minimize"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              onClick={() => window.electronAPI.windowMaximize?.()}
              className="w-11 flex items-center justify-center text-white/70 hover:bg-white/10 hover:text-white transition-colors"
              aria-label={isMaximized ? 'Restore' : 'Maximize'}
            >
              {isMaximized ? <Copy className="w-3.5 h-3.5 rotate-180" /> : <Square className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={() => window.electronAPI.windowClose?.()}
              className="w-11 flex items-center justify-center text-white/70 hover:bg-red-500 hover:text-white transition-colors"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
    </header>
  )
}
