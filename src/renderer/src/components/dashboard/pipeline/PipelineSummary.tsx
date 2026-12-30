// Pipeline summary — metrics hero + completion % + progress bar

import type { PipelineResult } from './pipelineData'
import { fmt, pct } from './pipelineData'

interface PipelineSummaryProps {
  p: PipelineResult
  compact: boolean
}

export function PipelineSummary({ p, compact }: PipelineSummaryProps) {
  const total = p.graph.total
  const summary = p.metrics.map(m => `${m.label}: ${fmt(m.value)}`).join(', ')

  if (compact) {
    return (
      <div>
        {/* Title row with completion % */}
        <div className="flex items-baseline justify-between mb-1.5">
          <span className="text-caption font-medium">{p.title}</span>
          <div className="flex items-baseline gap-2">
            <span className="text-micro text-muted-foreground">{fmt(total)} tracked</span>
            {total > 0 && (
              <span className="text-label font-semibold text-foreground">{p.completionPct}%</span>
            )}
          </div>
        </div>

        {/* Full-width progress bar */}
        <div className="flex h-2 rounded-full overflow-hidden bg-muted mb-1.5" role="img" aria-label={summary}>
          {p.metrics.filter(m => m.value > 0).map(m => (
            <span
              key={m.label}
              title={`${m.label}: ${fmt(m.value)}`}
              style={{ background: m.color, flex: `${m.value} 0 0`, minWidth: 2 }}
            />
          ))}
        </div>

        {/* Metrics spread across full width */}
        <div className="flex justify-between">
          {p.metrics.map(m => (
            <div key={m.label} className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: m.color }} />
              <span className="text-caption font-medium tabular-nums">{fmt(m.value)}</span>
              <span className="text-micro text-muted-foreground">{m.short}</span>
            </div>
          ))}
        </div>
      </div>
    )
  }

  // Expanded layout
  return (
    <div>
      {/* Title + completion */}
      <div className="flex items-baseline justify-between mb-2">
        <span className="text-label font-medium">{p.title}</span>
        <div className="flex items-baseline gap-2">
          <span className="text-caption text-muted-foreground">{fmt(total)} tracked</span>
          {total > 0 && (
            <span className="text-title font-semibold text-foreground">{p.completionPct}%</span>
          )}
        </div>
      </div>

      {/* Metrics row */}
      <div className="flex flex-wrap gap-6 mb-2">
        {p.metrics.map(m => (
          <div key={m.label} className="flex items-center gap-1.5 min-w-0">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: m.color }} />
            <span className="text-title font-medium leading-tight">{fmt(m.value)}</span>
            <span className="text-micro text-muted-foreground truncate">
              {m.label} · {pct(m.value, total)}
            </span>
          </div>
        ))}
      </div>

      {/* Progress bar */}
      <div className="flex h-1.5 rounded-full overflow-hidden bg-muted mb-2" role="img" aria-label={summary}>
        {p.metrics.filter(m => m.value > 0).map(m => (
          <span
            key={m.label}
            title={`${m.label}: ${fmt(m.value)}`}
            style={{ background: m.color, flex: `${m.value} 0 0`, minWidth: 2 }}
          />
        ))}
      </div>

      {/* Tier breakdown */}
      {p.tierBreakdown.length > 0 && (
        <div className="flex gap-3 mb-2">
          {p.tierBreakdown.map(t => (
            <span key={t.tier} className="flex items-center gap-1 text-micro text-muted-foreground">
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: t.color }} />
              {t.tier} {fmt(t.count)}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
