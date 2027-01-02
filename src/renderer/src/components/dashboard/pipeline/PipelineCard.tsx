// PipelineCard — pipeline visualization component
//
// Compact mode: metrics + progress bar only (no Sankey chart)
// Expanded mode: metrics hero + Sankey chart + floating detail popover
//
// Accepts an optional `model` prop for shared data loading —
// when provided, skips its own IPC calls (avoids duplicate loading).

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { sortRows } from './pipelineData'
import type { Selection } from './pipelineData'
import type { PipelineModel } from './usePipelineData'
import { usePipelineData } from './usePipelineData'
import { PipelineSummary } from './PipelineSummary'
import { SankeyChart } from './SankeyChart'
import { PipelineDetailPopover } from './PipelineDetailPopover'

// ============================================================================
// COMPONENT
// ============================================================================

interface PipelineCardProps {
  sourceId?: string
  expanded?: boolean
  /** Show only this pipeline (default: show all) */
  filter?: 'upgrade' | 'missing'
  /** Pre-loaded model — when provided, skips own data loading */
  model?: PipelineModel | null
  /** Error from external data loading */
  error?: string | null
  /** Reload callback for external data */
  onReload?: () => void
  /** Navigate to media item details */
  onNavigate?: (mediaItemId: number) => void
}

export function PipelineCard({ sourceId, expanded = false, filter, model: externalModel, error: externalError, onReload, onNavigate }: PipelineCardProps) {
  // Only load data if no external model provided
  const ownData = usePipelineData(externalModel ? undefined : sourceId)
  const model = externalModel ?? ownData.model
  const loading = externalModel ? false : ownData.loading
  const error = externalError ?? (externalModel ? null : ownData.error)

  const [selection, setSelection] = useState<Selection | null>(null)
  const [containerWidth, setContainerWidth] = useState(0)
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
        Loading...
      </div>
    )
  }
  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-4 text-caption" role="alert">
        <span className="text-muted-foreground">Couldn&apos;t load data: {error}</span>
        <button onClick={() => { void (onReload ?? ownData.reload)() }} className="text-foreground underline underline-offset-2">
          Try again
        </button>
      </div>
    )
  }

  const allPipelines = model
    ? (['upgrade', 'missing'] as const).filter(name => model[name].graph.links.length > 0)
    : []
  const pipelines = filter ? allPipelines.filter(n => n === filter) : allPipelines
  if (!model || pipelines.length === 0) {
    return (
      <div className="flex items-center justify-center py-4 text-muted-foreground text-caption">
        No data
      </div>
    )
  }

  const compact = !expanded

  return (
    <div ref={wrapRef} className={`relative w-full ${compact ? '' : 'h-full flex flex-col'}`}>
      {pipelines.map((name, index) => {
        const p = model[name]
        const last = index === pipelines.length - 1
        return (
          <section key={name} className={`${last ? '' : (compact ? 'mb-3' : 'mb-6')} ${compact ? '' : 'flex-1 flex flex-col min-h-0'}`} aria-label={p.title}>
            <PipelineSummary p={p} compact={compact} />
            {!compact && (
              <SankeyChart
                name={name}
                pipeline={p}
                compact={false}
                idPrefix={idPrefix}
                selectedKey={selection && selection.pipeline === name ? `${selection.kind}|${selection.id}` : null}
                onSelect={onSelect}
              />
            )}
          </section>
        )
      })}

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
          onNavigate={onNavigate}
        />
      )}
    </div>
  )
}
