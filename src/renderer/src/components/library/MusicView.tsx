import { useState, useEffect, useMemo, useCallback, memo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { FixedSizeList as VirtualList } from 'react-window'
import { Music, Disc3, User, MoreVertical, RefreshCw, X, Pencil, CircleFadingArrowUp, EyeOff, ChevronDown, ChevronUp, ChevronLeft, Copy, Check } from 'lucide-react'
import { AddToWishlistButton } from '../wishlist/AddToWishlistButton'
import { DropdownMenu, DropdownMenuItem } from '../ui/DropdownMenu'
import { Button } from '../ui/Button'
import { AnimatedNumber } from '../ui/AnimatedNumber'
import { useMenuClose } from '../../hooks/useMenuClose'
import { providerColors, formatDuration } from './mediaUtils'
import { getScoreColor } from '../../utils/qualityColors'
import { useTheme } from '../../contexts/ThemeContext'
import type {
  MusicArtist,
  MusicAlbum,
  MusicTrack,
  MusicStats,
  MissingAlbum,
  MissingTrack,
  ArtistCompletenessData,
  AlbumCompletenessData
} from './types'

// ============================================================================
// MUSIC VIEW COMPONENTS
// ============================================================================

export function MusicView({
  artists,
  totalArtistCount,
  artistsLoading,
  onLoadMoreArtists,
  albums,
  tracks,
  allTracks,
  totalTrackCount,
  tracksLoading,
  onLoadMoreTracks,
  totalAlbumCount,
  albumsLoading,
  onLoadMoreAlbums,
  albumSortColumn,
  albumSortDirection,
  onAlbumSortChange,
  stats,
  selectedArtist,
  selectedAlbum,
  artistCompleteness,
  albumCompleteness,
  allAlbumCompleteness,
  musicViewMode,
  trackSortColumn,
  trackSortDirection,
  onTrackSortChange,
  onSelectArtist,
  onSelectAlbum,
  onBack,
  gridScale,
  viewType,
  searchQuery,
  qualityFilter,
  showSourceBadge,
  onAnalyzeAlbum,
  onAnalyzeArtist,
  onArtistCompletenessUpdated,
  onFixArtistMatch,
  onFixAlbumMatch,
  onRescanTrack,
  includeEps,
  includeSingles,
  onDismissMissingAlbum,
  isMobile = false,
  isTablet = false,
}: {
  artists: MusicArtist[]
  totalArtistCount: number
  artistsLoading: boolean
  onLoadMoreArtists: () => void
  albums: MusicAlbum[]
  tracks: MusicTrack[]
  allTracks: MusicTrack[]
  totalTrackCount: number
  tracksLoading: boolean
  onLoadMoreTracks: () => void
  totalAlbumCount: number
  albumsLoading: boolean
  onLoadMoreAlbums: () => void
  albumSortColumn: 'title' | 'artist'
  albumSortDirection: 'asc' | 'desc'
  onAlbumSortChange: (column: 'title' | 'artist', direction: 'asc' | 'desc') => void
  stats: MusicStats | null
  selectedArtist: MusicArtist | null
  selectedAlbum: MusicAlbum | null
  artistCompleteness: Map<string, ArtistCompletenessData>
  albumCompleteness: AlbumCompletenessData | null
  allAlbumCompleteness: Map<number, AlbumCompletenessData>
  musicViewMode: 'artists' | 'albums' | 'tracks'
  trackSortColumn: 'title' | 'artist' | 'album' | 'codec' | 'duration'
  trackSortDirection: 'asc' | 'desc'
  onTrackSortChange: (column: 'title' | 'artist' | 'album' | 'codec' | 'duration', direction: 'asc' | 'desc') => void
  onSelectArtist: (artist: MusicArtist) => void
  onSelectAlbum: (album: MusicAlbum) => void
  onBack: () => void
  gridScale: number
  viewType: 'grid' | 'list'
  searchQuery: string
  qualityFilter: 'all' | 'low' | 'medium' | 'high'
  showSourceBadge: boolean
  onAnalyzeAlbum: (albumId: number) => Promise<void>
  onAnalyzeArtist: (artistId: number) => Promise<void>
  onArtistCompletenessUpdated: () => void
  onFixArtistMatch?: (artistId: number, artistName: string) => void
  onFixAlbumMatch?: (albumId: number, albumTitle: string, artistName: string) => void
  onRescanTrack?: (track: MusicTrack) => Promise<void>
  includeEps: boolean
  includeSingles: boolean
  onDismissMissingAlbum?: (album: MissingAlbum, artistName: string, artistMusicbrainzId?: string) => Promise<void>
  isMobile?: boolean
  isTablet?: boolean
}) {
  const { effectiveIsDark } = useTheme()
  const [isAnalyzingAlbum, setIsAnalyzingAlbum] = useState(false)
  const [isAnalyzingArtist, setIsAnalyzingArtist] = useState(false)
  const [showArtistMenu, setShowArtistMenu] = useState(false)
  const [bioExpanded, setBioExpanded] = useState(false)
  const [copiedTitle, setCopiedTitle] = useState(false)
  useEffect(() => { setBioExpanded(false); setCopiedTitle(false) }, [selectedArtist])
  const artistMenuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!showArtistMenu) return
    const handle = (e: MouseEvent) => {
      if (artistMenuRef.current && !artistMenuRef.current.contains(e.target as Node)) setShowArtistMenu(false)
    }
    document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [showArtistMenu])
  const [trackMenuOpen, setTrackMenuOpen] = useState<string | number | null>(null)
  const [rescanningTrackId, setRescanningTrackId] = useState<string | number | null>(null)
  const trackMenuRef = useRef<HTMLDivElement>(null)
  const albumSentinelRef = useRef<HTMLDivElement>(null)
  const artistSentinelRef = useRef<HTMLDivElement>(null)

  // IntersectionObserver for artist grid infinite scroll
  useEffect(() => {
    if (!artistSentinelRef.current || musicViewMode !== 'artists') return
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) onLoadMoreArtists() },
      { rootMargin: '400px' }
    )
    observer.observe(artistSentinelRef.current)
    return () => observer.disconnect()
  }, [onLoadMoreArtists, musicViewMode])

  // IntersectionObserver for album grid infinite scroll
  useEffect(() => {
    if (!albumSentinelRef.current || musicViewMode !== 'albums' || viewType !== 'grid') return
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) onLoadMoreAlbums() },
      { rootMargin: '400px' }
    )
    observer.observe(albumSentinelRef.current)
    return () => observer.disconnect()
  }, [onLoadMoreAlbums, musicViewMode, viewType])

  // Click-outside and Escape key handler for track menu
  useEffect(() => {
    if (trackMenuOpen === null) return

    const handleClickOutside = (event: MouseEvent) => {
      if (trackMenuRef.current && !trackMenuRef.current.contains(event.target as Node)) {
        setTrackMenuOpen(null)
      }
    }
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTrackMenuOpen(null)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [trackMenuOpen])

  // Handle track rescan
  const handleTrackRescan = async (trackId: string | number, originalTrack: MusicTrack | undefined) => {
    if (!originalTrack || !onRescanTrack) return
    setTrackMenuOpen(null)
    setRescanningTrackId(trackId)
    try {
      await onRescanTrack(originalTrack)
    } finally {
      setRescanningTrackId(null)
    }
  }
  const [selectedTrackForQuality, setSelectedTrackForQuality] = useState<{
    title: string
    codec?: string
    bitrate?: number
    sample_rate?: number
    bit_depth?: number
    is_lossless?: boolean
    qualityTier: string | null
    artist_name?: string
    album_title?: string
    mood?: string
    genres?: string
    file_path?: string
    album_thumb_url?: string
  } | null>(null)

  // Close track quality modal on Escape
  useEffect(() => {
    if (!selectedTrackForQuality) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedTrackForQuality(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedTrackForQuality])

  // Track list column state
  const [trackColumnWidths, setTrackColumnWidths] = useState({
    title: 200,
    artist: 160,
    album: 180,
    quality: 60,
    codec: 70,
    duration: 60
  })
  // trackSortColumn and trackSortDirection are now passed as props from parent

  // Album sort state is now passed from parent (for server-side pagination)
  const [resizingColumn, setResizingColumn] = useState<string | null>(null)
  const resizeStartX = useRef(0)
  const resizeStartWidth = useRef(0)

  // Column resize handlers - use refs to avoid re-renders during drag
  const pendingWidthRef = useRef<number>(0)
  const rafIdRef = useRef<number | null>(null)

  const handleResizeStart = (column: string, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setResizingColumn(column)
    resizeStartX.current = e.clientX
    resizeStartWidth.current = trackColumnWidths[column as keyof typeof trackColumnWidths]
    pendingWidthRef.current = resizeStartWidth.current
  }

  useEffect(() => {
    if (!resizingColumn) return

    const handleMouseMove = (e: MouseEvent) => {
      const delta = e.clientX - resizeStartX.current
      pendingWidthRef.current = Math.max(50, resizeStartWidth.current + delta)

      // Use RAF to batch updates and update only the header visually during drag
      if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current)
      rafIdRef.current = requestAnimationFrame(() => {
        const header = document.querySelector(`[data-resize-column="${resizingColumn}"]`) as HTMLElement
        if (header) header.style.width = `${pendingWidthRef.current}px`
      })
    }

    const handleMouseUp = () => {
      // Only update state once on mouse up
      if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current)
      setTrackColumnWidths(prev => ({ ...prev, [resizingColumn]: pendingWidthRef.current }))
      setResizingColumn(null)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
      if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current)
    }
  }, [resizingColumn])

  // Column sort handler for tracks (delegates to parent via prop)
  const handleTrackSort = (column: 'title' | 'artist' | 'album' | 'codec' | 'duration') => {
    if (trackSortColumn === column) {
      onTrackSortChange(column, trackSortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      onTrackSortChange(column, 'asc')
    }
  }

  // Column sort handler for albums (delegates to parent via prop)
  const handleAlbumSort = (column: 'title' | 'artist') => {
    if (albumSortColumn === column) {
      onAlbumSortChange(column, albumSortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      onAlbumSortChange(column, 'asc')
    }
  }

  // Wrapper to handle analyze with loading state
  const handleAnalyzeAlbum = async (albumId: number) => {
    setIsAnalyzingAlbum(true)
    try {
      await onAnalyzeAlbum(albumId)
    } finally {
      setIsAnalyzingAlbum(false)
    }
  }

  // Wrapper to handle artist analysis with loading state
  const handleAnalyzeArtist = async (artistId: number) => {
    setIsAnalyzingArtist(true)
    try {
      await onAnalyzeArtist(artistId)
      onArtistCompletenessUpdated()
    } finally {
      setIsAnalyzingArtist(false)
    }
  }

  const posterMinWidth = useMemo(() => {
    const widthMap: Record<number, number> = {
      1: 120, 2: 140, 3: 160, 4: 180, 5: 200, 6: 240, 7: 300
    }
    return widthMap[gridScale] || widthMap[5]
  }, [gridScale])

  const gridClassName = isMobile && !isTablet
    ? 'grid grid-cols-3 gap-3'
    : 'grid gap-4'

  const gridStyle = (isMobile && !isTablet)
    ? undefined
    : { gridTemplateColumns: isTablet ? 'repeat(auto-fill, minmax(130px, 1fr))' : `repeat(auto-fill, ${posterMinWidth}px)` }

  // Create lookup maps for artist and album names
  const artistNameMap = useMemo(() => {
    const map = new Map<number, string>()
    artists.forEach(a => map.set(a.id, a.name))
    return map
  }, [artists])

  const albumInfoMap = useMemo(() => {
    const map = new Map<number, { title: string; artistName?: string }>()
    albums.forEach(a => map.set(a.id, { title: a.title, artistName: a.artist_name }))
    return map
  }, [albums])

  // Artists are now filtered and sorted server-side via pagination

  // Filter albums for selected artist or all albums
  // Fetch artist's albums from server when not available in paginated array
  const [artistAlbums, setArtistAlbums] = useState<MusicAlbum[]>([])
  useEffect(() => {
    if (!selectedArtist) { setArtistAlbums([]); return }
    const localMatch = albums.filter(a => a.artist_id === selectedArtist.id || a.artist_name === selectedArtist.name)
    if (localMatch.length > 0) { setArtistAlbums([]); return }
    // Albums not in paginated list — fetch from server
    window.electronAPI.musicGetAlbums({ artistId: selectedArtist.id, artistName: selectedArtist.name, limit: 500, offset: 0 }).then((result) => {
      setArtistAlbums(result as MusicAlbum[])
    }).catch(() => setArtistAlbums([]))
  }, [selectedArtist, albums])

  const filteredAlbums = useMemo(() => {
    let filtered = selectedArtist
      ? [...albums, ...artistAlbums].filter(a => a.artist_id === selectedArtist.id || a.artist_name === selectedArtist.name)
      : albums

    // Deduplicate by ID (in case some overlap between paginated + fetched)
    if (selectedArtist && artistAlbums.length > 0) {
      const seen = new Set<number>()
      filtered = filtered.filter(a => {
        if (!a.id || seen.has(a.id)) return false
        seen.add(a.id)
        return true
      })
    }

    // Apply search filter when not viewing a specific artist
    if (!selectedArtist && searchQuery.trim()) {
      filtered = filtered.filter(album =>
        album.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        album.artist_name.toLowerCase().includes(searchQuery.toLowerCase())
      )
    }

    return filtered.sort((a, b) => (a.year || 0) - (b.year || 0))
  }, [albums, artistAlbums, selectedArtist, searchQuery])


  // Albums are now filtered/sorted server-side via loadPaginatedAlbums
  const allFilteredAlbums = albums

  // Tracks are now loaded from the server pre-filtered/sorted/paginated.
  // Quality filter is still applied client-side on the loaded page (lightweight).
  const filteredTracks = useMemo(() => {
    if (qualityFilter === 'all') return allTracks

    const LOSSLESS_CODECS = ['flac', 'alac', 'wav', 'aiff', 'pcm', 'dsd', 'ape', 'wavpack', 'wv']
    const isLosslessCodec = (codec?: string): boolean => {
      if (!codec) return false
      return LOSSLESS_CODECS.some(c => codec.toLowerCase().includes(c))
    }
    const getTrackQualityTier = (track: MusicTrack): 'ultra' | 'high' | 'high-lossy' | 'medium' | 'low' | null => {
      const bitrateKbps = track.audio_bitrate || 0
      const sampleRate = track.sample_rate || 0
      const bitDepth = track.bit_depth || 16
      const isLossless = track.is_lossless || isLosslessCodec(track.audio_codec)
      if (isLossless && (bitDepth >= 24 || sampleRate > 48000)) return 'ultra'
      if (isLossless) return 'high'
      if (bitrateKbps >= 256) return 'high-lossy'
      if (track.audio_codec?.toLowerCase().includes('aac')) {
        if (bitrateKbps >= 128) return 'medium'
      } else {
        if (bitrateKbps >= 160) return 'medium'
      }
      if (bitrateKbps > 0) return 'low'
      if (track.audio_codec) {
        const cl = track.audio_codec.toLowerCase()
        if (cl.includes('mp3') || cl.includes('aac') || cl.includes('ogg')) return 'medium'
      }
      return null
    }
    return allTracks.filter(track => {
      const tier = getTrackQualityTier(track)
      if (qualityFilter === 'high') return tier === 'ultra' || tier === 'high'
      if (qualityFilter === 'medium') return tier === 'medium'
      if (qualityFilter === 'low') return tier === 'low'
      return true
    })
  }, [allTracks, qualityFilter])

  // Album detail view
  if (selectedAlbum) {
    return (
      <div className={isMobile ? '' : 'space-y-6'}>
        {/* Album Header */}
        {isMobile ? (
          <div className="relative px-4 pb-3 mb-4 -mx-4" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 24px)', minHeight: '200px' }}>
            <div className="relative z-[1] mb-4">
              <Button variant="tertiary" size="sm" onClick={onBack} icon={<ChevronLeft className="w-4 h-4" />} className="text-white">
                Back to {selectedArtist ? selectedArtist.name : 'albums'}
              </Button>
            </div>
            {(selectedAlbum.art_url || selectedAlbum.thumb_url) && (
              <div className="absolute top-0 right-0 w-3/4 will-change-transform" style={{ height: '130%', transform: 'translateY(var(--parallax-y, 0px))' }}>
                <img src={(selectedAlbum.art_url || selectedAlbum.thumb_url)!} alt="" className="w-full h-full object-cover object-center" />
                <div className="absolute inset-0 bg-gradient-to-r from-background to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-transparent" />
              </div>
            )}
            <div className="relative z-[1]">
              {/* Album cover art */}
              {selectedAlbum.thumb_url && (
                <div className="w-28 h-28 rounded-lg overflow-hidden shadow-lg shadow-black/30 mb-3">
                  <img src={selectedAlbum.thumb_url} alt={selectedAlbum.title} className="w-full h-full object-cover" />
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <h2 className="text-h2 font-semibold">{selectedAlbum.title}</h2>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    navigator.clipboard.writeText(selectedAlbum.title)
                    setCopiedTitle(true)
                    setTimeout(() => setCopiedTitle(false), 1500)
                  }}
                  className="shrink-0 p-1 text-muted-foreground hover:text-foreground transition-colors"
                  title="Copy title"
                >
                  {copiedTitle ? <Check className="w-4 h-4 text-foreground" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-title text-muted-foreground">{selectedAlbum.artist_name}</p>
              {selectedAlbum.year && (
                <p className="text-label text-muted-foreground mt-1">{selectedAlbum.year}</p>
              )}
              {(() => {
                const losslessCodecs = ['flac', 'alac', 'wav', 'aiff', 'dsd', 'ape', 'wavpack', 'pcm']
                const codec = (selectedAlbum.best_audio_codec || '').toLowerCase()
                const isLossless = losslessCodecs.some(c => codec.includes(c))
                const isHiRes = isLossless && ((selectedAlbum.best_bit_depth || 0) > 16 || (selectedAlbum.best_sample_rate || 0) > 48000)
                return (
                  <div className="flex flex-wrap gap-2 mt-3 ">
                    {isHiRes && (
                      <span className="px-2 py-1 text-caption font-semibold bg-purple-600 text-white rounded">Hi-Res</span>
                    )}
                    {isLossless && !isHiRes && (
                      <span className="px-2 py-1 text-caption font-semibold bg-green-600 text-white rounded">Lossless</span>
                    )}
                    {(selectedAlbum.best_bit_depth ?? 0) > 16 && (
                      <span className="px-2 py-1 text-caption font-semibold bg-orange-600 text-white rounded">
                        {selectedAlbum.best_bit_depth}-bit
                      </span>
                    )}
                    {selectedAlbum.album_type && selectedAlbum.album_type !== 'album' && (
                      <span className="px-2 py-1 text-caption font-semibold bg-gray-600 text-white rounded capitalize">
                        {selectedAlbum.album_type}
                      </span>
                    )}
                  </div>
                )
              })()}
              <p className="text-label text-muted-foreground mt-3">
                {selectedAlbum.track_count}{albumCompleteness ? ` of ${albumCompleteness.total_tracks}` : ''} tracks
                {selectedAlbum.duration_ms && (
                  <> • {Math.floor(selectedAlbum.duration_ms / 60000)} min</>
                )}
              </p>
              <div className="mt-3 flex ">
                <Button
                  onClick={() => selectedAlbum.id && handleAnalyzeAlbum(selectedAlbum.id)}
                  disabled={isAnalyzingAlbum}
                  loading={isAnalyzingAlbum}
                  size="sm"
                  icon={!isAnalyzingAlbum ? <RefreshCw className="w-3.5 h-3.5" /> : undefined}
                >
                  {isAnalyzingAlbum ? 'Analyzing...' : 'Analyze for missing tracks'}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mb-6">
            <Button variant="tertiary" size="sm" onClick={onBack} icon={<ChevronLeft className="w-4 h-4" />}>
              Back to {selectedArtist ? selectedArtist.name : 'albums'}
            </Button>
            <div className="flex items-start gap-6 mt-3">
              <div className="w-44 aspect-square bg-muted rounded-lg overflow-hidden shrink-0 shadow-lg shadow-black/30">
              {selectedAlbum.thumb_url ? (
                <img
                  src={selectedAlbum.thumb_url}
                  alt={selectedAlbum.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Disc3 className="w-16 h-16 text-muted-foreground" />
                </div>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="text-h1 font-semibold">{selectedAlbum.title}</h2>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    navigator.clipboard.writeText(selectedAlbum.title)
                    setCopiedTitle(true)
                    setTimeout(() => setCopiedTitle(false), 1500)
                  }}
                  className="shrink-0 p-1 text-muted-foreground hover:text-foreground transition-colors"
                  title="Copy title"
                >
                  {copiedTitle ? <Check className="w-4 h-4 text-foreground" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-title text-muted-foreground">{selectedAlbum.artist_name}</p>
              {selectedAlbum.year && (
                <p className="text-label text-muted-foreground mt-1">{selectedAlbum.year}</p>
              )}
              {(() => {
                const losslessCodecs = ['flac', 'alac', 'wav', 'aiff', 'dsd', 'ape', 'wavpack', 'pcm']
                const codec = (selectedAlbum.best_audio_codec || '').toLowerCase()
                const isLossless = losslessCodecs.some(c => codec.includes(c))
                const isHiRes = isLossless && ((selectedAlbum.best_bit_depth || 0) > 16 || (selectedAlbum.best_sample_rate || 0) > 48000)
                return (
                  <div className="flex flex-wrap gap-2 mt-3">
                    {isHiRes && (
                      <span className="px-2 py-1 text-caption font-semibold bg-purple-600 text-white rounded">Hi-Res</span>
                    )}
                    {isLossless && !isHiRes && (
                      <span className="px-2 py-1 text-caption font-semibold bg-green-600 text-white rounded">Lossless</span>
                    )}
                    {(selectedAlbum.best_bit_depth ?? 0) > 16 && (
                      <span className="px-2 py-1 text-caption font-semibold bg-orange-600 text-white rounded">
                        {selectedAlbum.best_bit_depth}-bit
                      </span>
                    )}
                    {selectedAlbum.album_type && selectedAlbum.album_type !== 'album' && (
                      <span className="px-2 py-1 text-caption font-semibold bg-gray-600 text-white rounded capitalize">
                        {selectedAlbum.album_type}
                      </span>
                    )}
                  </div>
                )
              })()}
              <p className="text-label text-muted-foreground mt-3">
                {selectedAlbum.track_count}{albumCompleteness ? ` of ${albumCompleteness.total_tracks}` : ''} tracks
                {selectedAlbum.duration_ms && (
                  <> • {Math.floor(selectedAlbum.duration_ms / 60000)} min</>
                )}
              </p>
              <div className="mt-3">
                <Button
                  onClick={() => selectedAlbum.id && handleAnalyzeAlbum(selectedAlbum.id)}
                  disabled={isAnalyzingAlbum}
                  loading={isAnalyzingAlbum}
                  size="sm"
                  icon={!isAnalyzingAlbum ? <RefreshCw className="w-3.5 h-3.5" /> : undefined}
                >
                  {isAnalyzingAlbum ? 'Analyzing...' : 'Analyze for missing tracks'}
                </Button>
              </div>
            </div>
          </div>
          </div>
        )}

        {/* Track List - Combined owned and missing tracks */}
        {(() => {
          // Parse missing tracks from completeness data
          let missingTracks: MissingTrack[] = []
          if (albumCompleteness) {
            try {
              missingTracks = JSON.parse(albumCompleteness.missing_tracks || '[]')
            } catch { /* ignore */ }
          }

          // Create unified track list with type marker
          type UnifiedTrack = {
            id: string | number
            title: string
            track_number?: number
            disc_number?: number
            duration_ms?: number
            codec?: string
            bitrate?: number
            sample_rate?: number
            bit_depth?: number
            is_hi_res?: boolean
            is_lossless?: boolean
            isMissing: boolean
            musicbrainz_id?: string
            // For rescan functionality
            source_id?: string
            library_id?: string
            file_path?: string
            originalTrack?: MusicTrack
          }

          // Quality tier calculation based on audio file specs
          // Tiers: Ultra (Hi-Res) > High (CD Lossless) > Medium (Transparent Lossy) > Low
          type QualityTier = 'ultra' | 'high' | 'high-lossy' | 'medium' | 'low' | null

          // Lossless codecs
          const LOSSLESS_CODECS = ['flac', 'alac', 'wav', 'aiff', 'pcm', 'dsd', 'ape', 'wavpack', 'wv']

          const isLosslessCodec = (codec?: string): boolean => {
            if (!codec) return false
            const codecLower = codec.toLowerCase()
            return LOSSLESS_CODECS.some(c => codecLower.includes(c))
          }

          const isAACCodec = (codec?: string): boolean => {
            if (!codec) return false
            return codec.toLowerCase().includes('aac')
          }

          const getQualityTier = (track: UnifiedTrack): QualityTier => {
            if (track.isMissing) return null

            // Plex returns bitrate in kbps already
            const bitrateKbps = track.bitrate || 0
            const sampleRate = track.sample_rate || 0
            const bitDepth = track.bit_depth || 16
            const isLossless = track.is_lossless || isLosslessCodec(track.codec)

            // ULTRA / HI-RES: Lossless with bit depth >= 24-bit OR sample rate > 48kHz
            if (isLossless && (bitDepth >= 24 || sampleRate > 48000)) {
              return 'ultra'
            }

            // HIGH (CD-QUALITY LOSSLESS): Lossless at standard resolution (44.1/48kHz, 16-bit)
            if (isLossless) {
              return 'high'
            }

            // HIGH-LOSSY: Lossy with bitrate >= 256 kbps
            if (bitrateKbps >= 256) return 'high-lossy'

            // MEDIUM: Lossy with bitrate >= 160 kbps (MP3) OR AAC >= 128 kbps
            if (isAACCodec(track.codec)) {
              // AAC is more efficient - 128+ kbps is considered transparent
              if (bitrateKbps >= 128) return 'medium'
            } else {
              // MP3/other lossy - 160+ kbps for transparent quality
              if (bitrateKbps >= 160) return 'medium'
            }

            // LOW: Lossy with bitrate < 160 kbps (or < 128 for AAC)
            if (bitrateKbps > 0) {
              return 'low'
            }

            // If no bitrate info but we have a codec, try to infer quality
            if (track.codec) {
              // If it's a known lossy codec without bitrate, assume medium quality
              const codecLower = track.codec.toLowerCase()
              if (codecLower.includes('mp3') || codecLower.includes('aac') || codecLower.includes('ogg')) {
                return 'medium'
              }
            }

            return null
          }

          const qualityTierConfig: Record<QualityTier & string, { label: string; class: string; title: string }> = {
            'ultra': { label: 'Ultra', class: 'bg-foreground text-background', title: 'Hi-Res lossless: 24-bit or >48kHz sample rate' },
            'high': { label: 'High', class: 'bg-foreground text-background', title: 'CD-quality lossless: FLAC/ALAC/WAV at 16-bit/44.1-48kHz' },
            'high-lossy': { label: 'High', class: 'bg-foreground text-background', title: 'High bitrate lossy: 256+ kbps' },
            'medium': { label: 'Medium', class: 'bg-foreground text-background', title: 'Transparent lossy: MP3 >=160kbps or AAC >=128kbps' },
            'low': { label: 'Low', class: 'bg-foreground text-background', title: 'Low bitrate lossy: below transparent threshold' },
          }

          const unifiedTracks: UnifiedTrack[] = [
            // Owned tracks
            ...tracks.map(t => ({
              id: t.id,
              title: t.title,
              track_number: t.track_number,
              disc_number: t.disc_number,
              duration_ms: t.duration,
              codec: t.audio_codec,
              bitrate: t.audio_bitrate,
              sample_rate: t.sample_rate,
              bit_depth: t.bit_depth,
              is_hi_res: t.is_hi_res,
              is_lossless: t.is_lossless,
              isMissing: false,
              // For rescan functionality
              source_id: t.source_id,
              library_id: t.library_id,
              file_path: t.file_path,
              originalTrack: t
            })),
            // Missing tracks
            ...missingTracks.map((t, idx) => ({
              id: t.musicbrainz_id || `missing-${idx}`,
              title: t.title,
              track_number: t.track_number,
              disc_number: t.disc_number,
              duration_ms: t.duration_ms,
              codec: undefined,
              bitrate: undefined,
              is_hi_res: undefined,
              is_lossless: undefined,
              isMissing: true,
              musicbrainz_id: t.musicbrainz_id
            }))
          ]

          // Sort by disc number, then track number
          unifiedTracks.sort((a, b) => {
            const discA = a.disc_number || 1
            const discB = b.disc_number || 1
            if (discA !== discB) return discA - discB
            const trackA = a.track_number || 999
            const trackB = b.track_number || 999
            return trackA - trackB
          })

          return (
            <div className={`divide-y divide-border/50 ${isMobile ? 'relative z-[1]' : ''}`}>
              {unifiedTracks.map((track) => {
                const qualityTier = getQualityTier(track)
                const tierConfig = qualityTier ? qualityTierConfig[qualityTier] : null

                return (
                  <div
                    key={track.id}
                    className={`flex items-center gap-4 py-3 px-2 transition-colors group ${
                      track.isMissing
                        ? 'opacity-40'
                        : 'hover:bg-muted/30 cursor-pointer'
                    }`}
                    onClick={() => {
                      if (!track.isMissing) {
                        setSelectedTrackForQuality({
                          title: track.title,
                          codec: track.codec,
                          bitrate: track.bitrate,
                          sample_rate: track.sample_rate,
                          bit_depth: track.bit_depth,
                          is_lossless: track.is_lossless,
                          qualityTier: qualityTier,
                          artist_name: selectedAlbum.artist_name,
                          album_title: selectedAlbum.title,
                          album_thumb_url: selectedAlbum.thumb_url,
                          mood: track.originalTrack?.mood,
                          genres: track.originalTrack?.genres,
                          file_path: track.file_path || track.originalTrack?.file_path,
                        })
                      }
                    }}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`text-label font-semibold shrink-0 ${
                          track.isMissing ? 'text-muted-foreground/50' : 'text-muted-foreground'
                        }`}>
                          {track.track_number || '-'}
                        </span>
                        <h4 className={`font-semibold truncate ${
                          track.isMissing ? 'text-muted-foreground' : ''
                        }`}>
                          {track.title}
                        </h4>
                      </div>
                      <div className={`flex items-center gap-1 text-caption mt-0.5 ${
                        track.isMissing ? 'text-muted-foreground/50' : 'text-muted-foreground'
                      }`}>
                        <span>
                          {[
                            track.duration_ms ? `${Math.floor(track.duration_ms / 60000)}:${String(Math.floor((track.duration_ms % 60000) / 1000)).padStart(2, '0')}` : null,
                            !track.isMissing && track.codec ? track.codec.toUpperCase() : null,
                            !track.isMissing && track.bitrate ? `${Math.round(track.bitrate)} kbps` : null,
                            !track.isMissing && track.sample_rate ? (track.sample_rate >= 1000 ? `${(track.sample_rate / 1000).toFixed(1)}kHz` : `${track.sample_rate}Hz`) : null,
                            !track.isMissing && track.bit_depth ? `${track.bit_depth}-bit` : null,
                          ].filter(Boolean).join(' • ')}
                        </span>
                        {tierConfig && qualityTier === 'low' && (
                          <>
                            <span>•</span>
                            <span title={tierConfig.title}><CircleFadingArrowUp className="w-4 h-4 text-destructive shrink-0" /></span>
                          </>
                        )}
                      </div>
                      {!isMobile && !track.isMissing && track.file_path && (
                        <div className="text-caption text-muted-foreground/50 truncate mt-0.5" title={track.file_path}>
                          {track.file_path.split(/[/\\]/).slice(-2).join('/')}
                        </div>
                      )}
                    </div>
                    {/* 3-dot menu for owned tracks with file_path */}
                    {!track.isMissing && track.file_path && onRescanTrack && (
                      <div className="relative shrink-0" ref={trackMenuOpen === track.id ? trackMenuRef : undefined}>
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            setTrackMenuOpen(trackMenuOpen === track.id ? null : track.id)
                          }}
                          className="p-1.5 text-muted-foreground hover:text-foreground transition-colors"
                        >
                          {rescanningTrackId === track.id ? (
                            <RefreshCw className="w-4 h-4 animate-spin" />
                          ) : (
                            <MoreVertical className="w-4 h-4" />
                          )}
                        </button>
                        {trackMenuOpen === track.id && rescanningTrackId !== track.id && (
                          <DropdownMenu className="min-w-[140px] z-50">
                            <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleTrackRescan(track.id, track.originalTrack) }} icon={<RefreshCw className="w-3.5 h-3.5" />}>
                              Rescan File
                            </DropdownMenuItem>
                          </DropdownMenu>
                        )}
                      </div>
                    )}
                    {/* Add to wishlist button for missing tracks */}
                    {track.isMissing && (
                      <div className="shrink-0">
                        <AddToWishlistButton
                          mediaType="track"
                          title={track.title}
                          musicbrainzId={track.musicbrainz_id}
                          artistName={selectedAlbum.artist_name}
                          albumTitle={selectedAlbum.title}
                          posterUrl={selectedAlbum.thumb_url || undefined}
                          compact
                        />
                      </div>
                    )}
                  </div>
                )
              })}
              {unifiedTracks.length === 0 && (
                <div className="py-8 text-center text-muted-foreground">
                  No tracks found
                </div>
              )}
            </div>
          )
        })()}

        {/* Track Quality Details Modal */}
        {selectedTrackForQuality && (() => {
          const tier = selectedTrackForQuality.qualityTier
          const bitrateKbps = selectedTrackForQuality.bitrate || 0
          const isLossy = !selectedTrackForQuality.is_lossless
          const isHighLossy = isLossy && bitrateKbps >= 256
          const tierDescription = tier === 'ultra' ? 'Hi-Res Lossless' :
                                  tier === 'high' ? 'CD-Quality Lossless' :
                                  isHighLossy ? 'High Bitrate Lossy' :
                                  tier === 'medium' ? 'Transparent Lossy' :
                                  tier === 'low' ? 'Low Bitrate Lossy' : 'Unknown'
          // Calculate score within tier (not against global ceiling)
          const sampleRate = selectedTrackForQuality.sample_rate || 44100
          const bitDepth = selectedTrackForQuality.bit_depth || 16
          const tierScore = tier === 'ultra' ? 100 :
                           tier === 'high' ? Math.round(70 + Math.min((sampleRate / 48000), 1) * 15 + Math.min((bitDepth / 24), 1) * 15) :
                           isHighLossy ? Math.min(Math.round(90 + (bitrateKbps - 256) / 64 * 10), 100) :
                           tier === 'medium' ? Math.round(40 + ((bitrateKbps - 128) / (256 - 128)) * 50) :
                           tier === 'low' ? Math.round((bitrateKbps / 192) * 40) : 0

          // Check if bitrate is low (for lossy codecs, below 160kbps for MP3 or 128kbps for AAC)
          const isLossyCodec = !selectedTrackForQuality.is_lossless
          const codec = (selectedTrackForQuality.codec || '').toLowerCase()
          const isAAC = codec.includes('aac')
          const bitrateLow = isLossyCodec && selectedTrackForQuality.bitrate &&
            (isAAC ? selectedTrackForQuality.bitrate < 128 : selectedTrackForQuality.bitrate < 160)

          // Get explanation text for low/medium tiers
          const getIssueText = () => {
            if (tier === 'low') {
              return `${Math.round(selectedTrackForQuality.bitrate || 0)} kbps may have audible artifacts. Consider 256+ kbps for transparent quality, or lossless for archival.`
            }
            return null
          }
          const issueText = getIssueText()

          return createPortal(
            <div
              className={`fixed inset-0 bg-black/70 flex justify-center z-50 transition-opacity duration-300 ${
                isMobile ? 'items-end' : 'items-center p-6'
              }`}
              onClick={() => setSelectedTrackForQuality(null)}
            >
              <div
                className={`bg-card overflow-hidden shadow-2xl flex flex-col relative ${
                  isMobile
                    ? 'w-full h-[85vh] rounded-t-[2rem] border border-border border-b-0 animate-slide-up'
                    : 'rounded-xl w-full max-w-md border border-border'
                }`}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Full-modal blur wash backdrop (desktop) */}
                {!isMobile && (selectedAlbum?.art_url || selectedAlbum?.thumb_url) && (
                  <div
                    className="absolute pointer-events-none animate-[fade-in_1s_ease-out_forwards]"
                    style={{
                      inset: '-100px',
                      backgroundImage: `url(${selectedAlbum.art_url || selectedAlbum.thumb_url})`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                      filter: effectiveIsDark ? 'blur(80px) brightness(0.3)' : 'blur(80px) saturate(0.6)',
                      opacity: effectiveIsDark ? 0.5 : 0.35,
                    }}
                  />
                )}

                {/* Close button — fixed on modal */}
                <button
                  onClick={() => setSelectedTrackForQuality(null)}
                  className="absolute top-1.5 right-1.5 z-20 w-7 h-7 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>

                {/* Unified scrollable content */}
                <div
                  className={`flex-1 overflow-y-auto relative ${isMobile ? 'px-4' : 'px-4 pt-4 pb-3'} space-y-4`}
                  style={isMobile ? { paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' } : undefined}
                >
                  {/* Mobile: backdrop art header */}
                  {isMobile && (selectedAlbum?.art_url || selectedAlbum?.thumb_url) && (
                    <div className="relative -mx-4 overflow-hidden rounded-t-[2rem]" style={{ minHeight: '180px', marginTop: 'calc(-1 * env(safe-area-inset-top, 0px) - 16px)' }}>
                      <img
                        data-hero-img
                        src={selectedAlbum.art_url || selectedAlbum.thumb_url!}
                        alt=""
                        className="absolute inset-0 w-full h-full object-cover object-center will-change-transform opacity-0 transition-opacity duration-300"
                        onLoad={(e) => { e.currentTarget.style.opacity = '1' }}
                        onError={(e) => { e.currentTarget.style.display = 'none' }}
                      />
                      <div className="absolute inset-0 bg-gradient-to-r from-card to-transparent" />
                      <div className="absolute inset-0 bg-gradient-to-t from-card via-card/60 to-transparent" />
                    </div>
                  )}

                  {/* Header: album art + title + arc gauge */}
                  <div className="flex gap-3 relative z-[1]">
                    {selectedAlbum?.thumb_url && (
                      <div className="w-20 h-20 shrink-0 rounded-lg overflow-hidden shadow-lg shadow-black/30 relative">
                        <img src={selectedAlbum.thumb_url} alt={selectedAlbum?.title} className="w-full h-full object-cover" />
                        {(tier === 'low') && (
                          <div className="absolute bottom-0 left-0 z-10 bg-destructive text-white text-micro font-semibold px-1 py-0.5 rounded-tr-lg flex items-center gap-0.5">
                            <CircleFadingArrowUp className="w-2.5 h-2.5" />
                            Upgrade
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <h2 className="text-title font-semibold leading-tight tracking-tight truncate">{selectedTrackForQuality.title}</h2>
                      {(selectedTrackForQuality.artist_name || selectedTrackForQuality.album_title) && (
                        <p className="text-caption text-muted-foreground mt-0.5 truncate">
                          {[selectedTrackForQuality.artist_name, selectedTrackForQuality.album_title].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      <div className="text-caption text-muted-foreground mt-1">
                        {tierDescription}
                        {selectedTrackForQuality.bitrate ? ` · ${Math.round(selectedTrackForQuality.bitrate)} kbps` : ''}
                        {selectedTrackForQuality.codec ? ` · ${selectedTrackForQuality.codec.toUpperCase()}` : ''}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1.5">
                        {(tier === 'low') && (
                          <AddToWishlistButton
                            compact
                            mediaType="track"
                            title={selectedTrackForQuality.title}
                            artistName={selectedTrackForQuality.artist_name}
                            albumTitle={selectedTrackForQuality.album_title}
                            posterUrl={selectedAlbum?.thumb_url || undefined}
                            reason="upgrade"
                          />
                        )}
                        <button onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(selectedTrackForQuality.title) }} className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors" title="Copy title">
                          <Copy className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    {/* Score indicator — ring on mobile, arc on desktop */}
                    {(() => {
                      const scoreColor = getScoreColor(tierScore)
                      if (isMobile) {
                        const r = 26, sw = 3.5
                        const circ = 2 * Math.PI * r
                        const offset = circ - (circ * tierScore / 100)
                        return (
                          <div className="shrink-0 self-center relative" style={{ width: 64, height: 64 }}>
                            <svg viewBox="0 0 64 64" className="w-full h-full -rotate-90">
                              <circle cx="32" cy="32" r={r} fill="none" stroke="hsl(var(--muted) / 0.3)" strokeWidth={sw} />
                              <circle cx="32" cy="32" r={r} fill="none" stroke={scoreColor} strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${circ}`} strokeDashoffset={offset} className="transition-[stroke-dashoffset] duration-700 ease-out" />
                            </svg>
                            <div className="absolute inset-0 flex items-center justify-center">
                              <span className="text-title font-semibold tabular-nums leading-none">{tierScore}</span>
                            </div>
                          </div>
                        )
                      }
                      const r = 36, sw = 4, arcCx = 44, arcCy = 42
                      const circ = Math.PI * r
                      const offset = circ - (circ * tierScore / 100)
                      return (
                        <div className="shrink-0 flex flex-col items-center self-start mt-1 -mr-1">
                          <div className="relative" style={{ width: 88, height: 52 }}>
                            <svg viewBox="0 0 88 52" className="w-full h-full">
                              <path d={`M ${arcCx - r} ${arcCy} A ${r} ${r} 0 0 1 ${arcCx + r} ${arcCy}`} fill="none" stroke="hsl(var(--muted) / 0.4)" strokeWidth={sw} strokeLinecap="round" />
                              <path d={`M ${arcCx - r} ${arcCy} A ${r} ${r} 0 0 1 ${arcCx + r} ${arcCy}`} fill="none" stroke={scoreColor} strokeWidth={sw} strokeLinecap="round" strokeDasharray={`${circ}`} strokeDashoffset={offset} className="transition-[stroke-dashoffset] duration-700 ease-out" />
                            </svg>
                            <div className="absolute left-0 right-0 flex items-end justify-center" style={{ bottom: '7px' }}>
                              <span className="text-h3 font-semibold tabular-nums leading-none">{tierScore}</span>
                            </div>
                          </div>
                        </div>
                      )
                    })()}
                  </div>


                  {/* Issue warning banner */}
                  {issueText && (
                    <div className="text-label text-amber-500">
                      {issueText}
                    </div>
                  )}

                  {/* Audio Specs */}
                  <div>
                    <h3 className="text-caption font-semibold text-muted-foreground mb-2">Audio Specs</h3>
                    <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-label">
                      <span className="text-muted-foreground">Codec</span>
                      <span className="font-medium">{selectedTrackForQuality.codec || 'Unknown'}</span>
                      <span className="text-muted-foreground">Bitrate</span>
                      <span className="font-medium flex items-center">
                        {selectedTrackForQuality.bitrate ? `${Math.round(selectedTrackForQuality.bitrate)} kbps` : 'N/A'}
                        {bitrateLow && <span className="inline-block w-2 h-2 rounded-full bg-destructive ml-1.5" title="Below quality threshold" />}
                      </span>
                      <span className="text-muted-foreground">Sample Rate</span>
                      <span className="font-medium">{selectedTrackForQuality.sample_rate ? `${(selectedTrackForQuality.sample_rate / 1000).toFixed(1)} kHz` : 'N/A'}</span>
                      <span className="text-muted-foreground">Bit Depth</span>
                      <span className="font-medium">{selectedTrackForQuality.bit_depth ? `${selectedTrackForQuality.bit_depth}-bit` : 'N/A'}</span>
                      {selectedTrackForQuality.file_path && <>
                        <span className="text-muted-foreground">Path</span>
                        <button
                          onClick={() => window.electronAPI.showInFolder(selectedTrackForQuality.file_path!)}
                          className="font-mono text-caption truncate text-left text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                          title={`${selectedTrackForQuality.file_path}\n\nClick to reveal in file browser`}
                        >
                          {selectedTrackForQuality.file_path}
                        </button>
                      </>}
                    </div>
                  </div>
                </div>
              </div>
            </div>,
            document.body
          )
        })()}
      </div>
    )
  }

  // Artist detail view (showing albums)
  if (selectedArtist) {
    return (
      <div className={isMobile ? '' : 'space-y-6'}>
        {/* Artist Header */}
        {isMobile ? (
          <div className="relative px-4 pb-3 mb-4 -mx-4" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 24px)', minHeight: '200px' }}>
            {/* Breadcrumb — inside backdrop on mobile */}
            <div className="relative z-[1] mb-4">
              <Button variant="tertiary" size="sm" onClick={onBack} icon={<ChevronLeft className="w-4 h-4" />} className="text-white">
                Back to artists
              </Button>
            </div>
            {(selectedArtist.art_url || selectedArtist.thumb_url) && (
              <div className="absolute top-0 right-0 w-3/4 will-change-transform" style={{ height: '130%', transform: 'translateY(var(--parallax-y, 0px))' }}>
                <img src={(selectedArtist.art_url || selectedArtist.thumb_url)!} alt="" className="w-full h-full object-cover object-center" />
                <div className="absolute inset-0 bg-gradient-to-r from-background to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-transparent" />
              </div>
            )}
            <div className="relative z-[1]">
              <div className="flex items-center gap-1.5 ">
                <h3 className="text-h2 font-semibold">{selectedArtist.name}</h3>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    navigator.clipboard.writeText(selectedArtist.name)
                    setCopiedTitle(true)
                    setTimeout(() => setCopiedTitle(false), 1500)
                  }}
                  className="shrink-0 p-1 text-muted-foreground hover:text-foreground transition-colors"
                  title="Copy title"
                >
                  {copiedTitle ? <Check className="w-4 h-4 text-foreground" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              {artistCompleteness.has(selectedArtist.name) && (
                <p className="text-label text-muted-foreground mt-1">
                  {artistCompleteness.get(selectedArtist.name)!.owned_albums} of {artistCompleteness.get(selectedArtist.name)!.total_albums} albums in discography
                </p>
              )}
              <div className="flex items-center gap-3 mt-3 " ref={artistMenuRef}>
                <Button
                  onClick={() => { handleAnalyzeArtist(selectedArtist.id) }}
                  disabled={isAnalyzingArtist}
                  loading={isAnalyzingArtist}
                  size="sm"
                  icon={!isAnalyzingArtist ? <RefreshCw className="w-3.5 h-3.5" /> : undefined}
                  title="Analyze completeness"
                >
                  {isAnalyzingArtist ? 'Analyzing...' : 'Analyze completeness'}
                </Button>
                {onFixArtistMatch && (
                  <Button
                    variant="tertiary"
                    size="icon-sm"
                    onClick={() => onFixArtistMatch(selectedArtist.id, selectedArtist.name)}
                    icon={<Pencil className="w-4 h-4" />}
                    title="Fix match"
                  />
                )}
              </div>
              {selectedArtist.biography && (
                <div className="mt-3">
                  <p className={`text-label text-muted-foreground leading-relaxed ${bioExpanded ? '' : 'line-clamp-2'}`}>
                    {selectedArtist.biography}
                  </p>
                  <button
                    onClick={() => setBioExpanded(!bioExpanded)}
                    className="flex items-center gap-1 text-label text-muted-foreground hover:text-foreground mt-1 transition-colors "
                  >
                    {bioExpanded ? (
                      <><span>Less</span><ChevronUp className="w-4 h-4" /></>
                    ) : (
                      <><span>More</span><ChevronDown className="w-4 h-4" /></>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mb-6">
            <div>
              <Button
                variant="tertiary"
                size="sm"
                onClick={onBack}
                icon={<ChevronLeft className="w-4 h-4" />}
              >
                Back to artists
              </Button>
            </div>
            <div className="flex gap-6 mt-3">
              {/* Artist Image */}
              <div className="w-44 h-44 bg-muted rounded-full overflow-hidden shrink-0 shadow-lg shadow-black/30">
              {selectedArtist.thumb_url ? (
                <img
                  src={selectedArtist.thumb_url}
                  alt={selectedArtist.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <User className="w-20 h-20 text-muted-foreground" />
                </div>
              )}
            </div>

            {/* Info */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <h3 className="text-h1 font-semibold">{selectedArtist.name}</h3>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    navigator.clipboard.writeText(selectedArtist.name)
                    setCopiedTitle(true)
                    setTimeout(() => setCopiedTitle(false), 1500)
                  }}
                  className="shrink-0 p-1 text-muted-foreground hover:text-foreground transition-colors"
                  title="Copy title"
                >
                  {copiedTitle ? <Check className="w-4 h-4 text-foreground" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <div className="flex items-center gap-2 mt-1 text-label text-muted-foreground">
                {selectedArtist.country && (
                  <>
                    <span>{selectedArtist.country}</span>
                    <span>•</span>
                  </>
                )}
                {selectedArtist.genres && (
                  <>
                    <span>{(() => { try { const g = JSON.parse(selectedArtist.genres); return Array.isArray(g) ? g.join(', ') : selectedArtist.genres } catch { return selectedArtist.genres } })()}</span>
                    <span>•</span>
                  </>
                )}
                <span>{selectedArtist.album_count} albums</span>
                <span>•</span>
                <span>{selectedArtist.track_count} tracks</span>
              </div>
              {artistCompleteness.has(selectedArtist.name) && (
                <p className="text-label text-muted-foreground mt-1">
                  {artistCompleteness.get(selectedArtist.name)!.owned_albums} of {artistCompleteness.get(selectedArtist.name)!.total_albums} albums in discography
                </p>
              )}
              <div className="flex items-center gap-3 mt-3" ref={artistMenuRef}>
                <Button
                  onClick={() => { handleAnalyzeArtist(selectedArtist.id) }}
                  disabled={isAnalyzingArtist}
                  loading={isAnalyzingArtist}
                  size="sm"
                  icon={!isAnalyzingArtist ? <RefreshCw className="w-3.5 h-3.5" /> : undefined}
                  title="Analyze completeness"
                >
                  {isAnalyzingArtist ? 'Analyzing...' : 'Analyze completeness'}
                </Button>
                {onFixArtistMatch && (
                  <Button
                    variant="tertiary"
                    size="icon-sm"
                    onClick={() => onFixArtistMatch(selectedArtist.id, selectedArtist.name)}
                    icon={<Pencil className="w-4 h-4" />}
                    title="Fix match"
                  />
                )}
              </div>
              {selectedArtist.biography && (
                <div className="mt-3 max-w-2xl">
                  <p className={`text-label text-muted-foreground leading-relaxed ${bioExpanded ? '' : 'line-clamp-3'}`}>
                    {selectedArtist.biography}
                  </p>
                  <button
                    onClick={() => setBioExpanded(!bioExpanded)}
                    className="flex items-center gap-1 text-label text-muted-foreground hover:text-foreground mt-1 transition-colors"
                  >
                    {bioExpanded ? (
                      <><span>Less</span><ChevronUp className="w-4 h-4" /></>
                    ) : (
                      <><span>More</span><ChevronDown className="w-4 h-4" /></>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
          </div>
        )}

        {/* Albums Grid/List */}
        <div className={isMobile ? 'relative z-[1]' : ''}>
          <h3 className="text-title font-semibold mb-4">Your Albums</h3>
          {filteredAlbums.length === 0 ? (
            <div className="p-12 text-center">
              <Disc3 className="w-12 h-12 mx-auto text-muted-foreground mb-2" />
              <p className="text-muted-foreground">No albums found</p>
            </div>
          ) : viewType === 'list' ? (
            <div className="space-y-2">
              {filteredAlbums.map(album => (
                <AlbumListItem
                  key={album.id}
                  album={album}
                  onClick={() => onSelectAlbum(album)}
                  showArtist={false}
                  showSourceBadge={showSourceBadge}
                  completeness={album.id ? allAlbumCompleteness.get(album.id) : undefined}
                />
              ))}
            </div>
          ) : (
            <div className={gridClassName} style={gridStyle}>
              {filteredAlbums.map(album => (
                <AlbumCard
                  key={album.id}
                  album={album}
                  onClick={() => onSelectAlbum(album)}
                  showArtist={false}
                  showSourceBadge={showSourceBadge}
                  onAnalyze={onAnalyzeAlbum}
                  onFixMatch={onFixAlbumMatch && album.id ? () => onFixAlbumMatch(album.id!, album.title, album.artist_name || '') : undefined}
                  completeness={album.id ? allAlbumCompleteness.get(album.id) : undefined}
                />
              ))}
            </div>
          )}
        </div>

        {/* Missing Albums Section */}
        {artistCompleteness.has(selectedArtist.name) && (() => {
          const completeness = artistCompleteness.get(selectedArtist.name)!
          let missingAlbums: MissingAlbum[] = []
          let missingEps: MissingAlbum[] = []
          let missingSingles: MissingAlbum[] = []
          try {
            missingAlbums = JSON.parse(completeness.missing_albums || '[]')
            missingEps = JSON.parse(completeness.missing_eps || '[]')
            missingSingles = JSON.parse(completeness.missing_singles || '[]')
          } catch { /* ignore */ }

          const allMissing = [
            ...missingAlbums,
            ...(includeEps ? missingEps : []),
            ...(includeSingles ? missingSingles : []),
          ]
          if (allMissing.length === 0) return null

          return (
            <div className="mt-8">
              <h3 className="text-title font-semibold mb-4">
                Missing ({allMissing.length})
              </h3>
              {viewType === 'list' ? (
                <div className="space-y-2">
                  {allMissing.map((album, idx) => (
                    <MissingAlbumListItem
                      key={album.musicbrainz_id || idx}
                      album={album}
                      artistName={selectedArtist.name}
                      onDismiss={onDismissMissingAlbum ? () => onDismissMissingAlbum(album, selectedArtist.name, selectedArtist.musicbrainz_id) : undefined}
                    />
                  ))}
                </div>
              ) : (
                <div
                  className={gridClassName}
                  style={gridStyle}
                >
                  {allMissing.map((album, idx) => (
                    <MissingAlbumCard
                      key={album.musicbrainz_id || idx}
                      album={album}
                      artistName={selectedArtist.name}
                      onDismiss={onDismissMissingAlbum ? () => onDismissMissingAlbum(album, selectedArtist.name, selectedArtist.musicbrainz_id) : undefined}
                    />
                  ))}
                </div>
              )}
            </div>
          )
        })()}
      </div>
    )
  }

  // Main view - check for empty state
  if (artists.length === 0 && artistsLoading) {
    return (
      <div className="space-y-2 mt-4">
        {Array.from({ length: 14 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 p-2 rounded-lg">
            <div className="w-10 h-10 bg-muted/50 rounded-full animate-pulse shrink-0" />
            <div className="flex-1 space-y-2">
              <div className="h-3.5 bg-muted/50 rounded animate-pulse w-1/3" />
              <div className="h-3 bg-muted/40 rounded animate-pulse w-1/5" />
            </div>
          </div>
        ))}
      </div>
    )
  }

  const hasNoMusic = artists.length === 0 && totalArtistCount === 0 && albums.length === 0 && (stats?.totalTracks || 0) === 0
  if (hasNoMusic) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
        <Music className="w-16 h-16 text-muted-foreground mb-4" strokeWidth={1.5} />
        <p className="text-muted-foreground text-title">No music found</p>
        <p className="text-label text-muted-foreground mt-2">
          Scan a music library from the sidebar to get started
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Stats Bar */}
      {stats && (
        <div className="flex items-center gap-6 text-label text-muted-foreground">
          <span>{stats.totalArtists} Artists</span>
          <span className="text-muted-foreground/50">•</span>
          <span>{stats.totalAlbums} Albums</span>
          <span className="text-muted-foreground/50">•</span>
          <span>{stats.totalTracks} Tracks</span>
          {stats.losslessAlbums > 0 && (
            <>
              <span className="text-muted-foreground/50">•</span>
              <span className="text-foreground">{stats.losslessAlbums} Lossless</span>
            </>
          )}
          {stats.hiResAlbums > 0 && (
            <>
              <span className="text-muted-foreground/50">•</span>
              <span className="text-foreground">{stats.hiResAlbums} Hi-Res</span>
            </>
          )}
        </div>
      )}

      {/* Artists View Mode */}
      {musicViewMode === 'artists' && artists.length > 0 && (
        <div>
          {viewType === 'list' ? (
            <div className="space-y-2">
              {artists.map(artist => (
                <div key={artist.id} data-title={artist.name}>
                  <ArtistListItem
                    artist={artist}
                    completeness={artistCompleteness.get(artist.name)}
                    onClick={() => onSelectArtist(artist)}
                    showSourceBadge={showSourceBadge}
                    onFixMatch={onFixArtistMatch ? () => onFixArtistMatch(artist.id, artist.name) : undefined}
                    onAnalyzeCompleteness={onAnalyzeArtist}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className={gridClassName} style={gridStyle}>
              {artists.map(artist => (
                <div key={artist.id} data-title={artist.name}>
                  <ArtistCard
                    artist={artist}
                    onClick={() => onSelectArtist(artist)}
                    showSourceBadge={showSourceBadge}
                    onFixMatch={onFixArtistMatch ? () => onFixArtistMatch(artist.id, artist.name) : undefined}
                    onAnalyzeCompleteness={onAnalyzeArtist}
                  />
                </div>
              ))}
            </div>
          )}
          <div ref={artistSentinelRef} className="h-1" />
          {artistsLoading && (
            <div className="flex justify-center py-4" aria-live="polite" role="status">
              <RefreshCw className="w-5 h-5 animate-spin text-muted-foreground" aria-label="Loading more artists" />
            </div>
          )}
          {artists.length < totalArtistCount && !artistsLoading && (
            <div className="text-center py-2 text-caption text-muted-foreground">
              <AnimatedNumber value={artists.length} locale /> of <AnimatedNumber value={totalArtistCount} locale /> artists
            </div>
          )}
        </div>
      )}

      {/* Albums View Mode */}
      {musicViewMode === 'albums' && (
        <div>
          {allFilteredAlbums.length === 0 ? (
            <div className="p-12 text-center">
              <Disc3 className="w-12 h-12 mx-auto text-muted-foreground mb-2" />
              <p className="text-muted-foreground">No albums found</p>
            </div>
          ) : viewType === 'list' ? (
            <div>
              {/* Column Headers */}
              <div className="flex items-center gap-4 px-4 py-2 border-b border-border text-caption font-medium text-muted-foreground select-none">
                {/* Thumbnail placeholder */}
                <div className="w-16" />

                {/* Title column */}
                <div
                  className="flex-1 flex items-center gap-1 cursor-pointer hover:text-foreground transition-colors"
                  onClick={() => handleAlbumSort('title')}
                >
                  <span>Album</span>
                  {albumSortColumn === 'title' && (
                    <span className="text-foreground">{albumSortDirection === 'asc' ? '↑' : '↓'}</span>
                  )}
                </div>

                {/* Artist column */}
                <div
                  className="w-48 flex items-center gap-1 cursor-pointer hover:text-foreground transition-colors"
                  onClick={() => handleAlbumSort('artist')}
                >
                  <span>Artist</span>
                  {albumSortColumn === 'artist' && (
                    <span className="text-foreground">{albumSortDirection === 'asc' ? '↑' : '↓'}</span>
                  )}
                </div>

                {/* Completeness column */}
                <div className="w-20 text-center">
                  <span>Tracks</span>
                </div>
              </div>

              {/* Virtualized Album List */}
              <VirtualList
                height={Math.max(400, window.innerHeight - 280)}
                itemCount={allFilteredAlbums.length}
                itemSize={104}
                width="100%"
                className="scrollbar-visible"
                itemData={{
                  albums: allFilteredAlbums,
                  onSelectAlbum,
                  showSourceBadge,
                  allAlbumCompleteness
                }}
                onItemsRendered={({ visibleStopIndex }) => {
                  if (visibleStopIndex >= allFilteredAlbums.length - 20) {
                    onLoadMoreAlbums()
                  }
                }}
              >
                {({ index, style, data }: { index: number; style: React.CSSProperties; data: {
                  albums: MusicAlbum[];
                  onSelectAlbum: (album: MusicAlbum) => void;
                  showSourceBadge: boolean;
                  allAlbumCompleteness: Map<number, AlbumCompletenessData>;
                }}) => {
                  const album = data.albums[index]
                  return (
                    <div style={style}>
                      <AlbumListItem
                        album={album}
                        onClick={() => data.onSelectAlbum(album)}
                        showArtist={true}
                        showSourceBadge={data.showSourceBadge}
                        completeness={album.id ? data.allAlbumCompleteness.get(album.id) : undefined}
                      />
                    </div>
                  )
                }}
              </VirtualList>
            </div>
          ) : (
            <div className={gridClassName} style={gridStyle}>
              {allFilteredAlbums.map(album => (
                <div key={album.id} data-title={album.title}>
                  <AlbumCard
                    album={album}
                    onClick={() => onSelectAlbum(album)}
                    showArtist={true}
                    showSourceBadge={showSourceBadge}
                    onAnalyze={onAnalyzeAlbum}
                    onFixMatch={onFixAlbumMatch && album.id ? () => onFixAlbumMatch(album.id!, album.title, album.artist_name || '') : undefined}
                    completeness={album.id ? allAlbumCompleteness.get(album.id) : undefined}
                  />
                </div>
              ))}
            </div>
          )}
          {/* Skeleton placeholders — show while more items are available */}
          {isMobile && allFilteredAlbums.length < totalAlbumCount && (
            <div className={gridClassName} style={gridStyle}>
              {Array.from({ length: Math.min(12, totalAlbumCount - allFilteredAlbums.length) }).map((_, i) => (
                <div key={`skel-${i}`}>
                  <div className="aspect-square bg-muted/30 rounded-lg animate-pulse" />
                  <div className="mt-2 h-3 bg-muted/30 rounded animate-pulse" />
                  <div className="mt-1 h-3 w-2/3 bg-muted/20 rounded animate-pulse" />
                </div>
              ))}
            </div>
          )}
          <div ref={albumSentinelRef} className="h-1" />
          {/* Album count footer */}
          <div className="px-4 py-1.5 text-caption text-muted-foreground flex items-center gap-2" aria-live="polite" role="status">
            {albumsLoading && <RefreshCw className="w-3 h-3 animate-spin" aria-label="Loading more albums" />}
            <span>
              {allFilteredAlbums.length === totalAlbumCount
                ? `${totalAlbumCount.toLocaleString()} albums`
                : `${allFilteredAlbums.length.toLocaleString()} of ${totalAlbumCount.toLocaleString()} albums`}
            </span>
          </div>
        </div>
      )}

      {/* Tracks View Mode */}
      {musicViewMode === 'tracks' && (
        <div>
          {filteredTracks.length === 0 && !tracksLoading ? (
            <div className="p-12 text-center">
              <Music className="w-12 h-12 mx-auto text-muted-foreground mb-2" />
              <p className="text-muted-foreground">No tracks found</p>
            </div>
          ) : (
            <div>
              {/* Column Headers */}
              <div className={`flex items-center ${isMobile ? 'gap-2 px-3' : 'gap-4 px-4'} py-2 border-b border-border text-caption font-medium text-muted-foreground select-none`}>
                {/* # column */}
                <div className="w-8 text-center shrink-0">#</div>

                {/* Title column */}
                <div
                  data-resize-column="title"
                  className="flex-1 min-w-0 flex items-center gap-1 cursor-pointer hover:text-foreground transition-colors"
                  style={!isMobile ? { width: trackColumnWidths.title, minWidth: 50, flex: 'none' } : undefined}
                  onClick={() => handleTrackSort('title')}
                >
                  <span>Title</span>
                  {trackSortColumn === 'title' && (
                    <span className="text-foreground">{trackSortDirection === 'asc' ? '↑' : '↓'}</span>
                  )}
                  {!isMobile && (
                    <div
                      className="ml-auto w-1 h-4 cursor-col-resize hover:bg-foreground/20 rounded"
                      onMouseDown={(e) => handleResizeStart('title', e)}
                    />
                  )}
                </div>

                {/* Artist column — hidden on mobile */}
                {!isMobile && (
                  <div
                    data-resize-column="artist"
                    className="flex items-center gap-1 cursor-pointer hover:text-foreground transition-colors"
                    style={{ width: trackColumnWidths.artist, minWidth: 50 }}
                    onClick={() => handleTrackSort('artist')}
                  >
                    <span>Artist</span>
                    {trackSortColumn === 'artist' && (
                      <span className="text-foreground">{trackSortDirection === 'asc' ? '↑' : '↓'}</span>
                    )}
                    <div
                      className="ml-auto w-1 h-4 cursor-col-resize hover:bg-foreground/20 rounded"
                      onMouseDown={(e) => handleResizeStart('artist', e)}
                    />
                  </div>
                )}

                {/* Album column — hidden on mobile */}
                {!isMobile && (
                  <div
                    data-resize-column="album"
                    className="flex items-center gap-1 cursor-pointer hover:text-foreground transition-colors"
                    style={{ width: trackColumnWidths.album, minWidth: 50 }}
                    onClick={() => handleTrackSort('album')}
                  >
                    <span>Album</span>
                    {trackSortColumn === 'album' && (
                      <span className="text-foreground">{trackSortDirection === 'asc' ? '↑' : '↓'}</span>
                    )}
                    <div
                      className="ml-auto w-1 h-4 cursor-col-resize hover:bg-foreground/20 rounded"
                      onMouseDown={(e) => handleResizeStart('album', e)}
                    />
                  </div>
                )}

                {/* Quality column */}
                <div className="shrink-0" style={{ width: isMobile ? 40 : trackColumnWidths.quality, minWidth: 40 }}>
                  <span>{isMobile ? 'Qual' : 'Quality'}</span>
                </div>

                {/* Codec column — hidden on mobile */}
                {!isMobile && (
                  <div
                    className="flex items-center gap-1 cursor-pointer hover:text-foreground transition-colors"
                    style={{ width: trackColumnWidths.codec, minWidth: 50 }}
                    onClick={() => handleTrackSort('codec')}
                  >
                    <span>Codec</span>
                    {trackSortColumn === 'codec' && (
                      <span className="text-foreground">{trackSortDirection === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                )}

                {/* Duration column */}
                <div
                  className="flex items-center gap-1 cursor-pointer hover:text-foreground transition-colors text-right shrink-0"
                  style={{ width: isMobile ? 40 : trackColumnWidths.duration, minWidth: 40 }}
                  onClick={() => handleTrackSort('duration')}
                >
                  <span>Time</span>
                  {trackSortColumn === 'duration' && (
                    <span className="text-foreground">{trackSortDirection === 'asc' ? '↑' : '↓'}</span>
                  )}
                </div>
              </div>

              {/* Virtualized Track List */}
              <VirtualList
                height={Math.max(400, window.innerHeight - 280)}
                itemCount={filteredTracks.length}
                itemSize={40}
                width="100%"
                className="scrollbar-visible"
                onItemsRendered={({ visibleStopIndex }: { visibleStopIndex: number }) => {
                  // Load more tracks when scrolling near the end
                  if (visibleStopIndex >= filteredTracks.length - 50) {
                    onLoadMoreTracks()
                  }
                }}
                itemData={{
                  tracks: filteredTracks,
                  artistNameMap,
                  albumInfoMap,
                  columnWidths: trackColumnWidths,
                  setSelectedTrackForQuality,
                  isMobile,
                }}
              >
                {({ index, style, data }: { index: number; style: React.CSSProperties; data: {
                  tracks: MusicTrack[]
                  artistNameMap: Map<number, string>
                  albumInfoMap: Map<number, { title: string; artistName?: string }>
                  columnWidths: typeof trackColumnWidths
                  setSelectedTrackForQuality: typeof setSelectedTrackForQuality
                  isMobile: boolean
                }}) => {
                  const track = data.tracks[index]
                  // Use denormalized fields directly — maps may not have all entries loaded
                  const artistName = track.artist_id ? data.artistNameMap.get(track.artist_id) : undefined
                  const albumTitle = track.album_id ? data.albumInfoMap.get(track.album_id)?.title : undefined
                  return (
                    <div style={style}>
                      <TrackListItem
                        track={track}
                        index={index + 1}
                        artistName={artistName}
                        albumTitle={albumTitle}
                        columnWidths={data.columnWidths}
                        isMobile={data.isMobile}
                        onClickQuality={() => {
                          // Compute quality tier
                          const LOSSLESS_CODECS = ['flac', 'alac', 'wav', 'aiff', 'pcm', 'dsd', 'ape', 'wavpack', 'wv']
                          const codecLower = (track.audio_codec || '').toLowerCase()
                          const isLossless = track.is_lossless || LOSSLESS_CODECS.some(c => codecLower.includes(c))
                          const bitrateKbps = track.audio_bitrate || 0
                          const sampleRate = track.sample_rate || 0
                          const bitDepth = track.bit_depth || 16
                          const isAAC = codecLower.includes('aac')

                          let qualityTier: 'ultra' | 'high' | 'high-lossy' | 'medium' | 'low' | null = null
                          if (isLossless && (bitDepth >= 24 || sampleRate > 48000)) qualityTier = 'ultra'
                          else if (isLossless) qualityTier = 'high'
                          else if (bitrateKbps >= 256) qualityTier = 'high-lossy'
                          else if (isAAC && bitrateKbps >= 128) qualityTier = 'medium'
                          else if (!isAAC && bitrateKbps >= 160) qualityTier = 'medium'
                          else if (bitrateKbps > 0) qualityTier = 'low'
                          else if (codecLower.includes('mp3') || codecLower.includes('aac') || codecLower.includes('ogg')) qualityTier = 'medium'

                          data.setSelectedTrackForQuality({
                            title: track.title,
                            codec: track.audio_codec,
                            bitrate: track.audio_bitrate,
                            sample_rate: track.sample_rate,
                            bit_depth: track.bit_depth,
                            is_lossless: track.is_lossless,
                            qualityTier,
                            artist_name: artistName,
                            album_title: albumTitle
                          })
                        }}
                      />
                    </div>
                  )
                }}
              </VirtualList>
              {/* Track count / loading indicator */}
              <div className="px-4 py-1.5 text-caption text-muted-foreground border-t border-border flex items-center gap-2">
                {tracksLoading && <RefreshCw className="w-3 h-3 animate-spin" />}
                <span>
                  {filteredTracks.length === totalTrackCount
                    ? `${totalTrackCount.toLocaleString()} tracks`
                    : `${filteredTracks.length.toLocaleString()} of ${totalTrackCount.toLocaleString()} tracks`}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Empty state for artists view */}
      {musicViewMode === 'artists' && artists.length === 0 && (
        <div className="p-12 text-center">
          <User className="w-12 h-12 mx-auto text-muted-foreground mb-2" />
          <p className="text-muted-foreground">No artists found</p>
        </div>
      )}

      {/* Track Quality Details Modal */}
      {selectedTrackForQuality && (() => {
        const tier = selectedTrackForQuality.qualityTier
        const bitrateKbps = selectedTrackForQuality.bitrate || 0
        const isLossy = !selectedTrackForQuality.is_lossless
        const isHighLossy = isLossy && bitrateKbps >= 256
        const tierDescription = tier === 'ultra' ? 'Hi-Res Lossless' :
                                tier === 'high' ? 'CD-Quality Lossless' :
                                isHighLossy ? 'High Bitrate Lossy' :
                                tier === 'medium' ? 'Transparent Lossy' :
                                tier === 'low' ? 'Low Bitrate Lossy' : 'Unknown'
        // Calculate score within tier (not against global ceiling)
        const sampleRate = selectedTrackForQuality.sample_rate || 44100
        const bitDepth = selectedTrackForQuality.bit_depth || 16
        const tierScore = tier === 'ultra' ? 100 :
                         tier === 'high' ? Math.round(70 + Math.min((sampleRate / 48000), 1) * 15 + Math.min((bitDepth / 24), 1) * 15) :
                         isHighLossy ? Math.min(Math.round(90 + (bitrateKbps - 256) / 64 * 10), 100) :
                         tier === 'medium' ? Math.round(40 + ((bitrateKbps - 128) / (256 - 128)) * 50) :
                         tier === 'low' ? Math.round((bitrateKbps / 192) * 40) : 0

        // Check if bitrate is low (for lossy codecs, below 160kbps for MP3 or 128kbps for AAC)
        const isLossyCodec = !selectedTrackForQuality.is_lossless
        const codec = (selectedTrackForQuality.codec || '').toLowerCase()
        const isAAC = codec.includes('aac')
        const bitrateLow = isLossyCodec && selectedTrackForQuality.bitrate &&
          (isAAC ? selectedTrackForQuality.bitrate < 128 : selectedTrackForQuality.bitrate < 160)

        // Get explanation text for low/medium tiers
        const getIssueText = () => {
          if (tier === 'low') {
            return `${Math.round(selectedTrackForQuality.bitrate || 0)} kbps may have audible artifacts. Consider 256+ kbps for transparent quality, or lossless for archival.`
          }
          if (tier === 'medium') {
            return `Good for everyday listening. Lossless (FLAC) available for critical listening or archival.`
          }
          return null
        }
        const issueText = getIssueText()

        const scoreColor = getScoreColor(tierScore)
        const radius = 58
        const stroke = 6
        const cx = 68
        const cy = 66
        const circumference = Math.PI * radius
        const scoreOffset = circumference - (circumference * tierScore / 100)

        return createPortal(
          <div
            className={`fixed inset-0 bg-black/70 flex justify-center z-200 transition-opacity duration-300 ${
              isMobile ? 'items-end' : 'items-center p-6 pt-[54px]'
            }`}
            onClick={() => setSelectedTrackForQuality(null)}
          >
            <div
              className={`bg-card overflow-hidden shadow-2xl relative ${
                isMobile
                  ? 'w-full h-[85vh] rounded-t-[2rem] border border-border border-b-0 animate-slide-up flex flex-col'
                  : 'rounded-xl w-full max-w-3xl border border-border'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Close button */}
              {!isMobile && (
                <button
                  onClick={() => setSelectedTrackForQuality(null)}
                  className="absolute top-1.5 right-1.5 z-20 w-7 h-7 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {/* Scrollable content */}
              <div className={`flex-1 overflow-y-auto ${isMobile ? '' : 'px-5 pt-4 pb-3'} space-y-4`}>
                {/* Header — album art + title + stats + actions | gauge */}
                {!isMobile && (
                  <div className="flex gap-4 relative z-[1]">
                    {/* Album art */}
                    {selectedTrackForQuality.album_thumb_url && (
                      <div className="shrink-0 w-32 aspect-square rounded-lg overflow-hidden shadow-lg shadow-black/30 relative">
                        <img src={selectedTrackForQuality.album_thumb_url} alt="" className="w-full h-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none' }} />
                        {(tier === 'low') && (
                          <div className="absolute bottom-0 left-0 z-10 bg-destructive text-white text-caption font-semibold px-1.5 py-0.5 rounded-tr-lg flex items-center gap-1">
                            <CircleFadingArrowUp className="w-3 h-3" />
                            Upgrade
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex-1 min-w-0 flex flex-col pr-12">
                      <div className="flex gap-4">
                        <div className="flex-1 min-w-0">
                          <h2 className="text-h3 font-semibold leading-tight tracking-tight">{selectedTrackForQuality.title}</h2>
                          {(selectedTrackForQuality.artist_name || selectedTrackForQuality.album_title) && (
                            <p className="text-label text-muted-foreground mt-1 font-medium truncate">
                              {[selectedTrackForQuality.artist_name, selectedTrackForQuality.album_title].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 text-label text-muted-foreground mt-2">
                            <span>{tierDescription}</span>
                            {selectedTrackForQuality.bitrate && (
                              <><span className="mx-0.5">·</span><span>{Math.round(selectedTrackForQuality.bitrate)} kbps</span></>
                            )}
                            {selectedTrackForQuality.codec && (
                              <><span className="mx-0.5">·</span><span>{selectedTrackForQuality.codec.toUpperCase()}</span></>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-2">
                            {(tier === 'low') && (
                              <AddToWishlistButton
                                mediaType="track"
                                title={selectedTrackForQuality.title}
                                artistName={selectedTrackForQuality.artist_name}
                                albumTitle={selectedTrackForQuality.album_title}
                                reason="upgrade"
                              />
                            )}
                            <button onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(selectedTrackForQuality.title) }} className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors" title="Copy title">
                              <Copy className="w-5 h-5" />
                            </button>
                          </div>
                        </div>

                        {/* Score indicator — ring on mobile, arc on desktop */}
                        {isMobile ? (
                          <div className="shrink-0 self-center relative" style={{ width: 64, height: 64 }}>
                            <svg viewBox="0 0 64 64" className="w-full h-full -rotate-90">
                              <circle cx="32" cy="32" r={26} fill="none" stroke="hsl(var(--muted) / 0.3)" strokeWidth={3.5} />
                              <circle cx="32" cy="32" r={26} fill="none" stroke={scoreColor} strokeWidth={3.5} strokeLinecap="round" strokeDasharray={`${2 * Math.PI * 26}`} strokeDashoffset={2 * Math.PI * 26 - (2 * Math.PI * 26 * tierScore / 100)} className="transition-[stroke-dashoffset] duration-700 ease-out" />
                            </svg>
                            <div className="absolute inset-0 flex items-center justify-center">
                              <span className="text-title font-semibold tabular-nums leading-none">{tierScore}</span>
                            </div>
                          </div>
                        ) : (
                          <div className="shrink-0 flex flex-col items-center">
                            <div className="relative" style={{ width: 140, height: 84 }}>
                              <svg viewBox="0 0 136 84" className="w-full h-full">
                                <path d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`} fill="none" stroke="hsl(var(--muted) / 0.4)" strokeWidth={stroke} strokeLinecap="round" />
                                <path d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`} fill="none" stroke={scoreColor} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${circumference}`} strokeDashoffset={scoreOffset} className="transition-[stroke-dashoffset] duration-700 ease-out" />
                              </svg>
                              <div className="absolute left-0 right-0 flex items-end justify-center" style={{ bottom: `${84 - 66}px` }}>
                                <span className="font-semibold tabular-nums leading-none" style={{ fontSize: '36px' }}>{tierScore}</span>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Issue text */}
                {issueText && (
                  <div className="text-label text-amber-500">{issueText}</div>
                )}

                {/* Audio Specs */}
                <div>
                  <h3 className="text-caption font-semibold text-muted-foreground mb-2">Audio specs</h3>
                  <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-label">
                    <span className="text-muted-foreground">Codec</span>
                    <span className="font-medium">{selectedTrackForQuality.codec || 'Unknown'}</span>
                    {selectedTrackForQuality.bitrate && <>
                      <span className="text-muted-foreground">Bitrate</span>
                      <span className="font-medium flex items-center gap-1.5">
                        {Math.round(selectedTrackForQuality.bitrate)} kbps
                        {bitrateLow && <span className="inline-block w-2 h-2 rounded-full bg-destructive" title="Below quality threshold" />}
                      </span>
                    </>}
                    {selectedTrackForQuality.sample_rate && <>
                      <span className="text-muted-foreground">Sample rate</span>
                      <span className="font-medium">{(selectedTrackForQuality.sample_rate / 1000).toFixed(1)} kHz</span>
                    </>}
                    {selectedTrackForQuality.bit_depth && <>
                      <span className="text-muted-foreground">Bit depth</span>
                      <span className="font-medium">{selectedTrackForQuality.bit_depth}-bit</span>
                    </>}
                  </div>
                </div>

                {/* File Information */}
                {selectedTrackForQuality.file_path && (
                  <div>
                    <h3 className="text-caption font-semibold text-muted-foreground mb-2">File information</h3>
                    <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-label">
                      <span className="text-muted-foreground">Path</span>
                      <button
                        onClick={() => window.electronAPI.showInFolder(selectedTrackForQuality.file_path!)}
                        className="font-mono text-caption truncate text-left text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                        title={`${selectedTrackForQuality.file_path}\n\nClick to reveal in file browser`}
                      >
                        {selectedTrackForQuality.file_path}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )
      })()}
    </div>
  )
}

const ArtistCard = memo(({ artist, onClick, showSourceBadge, onFixMatch, onAnalyzeCompleteness }: {
  artist: MusicArtist
  onClick: () => void
  showSourceBadge: boolean
  onFixMatch?: (artistId: number) => void
  onAnalyzeCompleteness?: (artistId: number) => void
}) => {
  const [showMenu, setShowMenu] = useState(false)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const menuRef = useMenuClose({ isOpen: showMenu, onClose: useCallback(() => setShowMenu(false), []) })

  // Show menu if any action is available
  const hasMenuActions = onFixMatch || onAnalyzeCompleteness

  const handleFixMatch = (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowMenu(false)
    if (onFixMatch && artist.id) {
      onFixMatch(artist.id)
    }
  }

  const handleAnalyzeCompleteness = async (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowMenu(false)
    if (onAnalyzeCompleteness && artist.id) {
      setIsAnalyzing(true)
      try {
        await onAnalyzeCompleteness(artist.id)
      } finally {
        setIsAnalyzing(false)
      }
    }
  }

  return (
    <div
      className="group cursor-pointer hover-scale"
      onClick={onClick}
    >
      <div className="relative">
        {/* 3-dot menu button - positioned outside the circular frame */}
        {hasMenuActions && (
          <div ref={menuRef} className="absolute -top-1 -left-1 z-20">
            <button
              onClick={(e) => {
                e.stopPropagation()
                setShowMenu(!showMenu)
              }}
              className="w-7 h-7 rounded-full bg-black/60 hover:bg-black/80 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity shadow-md"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {showMenu && (
              <DropdownMenu align="left">
                {onAnalyzeCompleteness && (
                  <DropdownMenuItem onClick={handleAnalyzeCompleteness} icon={<RefreshCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />}>
                    {isAnalyzing ? 'Analyzing...' : 'Analyze Completeness'}
                  </DropdownMenuItem>
                )}
                {onFixMatch && (
                  <DropdownMenuItem onClick={handleFixMatch} icon={<Pencil className="w-3.5 h-3.5" />}>
                    Fix Match
                  </DropdownMenuItem>
                )}
              </DropdownMenu>
            )}
          </div>
        )}
        <div className="aspect-square bg-muted overflow-hidden rounded-full shadow-lg shadow-black/30">
          {showSourceBadge && artist.source_type && (
          <div
            className={`absolute bottom-2 right-2 z-10 ${providerColors[artist.source_type] || 'bg-gray-500'} text-white text-caption font-semibold px-1.5 py-0.5 rounded shadow-md`}
          >
            {artist.source_type.charAt(0).toUpperCase()}
          </div>
        )}
        {artist.thumb_url ? (
          <img
            src={artist.thumb_url}
            alt={artist.name}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
            onError={(e) => { e.currentTarget.style.display = 'none' }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <User className="w-1/3 h-1/3 text-muted-foreground" />
          </div>
        )}
        </div>
      </div>
      <div className="pt-3 text-center">
        <h4 className="font-medium text-label truncate">{artist.name}</h4>
        <p className="text-caption text-muted-foreground">
          {artist.album_count} {artist.album_count === 1 ? 'album' : 'albums'}
        </p>
      </div>
    </div>
  )
})

const AlbumCard = memo(({ album, onClick, showArtist = true, showSourceBadge, onAnalyze, onFixMatch, completeness }: {
  album: MusicAlbum
  onClick: () => void
  showArtist?: boolean
  showSourceBadge: boolean
  onAnalyze?: (albumId: number) => void
  onFixMatch?: () => void
  completeness?: AlbumCompletenessData
}) => {
  const hasCompleteness = !!completeness
  const [showMenu, setShowMenu] = useState(false)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const menuRef = useMenuClose({ isOpen: showMenu, onClose: useCallback(() => setShowMenu(false), []) })

  const handleAnalyze = async (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowMenu(false)
    if (!album.id || !onAnalyze) return

    setIsAnalyzing(true)
    try {
      await onAnalyze(album.id)
    } finally {
      setIsAnalyzing(false)
    }
  }

  const handleFixMatch = (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowMenu(false)
    onFixMatch?.()
  }

  const handleMenuClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowMenu(!showMenu)
  }

  return (
    <div
      className="cursor-pointer hover-scale group relative"
      onClick={onClick}
    >
      <div className="aspect-square bg-muted relative overflow-hidden rounded-lg shadow-lg shadow-black/30">
        {/* 3-dot menu button - appears on hover */}
        {onAnalyze && (
          <div ref={menuRef} className="absolute top-2 left-2 z-20">
            <button
              onClick={handleMenuClick}
              className={`w-7 h-7 rounded-full bg-black/60 flex items-center justify-center text-white transition-opacity ${
                showMenu ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              } hover:bg-black/80`}
            >
              {isAnalyzing ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <MoreVertical className="w-4 h-4" />
              )}
            </button>

            {showMenu && (
              <DropdownMenu align="left" className="z-30">
                <DropdownMenuItem onClick={handleAnalyze} icon={<RefreshCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />}>
                  {isAnalyzing ? 'Analyzing...' : 'Analyze for missing tracks'}
                </DropdownMenuItem>
                {onFixMatch && (
                  <DropdownMenuItem onClick={handleFixMatch} icon={<Pencil className="w-3.5 h-3.5" />}>
                    Fix Match
                  </DropdownMenuItem>
                )}
              </DropdownMenu>
            )}
          </div>
        )}

        {/* Quality badges */}
        {(() => {
          const losslessCodecs = ['flac', 'alac', 'wav', 'aiff', 'dsd', 'ape', 'wavpack', 'pcm']
          const codec = (album.best_audio_codec || '').toLowerCase()
          const isLossless = losslessCodecs.some(c => codec.includes(c))
          const isHiRes = isLossless && ((album.best_bit_depth || 0) > 16 || (album.best_sample_rate || 0) > 48000)
          if (!isLossless && !isHiRes) return null
          return (
            <div className="absolute top-0 right-0 z-10">
              {isHiRes && (
                <span className="block px-1.5 py-0.5 text-caption font-semibold bg-purple-600 text-white rounded-bl-lg">Hi-Res</span>
              )}
              {isLossless && !isHiRes && (
                <span className="block px-1.5 py-0.5 text-caption font-semibold bg-green-600 text-white rounded-bl-lg">Lossless</span>
              )}
            </div>
          )
        })()}

        {showSourceBadge && album.source_type && (
          <div
            className={`absolute bottom-2 left-2 z-10 ${providerColors[album.source_type] || 'bg-gray-500'} text-white text-caption font-semibold px-1.5 py-0.5 rounded shadow-md`}
          >
            {album.source_type.charAt(0).toUpperCase()}
          </div>
        )}

        {/* Completeness badge — flush to poster edge */}
        {hasCompleteness && (
          <div className={`absolute bottom-0 right-0 z-10 text-caption font-semibold px-1.5 py-0.5 rounded-tl-lg flex items-center gap-1 ${
            (album.track_count || completeness!.owned_tracks) >= completeness!.total_tracks
              ? 'bg-green-600 text-white'
              : 'bg-foreground text-background'
          }`}>
            {(album.track_count || completeness!.owned_tracks) >= completeness!.total_tracks && (
              <Check className="w-3 h-3" strokeWidth={3} />
            )}
            {album.track_count || completeness!.owned_tracks}/{completeness!.total_tracks}
          </div>
        )}

        {album.thumb_url ? (
          <img
            src={album.thumb_url}
            alt={album.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
            onError={(e) => { e.currentTarget.style.display = 'none' }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Disc3 className="w-1/3 h-1/3 text-muted-foreground" />
          </div>
        )}
      </div>
      <div className="pt-2">
        <h4 className="font-medium text-label truncate">{album.title}</h4>
        {showArtist && (
          <p className="text-caption text-muted-foreground truncate">{album.artist_name}</p>
        )}
        {album.year && (
          <p className="text-caption text-muted-foreground">{album.year}</p>
        )}
      </div>
    </div>
  )
})

// List item component for artists
const ArtistListItem = memo(({ artist, completeness, onClick, showSourceBadge, onFixMatch, onAnalyzeCompleteness }: {
  artist: MusicArtist
  completeness?: ArtistCompletenessData
  onClick: () => void
  showSourceBadge: boolean
  onFixMatch?: (artistId: number) => void
  onAnalyzeCompleteness?: (artistId: number) => void
}) => {
  const [showMenu, setShowMenu] = useState(false)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const menuRef = useMenuClose({ isOpen: showMenu, onClose: useCallback(() => setShowMenu(false), []) })

  // Show menu if any action is available
  const hasMenuActions = onFixMatch || onAnalyzeCompleteness

  const handleFixMatch = (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowMenu(false)
    if (onFixMatch && artist.id) {
      onFixMatch(artist.id)
    }
  }

  const handleAnalyzeCompleteness = async (e: React.MouseEvent) => {
    e.stopPropagation()
    setShowMenu(false)
    if (onAnalyzeCompleteness && artist.id) {
      setIsAnalyzing(true)
      try {
        await onAnalyzeCompleteness(artist.id)
      } finally {
        setIsAnalyzing(false)
      }
    }
  }

  return (
    <div
      className="group cursor-pointer rounded-lg bg-muted/20 hover:bg-muted/40 transition-colors duration-200 p-4 flex gap-4 items-center"
      onClick={onClick}
    >
      {/* Artist Thumbnail */}
      <div className="w-16 h-16 bg-muted rounded-full overflow-hidden shrink-0 relative shadow-md shadow-black/20">
        {artist.thumb_url ? (
          <img
            src={artist.thumb_url}
            alt={artist.name}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <User className="w-8 h-8 text-muted-foreground" />
          </div>
        )}
        {/* Source badge */}
        {showSourceBadge && artist.source_type && (
          <div
            className={`absolute bottom-0 right-0 ${providerColors[artist.source_type] || 'bg-gray-500'} text-white text-caption font-semibold px-1 py-0.5 rounded`}
          >
            {artist.source_type.charAt(0).toUpperCase()}
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <h4 className="font-semibold text-label truncate">{artist.name}</h4>
        <p className="text-caption text-muted-foreground mt-0.5">
          {artist.album_count} {artist.album_count === 1 ? 'album' : 'albums'} • {artist.track_count} tracks
        </p>
        {completeness && (
          <div className="mt-2 flex items-center gap-2">
            <span className={`px-2 py-0.5 text-caption font-medium rounded flex items-center gap-1 ${
              completeness.owned_albums >= completeness.total_albums
                ? 'bg-green-600 text-white'
                : 'bg-foreground text-background'
            }`}>
              {completeness.owned_albums >= completeness.total_albums && (
                <Check className="w-3 h-3" strokeWidth={3} />
              )}
              {completeness.owned_albums}/{completeness.total_albums}
            </span>
          </div>
        )}
      </div>

      {/* 3-dot menu */}
      {hasMenuActions && (
        <div ref={menuRef} className="relative shrink-0">
          <button
            onClick={(e) => {
              e.stopPropagation()
              setShowMenu(!showMenu)
            }}
            className="p-1.5 text-muted-foreground hover:text-foreground transition-colors"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {showMenu && (
            <DropdownMenu>
              {onAnalyzeCompleteness && (
                <DropdownMenuItem onClick={handleAnalyzeCompleteness} icon={<RefreshCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />}>
                  {isAnalyzing ? 'Analyzing...' : 'Analyze Completeness'}
                </DropdownMenuItem>
              )}
              {onFixMatch && (
                <DropdownMenuItem onClick={handleFixMatch} icon={<Pencil className="w-3.5 h-3.5" />}>
                  Fix Match
                </DropdownMenuItem>
              )}
            </DropdownMenu>
          )}
        </div>
      )}
    </div>
  )
})

// List item component for albums
const AlbumListItem = memo(({ album, onClick, showArtist = true, showSourceBadge, completeness }: {
  album: MusicAlbum
  onClick: () => void
  showArtist?: boolean
  showSourceBadge: boolean
  completeness?: AlbumCompletenessData
}) => {
  const losslessCodecs = ['flac', 'alac', 'wav', 'aiff', 'dsd', 'ape', 'wavpack', 'pcm']
  const codec = (album.best_audio_codec || '').toLowerCase()
  const isLossless = losslessCodecs.some(c => codec.includes(c))
  const isHiRes = isLossless && ((album.best_bit_depth || 0) > 16 || (album.best_sample_rate || 0) > 48000)

  return (
    <div
      className="group cursor-pointer rounded-lg bg-muted/20 hover:bg-muted/40 transition-colors duration-200 p-4 flex gap-4 items-center"
      onClick={onClick}
    >
      {/* Album Thumbnail */}
      <div className="w-16 h-16 bg-muted rounded-lg overflow-hidden shrink-0 relative shadow-md shadow-black/20">
        {album.thumb_url ? (
          <img
            src={album.thumb_url}
            alt={album.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Disc3 className="w-8 h-8 text-muted-foreground" />
          </div>
        )}
        {/* Source badge */}
        {showSourceBadge && album.source_type && (
          <div
            className={`absolute bottom-0 right-0 ${providerColors[album.source_type] || 'bg-gray-500'} text-white text-caption font-semibold px-1 py-0.5 rounded`}
          >
            {album.source_type.charAt(0).toUpperCase()}
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <h4 className="font-semibold text-label truncate">{album.title}</h4>
        {album.year && (
          <p className="text-caption text-muted-foreground">{album.year}</p>
        )}
        <div className="mt-2 flex items-center gap-2 flex-wrap">
          {isHiRes && (
            <span className="px-2 py-0.5 text-caption font-medium bg-foreground text-background rounded">Hi-Res</span>
          )}
          {isLossless && !isHiRes && (
            <span className="px-2 py-0.5 text-caption font-medium bg-foreground text-background rounded">Lossless</span>
          )}
        </div>
      </div>

      {/* Artist column */}
      {showArtist && (
        <div className="w-48 shrink-0">
          <p className="text-label text-muted-foreground truncate">{album.artist_name}</p>
        </div>
      )}

      {/* Completeness column */}
      <div className="w-20 shrink-0 text-center">
        {completeness && (
          <span className="px-2 py-0.5 text-caption font-medium bg-foreground text-background rounded">
            {album.track_count || completeness.owned_tracks}/{completeness.total_tracks}
          </span>
        )}
      </div>
    </div>
  )
})

// List item component for tracks in tracks view
const TrackListItem = memo(({ track, index, artistName, albumTitle, columnWidths, isMobile = false, onClickQuality }: {
  track: MusicTrack
  index: number
  artistName?: string
  albumTitle?: string
  columnWidths?: { title: number; artist: number; album: number; quality: number; codec: number; duration: number }
  isMobile?: boolean
  onClickQuality: () => void
}) => {
  // Quality tier calculation
  const LOSSLESS_CODECS = ['flac', 'alac', 'wav', 'aiff', 'pcm', 'dsd', 'ape', 'wavpack', 'wv']

  const isLosslessCodec = (codec?: string): boolean => {
    if (!codec) return false
    const codecLower = codec.toLowerCase()
    return LOSSLESS_CODECS.some(c => codecLower.includes(c))
  }

  const isAACCodec = (codec?: string): boolean => {
    if (!codec) return false
    return codec.toLowerCase().includes('aac')
  }

  const getQualityTier = (): 'ultra' | 'high' | 'high-lossy' | 'medium' | 'low' | null => {
    const bitrateKbps = track.audio_bitrate || 0
    const sampleRate = track.sample_rate || 0
    const bitDepth = track.bit_depth || 16
    const isLossless = track.is_lossless || isLosslessCodec(track.audio_codec)

    if (isLossless && (bitDepth >= 24 || sampleRate > 48000)) return 'ultra'
    if (isLossless) return 'high'
    if (bitrateKbps >= 256) return 'high-lossy'
    if (isAACCodec(track.audio_codec)) {
      if (bitrateKbps >= 128) return 'medium'
    } else {
      if (bitrateKbps >= 160) return 'medium'
    }
    if (bitrateKbps > 0) return 'low'
    if (track.audio_codec) {
      const codecLower = track.audio_codec.toLowerCase()
      if (codecLower.includes('mp3') || codecLower.includes('aac') || codecLower.includes('ogg')) {
        return 'medium'
      }
    }
    return null
  }

  const qualityTier = getQualityTier()
  const qualityTierConfig: Record<string, { label: string; color: string }> = {
    ultra: { label: 'Ultra', color: 'bg-foreground text-background' },
    high: { label: 'High', color: 'bg-foreground text-background' },
    'high-lossy': { label: 'High', color: 'bg-foreground text-background' },
    medium: { label: 'Mid', color: 'bg-foreground text-background' },
    low: { label: 'Low', color: 'bg-foreground text-background' }
  }

  const widths = columnWidths || { title: 200, artist: 160, album: 180, quality: 60, codec: 70, duration: 60 }

  return (
    <div
      className={`group cursor-pointer rounded-lg overflow-hidden hover:bg-muted/40 transition-colors duration-200 ${isMobile ? 'px-3 py-2 flex gap-2 items-center' : 'px-4 py-2 flex gap-4 items-center'}`}
      onClick={onClickQuality}
    >
      {/* Track Number */}
      <div className="w-8 text-center text-label text-muted-foreground shrink-0">
        {index}
      </div>

      {/* Track Title — flex-1 on mobile to fill space */}
      <div className="min-w-0 truncate" style={!isMobile ? { width: widths.title } : { flex: 1 }}>
        <h4 className="font-medium text-label truncate">{track.title}</h4>
        {/* Show artist as subtitle on mobile */}
        {isMobile && artistName && (
          <p className="text-caption text-muted-foreground truncate">{artistName}</p>
        )}
      </div>

      {/* Artist — hidden on mobile (shown as subtitle under title) */}
      {!isMobile && (
        <div className="min-w-0 truncate" style={{ width: widths.artist }}>
          <span className="text-label text-muted-foreground truncate block">{artistName || '—'}</span>
        </div>
      )}

      {/* Album — hidden on mobile */}
      {!isMobile && (
        <div className="min-w-0 truncate" style={{ width: widths.album }}>
          <span className="text-label text-muted-foreground truncate block">{albumTitle || '—'}</span>
        </div>
      )}

      {/* Quality Badge */}
      <div className="flex items-center gap-1 shrink-0" style={{ width: isMobile ? 40 : widths.quality }}>
        {qualityTier && (
          <span className={`px-1.5 py-0.5 text-caption font-semibold rounded ${qualityTierConfig[qualityTier].color}`}>
            {qualityTierConfig[qualityTier].label}
          </span>
        )}
        {qualityTier === 'low' && !isMobile && (
          <span title="Quality upgrade recommended">
            <CircleFadingArrowUp className="w-4 h-4 text-destructive" />
          </span>
        )}
      </div>

      {/* Codec — hidden on mobile */}
      {!isMobile && (
        <div className="text-caption text-muted-foreground" style={{ width: widths.codec }}>
          {track.audio_codec?.toUpperCase() || '—'}
        </div>
      )}

      {/* Duration */}
      <div className="text-caption text-muted-foreground text-right shrink-0" style={{ width: isMobile ? 40 : widths.duration }}>
        {formatDuration(track.duration)}
      </div>

      {/* Add to Wishlist — hidden on mobile (accessible via track detail) */}
      {!isMobile && (
        <div className="w-8 flex justify-center" onClick={(e) => e.stopPropagation()}>
          {qualityTier === 'low' && (
            <AddToWishlistButton
              mediaType="track"
              title={track.title}
              artistName={artistName}
              albumTitle={albumTitle}
              reason="upgrade"
              compact
            />
          )}
        </div>
      )}
    </div>
  )
})

// Cache MusicBrainz IDs whose cover art returned 404 — persists across remounts
const failedCoverArtIds = new Set<string>()

const MissingAlbumCard = memo(({ album, artistName, onDismiss }: {
  album: MissingAlbum
  artistName: string
  onDismiss?: () => void
}) => {
  const [imageError, setImageError] = useState(() => album.musicbrainz_id ? failedCoverArtIds.has(album.musicbrainz_id) : false)

  // Cover Art Archive URL for release group — skip if previously 404'd
  const coverUrl = album.musicbrainz_id && !imageError
    ? `https://coverartarchive.org/release-group/${album.musicbrainz_id}/front-250`
    : null

  return (
    <div className="hover-scale opacity-60 hover:opacity-80 group">
      <div className="aspect-square bg-muted relative overflow-hidden rounded-lg shadow-lg shadow-black/30 grayscale">
        {/* Album type badge */}
        {album.album_type !== 'album' && (
          <div className="absolute top-2 right-2 z-10">
            <span className="px-1.5 py-0.5 text-caption font-semibold bg-gray-600 text-white rounded shadow-sm capitalize">
              {album.album_type}
            </span>
          </div>
        )}

        {coverUrl ? (
          <img
            src={coverUrl}
            alt={album.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
            onError={() => { if (album.musicbrainz_id) failedCoverArtIds.add(album.musicbrainz_id); setImageError(true) }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-muted/80">
            <Disc3 className="w-1/3 h-1/3 text-muted-foreground" />
          </div>
        )}
      </div>
      <div className="pt-2 flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h4 className="font-medium text-label truncate text-muted-foreground">{album.title}</h4>
          {album.year && (
            <p className="text-caption text-muted-foreground/70">{album.year}</p>
          )}
        </div>
        {/* Wishlist + Dismiss buttons */}
        <div className="shrink-0 flex items-center gap-1">
          <AddToWishlistButton
            mediaType="album"
            title={album.title}
            year={album.year}
            musicbrainzId={album.musicbrainz_id}
            artistName={artistName}
            posterUrl={coverUrl && !imageError ? coverUrl : undefined}
            compact
          />
          {onDismiss && (
            <button
              onClick={onDismiss}
              className="p-1 text-muted-foreground hover:text-foreground transition-colors"
              title="Hide from completeness"
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  )
})

// List item component for missing albums
const MissingAlbumListItem = memo(({ album, artistName, onDismiss }: {
  album: MissingAlbum
  artistName: string
  onDismiss?: () => void
}) => {
  const [imageError, setImageError] = useState(() => album.musicbrainz_id ? failedCoverArtIds.has(album.musicbrainz_id) : false)

  // Cover Art Archive URL for release group — skip if previously 404'd
  const coverUrl = album.musicbrainz_id && !imageError
    ? `https://coverartarchive.org/release-group/${album.musicbrainz_id}/front-250`
    : null

  return (
    <div className="rounded-lg overflow-hidden bg-muted/20 p-4 flex gap-4 items-center opacity-60 hover:opacity-80 transition-opacity">
      {/* Album Thumbnail */}
      <div className="w-16 h-16 bg-muted rounded-lg overflow-hidden shrink-0 relative grayscale shadow-md shadow-black/20">
        {coverUrl ? (
          <img
            src={coverUrl}
            alt={album.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover"
            onError={() => { if (album.musicbrainz_id) failedCoverArtIds.add(album.musicbrainz_id); setImageError(true) }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Disc3 className="w-8 h-8 text-muted-foreground" />
          </div>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <h4 className="font-semibold text-label truncate text-muted-foreground">{album.title}</h4>
        {album.year && (
          <p className="text-caption text-muted-foreground/70">{album.year}</p>
        )}
        {album.album_type !== 'album' && (
          <div className="mt-2">
            <span className="px-2 py-0.5 text-caption font-medium bg-gray-600 text-white rounded capitalize">
              {album.album_type}
            </span>
          </div>
        )}
      </div>

      {/* Wishlist + Dismiss buttons */}
      <div className="shrink-0 flex items-center gap-1">
        <AddToWishlistButton
          mediaType="album"
          title={album.title}
          year={album.year}
          musicbrainzId={album.musicbrainz_id}
          artistName={artistName}
          posterUrl={coverUrl && !imageError ? coverUrl : undefined}
          compact
        />
        {onDismiss && (
          <button
            onClick={onDismiss}
            className="p-1 text-muted-foreground hover:text-foreground transition-colors"
            title="Hide from completeness"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  )
})
