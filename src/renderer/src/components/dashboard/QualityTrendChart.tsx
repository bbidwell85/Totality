import { useState, useMemo, useCallback } from 'react'

interface QualitySnapshot {
  tier_distribution: string
  total_items: number
  average_score: number
  created_at: string
}

interface QualityTrendChartProps {
  snapshots: QualitySnapshot[]
  type: 'video' | 'music'
}

const VIDEO_TIERS = ['SD', '720p', '1080p', '4K']
const MUSIC_TIERS = ['LOW', 'MEDIUM', 'HIGH_LOSSY', 'LOSSLESS', 'HI_RES']

// Distinct colors per tier (bottom to top)
const VIDEO_COLORS = [
  'hsl(220 15% 50%)',    // SD
  'hsl(220 15% 60%)',    // 720p
  'hsl(220 15% 70%)',    // 1080p
  'hsl(220 15% 80%)',    // 4K
]
const MUSIC_COLORS = [
  'hsl(0 70% 55%)',      // LOW — red
  'hsl(35 90% 55%)',     // MEDIUM — amber
  'hsl(180 50% 50%)',    // HIGH_LOSSY — teal
  'hsl(210 70% 55%)',    // LOSSLESS — blue
  'hsl(145 60% 45%)',    // HI_RES — green
]

const CHART_W = 300
const CHART_H = 60
const PADDING_BOTTOM = 14 // space for date labels

function formatDate(iso: string): string {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

// Monotone cubic spline interpolation for smooth curves
function monotoneSpline(points: Array<[number, number]>): string {
  if (points.length < 2) return ''
  if (points.length === 2) {
    return `L${points[1][0]},${points[1][1]}`
  }

  const n = points.length
  const dx: number[] = []
  const dy: number[] = []
  const m: number[] = []

  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1][0] - points[i][0])
    dy.push(points[i + 1][1] - points[i][1])
    m.push(dy[i] / (dx[i] || 1))
  }

  // Monotone tangents
  const tangents: number[] = [m[0]]
  for (let i = 1; i < n - 1; i++) {
    if (m[i - 1] * m[i] <= 0) {
      tangents.push(0)
    } else {
      tangents.push((m[i - 1] + m[i]) / 2)
    }
  }
  tangents.push(m[n - 2])

  let path = ''
  for (let i = 0; i < n - 1; i++) {
    const cp1x = points[i][0] + dx[i] / 3
    const cp1y = points[i][1] + tangents[i] * dx[i] / 3
    const cp2x = points[i + 1][0] - dx[i] / 3
    const cp2y = points[i + 1][1] - tangents[i + 1] * dx[i] / 3
    path += `C${cp1x},${cp1y},${cp2x},${cp2y},${points[i + 1][0]},${points[i + 1][1]}`
  }
  return path
}

