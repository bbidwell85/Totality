import { useState, useEffect, useMemo, useCallback, memo, useRef } from 'react'
import { Layers, RefreshCw, MoreVertical, Pencil, CircleFadingArrowUp, EyeOff, ArrowUpDown, Check } from 'lucide-react'
import { AnimatedNumber } from '../ui/AnimatedNumber'
import type { MovieSortBy } from './hooks/useMoviePagination'
import { MoviePlaceholder } from '../ui/MediaPlaceholders'
import { DropdownMenu, DropdownMenuItem } from '../ui/DropdownMenu'
import { useMenuClose } from '../../hooks/useMenuClose'
import { providerColors } from './mediaUtils'
import type { MediaItem, MovieCollectionData } from './types'

// Display item type for grouped movies view
type MovieDisplayItem =
  | { type: 'collection'; collection: MovieCollectionData }
  | { type: 'movie'; movie: MediaItem }

export function MoviesView({
  movies,
  onSelectMovie,
  onSelectCollection,
  viewType,
  gridScale,
  getCollectionForMovie,
  movieCollections,
  showSourceBadge,
  onFixMatch,
  onRescan,
  onDismissUpgrade,
  totalMovieCount,
  moviesLoading,
  movieSortBy = 'title',
  onMovieSortChange,
  onLoadMoreMovies,
  collectionsOnly = false,
  isMobile = false,
  isTablet = false,
}: {
  movies: MediaItem[]
  onSelectMovie: (id: number, movie: MediaItem) => void
  onSelectCollection: (collection: MovieCollectionData) => void
  viewType: 'grid' | 'list'
  gridScale: number
  getCollectionForMovie: (movie: MediaItem) => MovieCollectionData | undefined
  movieCollections: MovieCollectionData[]
  showSourceBadge: boolean
  onFixMatch?: (mediaItemId: number, title: string, year?: number, filePath?: string) => void
  onRescan?: (mediaItemId: number, sourceId: string, libraryId: string | null, filePath: string) => Promise<void>
  onDismissUpgrade?: (movie: MediaItem) => void
  totalMovieCount: number
  moviesLoading: boolean
  movieSortBy?: MovieSortBy
  onMovieSortChange?: (sort: MovieSortBy) => void
  onLoadMoreMovies: () => void
  collectionsOnly?: boolean
  isMobile?: boolean
  isTablet?: boolean
}) {
  // Keep a stable ref for the grid skeleton fallback
  const posterMinWidth = useMemo(() => {
    const widthMap: Record<number, number> = {
      1: 120, 2: 140, 3: 160, 4: 180, 5: 200, 6: 240, 7: 300
    }
    return widthMap[gridScale] || widthMap[5]
  }, [gridScale])

  const gridStyle = (isMobile && !isTablet)
    ? undefined
    : { gridTemplateColumns: isTablet ? 'repeat(auto-fill, minmax(130px, 1fr))' : `repeat(auto-fill, ${posterMinWidth}px)` }

  // Track previous movies length to detect append vs reset
  const prevMoviesLenRef = useRef(0)
  const prevDisplayItemsRef = useRef<MovieDisplayItem[]>([])
  const prevCollectionsIdRef = useRef<MovieCollectionData[]>([])

  // Helper: build display items from a set of movies and collections.
  // For title sort: collections first then movies, sorted alphabetically.
  // For other sorts: preserve server order, inserting collection headers inline.
  const buildDisplayItems = useCallback((
    movieList: MediaItem[],
    collections: MovieCollectionData[],
    collectionLookup: (movie: MediaItem) => MovieCollectionData | undefined,
    onlyCollections: boolean,
    sortBy: MovieSortBy = 'title'
  ): MovieDisplayItem[] => {
    const moviesInCollections = new Set<number>()
    const collectionMovieMap = new Map<string, MediaItem[]>()

    for (const movie of movieList) {
      const collection = collectionLookup(movie)
      if (collection) {
        moviesInCollections.add(movie.id)
        const existing = collectionMovieMap.get(collection.tmdb_collection_id) || []
        existing.push(movie)
        collectionMovieMap.set(collection.tmdb_collection_id, existing)
      }
    }

    if (sortBy === 'title') {
      // Original behaviour: collections first, then standalone movies, all sorted by title
      const items: MovieDisplayItem[] = []
      const addedCollections = new Set<string>()
      for (const collection of collections) {
        if (collectionMovieMap.has(collection.tmdb_collection_id) && !addedCollections.has(collection.tmdb_collection_id)) {
          items.push({ type: 'collection', collection })
          addedCollections.add(collection.tmdb_collection_id)
        }
      }
      if (!onlyCollections) {
        for (const movie of movieList) {
          if (!moviesInCollections.has(movie.id)) {
            items.push({ type: 'movie', movie })
          }
        }
      }
      items.sort((a, b) => {
        const titleA = a.type === 'collection' ? a.collection.collection_name : a.movie.title
        const titleB = b.type === 'collection' ? b.collection.collection_name : b.movie.title
        return titleA.localeCompare(titleB)
      })
      return items
    }

    // Non-title sorts: preserve server order, insert collection header at first occurrence
    const items: MovieDisplayItem[] = []
    const addedCollections = new Set<string>()
    for (const movie of movieList) {
      const collection = collectionLookup(movie)
      if (collection) {
        if (!addedCollections.has(collection.tmdb_collection_id)) {
          items.push({ type: 'collection', collection })
          addedCollections.add(collection.tmdb_collection_id)
        }
      } else {
        items.push({ type: 'movie', movie })
      }
    }
    return items
  }, [])

  // Group movies by collection - show collections as single items
  // Uses append-aware logic to avoid reshuffling on infinite scroll
  const displayItems = useMemo<MovieDisplayItem[]>(() => {
    // Collections-only: show all collections, no pagination needed
    if (collectionsOnly) {
      const items: MovieDisplayItem[] = movieCollections.map(c => ({ type: 'collection' as const, collection: c }))
      items.sort((a, b) => {
        const titleA = a.type === 'collection' ? a.collection.collection_name : a.movie.title
        const titleB = b.type === 'collection' ? b.collection.collection_name : b.movie.title
        return titleA.localeCompare(titleB)
      })
      prevMoviesLenRef.current = movies.length
      prevDisplayItemsRef.current = items
      prevCollectionsIdRef.current = movieCollections
      return items
    }

    const isAppend = movies.length > prevMoviesLenRef.current
      && prevMoviesLenRef.current > 0
      && movieCollections === prevCollectionsIdRef.current

    let result: MovieDisplayItem[]

    if (isAppend) {
      // Only process newly appended movies — don't rebuild the full list
      const newMovies = movies.slice(prevMoviesLenRef.current)
      const newItems = buildDisplayItems(newMovies, movieCollections, getCollectionForMovie, false, movieSortBy)

      // Filter out collections already shown in previous items
      const existingCollectionIds = new Set(
        prevDisplayItemsRef.current
          .filter(item => item.type === 'collection')
          .map(item => item.collection.tmdb_collection_id)
      )
      const dedupedNewItems = newItems.filter(
        item => item.type !== 'collection' || !existingCollectionIds.has(item.collection.tmdb_collection_id)
      )

      result = [...prevDisplayItemsRef.current, ...dedupedNewItems]
    } else {
      // Full rebuild (initial load, filter change, or reset)
      result = buildDisplayItems(movies, movieCollections, getCollectionForMovie, false, movieSortBy)
    }

    prevMoviesLenRef.current = movies.length
    prevDisplayItemsRef.current = result
    prevCollectionsIdRef.current = movieCollections
    return result
  }, [movies, movieCollections, getCollectionForMovie, collectionsOnly, buildDisplayItems, movieSortBy])

  const gridClassName = isMobile && !isTablet
    ? 'grid grid-cols-3 gap-3 mt-4'
    : 'grid gap-4 mt-4'

  // All hooks must be before any early returns (React rules of hooks)
  const gridSentinelRef = useRef<HTMLDivElement>(null)
  const listSentinelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!gridSentinelRef.current || collectionsOnly) return
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) onLoadMoreMovies() },
      { rootMargin: '400px' }
    )
    observer.observe(gridSentinelRef.current)
    return () => observer.disconnect()
  }, [onLoadMoreMovies, collectionsOnly])

  useEffect(() => {
    if (!listSentinelRef.current || collectionsOnly) return
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) onLoadMoreMovies() },
      { rootMargin: '400px' }
    )
    observer.observe(listSentinelRef.current)
    return () => observer.disconnect()
  }, [onLoadMoreMovies, collectionsOnly])

  if (displayItems.length === 0) {
    if (moviesLoading) {
      return (
        <div
          className={`grid mt-4 ${isMobile ? 'gap-3' : 'gap-6'}`}
          style={gridStyle}
        >
          {Array.from({ length: 18 }).map((_, i) => (
            <div key={i}>
              <div className="aspect-2/3 bg-muted/50 rounded-lg animate-pulse" />
              <div className="mt-2 h-3 bg-muted/50 rounded animate-pulse" />
              <div className="mt-1 h-3 w-2/3 bg-muted/40 rounded animate-pulse" />
            </div>
          ))}
        </div>
      )
    }
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
        <MoviePlaceholder className="w-20 h-20 text-muted-foreground mb-4" />
        <p className="text-muted-foreground text-title">No movies found</p>
        <p className="text-label text-muted-foreground mt-2">
          Scan a movie library from the sidebar to get started
        </p>
      </div>
    )
  }

  const sortOptions: { value: MovieSortBy; label: string }[] = [
    { value: 'title', label: 'Title' },
    { value: 'year', label: 'Year' },
    { value: 'tmdb_rating', label: 'Rating' },
    { value: 'play_count', label: 'Most Watched' },
    { value: 'last_watched_at', label: 'Recently Watched' },
  ]

  const statsBar = (
    <div className="flex items-center gap-4 text-label text-muted-foreground">
      <span><AnimatedNumber value={totalMovieCount} locale /> Movies</span>
      {onMovieSortChange && (
        <div className="flex items-center gap-1.5 ml-auto">
          <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
          <select
            value={movieSortBy}
            onChange={(e) => onMovieSortChange(e.target.value as MovieSortBy)}
            className="bg-transparent text-caption text-muted-foreground border-none outline-none cursor-pointer hover:text-foreground transition-colors"
          >
            {sortOptions.map(opt => (
              <option key={opt.value} value={opt.value} className="bg-popover text-popover-foreground">
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  )

  if (viewType === 'list') {
    return (
      <div>
        {statsBar}
        <div className="space-y-2 mt-4">
          {displayItems.map((item) => {
            if (item.type === 'collection') {
              return (
                <div key={`collection-${item.collection.id}`} data-title={item.collection.collection_name}>
                  <CollectionListItem
                    collection={item.collection}
                    onClick={() => onSelectCollection(item.collection)}
                                   />
                </div>
              )
            }
            return (
              <div key={item.movie.id} data-title={item.movie.title}>
                <MovieListItem
                  movie={item.movie}
                  onClick={() => onSelectMovie(item.movie.id, item.movie)}
                  showSourceBadge={showSourceBadge}
                  collectionData={getCollectionForMovie(item.movie)}
                  onFixMatch={onFixMatch ? () => onFixMatch(item.movie.id, item.movie.title, item.movie.year, item.movie.file_path) : undefined}
                  onRescan={onRescan && item.movie.source_id && item.movie.file_path ? () => onRescan(item.movie.id, item.movie.source_id!, item.movie.library_id || null, item.movie.file_path!) : undefined}
                  onDismissUpgrade={onDismissUpgrade}
                               />
              </div>
            )
          })}
        </div>
        <div ref={listSentinelRef} className="h-1" />
        <div className="px-4 py-1.5 text-caption text-muted-foreground flex items-center gap-2">
          {moviesLoading && <RefreshCw className="w-3 h-3 animate-spin" />}
          <span>
            {movies.length === totalMovieCount
              ? `${totalMovieCount.toLocaleString()} movies`
              : `${movies.length.toLocaleString()} of ${totalMovieCount.toLocaleString()} movies`}
          </span>
        </div>
      </div>
    )
  }

  // Grid view — native CSS Grid, browser handles all sizing
  return (
    <div>
      {statsBar}
      <div className={gridClassName} style={gridStyle}>
        {displayItems.map((item) => {
          if (item.type === 'collection') {
            return (
              <div key={`collection-${item.collection.id}`} data-title={item.collection.collection_name}>
                <CollectionCard
                  collection={item.collection}
                  onClick={() => onSelectCollection(item.collection)}
                />
              </div>
            )
          }
          return (
            <div key={item.movie.id} data-title={item.movie.title}>
              <MovieCard
                movie={item.movie}
                onClick={() => onSelectMovie(item.movie.id, item.movie)}
                collectionData={getCollectionForMovie(item.movie)}
                showSourceBadge={showSourceBadge}
                onFixMatch={onFixMatch ? () => onFixMatch(item.movie.id, item.movie.title, item.movie.year, item.movie.file_path) : undefined}
                onRescan={onRescan && item.movie.source_id && item.movie.file_path ? () => onRescan(item.movie.id, item.movie.source_id!, item.movie.library_id || null, item.movie.file_path!) : undefined}
                onDismissUpgrade={onDismissUpgrade}
              />
            </div>
          )
        })}
      </div>
      {/* Skeleton placeholders — show while more items are available */}
      {isMobile && movies.length < totalMovieCount && (
        <div className={gridClassName} style={gridStyle}>
          {Array.from({ length: Math.min(12, totalMovieCount - movies.length) }).map((_, i) => (
            <div key={`skel-${i}`}>
              <div className="aspect-2/3 bg-muted/30 rounded-lg animate-pulse" />
              <div className="mt-2 h-3 bg-muted/30 rounded animate-pulse" />
              <div className="mt-1 h-3 w-2/3 bg-muted/20 rounded animate-pulse" />
            </div>
          ))}
        </div>
      )}
      <div ref={gridSentinelRef} className="h-1" />
      <div className="py-1.5 text-caption text-muted-foreground flex items-center gap-2">
        {moviesLoading && <RefreshCw className="w-3 h-3 animate-spin" />}
        <span>
          {movies.length === totalMovieCount
            ? `${totalMovieCount.toLocaleString()} movies`
            : `${movies.length.toLocaleString()} of ${totalMovieCount.toLocaleString()} movies`}
        </span>
      </div>
    </div>
  )
}

// Collection card for grid view
const CollectionCard = memo(({ collection, onClick }: { collection: MovieCollectionData; onClick: () => void }) => {
  const cardRef = useRef<HTMLDivElement>(null)

  return (
    <div
      ref={cardRef}
      tabIndex={0}
      className="focus-poster-only cursor-pointer hover-scale outline-hidden"
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick()
        }
      }}
    >
      {/* Poster */}
      <div className="aspect-2/3 bg-muted relative overflow-hidden rounded-lg shadow-lg shadow-black/30">
        {collection.poster_url ? (
          <img
            src={collection.poster_url}
            alt={collection.collection_name}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-muted/50">
            <Layers className="w-12 h-12 text-muted-foreground" />
          </div>
        )}
        {/* Collection badge — flush to poster edge */}
        <div className={`absolute bottom-0 right-0 z-10 text-caption font-semibold px-1.5 py-0.5 rounded-tl-lg flex items-center gap-1 ${
          collection.owned_movies >= collection.total_movies
            ? 'bg-green-600 text-white'
            : 'bg-foreground text-background'
        }`}>
          {collection.owned_movies >= collection.total_movies
            ? <Check className="w-3 h-3" strokeWidth={3} />
            : <Layers className="w-3 h-3" />
          }
          {collection.owned_movies}/{collection.total_movies}
        </div>
      </div>

      {/* Title below poster */}
      <div className="pt-2">
        <h4 className="font-medium text-label truncate">{collection.collection_name}</h4>
        <p className="text-caption text-muted-foreground">
          {collection.owned_movies} of {collection.total_movies} movies
        </p>
      </div>
    </div>
  )
}, (prevProps, nextProps) => {
  return prevProps.collection.id === nextProps.collection.id &&
         prevProps.collection.owned_movies === nextProps.collection.owned_movies &&
         prevProps.collection.total_movies === nextProps.collection.total_movies &&
         prevProps.collection.poster_url === nextProps.collection.poster_url
})

// Collection list item for list view
function CollectionListItem({ collection, onClick }: { collection: MovieCollectionData; onClick: () => void }) {
  const cardRef = useRef<HTMLDivElement>(null)

  return (
    <div
      ref={cardRef}
      tabIndex={0}
      className="group cursor-pointer rounded-lg bg-muted/20 hover:bg-muted/40 transition-colors duration-200 p-4 flex gap-4 items-center outline-hidden"
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick()
        }
      }}
    >
      {/* Poster Thumbnail */}
      <div className="w-16 h-24 bg-muted rounded-lg overflow-hidden shrink-0 relative shadow-md shadow-black/20">
        {collection.poster_url ? (
          <img
            src={collection.poster_url}
            alt={collection.collection_name}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Layers className="w-8 h-8 text-muted-foreground" />
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <h4 className="font-semibold text-label truncate">{collection.collection_name}</h4>
        <div className="flex items-center gap-1 mt-0.5">
          <span
            className="px-2 py-0.5 text-caption font-medium bg-foreground text-background rounded flex items-center gap-1"
            title={`${collection.owned_movies} of ${collection.total_movies} movies owned`}
          >
            <Layers className="w-3 h-3" />
            {collection.owned_movies}/{collection.total_movies}
          </span>
        </div>
      </div>
    </div>
  )
}

