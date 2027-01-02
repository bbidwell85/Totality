// D3 Sankey chart drawing — imperative SVG rendering via d3

import { useEffect, useRef, useState } from 'react'
import { max, rollups, select } from 'd3'
import 'd3-transition' // Side-effect import — extends selection.prototype with .transition()
import { sankey as d3Sankey } from 'd3-sankey'
import {
  LINK_DIM, LINK_HOT, LINK_REST_EXPANDED, LINK_REST_COMPACT, LINK_DONE,
} from './pipelineConstants'
import type { GraphNode, GraphLink, PipelineResult, PipelineName, Selection } from './pipelineData'
import { fmt, plural, pct } from './pipelineData'

// ============================================================================
// TYPES
// ============================================================================

interface LaidNode extends GraphNode {
  x0: number; x1: number; y0: number; y1: number; value: number
  sourceLinks: LaidLink[]; targetLinks: LaidLink[]
}

interface LaidLink {
  id: string; value: number; width: number; gid: string
  y0: number; y1: number
  source: LaidNode; target: LaidNode
}

interface DrawOptions {
  host: HTMLDivElement
  wrap: HTMLDivElement
  tip: HTMLDivElement | null
  width: number
  containerHeight: number
  compact: boolean
  pipeline: PipelineResult
  gradientPrefix: string
  animate: boolean
  getSelectedKey: () => string | null
  onSelect: (kind: 'node' | 'link', id: string, anchorY?: number, anchorX?: number) => void
}

// ============================================================================
// HELPERS
// ============================================================================

export function markSelection(host: HTMLElement, selectedKey: string | null, compact = false) {
  const LINK_REST = compact ? LINK_REST_COMPACT : LINK_REST_EXPANDED
  host.querySelectorAll<SVGElement>('[data-key]').forEach(el => {
    const on = el.dataset.key === selectedKey
    el.dataset.selected = on ? 'true' : 'false'
    if (el.dataset.kind === 'link') {
      el.setAttribute('opacity', on ? String(LINK_HOT) : (el.dataset.rest ?? String(LINK_REST)))
    } else {
      const rect = el.querySelector('rect')
      rect?.setAttribute('stroke', on ? 'hsl(var(--foreground))' : 'none')
      rect?.setAttribute('stroke-width', on ? '2' : '0')
    }
  })
}

// ============================================================================
// DRAW
// ============================================================================