export default function QualityTrendChart({ snapshots, type }: QualityTrendChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const tiers = type === 'video' ? VIDEO_TIERS : MUSIC_TIERS
  const tierColors = type === 'video' ? VIDEO_COLORS : MUSIC_COLORS

  const { paths, dateLabels, hoverData } = useMemo(() => {
    if (snapshots.length < 2) return { paths: [], dateLabels: [], hoverData: [] }

    const drawH = CHART_H - PADDING_BOTTOM
    const n = snapshots.length
    const xStep = n > 1 ? CHART_W / (n - 1) : 0

    // Parse distributions and normalize to percentages
    const parsed = snapshots.map(s => {
      const dist = JSON.parse(s.tier_distribution) as Record<string, number>
      const total = Object.values(dist).reduce((a, b) => a + b, 0) || 1
      return tiers.map(t => (dist[t] || 0) / total)
    })

    // Build stacked areas — bottom to top
    const stackedPaths: string[] = []
    const cumulative = parsed.map(() => new Array(tiers.length + 1).fill(0))

    // Compute cumulative stacks
    for (let snapIdx = 0; snapIdx < n; snapIdx++) {
      for (let tierIdx = 0; tierIdx < tiers.length; tierIdx++) {
        cumulative[snapIdx][tierIdx + 1] = cumulative[snapIdx][tierIdx] + parsed[snapIdx][tierIdx]
      }
    }

    // Build path for each tier band
    for (let tierIdx = 0; tierIdx < tiers.length; tierIdx++) {
      const topPoints: Array<[number, number]> = []
      const bottomPoints: Array<[number, number]> = []

      for (let snapIdx = 0; snapIdx < n; snapIdx++) {
        const x = snapIdx * xStep
        const topY = drawH - cumulative[snapIdx][tierIdx + 1] * drawH
        const bottomY = drawH - cumulative[snapIdx][tierIdx] * drawH
        topPoints.push([x, topY])
        bottomPoints.push([x, bottomY])
      }

      // Forward along top, backward along bottom to close the shape
      const topPath = `M${topPoints[0][0]},${topPoints[0][1]}${monotoneSpline(topPoints)}`
      const bottomPath = monotoneSpline([...bottomPoints].reverse())
      const lastBottom = bottomPoints[bottomPoints.length - 1]

      stackedPaths.push(`${topPath}L${lastBottom[0]},${lastBottom[1]}${bottomPath}L${topPoints[0][0]},${topPoints[0][1]}Z`)
    }

    // Date labels (show ~4 evenly spaced)
    const labelCount = Math.min(4, n)
    const labels: Array<{ x: number; text: string }> = []
    for (let i = 0; i < labelCount; i++) {
      const idx = Math.round(i * (n - 1) / (labelCount - 1))
      labels.push({ x: idx * xStep, text: formatDate(snapshots[idx].created_at) })
    }

    // Hover data
    const hover = snapshots.map((s, i) => {
      const dist = JSON.parse(s.tier_distribution) as Record<string, number>
      return {
        x: i * xStep,
        date: formatDate(s.created_at),
        tiers: tiers.map(t => ({ name: t, count: dist[t] || 0 })).filter(t => t.count > 0).reverse(),
        total: s.total_items,
      }
    })

    return { paths: stackedPaths, dateLabels: labels, hoverData: hover }
  }, [snapshots, tiers])

  const handleMouseMove = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
    const svg = e.currentTarget
    const rect = svg.getBoundingClientRect()
    const x = (e.clientX - rect.left) / rect.width * CHART_W
    const n = snapshots.length
    if (n < 2) return
    const step = CHART_W / (n - 1)
    const idx = Math.round(x / step)
    setHoverIdx(Math.max(0, Math.min(n - 1, idx)))
  }, [snapshots.length])

  if (snapshots.length < 2) {
    return (
      <div className="text-caption text-muted-foreground py-2">
        Trend appears after your next scan
      </div>
    )
  }

  const hoveredData = hoverIdx !== null ? hoverData[hoverIdx] : null

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${CHART_W} ${CHART_H}`}
        className="w-full"
        style={{ height: 100 }}
        preserveAspectRatio="none"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        {/* Stacked area bands */}
        <g className="animate-[scaleUpY_600ms_ease-out_forwards]" style={{ transformOrigin: 'bottom' }}>
          {paths.map((d, i) => (
            <path
              key={i}
              d={d}
              fill={tierColors[i] ?? 'hsl(var(--muted))'}
              opacity={0.7}
            />
          ))}
        </g>

        {/* Hover indicator line */}
        {hoveredData && (
          <line
            x1={hoveredData.x}
            y1={0}
            x2={hoveredData.x}
            y2={CHART_H - PADDING_BOTTOM}
            stroke="hsl(var(--foreground) / 0.3)"
            strokeWidth={0.5}
            strokeDasharray="2,2"
          />
        )}

        {/* Date labels */}
        {dateLabels.map((label, i) => (
          <text
            key={i}
            x={label.x}
            y={CHART_H - 2}
            textAnchor={i === 0 ? 'start' : i === dateLabels.length - 1 ? 'end' : 'middle'}
            fill="hsl(var(--muted-foreground) / 0.5)"
            fontSize={8}
            fontFamily="inherit"
          >
            {label.text}
          </text>
        ))}
      </svg>

      {/* Legend */}
      <div className="flex items-center gap-3 mt-1 justify-end">
        {tiers.map((t, i) => (
          <div key={t} className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-full" style={{ backgroundColor: tierColors[i], opacity: 0.7 }} />
            <span className="text-micro text-muted-foreground">{t}</span>
          </div>
        ))}
      </div>

      {/* Tooltip */}
      {hoveredData && (
        <div
          className="absolute top-0 bg-card border border-border rounded-lg shadow-xl px-2 py-1.5 pointer-events-none z-10"
          style={{
            left: `${(hoveredData.x / CHART_W) * 100}%`,
            transform: hoveredData.x > CHART_W * 0.7 ? 'translateX(-100%)' : 'translateX(0)',
          }}
        >
          <div className="text-micro text-muted-foreground mb-0.5">{hoveredData.date}</div>
          {hoveredData.tiers.map(t => {
            const colorIdx = tiers.indexOf(t.name)
            return (
              <div key={t.name} className="text-micro flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: tierColors[colorIdx], opacity: 0.7 }} />
                <span className="text-muted-foreground">{t.name}</span>
                <span className="font-medium ml-auto">{t.count}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
