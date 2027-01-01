import { useState, useCallback, useEffect, type Dispatch, type SetStateAction } from 'react'
import type { MediaItem, MovieCollectionData } from '../types'

interface UseCollectionsReturn {
  showCollectionModal: boolean
  setShowCollectionModal: Dispatch<SetStateAction<boolean>>
  selectedCollection: MovieCollectionData | null
  setSelectedCollection: Dispatch<SetStateAction<MovieCollectionData | null>>
  getCollectionForMovie: (movie: MediaItem) => MovieCollectionData | undefined
  ownedMoviesForSelectedCollection: MediaItem[]
}

/**
 * Hook to manage movie collection state and lookups
 *
 * Fetches owned movies for the selected collection via IPC to avoid
 * relying on paginated items (which may not include all owned movies).
 */
export function useCollections(
  _items: MediaItem[],
  movieCollections: MovieCollectionData[]
): UseCollectionsReturn {
  // Collection modal state
  const [showCollectionModal, setShowCollectionModal] = useState(false)
  const [selectedCollection, setSelectedCollection] = useState<MovieCollectionData | null>(null)
  const [ownedMoviesForSelectedCollection, setOwnedMoviesForSelectedCollection] = useState<MediaItem[]>([])

  // Get collection data for a movie by checking owned_movie_ids
  const getCollectionForMovie = useCallback(
    (movie: MediaItem): MovieCollectionData | undefined => {
      if (!movie.tmdb_id) return undefined
      return movieCollections.find((c) => (c.owned_movie_ids || []).includes(movie.tmdb_id!))
    },
    [movieCollections]
  )

  // Fetch owned movies via IPC when a collection is selected
  useEffect(() => {
    if (!selectedCollection) {
      setOwnedMoviesForSelectedCollection([])
      return
    }

    const tmdbIds = selectedCollection.owned_movie_ids || []
    if (tmdbIds.length === 0) {
      setOwnedMoviesForSelectedCollection([])
      return
    }

    window.electronAPI.getMediaItemsByTmdbIds(tmdbIds).then((items) => {
      setOwnedMoviesForSelectedCollection(items as MediaItem[])
    }).catch(() => {
      setOwnedMoviesForSelectedCollection([])
    })
  }, [selectedCollection])

  return {
    showCollectionModal,
    setShowCollectionModal,
    selectedCollection,
    setSelectedCollection,
    getCollectionForMovie,
    ownedMoviesForSelectedCollection,
  }
}