const MovieCard = memo(({ movie, onClick, collectionData, showSourceBadge, onFixMatch, onRescan, onDismissUpgrade }: { movie: MediaItem; onClick: () => void; collectionData?: MovieCollectionData; showSourceBadge?: boolean; onFixMatch?: (mediaItemId: number) => void; onRescan?: (mediaItemId: number) => Promise<void>; onDismissUpgrade?: (movie: MediaItem) => void }) => {
  const [showMenu, setShowMenu] = useState(false)
  const [isRescanning, setIsRescanning] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const menuRef = useMenuClose({ isOpen: showMenu, onClose: useCallback(() => setShowMenu(false), []) })

  const handleFixMatch = (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowMenu(false)
    if (onFixMatch && movie.id) {
      onFixMatch(movie.id)
    }
  }

  const handleRescan = async (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowMenu(false)
    if (onRescan && movie.id) {
      setIsRescanning(true)
      try {
        await onRescan(movie.id)
      } finally {
        setIsRescanning(false)
      }
    }
  }

  const handleDismissUpgrade = (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowMenu(false)
    if (onDismissUpgrade) {
      onDismissUpgrade(movie)
    }
  }

  const needsUpgrade = movie.tier_quality === 'LOW' || !!movie.needs_upgrade
  const showMenuButton = onFixMatch || onRescan || (onDismissUpgrade && needsUpgrade)

  return (
    <div
      ref={cardRef}
      tabIndex={0}
      className="focus-poster-only group cursor-pointer hover-scale outline-hidden"
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick()
        }
      }}
    >
      {/* Poster */}
      <div className="aspect-2/3 bg-muted relative overflow-hidden rounded-lg shadow-lg shadow-black/30">
        {/* 3-dot menu button */}
        {showMenuButton && (
          <div ref={menuRef} className="absolute top-2 left-2 z-20">
            <button
              onClick={(e) => {
                e.stopPropagation()
                setShowMenu(!showMenu)
              }}
              className={`w-7 h-7 rounded-full bg-black/60 hover:bg-black/80 flex items-center justify-center text-white transition-opacity ${isRescanning ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
            >
              {isRescanning ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <MoreVertical className="w-4 h-4" />
              )}
            </button>

            {showMenu && !isRescanning && (
              <DropdownMenu align="left">
                {onRescan && movie.file_path && (
                  <DropdownMenuItem onClick={handleRescan} icon={<RefreshCw className="w-3.5 h-3.5" />}>
                    Rescan File
                  </DropdownMenuItem>
                )}
                {onFixMatch && (
                  <DropdownMenuItem onClick={handleFixMatch} icon={<Pencil className="w-3.5 h-3.5" />}>
                    Fix Match
                  </DropdownMenuItem>
                )}
                {onDismissUpgrade && needsUpgrade && (
                  <DropdownMenuItem onClick={handleDismissUpgrade} icon={<EyeOff className="w-3.5 h-3.5" />}>
                    Dismiss Upgrade
                  </DropdownMenuItem>
                )}
              </DropdownMenu>
            )}
          </div>
        )}

        {/* Version Count Badge */}
        {movie.version_count && movie.version_count > 1 && (
          <div
            className="absolute top-2 right-2 z-10 bg-primary text-primary-foreground text-caption font-semibold px-1.5 py-0.5 rounded shadow-md"
            title={`${movie.version_count} versions available`}
          >
            {movie.version_count}x
          </div>
        )}

        {/* Source Badge - show which provider this item is from */}
        {showSourceBadge && movie.source_type && (
          <div
            className={`absolute bottom-2 left-2 ${providerColors[movie.source_type] || 'bg-gray-500'} text-white text-caption font-semibold px-1.5 py-0.5 rounded shadow-md`}
            title={movie.source_type.charAt(0).toUpperCase() + movie.source_type.slice(1)}
          >
            {movie.source_type.charAt(0).toUpperCase()}
          </div>
        )}

        {/* Quality Upgrade Badge — flush to poster edge */}
        {needsUpgrade && (
          <div className="absolute bottom-0 left-0 z-10 bg-destructive text-white text-caption font-semibold px-1.5 py-0.5 rounded-tr-lg flex items-center gap-1" title="Quality upgrade recommended">
            <CircleFadingArrowUp className="w-3 h-3" />
            Upgrade
          </div>
        )}

        {movie.poster_url ? (
          <img
            src={movie.poster_url}
            alt={movie.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-muted/50"><MoviePlaceholder className="w-20 h-20 text-muted-foreground" /></div>
        )}
      </div>

      {/* Title and Year below poster */}
      <div className="pt-2 flex gap-2 items-start">
        <div className="flex-1 min-w-0">
          <h4 className="font-medium text-label truncate">{movie.title}</h4>
          {movie.year && <p className="text-caption text-muted-foreground">{movie.year}</p>}
        </div>
        <div className="shrink-0 flex items-center gap-1">
          {/* Collection Badge - shown when movie is part of a collection */}
          {collectionData && (
            <div
              className={`text-caption font-semibold px-2 py-1 rounded shadow-md flex items-center gap-1 ${
                collectionData.completeness_percentage >= 100
                  ? 'bg-green-500 text-white'
                  : 'bg-foreground text-background border border-border'
              }`}
              title={`Part of ${collectionData.collection_name} (${collectionData.owned_movies}/${collectionData.total_movies})`}
            >
              <Layers className="w-3 h-3" />
              <span>{collectionData.owned_movies}/{collectionData.total_movies}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}, (prevProps, nextProps) => {
  // Compare all props that affect rendering
  return prevProps.movie.id === nextProps.movie.id &&
         prevProps.movie.tier_quality === nextProps.movie.tier_quality &&
         prevProps.movie.needs_upgrade === nextProps.movie.needs_upgrade &&
         prevProps.movie.poster_url === nextProps.movie.poster_url &&
         prevProps.movie.quality_tier === nextProps.movie.quality_tier &&
         prevProps.movie.source_type === nextProps.movie.source_type &&
         prevProps.movie.version_count === nextProps.movie.version_count &&
         prevProps.showSourceBadge === nextProps.showSourceBadge &&
         prevProps.collectionData?.id === nextProps.collectionData?.id &&
         prevProps.collectionData?.completeness_percentage === nextProps.collectionData?.completeness_percentage
})

const MovieListItem = memo(({ movie, onClick, showSourceBadge, collectionData, onFixMatch, onRescan, onDismissUpgrade }: { movie: MediaItem; onClick: () => void; showSourceBadge?: boolean; collectionData?: MovieCollectionData; onFixMatch?: (mediaItemId: number) => void; onRescan?: (mediaItemId: number) => Promise<void>; onDismissUpgrade?: (movie: MediaItem) => void }) => {
  const [showMenu, setShowMenu] = useState(false)
  const [isRescanning, setIsRescanning] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const menuRef = useMenuClose({ isOpen: showMenu, onClose: useCallback(() => setShowMenu(false), []) })
  const needsUpgrade = movie.tier_quality === 'LOW' || !!movie.needs_upgrade

  const handleFixMatch = (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowMenu(false)
    if (onFixMatch && movie.id) {
      onFixMatch(movie.id)
    }
  }

  const handleRescan = async (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowMenu(false)
    if (onRescan && movie.id) {
      setIsRescanning(true)
      try {
        await onRescan(movie.id)
      } finally {
        setIsRescanning(false)
      }
    }
  }

  const handleDismissUpgrade = (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowMenu(false)
    if (onDismissUpgrade) {
      onDismissUpgrade(movie)
    }
  }

  const showMenuButton = onFixMatch || onRescan || (onDismissUpgrade && needsUpgrade)

  return (
    <div
      ref={cardRef}
      tabIndex={0}
      className="group cursor-pointer rounded-lg bg-muted/20 hover:bg-muted/40 transition-colors duration-200 p-4 flex gap-4 items-center outline-hidden"
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onClick()
        }
      }}
    >
      {/* Poster Thumbnail */}
      <div className="w-16 h-24 bg-muted rounded-lg overflow-hidden shrink-0 relative shadow-md shadow-black/20">
        {movie.poster_url ? (
          <img
            src={movie.poster_url}
            alt={movie.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-muted/50"><MoviePlaceholder className="w-8 h-8 text-muted-foreground" /></div>
        )}
        {/* Upgrade badge — flush to poster edge */}
        {needsUpgrade && (
          <div className="absolute bottom-0 left-0 z-10 bg-destructive text-white text-caption font-semibold px-1.5 py-0.5 rounded-tr-lg flex items-center gap-1" title="Quality upgrade recommended">
            <CircleFadingArrowUp className="w-3 h-3" />
          </div>
        )}
        {/* Source badge for list view */}
        {showSourceBadge && movie.source_type && !needsUpgrade && (
          <div
            className={`absolute bottom-0 right-0 ${providerColors[movie.source_type] || 'bg-gray-500'} text-white text-caption font-semibold px-1 py-0.5 rounded`}
          >
            {movie.source_type.charAt(0).toUpperCase()}
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <h4 className="font-semibold text-label truncate">{movie.title}</h4>
        <div className="flex items-center gap-1 mt-0.5 text-caption text-muted-foreground">
          <span>
            {movie.year}{movie.year && movie.resolution ? ' • ' : ''}{movie.resolution}
            {movie.video_bitrate ? ` • ${(movie.video_bitrate / 1000).toFixed(1)} Mbps` : ''}
            {movie.audio_channels ? ` • ${movie.audio_channels}.0 Audio` : ''}
            {movie.version_count && movie.version_count > 1 && ` • ${movie.version_count} versions`}
          </span>
          {collectionData && (
            <span className={`px-2 py-0.5 text-caption font-medium rounded flex items-center gap-1 ml-1 ${
              collectionData.completeness_percentage >= 100
                ? 'bg-green-600 text-white'
                : 'bg-foreground text-background'
            }`}>
              {collectionData.completeness_percentage >= 100 && (
                <Check className="w-3 h-3" strokeWidth={3} />
              )}
              <Layers className="w-3 h-3" />
              {collectionData.owned_movies}/{collectionData.total_movies}
            </span>
          )}
        </div>
      </div>

      {/* 3-dot menu */}
      {showMenuButton && (
        <div ref={menuRef} className="relative shrink-0">
          <button
            onClick={(e) => {
              e.stopPropagation()
              setShowMenu(!showMenu)
            }}
            className="p-1.5 text-muted-foreground hover:text-foreground transition-colors"
          >
            {isRescanning ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <MoreVertical className="w-4 h-4" />
            )}
          </button>

          {showMenu && !isRescanning && (
            <DropdownMenu>
              {onRescan && movie.file_path && (
                <DropdownMenuItem onClick={handleRescan} icon={<RefreshCw className="w-3.5 h-3.5" />}>
                  Rescan File
                </DropdownMenuItem>
              )}
              {onFixMatch && (
                <DropdownMenuItem onClick={handleFixMatch} icon={<Pencil className="w-3.5 h-3.5" />}>
                  Fix Match
                </DropdownMenuItem>
              )}
              {onDismissUpgrade && needsUpgrade && (
                <DropdownMenuItem onClick={handleDismissUpgrade} icon={<EyeOff className="w-3.5 h-3.5" />}>
                  Dismiss Upgrade
                </DropdownMenuItem>
              )}
            </DropdownMenu>
          )}
        </div>
      )}
    </div>
  )
}, (prevProps, nextProps) => {
  // Compare all props that affect rendering
  return prevProps.movie.id === nextProps.movie.id &&
         prevProps.movie.tier_quality === nextProps.movie.tier_quality &&
         prevProps.movie.needs_upgrade === nextProps.movie.needs_upgrade &&
         prevProps.collectionData?.id === nextProps.collectionData?.id &&
         prevProps.collectionData?.completeness_percentage === nextProps.collectionData?.completeness_percentage &&
         prevProps.movie.poster_url === nextProps.movie.poster_url &&
         prevProps.movie.quality_tier === nextProps.movie.quality_tier &&
         prevProps.movie.source_type === nextProps.movie.source_type &&
         prevProps.movie.version_count === nextProps.movie.version_count &&
         prevProps.showSourceBadge === nextProps.showSourceBadge
})