function drawSankey({
  host, wrap, tip, width: containerW, containerHeight, compact, pipeline: p,
  gradientPrefix, animate, getSelectedKey, onSelect,
}: DrawOptions) {
  select(host).selectAll('*').remove()
  const { nodes, links, total } = p.graph
  if (!links.length) return

  const width = Math.max(compact ? 200 : 400, containerW)
  const isNarrow = width < 600

  // Dynamic margins: cap at 20% of width per side for more chart space
  const maxSide = Math.floor(width * 0.2)
  const margin = compact
    ? { top: 4, right: 4, bottom: 4, left: 4 }
    : { top: 30, right: Math.min(maxSide, isNarrow ? 100 : 150), bottom: 12, left: Math.min(maxSide, isNarrow ? 90 : 140) }
  const innerWidth = width - margin.left - margin.right
  const nCols = (max(nodes, d => d.col) ?? 0) + 1
  const tallest = max(rollups(nodes, v => v.length, d => d.col), d => d[1]) ?? 1
  const innerHeight = compact
    ? Math.max(60, Math.min(100, tallest * 25))
    : containerHeight > 0
      ? Math.max(180, Math.round((containerHeight - margin.top - margin.bottom) * 0.85))
      : Math.max(180, Math.min(460, tallest * (isNarrow ? 70 : 80)))
  const height = innerHeight + margin.top + margin.bottom
  const nodeW = compact ? 8 : (isNarrow ? 12 : 18)
  const minNodeH = compact ? 2 : 4

  const layout = d3Sankey<GraphNode, GraphLink>()
    .nodeId(d => d.id)
    .nodeWidth(nodeW)
    .nodePadding(compact ? 4 : (isNarrow ? 36 : 34))
    .nodeAlign(d => d.col)
    .nodeSort(null)
    .linkSort(null)
    .extent([[0, 0], [innerWidth, innerHeight]])
  const graph = layout({
    nodes: nodes.map(d => ({ ...d })),
    links: links.map(d => ({ ...d })),
  }) as unknown as { nodes: LaidNode[]; links: LaidLink[] }

  const svg = select(host).append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`).attr('width', '100%')
    .style('display', 'block')
  if (!compact) svg.attr('role', 'group').attr('aria-label', `${p.title} flow diagram — ${fmt(total)} items tracked, ${p.completionPct}% addressed`)
  const defs = svg.append('defs')
  const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`)

  // Link gradients
  graph.links.forEach((link, i) => {
    link.gid = `${gradientPrefix}-${i}`
    const grad = defs.append('linearGradient').attr('id', link.gid)
      .attr('gradientUnits', 'userSpaceOnUse').attr('x1', link.source.x1 + (compact ? 1 : 3)).attr('x2', link.target.x0 - (compact ? 1 : 3))
    grad.append('stop').attr('offset', '0%').attr('stop-color', link.source.color)
    grad.append('stop').attr('offset', '100%').attr('stop-color', link.target.color)
  })

  const LINK_REST = compact ? LINK_REST_COMPACT : LINK_REST_EXPANDED
  const rx = compact ? 1 : 3

  // Custom link path that insets endpoints by the node border-radius
  // so links visually connect to the rounded corners instead of the rect edge
  const linkPath = (d: LaidLink) => {
    const y0 = d.y0 ?? (d.source.y0 + d.source.y1) / 2
    const y1 = d.y1 ?? (d.target.y0 + d.target.y1) / 2
    const x0 = d.source.x1 + rx  // start after source rounded corner
    const x1 = d.target.x0 - rx  // end before target rounded corner
    const mx = (x0 + x1) / 2
    return `M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1}`
  }

  // Determine if a link goes to the "done" column for higher opacity
  const isDoneLink = (d: LaidLink) => d.target.col === 2

  const linkSel = g.append('g').attr('fill', 'none')
    .selectAll<SVGPathElement, LaidLink>('path').data(graph.links).join('path')
    .attr('d', linkPath)
    .attr('stroke', d => `url(#${d.gid})`)
    .attr('stroke-width', d => Math.max(compact ? 1 : 1.5, d.width))
    .attr('opacity', d => isDoneLink(d) && !compact ? LINK_DONE : LINK_REST)

  // Animate links drawing in (stroke-dashoffset reveal) — only on data changes, not resizes
  if (!compact && animate) {
    linkSel.each(function () {
      const pathLen = (this as SVGPathElement).getTotalLength()
      select(this)
        .attr('stroke-dasharray', pathLen)
        .attr('stroke-dashoffset', pathLen)
        .transition()
        .duration(600)
        .delay((_d, i) => i * 30)
        .ease(t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2) // ease-in-out cubic
        .attr('stroke-dashoffset', 0)
        .on('end', function () { select(this).attr('stroke-dasharray', null) })
    })
  }

  const drawnH = (d: LaidNode) => Math.max(minNodeH, d.y1 - d.y0)
  const drawnY = (d: LaidNode) => (d.y0 + d.y1) / 2 - drawnH(d) / 2

  const nodeSel = g.append('g')
    .selectAll<SVGGElement, LaidNode>('g').data(graph.nodes).join('g')
  nodeSel.append('rect')
    .attr('x', d => d.x0).attr('y', drawnY)
    .attr('width', nodeW).attr('height', drawnH)
    .attr('rx', rx).attr('fill', d => d.color)

  if (compact) return

  // ---- Everything below is the expanded, interactive view ----

  // Column headings
  const labelFontSize = isNarrow ? '10px' : '12px'
  // Read the resolved --card color; handle both "H S% L%" and "hsl(...)" formats
  const cardVar = getComputedStyle(document.documentElement).getPropertyValue('--card').trim()
  const halo = cardVar.startsWith('hsl') ? cardVar : `hsl(${cardVar})`
  for (let col = 0; col < nCols; col++) {
    const x = col * (innerWidth - nodeW) / Math.max(1, nCols - 1)
    const lastCol = col === nCols - 1 && col > 0
    g.append('text').attr('x', col === 0 ? x + nodeW : x).attr('y', -12)
      .attr('text-anchor', col === 0 ? 'end' : 'start')
      .attr('fill', 'hsl(var(--muted-foreground))').attr('font-size', isNarrow ? '9px' : '11px').attr('font-weight', '500')
      .text(isNarrow && lastCol ? (p.columns[col] || '').replace(/\s*\(.*\)$/, '') : (p.columns[col] || ''))
  }

  // Tooltip
  const isPassThrough = (d: LaidNode) => d.col > 0 && d.outflow > 0
  const linkTip = (d: LaidLink): [string, string] => [
    `${d.source.name} → ${d.target.name}`,
    `${plural(d.value, p.unit)}\n${pct(d.value, d.source.value)} of ${d.source.name} · ${pct(d.value, total)} of total\nClick to list them`,
  ]
  const nodeTip = (d: LaidNode): [string, string] => {
    const head = isPassThrough(d)
      ? `${d.name} — ${fmt(d.active)} active`
      : `${d.name} — ${plural(d.value, p.unit)}`
    const lines = d.sourceLinks.length
      ? d.sourceLinks.map(l => `→ ${l.target.name}: ${fmt(l.value)} (${pct(l.value, d.value)})`)
      : d.targetLinks.map(l => `← ${l.source.name}: ${fmt(l.value)} (${pct(l.value, d.value)})`)
    const passed = isPassThrough(d) ? `${fmt(d.outflow)} already ${p.doneWord}` : ''
    return [head, [d.hint, passed, ...lines, 'Click to list them'].filter(Boolean).join('\n')]
  }
  const showTip = (ev: Event, [title, body]: [string, string]) => {
    if (!tip) return
    const [t, b] = Array.from(tip.children) as HTMLElement[]
    t.textContent = title
    b.textContent = body
    tip.style.opacity = '1'
    moveTip(ev)
  }
  const moveTip = (ev: Event) => {
    if (!tip) return
    const box = wrap.getBoundingClientRect()
    let x: number, y: number
    if (ev instanceof MouseEvent && ev.type !== 'focus') {
      x = ev.clientX - box.left + 14; y = ev.clientY - box.top + 14
    } else {
      const r = (ev.currentTarget as Element).getBoundingClientRect()
      x = r.left - box.left + r.width / 2; y = r.bottom - box.top + 8
    }
    const w = tip.offsetWidth, h = tip.offsetHeight
    if (x + w > box.width) x = Math.max(0, x - w - 28)
    if (y + h > box.height + 40) y = Math.max(0, y - h - 28)
    tip.style.left = `${x}px`
    tip.style.top = `${y}px`
  }
  const hideTip = () => { if (tip) tip.style.opacity = '0' }
  const restOpacity = (d: LaidLink) => {
    if (getSelectedKey() === `link|${d.id}`) return LINK_HOT
    return isDoneLink(d) ? LINK_DONE : LINK_REST
  }
  const activate = (ev: KeyboardEvent, run: () => void) => {
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); run() }
  }

  const getAnchor = (ev: Event) => {
    const r = (ev.currentTarget as Element).getBoundingClientRect()
    const wr = wrap.getBoundingClientRect()
    return {
      y: r.top + r.height / 2 - wr.top,
      x: r.left + r.width / 2 - wr.left,
    }
  }

  linkSel
    .attr('data-key', d => `link|${d.id}`).attr('data-kind', 'link')
    .attr('data-rest', d => isDoneLink(d) ? LINK_DONE : LINK_REST)
    .attr('tabindex', 0).attr('role', 'button').style('cursor', 'pointer')
    .attr('aria-label', d => `${d.source.name} to ${d.target.name}: ${plural(d.value, p.unit)}. Show list.`)
    .on('mouseover focus', function (ev: Event, d) { select(this).attr('opacity', LINK_HOT); showTip(ev, linkTip(d)) })
    .on('mousemove', moveTip)
    .on('mouseout blur', function (_ev: Event, d) { select(this).attr('opacity', restOpacity(d)); hideTip() })
    .on('click', (ev: Event, d) => { hideTip(); const a = getAnchor(ev); onSelect('link', d.id, a.y, a.x) })
    .on('keydown', (ev: KeyboardEvent, d) => activate(ev, () => { const a = getAnchor(ev); onSelect('link', d.id, a.y, a.x) }))

  nodeSel
    .attr('data-key', d => `node|${d.id}`).attr('data-kind', 'node')
    .attr('tabindex', 0).attr('role', 'button').style('cursor', 'pointer')
    .attr('aria-label', d => isPassThrough(d)
      ? `${d.name}: ${fmt(d.active)} active, ${fmt(d.outflow)} ${p.doneWord}. Show list.`
      : `${d.name}: ${plural(d.value, p.unit)}. Show list.`)
    .on('mouseover focus', (ev: Event, d) => {
      linkSel.attr('opacity', l => (l.source === d || l.target === d) ? LINK_HOT : LINK_DIM)
      // Subtle brightness on hovered node
      nodeSel.filter(n => n === d).select('rect').attr('filter', 'brightness(1.2)')
      showTip(ev, nodeTip(d))
    })
    .on('mousemove', moveTip)
    .on('mouseout blur', () => {
      linkSel.attr('opacity', restOpacity)
      nodeSel.selectAll('rect').attr('filter', null)
      hideTip()
    })
    .on('click', (ev: Event, d) => { hideTip(); const a = getAnchor(ev); onSelect('node', d.id, a.y, a.x) })
    .on('keydown', (ev: KeyboardEvent, d) => activate(ev, () => { const a = getAnchor(ev); onSelect('node', d.id, a.y, a.x) }))

  // Invisible hit area for thin nodes
  nodeSel.append('rect')
    .attr('x', d => d.x0 - 4).attr('y', d => Math.min(drawnY(d), (d.y0 + d.y1) / 2 - 10))
    .attr('width', nodeW + 8).attr('height', d => Math.max(drawnH(d), 20)).attr('fill', 'transparent')

  // Visual divider between video and music tier groups in column 0
  const col0Nodes = graph.nodes.filter(d => d.col === 0).sort((a, b) => a.y0 - b.y0)
  let lastVideoIdx = -1
  for (let i = col0Nodes.length - 1; i >= 0; i--) { if (col0Nodes[i].order < 4) { lastVideoIdx = i; break } }
  if (lastVideoIdx >= 0 && lastVideoIdx < col0Nodes.length - 1) {
    const lastVideo = col0Nodes[lastVideoIdx]
    const firstMusic = col0Nodes[lastVideoIdx + 1]
    const divY = (drawnY(lastVideo) + drawnH(lastVideo) + drawnY(firstMusic)) / 2
    g.append('line')
      .attr('x1', lastVideo.x0 - 40).attr('x2', lastVideo.x0 + nodeW + 4)
      .attr('y1', divY).attr('y2', divY)
      .attr('stroke', 'hsl(var(--muted-foreground))').attr('stroke-opacity', 0.2)
      .attr('stroke-dasharray', '3,3')
  }

  // Labels: simplified — name on first line, count on second
  const labelOff = isNarrow ? 6 : 10
  const above = (d: LaidNode) => d.col > 0 && d.sourceLinks.length > 0
  const labelX = (d: LaidNode) => d.col === 0 ? d.x0 - labelOff : above(d) ? d.x0 : d.x1 + labelOff
  const countText = (d: LaidNode) => isPassThrough(d)
    ? `${fmt(d.active)} active / ${fmt(d.outflow)} ${p.doneWord}`
    : fmt(d.value)

  const label = nodeSel.append('text')
    .attr('x', labelX)
    .attr('y', d => above(d) ? drawnY(d) - 7 : (d.y0 + d.y1) / 2)
    .attr('dy', d => above(d) ? '-1.15em' : '-0.2em')
    .attr('text-anchor', d => d.col === 0 ? 'end' : 'start')
    .attr('font-size', labelFontSize)
    .style('paint-order', 'stroke').attr('stroke', halo).attr('stroke-width', 4).attr('stroke-linejoin', 'round')

  // Name line
  label.append('tspan').attr('fill', 'hsl(var(--foreground))').attr('font-weight', '500')
    .text(d => {
      // Truncate long names on narrow screens
      const name = d.name
      if (isNarrow && name.length > 16) return name.slice(0, 14) + '…'
      return name
    })

  // Count line (always below name)
  label.append('tspan')
    .attr('fill', 'hsl(var(--muted-foreground))')
    .attr('x', labelX)
    .attr('dy', '1.15em')
    .text(countText)

  // Focus ring styling via CSS class
  const style = svg.append('style')
  style.text(`
    [data-kind="node"]:focus { outline: none; }
    [data-kind="link"]:focus { outline: none; }
    [data-kind="node"]:focus-visible rect:first-of-type {
      outline: 2px dashed hsl(var(--muted-foreground));
      outline-offset: 2px;
    }
    [data-kind="link"]:focus-visible {
      outline: 2px dashed hsl(var(--muted-foreground));
      outline-offset: 2px;
    }
  `)
}

