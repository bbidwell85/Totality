// PipelineCard — top-level pipeline visualization component
//
// Compact mode: metrics + progress bar only (no Sankey chart)
// Expanded mode: metrics hero + Sankey chart + floating detail popover

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTheme } from '../../../contexts/ThemeContext'
import { UPGRADE_WINDOW_DAYS } from './pipelineConstants'
import {
  arr, parseList, tmdbPoster, buildUpgrade, buildMissing, sortRows,
} from './pipelineData'
import type { AnyItem, Selection } from './pipelineData'
import { PipelineSummary } from './PipelineSummary'
import { SankeyChart } from './SankeyChart'
import { PipelineDetailPopover } from './PipelineDetailPopover'

// ============================================================================
// COMPONENT
// ============================================================================

interface PipelineCardProps {
  sourceId?: string
  expanded?: boolean
}

export function PipelineCard({ sourceId, expanded = false }: PipelineCardProps) {
  const { effectiveIsDark } = useTheme()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rawData, setRawData] = useState<AnyItem | null>(null)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [containerWidth, setContainerWidth] = useState(0)
  const requestRef = useRef(0)
  const wrapRef = useRef<HTMLDivElement>(null)
  const idPrefix = 'sankey-' + useId().replace(/[^a-zA-Z0-9_-]/g, '')

  // Measure container width for popover positioning
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const observer = new ResizeObserver(entries => {
      setContainerWidth(Math.round(entries[0].contentRect.width))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Load data
  const loadData = useCallback(async () => {
    const request = ++requestRef.current
    setLoading(true)
    setError(null)
    try {
      const [upgradeMovies, upgradeTv, upgradeWishlist, upgraded,
        musicUpgrades, musicUpgraded,
        missingWishlistActive, missingWishlistCompleted,
        collIncomplete, serIncomplete] = await Promise.all([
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
        missingWishlistActive, missingWishlistCompleted,
        missingCollectionItems, missingSeriesItems,
        collectionGaps: missingCollectionItems.length,
        seriesGaps: missingSeriesItems.length,
      })
      setSelection(null)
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

  const model = useMemo(() => {
    if (!rawData) return null
    return { upgrade: buildUpgrade(rawData, effectiveIsDark), missing: buildMissing(rawData, effectiveIsDark) }
  }, [rawData, effectiveIsDark])

  // Detail panel data
  const detail = useMemo(() => {
    if (!model || !selection || !expanded) return null
    const p = model[selection.pipeline]
    if (selection.kind === 'node') {
      const n = p.graph.node(selection.id)
      if (!n) return null
      return { title: n.name, count: n.active, unit: p.unit, pipeline: p.title, rows: sortRows(n.items) }
    }
    const l = p.graph.links.find(x => x.id === selection.id)
    if (!l) return null
    const name = (id: string) => p.graph.node(id)?.name ?? id
    return { title: `${name(l.source)} → ${name(l.target)}`, count: l.value, unit: p.unit, pipeline: p.title, rows: sortRows(l.items) }
  }, [model, selection, expanded])

  const onSelect = useCallback((next: Selection) => {
    // Click again to deselect
    setSelection(prev =>
      prev && prev.pipeline === next.pipeline && prev.kind === next.kind && prev.id === next.id
        ? null : next
    )
  }, [])

  // Escape to clear selection
  useEffect(() => {
    if (!expanded) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selection) {
        e.preventDefault()
        setSelection(null)
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [expanded, selection])

  // Loading / error states
  if (loading && !model) {
    return (
      <div className="flex items-center justify-center py-6 text-muted-foreground text-caption">
        Loading pipeline...
      </div>
    )
  }
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-4 text-caption" role="alert">
        <span className="text-muted-foreground">Couldn&apos;t load pipeline data: {error}</span>
        <button onClick={() => { void loadData() }} className="text-foreground underline underline-offset-2">
          Try again
        </button>
      </div>
    )
  }

  const pipelines = model
    ? (['upgrade', 'missing'] as const).filter(name => model[name].graph.links.length > 0)
    : []
  if (!model || pipelines.length === 0) {
    return (
      <div className="flex items-center justify-center py-4 text-muted-foreground text-caption">
        No pipeline data
      </div>
    )
  }

  const compact = !expanded

  // Combined completion for compact ring
  const overallPct = compact && pipelines.length > 0
    ? Math.round(pipelines.reduce((s, n) => s + model[n].completionPct * model[n].graph.total, 0)
        / Math.max(1, pipelines.reduce((s, n) => s + model[n].graph.total, 0)))
    : 0

  return (
    <div ref={wrapRef} className="relative w-full">
      {compact ? (
        /* Compact: side-by-side with completion ring */
        <div className="flex gap-4 items-start">
          {/* Completion ring */}
          <div className="shrink-0 flex flex-col items-center gap-1">
            <CompactRing pct={overallPct} />
            <span className="text-micro text-muted-foreground">overall</span>
          </div>
          {/* Pipeline summaries side by side */}
          <div className={`flex-1 min-w-0 grid ${pipelines.length > 1 ? 'grid-cols-2 gap-4' : ''}`}>
            {pipelines.map(name => (
              <section key={name} aria-label={model[name].title}>
                <PipelineSummary p={model[name]} compact />
              </section>
            ))}
          </div>
        </div>
      ) : (
        /* Expanded: stacked with Sankey charts */
        pipelines.map((name, index) => {
          const p = model[name]
          const last = index === pipelines.length - 1
          return (
            <section key={name} className={last ? '' : 'mb-6'} aria-label={p.title}>
              <PipelineSummary p={p} compact={false} />
              <SankeyChart
                name={name}
                pipeline={p}
                compact={false}
                idPrefix={idPrefix}
                selectedKey={selection && selection.pipeline === name ? `${selection.kind}|${selection.id}` : null}
                onSelect={onSelect}
              />
            </section>
          )
        })
      )}

      {/* Detail popover */}
      {detail && expanded && (
        <PipelineDetailPopover
          title={detail.title}
          count={detail.count}
          unit={detail.unit}
          pipeline={detail.pipeline}
          rows={detail.rows}
          anchorY={selection?.anchorY}
          anchorX={selection?.anchorX}
          containerWidth={containerWidth}
          onClose={() => setSelection(null)}
        />
      )}
    </div>
  )
}

function CompactRing({ pct }: { pct: number }) {
  const r = 28, sw = 5
  const circ = 2 * Math.PI * r
  const offset = circ - (circ * pct / 100)
  const color = pct >= 50 ? 'hsl(var(--foreground))' : 'hsl(var(--muted-foreground))'
  return (
    <div className="relative" style={{ width: 68, height: 68 }}>
      <svg viewBox="0 0 68 68" className="w-full h-full -rotate-90">
        <circle cx="34" cy="34" r={r} fill="none" stroke="hsl(var(--muted) / 0.3)" strokeWidth={sw} />
        <circle cx="34" cy="34" r={r} fill="none" stroke={color} strokeWidth={sw}
          strokeLinecap="round" strokeDasharray={`${circ}`} strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-700 ease-out" />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="text-label font-semibold">{pct}%</span>
      </div>
    </div>
  )
}
