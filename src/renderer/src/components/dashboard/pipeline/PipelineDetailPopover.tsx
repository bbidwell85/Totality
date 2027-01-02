// Pipeline detail popover — floating panel showing items for a selected node/link

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FixedSizeList as VirtualList } from 'react-window'
import { X } from 'lucide-react'
import { Select } from '../../ui/Input'
import { AddToWishlistButton } from '../../wishlist/AddToWishlistButton'
import type { DetailRow } from './pipelineData'
import { plural } from './pipelineData'

type SortBy = 'title' | 'quality' | 'year' | 'priority' | 'acquired' | 'plays' | 'rating'

interface PipelineDetailPopoverProps {
  title: string
  count: number
  unit: string
  pipeline: string
  rows: DetailRow[]
  anchorY?: number
  anchorX?: number
  containerWidth: number
  onClose: () => void
  onNavigate?: (mediaItemId: number) => void
}

const ROW_HEIGHT = 52

export function PipelineDetailPopover({
  title, count, unit, pipeline, rows, anchorY, anchorX, containerWidth, onClose, onNavigate,
}: PipelineDetailPopoverProps) {
  const [filter, setFilter] = useState('')
  const [sortBy, setSortBy] = useState<SortBy>('title')
  const popoverRef = useRef<HTMLDivElement>(null)
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null)
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)

  // Filter + sort
  const q = filter.trim().toLowerCase()
  const processed = useMemo(() => {
    let list = q ? rows.filter(r => r.search.includes(q)) : rows
    if (sortBy === 'quality') {
      list = [...list].sort((a, b) => a.sub.localeCompare(b.sub))
    } else if (sortBy === 'year') {
      list = [...list].sort((a, b) => {
        const ya = Number(/\b(19|20)\d{2}\b/.exec(a.sub)?.[0] || 0)
        const yb = Number(/\b(19|20)\d{2}\b/.exec(b.sub)?.[0] || 0)
        return yb - ya
      })
    } else if (sortBy === 'priority') {
      list = [...list].sort((a, b) => {
        const sa = a.item.tier_score ?? a.item.overall_score ?? 100
        const sb = b.item.tier_score ?? b.item.overall_score ?? 100
        if (sa !== sb) return sa - sb
        const ya = Number(a.item.year || 0)
        const yb = Number(b.item.year || 0)
        return yb - ya
      })
    } else if (sortBy === 'acquired') {
      list = [...list].sort((a, b) => {
        const da = a.item.completed_at || a.item.upgraded_at || ''
        const db = b.item.completed_at || b.item.upgraded_at || ''
        return db.localeCompare(da) // newest first
      })
    } else if (sortBy === 'plays') {
      list = [...list].sort((a, b) => (b.item.play_count || 0) - (a.item.play_count || 0))
    } else if (sortBy === 'rating') {
      list = [...list].sort((a, b) => (b.item.tmdb_rating || 0) - (a.item.tmdb_rating || 0))
    }
    return list
  }, [rows, q, sortBy])

  // Reset drag when selection changes
  useEffect(() => { setDragOffset(null) }, [title])

  // Drag handling
  const onDragStart = useCallback((e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, input, select')) return
    e.preventDefault()
    const el = popoverRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const parentRect = el.offsetParent?.getBoundingClientRect() ?? rect
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: rect.left - parentRect.left,
      origY: rect.top - parentRect.top,
    }
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return
      setDragOffset({
        x: dragRef.current.origX + (ev.clientX - dragRef.current.startX),
        y: dragRef.current.origY + (ev.clientY - dragRef.current.startY),
      })
    }
    const onUp = () => {
      dragRef.current = null
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }, [])

  // Smart positioning: opposite side of chart from selection
  const isLeftHalf = (anchorX ?? 0) < containerWidth / 2
  const positionStyle: React.CSSProperties = dragOffset
    ? { left: dragOffset.x, top: dragOffset.y, maxHeight: 'min(400px, calc(100% - 16px))' }
    : {
      top: Math.max(0, (anchorY ?? 100) - 120),
      maxHeight: 'min(400px, calc(100% - 16px))',
      ...(isLeftHalf ? { right: 0 } : { left: 0 }),
    }

  // Escape to close
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose() }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [onClose])

  const useVirtual = processed.length > 50

  const renderRow = ({ index, style }: { index: number; style?: React.CSSProperties }) => {
    const row = processed[index]
    if (!row) return null
    return (
      <div
        key={`${row.sortKey}|${index}`}
        style={style}
        className={`flex items-center gap-2.5 px-3 py-1.5 text-caption hover:bg-muted/50 transition-colors${onNavigate && row.item.id ? ' cursor-pointer' : ''}`}
        onClick={() => { if (onNavigate && row.item.id) onNavigate(row.item.id) }}
      >
        {row.poster
          ? <img src={row.poster} alt="" className="w-7 h-10 object-cover rounded shrink-0" loading="lazy" referrerPolicy="no-referrer"
              onError={e => { e.currentTarget.style.visibility = 'hidden' }} />
          : <div className="w-7 h-10 bg-muted rounded shrink-0" />}
        <div className="flex-1 min-w-0">
          <div className="truncate font-medium">{row.title}</div>
          {row.sub && <div className="text-micro text-muted-foreground truncate">{row.sub}</div>}
        </div>
        <WishlistAction item={row.item} />
      </div>
    )
  }

  return (
    <div
      ref={popoverRef}
      className="absolute z-30 w-80 bg-card border border-border rounded-2xl overflow-hidden animate-[zoom-in_150ms_ease-out]"
      style={{ ...positionStyle, boxShadow: '0 8px 32px rgba(0,0,0,0.35), 0 2px 8px rgba(0,0,0,0.2)' }}
    >
      {/* Header — draggable */}
      <div
        className="flex items-center justify-between px-3 py-2 border-b border-border/30 cursor-grab active:cursor-grabbing select-none"
        onMouseDown={onDragStart}
      >
        <div className="min-w-0">
          <div className="text-label font-medium truncate">{title}</div>
          <div className="text-micro text-muted-foreground">
            {pipeline} · {plural(count, unit)}
          </div>
        </div>
        <button
          onClick={onClose}
          className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded"
          aria-label="Close detail panel"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Controls: filter + sort */}
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/30">
        <input
          type="search"
          placeholder="Filter..."
          aria-label="Filter this list"
          value={filter}
          onChange={e => setFilter(e.target.value)}
          className="flex-1 min-w-0 bg-transparent text-caption text-foreground placeholder:text-muted-foreground outline-none"
        />
        <Select
          inputSize="sm"
          value={sortBy}
          onChange={e => setSortBy(e.target.value as SortBy)}
          className="w-auto shrink-0"
        >
          <option value="title">Title</option>
          <option value="priority">Priority</option>
          <option value="quality">Quality</option>
          <option value="year">Year</option>
          {rows.some(r => r.item.play_count > 0) && (
            <option value="plays">Most watched</option>
          )}
          {rows.some(r => r.item.tmdb_rating > 0) && (
            <option value="rating">Rating</option>
          )}
          {rows.some(r => r.item.completed_at || r.item.upgraded_at) && (
            <option value="acquired">Date</option>
          )}
        </Select>
      </div>

      {/* Rows */}
      <div className="overflow-y-auto" style={{ maxHeight: 300 }}>
        {useVirtual ? (
          <VirtualList
            height={Math.min(300, processed.length * ROW_HEIGHT)}
            itemCount={processed.length}
            itemSize={ROW_HEIGHT}
            width="100%"
          >
            {renderRow}
          </VirtualList>
        ) : (
          processed.map((_, i) => renderRow({ index: i }))
        )}
        {processed.length === 0 && (
          <div className="px-3 py-3 text-caption text-muted-foreground text-center">
            {q ? 'No matches' : count > 0 ? 'Only a total is available for this group.' : 'No items'}
          </div>
        )}
      </div>
    </div>
  )
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function WishlistAction({ item }: { item: Record<string, any> }) {
  // Determine media type from item data — prefer explicit type field
  const mediaType = item.type === 'episode' ? 'episode' as const
    : item.type === 'movie' ? 'movie' as const
    : item.artist_name ? 'album' as const
    : 'movie' as const

  return (
    <AddToWishlistButton
      mediaType={mediaType}
      title={item.title || item.name || ''}
      year={item.year}
      tmdbId={item.tmdb_id}
      posterUrl={item.poster_url || item.thumb_url}
      seriesTitle={item.series_title}
      seasonNumber={item.season_number}
      episodeNumber={item.episode_number}
      artistName={item.artist_name}
      musicbrainzId={item.musicbrainz_id}
      reason="upgrade"
      mediaItemId={item.id}
      currentQualityTier={item.quality_tier}
      currentQualityLevel={item.tier_quality}
      currentResolution={item.resolution}
      compact
    />
  )
}