// ============================================================================
// COMPONENT
// ============================================================================

interface SankeyChartProps {
  name: PipelineName
  pipeline: PipelineResult
  compact: boolean
  idPrefix: string
  selectedKey: string | null
  onSelect: (selection: Selection) => void
}

export function SankeyChart({ name, pipeline, compact, idPrefix, selectedKey, onSelect }: SankeyChartProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const selectedKeyRef = useRef(selectedKey)
  const onSelectRef = useRef(onSelect)
  const prevPipelineRef = useRef<PipelineResult | null>(null)
  useEffect(() => { selectedKeyRef.current = selectedKey; onSelectRef.current = onSelect })

  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const observer = new ResizeObserver(entries => {
      const { width: w, height: h } = entries[0].contentRect
      setSize(prev => {
        const rw = Math.round(w), rh = Math.round(h)
        return (prev.w === rw && prev.h === rh) ? prev : { w: rw, h: rh }
      })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const host = hostRef.current, wrap = wrapRef.current
    if (!host || !wrap || size.w <= 0) return
    // Only animate on data changes, not resize-only redraws
    const animate = prevPipelineRef.current !== pipeline
    prevPipelineRef.current = pipeline
    drawSankey({
      host, wrap, tip: tipRef.current, width: size.w, containerHeight: size.h, compact, pipeline,
      gradientPrefix: `${idPrefix}-${name}`, animate,
      getSelectedKey: () => selectedKeyRef.current,
      onSelect: (kind, id, anchorY, anchorX) =>
        onSelectRef.current({ pipeline: name, kind, id, anchorY, anchorX }),
    })
    markSelection(host, selectedKeyRef.current, compact)
  }, [pipeline, compact, size, idPrefix, name])

  useEffect(() => {
    if (hostRef.current) markSelection(hostRef.current, selectedKey, compact)
  }, [selectedKey, compact])

  return (
    <div ref={wrapRef} className={`relative ${compact ? '' : 'flex-1 min-h-0 flex items-center justify-center'}`}>
      <div ref={hostRef} className={compact ? '' : 'w-full'} aria-hidden={compact || undefined} />
      {!compact && (
        <div ref={tipRef} role="presentation"
          className="pointer-events-none absolute z-10 max-w-[280px] rounded-lg border border-border bg-background px-2.5 py-1.5 shadow-lg"
          style={{ opacity: 0, left: 0, top: 0, transition: 'opacity 120ms' }}>
          <div className="text-caption font-medium text-foreground" />
          <div className="text-micro text-muted-foreground whitespace-pre-line" />
        </div>
      )}
    </div>
  )
}
