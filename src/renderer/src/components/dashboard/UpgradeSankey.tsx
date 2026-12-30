/**
 * UpgradeSankey — Library pipeline visualization
 *
 * Two independent Sankey diagrams:
 *   Quality upgrades: Started as (tier) → Status → Upgraded (tier)
 *   Missing content:  Where the gap is → Status → Acquired
 *
 * Finished work flows through the wishlist node, so that node carries two numbers:
 * what is still on the wishlist ("active") and what has already left it.
 *
 * Compact preview in dashboard card (numbers + bar + mini chart);
 * expandable to the full interactive view.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { max, rollups, select } from 'd3'
import { sankey as d3Sankey, sankeyLinkHorizontal } from 'd3-sankey'

// ============================================================================
// CONSTANTS
// ============================================================================
const UPGRADE_WINDOW_DAYS = 365
const DETAIL_LIMIT = 100
const TIER_ORDER = ['SD', '720p', '1080p', '4K']
const TIER_COLORS: Record<string, string> = {
  SD: 'hsl(8 70% 62%)', '720p': 'hsl(38 80% 60%)',
  '1080p': 'hsl(190 60% 55%)', '4K': 'hsl(265 60% 72%)',
}
const C = {
  unknownTier: 'hsl(220 8% 50%)',
  idle: 'hsl(220 10% 58%)',
  wishlist: 'hsl(213 85% 62%)',
  done: 'hsl(145 60% 50%)',
  collection: 'hsl(280 45% 65%)',
  series: 'hsl(325 50% 65%)',
  other: 'hsl(220 10% 72%)',
}

// ============================================================================
// HELPERS
// ============================================================================
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyItem = Record<string, any>
const arr = (v: unknown): AnyItem[] => Array.isArray(v) ? v : []
const key = (v: unknown): string | null => (v === null || v === undefined || v === '') ? null : String(v)
const lower = (v: unknown): string => String(v ?? '').trim().toLowerCase()
const fmt = (n: number) => Number(n).toLocaleString()
const plural = (n: number, one: string, many?: string) => `${fmt(n)} ${n === 1 ? one : (many || one + 's')}`
function pct(part: number, whole: number) {
  if (!(whole > 0) || !(part > 0)) return '0%'
  const p = part / whole * 100
  if (p < 1) return '<1%'
  if (p > 99 && p < 100) return '>99%'
  return Math.round(p) + '%'
}
function uniqueBy<T>(list: T[], keyFn: (item: T) => string | null): T[] {
  const seen = new Set<string>(), out: T[] = []
  for (const item of list) {
    const k = keyFn(item)
    if (k !== null) { if (seen.has(k)) continue; seen.add(k) }
    out.push(item)
  }
  return out
}
/** A list that may arrive as an array or as a JSON string. Never throws. */
function parseList(v: unknown): AnyItem[] {
  if (Array.isArray(v)) return v
  if (typeof v !== 'string' || !v) return []
  try { const parsed: unknown = JSON.parse(v); return Array.isArray(parsed) ? parsed : [] }
  catch { return [] }
}
/** TMDB poster: accepts either a bare path ("/abc.jpg") or an already-complete URL. */
function tmdbPoster(path: unknown): string | null {
  if (!path || typeof path !== 'string') return null
  return /^https?:\/\//i.test(path) ? path : `https://image.tmdb.org/t/p/w92${path}`
}
function safePosterUrl(url: unknown): string | null {
  if (!url || typeof url !== 'string') return null
  try { const parsed = new URL(url); return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? url : null }
  catch { return null }
}
/** First reasonably opaque background behind an element — used as the outline behind chart labels. */
function resolveBackground(el: Element | null): string {
  for (let n = el; n; n = n.parentElement) {
    const bg = getComputedStyle(n).backgroundColor
    if (!bg || bg === 'transparent') continue
    const alpha = /^rgba\(/.test(bg) || bg.includes('/') ? parseFloat((/[,/]\s*([\d.]+)%?\s*\)$/.exec(bg) || [])[1] ?? '1') : 1
    if (alpha >= 0.5) return bg
  }
  return 'transparent'
}

// ============================================================================
// GRAPH BUILDER
// ============================================================================
interface GraphNode {
  id: string; col: number; name: string; color: string; order: number; hint?: string
  /** Everything that reaches this node (first column: everything that leaves it). */
  count: number
  /** For a middle node: how much has already moved on to the next column. */
  outflow: number
  /** count − outflow: what is sitting in this node right now. */
  active: number
  /** The items sitting in this node right now. */
  items: AnyItem[]
}
interface GraphLink { id: string; source: string; target: string; value: number; items: AnyItem[] }
interface Graph { nodes: GraphNode[]; links: GraphLink[]; total: number; node: (id: string) => GraphNode | undefined }

function makeGraph() {
  const nodes = new Map<string, GraphNode>()
  const links = new Map<string, GraphLink>()
  return {
    node(col: number, name: string, color: string, order: number, hint?: string) {
      const id = col + ':' + name
      if (!nodes.has(id)) nodes.set(id, { id, col, name, color, order, hint, count: 0, outflow: 0, active: 0, items: [] })
      return id
    },
    link(source: string, target: string, item: AnyItem | null, weight = 1) {
      if (!(weight > 0)) return
      const k = source + '>' + target
      let l = links.get(k)
      if (!l) { l = { id: k, source, target, value: 0, items: [] }; links.set(k, l) }
      l.value += weight
      if (item) l.items.push(item)
    },
    finish(): Graph {
      const nodeList = [...nodes.values()].sort((a, b) => a.col - b.col || a.order - b.order)
      const pos = new Map(nodeList.map((n, i) => [n.id, i]))
      const at = (id: string) => pos.get(id) ?? 0
      const linkList = [...links.values()].sort((a, b) => at(a.source) - at(b.source) || at(a.target) - at(b.target))
      for (const n of nodeList) {
        const out = linkList.filter(l => l.source === n.id)
        const inc = linkList.filter(l => l.target === n.id)
        if (n.col === 0) {
          n.count = out.reduce((s, l) => s + l.value, 0)
          n.outflow = 0
          n.items = out.flatMap(l => l.items)
        } else {
          n.count = inc.reduce((s, l) => s + l.value, 0)
          n.outflow = out.reduce((s, l) => s + l.value, 0)
          const moved = new Set(out.flatMap(l => l.items))
          n.items = inc.flatMap(l => l.items).filter(i => !moved.has(i))
        }
        n.active = Math.max(0, n.count - n.outflow)
      }
      const total = nodeList.filter(n => n.col === 0).reduce((s, n) => s + n.count, 0)
      return { nodes: nodeList, links: linkList, total, node: (id: string) => nodes.get(id) }
    },
  }
}

// ============================================================================
// DATA BUILDERS
// ============================================================================
type PipelineName = 'upgrade' | 'missing'
interface Metric { label: string; short: string; value: number; color: string }
interface PipelineResult {
  title: string
  graph: Graph
  notes: string[]
  columns: string[]
  unit: string
  /** Word for what has left the wishlist: "upgraded" / "acquired". */
  doneWord: string
  metrics: Metric[]
}

function buildUpgrade(raw: AnyItem, scopedToSource: boolean): PipelineResult {
  const g = makeGraph()
  const notes: string[] = []
  const backlog = uniqueBy(arr(raw.upgrades), i => key(i.id))
  const upgraded = uniqueBy(arr(raw.upgraded), i => key(i.id))
  const wishlistRaw = arr(raw.upgradeWishlist).length ? arr(raw.upgradeWishlist) : arr(raw.wishlist)
  const wishlist = uniqueBy(wishlistRaw, w => key(w.media_item_id) ?? (key(w.id) && 'entry:' + key(w.id)))

  const unknownTiers = new Set<string>()
  const tierNode = (col: number, tier: unknown, prefix = '') => {
    const t = key(tier) || 'Unknown tier'
    let order = TIER_ORDER.indexOf(t)
    if (order < 0) { unknownTiers.add(t); order = TIER_ORDER.length + [...unknownTiers].indexOf(t) }
    return g.node(col, prefix + t, TIER_COLORS[t] || C.unknownTier, order)
  }
  const sIdle = () => g.node(1, 'Not on wishlist', C.idle, 0, 'Flagged for an upgrade, no action taken yet')
  const sWish = () => g.node(1, 'On upgrade wishlist', C.wishlist, 1, 'Titles still on the upgrade wishlist, plus those that have been upgraded')

  const backlogById = new Map(backlog.map(i => [key(i.id), i]))
  const upgradedIds = new Set(upgraded.map(u => key(u.id)))
  const wishedIds = new Set<string>()
  let offBacklog = 0, otherSource = 0, stillFlagged = 0

  // Active wishlist items: tier → wishlist
  for (const w of wishlist) {
    const id = key(w.media_item_id)
    const match = id !== null ? backlogById.get(id) : undefined
    if (match && id !== null) { wishedIds.add(id); g.link(tierNode(0, match.quality_tier), sWish(), match) }
    else if (id !== null && upgradedIds.has(id)) { /* stale — already upgraded */ }
    else if (scopedToSource) { otherSource++ /* the wishlist is global; this title isn't in the selected source's backlog */ }
    else { offBacklog++; g.link(tierNode(0, w.current_quality_tier), sWish(), { ...w, quality_tier: w.current_quality_tier }) }
  }
  // Backlog items not on wishlist: tier → not on wishlist
  for (const item of backlog) {
    const id = key(item.id)
    if (id === null || !wishedIds.has(id)) g.link(tierNode(0, item.quality_tier), sIdle(), item)
  }
  // Upgraded items: tier → wishlist → "Now X" tier
  for (const u of upgraded) {
    if (backlogById.has(key(u.id))) stillFlagged++
    g.link(tierNode(0, u.previous_quality_tier), sWish(), u)
    g.link(sWish(), tierNode(2, u.quality_tier, 'Now '), u)
  }

  if (offBacklog) notes.push(`${plural(offBacklog, 'wishlisted title')} ${offBacklog === 1 ? "isn't" : "aren't"} in the upgrade list; placed by the tier recorded on the wishlist.`)
  if (otherSource) notes.push(`${plural(otherSource, 'wishlist entry', 'wishlist entries')} for titles outside this source left out.`)
  if (stillFlagged) notes.push(`${plural(stillFlagged, 'upgraded title')} ${stillFlagged === 1 ? 'is' : 'are'} still flagged at the new tier, so ${stillFlagged === 1 ? 'it appears' : 'they appear'} once as upgraded and once as needing work.`)
  if (unknownTiers.size) notes.push(`Unrecognised quality tier${unknownTiers.size > 1 ? 's' : ''}: ${[...unknownTiers].join(', ')}.`)

  const graph = g.finish()
  const wish = graph.node('1:On upgrade wishlist')
  return {
    title: 'Quality upgrades', graph, notes, unit: 'title', doneWord: 'upgraded',
    columns: ['Started as', 'Status', UPGRADE_WINDOW_DAYS === 365 ? 'Upgraded (past year)' : `Upgraded (past ${UPGRADE_WINDOW_DAYS} days)`],
    metrics: [
      { label: 'Need upgrade, not on wishlist', short: 'No action', value: graph.node('1:Not on wishlist')?.count ?? 0, color: C.idle },
      { label: 'On upgrade wishlist', short: 'Wishlist', value: wish?.active ?? 0, color: C.wishlist },
      { label: 'Upgraded', short: 'Upgraded', value: wish?.outflow ?? 0, color: C.done },
    ],
  }
}

function buildMissing(raw: AnyItem): PipelineResult {
  const g = makeGraph()
  const notes: string[] = []
  const colItems = uniqueBy(arr(raw.missingCollectionItems), i => key(i.id))
  const serItems = uniqueBy(arr(raw.missingSeriesItems), i => key(i.id))
  const active = uniqueBy(arr(raw.missingWishlistActive), w => key(w.id))
  const completed = uniqueBy(arr(raw.missingWishlistCompleted), w => key(w.id))
  const itemLevel = colItems.length > 0 || serItems.length > 0

  const nCol = () => g.node(0, 'Collection gaps', C.collection, 0, 'Movies missing from collections you own part of')
  const nSer = () => g.node(0, 'Series gaps', C.series, 1, 'Episodes missing from series you own part of')
  const nOther = () => g.node(0, 'Other wishlist items', C.other, 2, "Wishlist entries that don't match a current collection or series gap")
  const sIdle = () => g.node(1, 'Not on wishlist', C.idle, 0, 'Missing, no action taken yet')
  const sWish = () => g.node(1, 'On purchase wishlist', C.wishlist, 1, 'Items still on the purchase wishlist, plus those that have been acquired')
  const sDone = () => g.node(2, 'Acquired', C.done, 0, 'Completed purchase wishlist entries')

  // Movies match on TMDB id (or title + year); episodes on series + season + episode. Never on title alone.
  const seriesName = (s: unknown) => lower(s).replace(/\s*\(\d{4}\)$/, '')
  const colByTmdb = new Map<string, AnyItem>()
  const colByTitleYear = new Map<string, AnyItem>()
  const serByParent = new Map<string, AnyItem[]>()
  for (const i of colItems) {
    const tmdb = key(i.tmdb_id)
    if (tmdb) colByTmdb.set(tmdb, i)
    if (i.title && i.year) colByTitleYear.set(lower(i.title) + '|' + i.year, i)
  }
  for (const i of serItems) {
    const p = seriesName(i.parent)
    const list = serByParent.get(p)
    if (list) list.push(i); else serByParent.set(p, [i])
  }
  const TV = new Set(['episode', 'season', 'series', 'show', 'tv'])
  function matchEntry(w: AnyItem): AnyItem[] {
    if (TV.has(lower(w.media_type))) {
      let list = serByParent.get(seriesName(w.series_title || w.title)) || []
      if (w.season_number != null) list = list.filter(i => Number(i.season_number) === Number(w.season_number))
      if (w.episode_number != null) list = list.filter(i => Number(i.episode_number) === Number(w.episode_number))
      return list
    }
    const tmdb = key(w.tmdb_id)
    const hit = (tmdb && colByTmdb.get(tmdb)) || (w.title && w.year && colByTitleYear.get(lower(w.title) + '|' + w.year))
    return hit ? [hit] : []
  }

  // Which gap items are wishlisted or acquired. Acquired wins if an item somehow has both.
  //   active:   gap → wishlist
  //   acquired: gap → wishlist → acquired
  const gapStatus = new Map<string, 'done' | 'wish'>()
  let unitsFromEntries = 0
  const passes: Array<[AnyItem[], 'done' | 'wish']> = [[completed, 'done'], [active, 'wish']]
  for (const [entries, status] of passes) {
    for (const w of entries) {
      const hits = matchEntry(w).filter(i => !gapStatus.has(String(i.id)))
      if (hits.length) {
        hits.forEach(i => gapStatus.set(String(i.id), status))
        unitsFromEntries += hits.length
      } else {
        g.link(nOther(), sWish(), w)
        if (status === 'done') g.link(sWish(), sDone(), w)
        unitsFromEntries++
      }
    }
  }

  if (itemLevel) {
    for (const [items, source] of [[colItems, nCol], [serItems, nSer]] as const) {
      for (const i of items) {
        const status = gapStatus.get(String(i.id))
        g.link(source(), status ? sWish() : sIdle(), i)
        if (status === 'done') g.link(sWish(), sDone(), i)
      }
    }
  } else {
    if (raw.collectionGaps > 0) g.link(nCol(), sIdle(), null, Number(raw.collectionGaps))
    if (raw.seriesGaps > 0) g.link(nSer(), sIdle(), null, Number(raw.seriesGaps))
  }
  const entryCount = active.length + completed.length
  if (unitsFromEntries !== entryCount) {
    notes.push(`${plural(entryCount, 'wishlist entry', 'wishlist entries')} cover${entryCount === 1 ? 's' : ''} ${plural(unitsFromEntries, 'missing item')} (a season or series entry counts every missing episode).`)
  }

  const graph = g.finish()
  const wish = graph.node('1:On purchase wishlist')
  return {
    title: 'Missing content', graph, notes, unit: 'item', doneWord: 'acquired',
    columns: ['Where the gap is', 'Status', 'Acquired'],
    metrics: [
      { label: 'Missing, not on wishlist', short: 'No action', value: graph.node('1:Not on wishlist')?.count ?? 0, color: C.idle },
      { label: 'On purchase wishlist', short: 'Wishlist', value: wish?.active ?? 0, color: C.wishlist },
      { label: 'Acquired', short: 'Acquired', value: wish?.outflow ?? 0, color: C.done },
    ],
  }
}

// ============================================================================
// DETAIL ROWS — one shape for library items, wishlist entries and gap records
// ============================================================================
interface DetailRow { title: string; sub: string; poster: string | null; sortKey: string; search: string }

function describe(item: AnyItem): DetailRow {
  const title: string = item.title || item.name || 'Untitled'
  const series: string | null = item.series_title || (item.source === 'series' ? item.parent : null)
  const pad = (n: unknown) => String(n).padStart(2, '0')
  const ep = item.season_number != null && item.episode_number != null ? `S${pad(item.season_number)}E${pad(item.episode_number)}`
    : item.season_number != null ? `Season ${item.season_number}` : ''
  const collection: string | null = item.collection_name || (item.source === 'collection' ? item.parent : null)
  const tier = item.previous_quality_tier ? `${item.previous_quality_tier} → ${item.quality_tier || '?'}` : (item.quality_tier || '')
  const issue = parseList(item.issues)[0]
  const showSeries = !!series && series !== title
  const seriesBit = showSeries ? [series, ep].filter(Boolean).join(' ') : ep
  return {
    title,
    sub: [seriesBit, collection, item.year, tier, typeof issue === 'string' ? issue : ''].filter(Boolean).join(' · '),
    poster: safePosterUrl(item.poster_url),
    sortKey: showSeries ? `${series} ${ep} ${title}` : title,
    search: lower([title, series, collection, item.year].filter(Boolean).join(' ')),
  }
}

// ============================================================================
// COMPONENT
// ============================================================================
interface UpgradeSankeyProps {
  sourceId?: string
  expanded?: boolean
}
interface Selection { pipeline: PipelineName; kind: 'node' | 'link'; id: string; anchorY?: number }

export function UpgradeSankey({ sourceId, expanded = false }: UpgradeSankeyProps) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rawData, setRawData] = useState<AnyItem | null>(null)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [detailFilter, setDetailFilter] = useState('')
  const requestRef = useRef(0)
  const detailRef = useRef<HTMLDivElement>(null)
  // Unique per mounted instance, so the card and the expanded view never share gradient ids.
  const idPrefix = 'sankey-' + useId().replace(/[^a-zA-Z0-9_-]/g, '')

  // Load data. A newer request (e.g. the source changed mid-load) makes older responses a no-op.
  const loadData = useCallback(async () => {
    const request = ++requestRef.current
    setLoading(true)
    setError(null)
    try {
      const [upgradeMovies, upgradeTv, upgradeWishlist, upgraded,
        missingWishlistActive, missingWishlistCompleted,
        collIncomplete, serIncomplete] = await Promise.all([
        window.electronAPI.getMediaItems({ needsUpgrade: true, type: 'movie', sourceId }),
        window.electronAPI.getMediaItems({ needsUpgrade: true, type: 'episode', sourceId }),
        window.electronAPI.wishlistGetAll({ reason: 'upgrade', status: 'active' }),
        window.electronAPI.getRecentlyUpgraded(UPGRADE_WINDOW_DAYS, sourceId),
        window.electronAPI.wishlistGetAll({ reason: 'missing', status: 'active' }),
        window.electronAPI.wishlistGetAll({ reason: 'missing', status: 'completed' }),
        window.electronAPI.collectionsGetIncomplete(sourceId),
        window.electronAPI.seriesGetIncomplete(sourceId),
      ])
      if (request !== requestRef.current) return

      // Flatten individual missing items from collection/series data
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
        missingWishlistActive, missingWishlistCompleted,
        missingCollectionItems, missingSeriesItems,
        collectionGaps: missingCollectionItems.length,
        seriesGaps: missingSeriesItems.length,
      })
      setSelection(null)
      setDetailFilter('')
    } catch (err) {
      if (request !== requestRef.current) return
      console.error('UpgradeSankey load error:', err)
      setRawData(null)
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      if (request === requestRef.current) setLoading(false)
    }
  }, [sourceId])

  useEffect(() => { void loadData() }, [loadData])

  const model = useMemo(() => {
    if (!rawData) return null
    return { upgrade: buildUpgrade(rawData, !!sourceId), missing: buildMissing(rawData) }
  }, [rawData, sourceId])

  // The detail panel is derived from the current model, so it can never show stale data.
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
    setSelection(next)
    setDetailFilter('')
  }, [])

  useEffect(() => {
    if (detail) detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [detail])

  if (loading && !model) return <div className="flex items-center justify-center py-6 text-muted-foreground text-caption">Loading pipeline...</div>
  if (error) return (
    <div className="flex flex-col items-center justify-center gap-2 py-4 text-caption" role="alert">
      <span className="text-muted-foreground">Couldn&apos;t load pipeline data: {error}</span>
      <button onClick={() => { void loadData() }} className="text-foreground underline underline-offset-2">Try again</button>
    </div>
  )
  const pipelines = model
    ? (['upgrade', 'missing'] as const).filter(name => model[name].graph.links.length > 0)
    : []
  if (!model || pipelines.length === 0) return <div className="flex items-center justify-center py-4 text-muted-foreground text-caption">No pipeline data</div>

  const compact = !expanded
  const q = detailFilter.trim().toLowerCase()
  const filteredRows = detail ? (q ? detail.rows.filter(r => r.search.includes(q)) : detail.rows) : []

  return (
    <div className="relative w-full">
      {pipelines.map((name, index) => {
        const p = model[name]
        const last = index === pipelines.length - 1
        return (
          <section key={name} className={last ? '' : (compact ? 'mb-3' : 'mb-6')} aria-label={p.title}>
            <div className={`flex items-baseline justify-between ${compact ? 'mb-1' : 'mb-2'}`}>
              <span className={compact ? 'text-caption font-medium' : 'text-label font-medium'}>{p.title}</span>
              <span className={`${compact ? 'text-micro' : 'text-caption'} text-muted-foreground`}>
                {plural(p.graph.total, p.unit)}{compact ? '' : ' tracked'}
              </span>
            </div>
            <PipelineSummary p={p} compact={compact} />
            <SankeyChart
              name={name} pipeline={p} compact={compact} idPrefix={idPrefix}
              selectedKey={selection && selection.pipeline === name ? `${selection.kind}|${selection.id}` : null}
              onSelect={onSelect}
            />
          </section>
        )
      })}

      {/* Detail popover — right side, anchored near clicked node */}
      {detail && (
        <div
          ref={detailRef}
          className="absolute right-0 z-30 w-72 bg-card border border-border rounded-2xl shadow-xl overflow-hidden"
          style={{
            top: Math.max(0, (selection?.anchorY ?? 100) - 120),
            maxHeight: 'min(400px, calc(100% - 16px))',
          }}
        >
          <div className="flex items-center justify-between px-3 py-2 border-b border-border/30">
            <div className="min-w-0">
              <div className="text-label font-medium truncate">{detail.title}</div>
              <div className="text-micro text-muted-foreground">{detail.pipeline} · {plural(detail.count, detail.unit)}</div>
            </div>
            <button onClick={() => setSelection(null)} className="shrink-0 w-6 h-6 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors rounded">
              ×
            </button>
          </div>
          {detail.rows.length > 10 && (
            <input type="search" placeholder="Filter..." aria-label="Filter this list"
              value={detailFilter} onChange={e => setDetailFilter(e.target.value)}
              className="w-full px-3 py-1.5 bg-transparent border-b border-border/30 text-caption text-foreground placeholder:text-muted-foreground outline-none" />
          )}
          <div className="overflow-y-auto" style={{ maxHeight: 300 }}>
            {filteredRows.slice(0, DETAIL_LIMIT).map((row, i) => (
              <div key={`${row.sortKey}|${i}`} className="flex items-center gap-2 px-3 py-1.5 text-caption hover:bg-muted/30">
                {row.poster
                  ? <img src={row.poster} alt="" className="w-5 h-8 object-cover rounded shrink-0" loading="lazy" referrerPolicy="no-referrer"
                      onError={e => { e.currentTarget.style.visibility = 'hidden' }} />
                  : <div className="w-5 h-8 bg-muted rounded shrink-0" />}
                <div className="flex-1 min-w-0">
                  <div className="truncate">{row.title}</div>
                  {row.sub && <div className="text-micro text-muted-foreground truncate">{row.sub}</div>}
                </div>
              </div>
            ))}
            {filteredRows.length > DETAIL_LIMIT && (
              <div className="px-3 py-1.5 text-caption text-muted-foreground">
                Showing {DETAIL_LIMIT} of {fmt(filteredRows.length)}.
              </div>
            )}
            {filteredRows.length === 0 && (
              <div className="px-3 py-3 text-caption text-muted-foreground text-center">
                {q ? 'No matches' : detail.count > 0 ? 'Only a total is available for this group.' : 'No items'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function sortRows(items: AnyItem[]): DetailRow[] {
  return items.map(describe).sort((a, b) => a.sortKey.localeCompare(b.sortKey, undefined, { numeric: true }))
}

// ============================================================================
// SUMMARY — three numbers and a stacked bar; the readable part of the compact card
// ============================================================================
function PipelineSummary({ p, compact }: { p: PipelineResult; compact: boolean }) {
  const total = p.graph.total
  const summary = p.metrics.map(m => `${m.label}: ${fmt(m.value)}`).join(', ')
  return (
    <>
      <div className={compact ? 'flex gap-4 mb-1' : 'flex flex-wrap gap-6 mb-2'}>
        {p.metrics.map(m => (
          <div key={m.label} className="min-w-0">
            <div className={`${compact ? 'text-label' : 'text-title'} font-medium leading-tight`} style={{ color: m.color }}>{fmt(m.value)}</div>
            <div className="text-micro text-muted-foreground truncate">{compact ? m.short : `${m.label} · ${pct(m.value, total)}`}</div>
          </div>
        ))}
      </div>
      <div className={`flex h-1.5 rounded-full overflow-hidden bg-muted ${compact ? 'mb-1' : 'mb-2'}`} role="img" aria-label={summary}>
        {p.metrics.filter(m => m.value > 0).map(m => (
          <span key={m.label} title={`${m.label}: ${fmt(m.value)}`} style={{ background: m.color, flex: `${m.value} 0 0`, minWidth: 2 }} />
        ))}
      </div>
    </>
  )
}

// ============================================================================
// CHART — owns its own sizing, drawing, tooltip and selection outline
// ============================================================================
interface SankeyChartProps {
  name: PipelineName
  pipeline: PipelineResult
  compact: boolean
  idPrefix: string
  selectedKey: string | null
  onSelect: (selection: Selection) => void
}

function SankeyChart({ name, pipeline, compact, idPrefix, selectedKey, onSelect }: SankeyChartProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const hostRef = useRef<HTMLDivElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const selectedKeyRef = useRef(selectedKey)
  const onSelectRef = useRef(onSelect)
  useEffect(() => { selectedKeyRef.current = selectedKey; onSelectRef.current = onSelect })

  // Redraw only when the available width actually changes.
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const observer = new ResizeObserver(entries => {
      const w = Math.round(entries[0].contentRect.width)
      setWidth(prev => (prev === w ? prev : w))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const host = hostRef.current, wrap = wrapRef.current
    if (!host || !wrap || width <= 0) return
    drawSankey({
      host, wrap, tip: tipRef.current, width, compact, pipeline,
      gradientPrefix: `${idPrefix}-${name}`,
      getSelectedKey: () => selectedKeyRef.current,
      onSelect: (kind, id, anchorY) => onSelectRef.current({ pipeline: name, kind, id, anchorY }),
    })
    markSelection(host, selectedKeyRef.current)
  }, [pipeline, compact, width, idPrefix, name])

  // Selection changes update the outline in place, so keyboard focus is kept.
  useEffect(() => { if (hostRef.current) markSelection(hostRef.current, selectedKey) }, [selectedKey])

  return (
    <div ref={wrapRef} className="relative">
      <div ref={hostRef} className={compact ? '' : 'overflow-x-auto'} aria-hidden={compact || undefined} />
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

const LINK_DIM = 0.08
const LINK_HOT = 0.85

function markSelection(host: HTMLElement, selectedKey: string | null) {
  host.querySelectorAll<SVGElement>('[data-key]').forEach(el => {
    const on = el.dataset.key === selectedKey
    el.dataset.selected = on ? 'true' : 'false'
    if (el.dataset.kind === 'link') el.setAttribute('opacity', on ? String(LINK_HOT) : (el.dataset.rest ?? '0.42'))
    else {
      const rect = el.querySelector('rect')
      rect?.setAttribute('stroke', on ? 'hsl(var(--foreground))' : 'none')
      rect?.setAttribute('stroke-width', on ? '2' : '0')
    }
  })
}

// Layout shapes after d3-sankey has run
interface LaidNode extends GraphNode { x0: number; x1: number; y0: number; y1: number; value: number; sourceLinks: LaidLink[]; targetLinks: LaidLink[] }
interface LaidLink { id: string; value: number; width: number; gid: string; source: LaidNode; target: LaidNode }

interface DrawOptions {
  host: HTMLDivElement
  wrap: HTMLDivElement
  tip: HTMLDivElement | null
  width: number
  compact: boolean
  pipeline: PipelineResult
  gradientPrefix: string
  getSelectedKey: () => string | null
  onSelect: (kind: 'node' | 'link', id: string, anchorY?: number) => void
}

function drawSankey({ host, wrap, tip, width: containerW, compact, pipeline: p, gradientPrefix, getSelectedKey, onSelect }: DrawOptions) {
  select(host).selectAll('*').remove()
  const { nodes, links, total } = p.graph
  if (!links.length) return

  const width = Math.max(compact ? 200 : 400, containerW)
  const isNarrow = width < 600
  const margin = compact
    ? { top: 4, right: 4, bottom: 4, left: 4 }
    : { top: 30, right: isNarrow ? 122 : 200, bottom: 12, left: isNarrow ? 112 : 215 }
  const innerWidth = width - margin.left - margin.right
  const nCols = (max(nodes, d => d.col) ?? 0) + 1
  const tallest = max(rollups(nodes, v => v.length, d => d.col), d => d[1]) ?? 1
  const innerHeight = compact
    ? Math.max(60, Math.min(100, tallest * 25))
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
  if (!compact) svg.attr('role', 'group').attr('aria-label', `${p.title} flow diagram`)
  const defs = svg.append('defs')
  const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`)

  // Link gradients — ids are unique per component instance
  graph.links.forEach((link, i) => {
    link.gid = `${gradientPrefix}-${i}`
    const grad = defs.append('linearGradient').attr('id', link.gid)
      .attr('gradientUnits', 'userSpaceOnUse').attr('x1', link.source.x1).attr('x2', link.target.x0)
    grad.append('stop').attr('offset', '0%').attr('stop-color', link.source.color)
    grad.append('stop').attr('offset', '100%').attr('stop-color', link.target.color)
  })

  const LINK_REST = compact ? 0.3 : 0.42
  const linkPath = sankeyLinkHorizontal<LaidNode, LaidLink>()

  const linkSel = g.append('g').attr('fill', 'none')
    .selectAll<SVGPathElement, LaidLink>('path').data(graph.links).join('path')
    .attr('d', d => linkPath(d))
    .attr('stroke', d => `url(#${d.gid})`)
    .attr('stroke-width', d => Math.max(compact ? 1 : 1.5, d.width))
    .attr('opacity', LINK_REST)

  const drawnH = (d: LaidNode) => Math.max(minNodeH, d.y1 - d.y0)
  const drawnY = (d: LaidNode) => (d.y0 + d.y1) / 2 - drawnH(d) / 2

  const nodeSel = g.append('g')
    .selectAll<SVGGElement, LaidNode>('g').data(graph.nodes).join('g')
  nodeSel.append('rect')
    .attr('x', d => d.x0).attr('y', drawnY)
    .attr('width', nodeW).attr('height', drawnH)
    .attr('rx', compact ? 1 : 3).attr('fill', d => d.color)

  if (compact) return

  // ---- Everything below is the expanded, interactive view ----

  // Column headings
  const labelFontSize = isNarrow ? '10px' : '12px'
  const halo = resolveBackground(host)
  for (let col = 0; col < nCols; col++) {
    const x = col * (innerWidth - nodeW) / Math.max(1, nCols - 1)
    const lastCol = col === nCols - 1 && col > 0
    g.append('text').attr('x', col === 0 ? x + nodeW : x).attr('y', -12)
      .attr('text-anchor', col === 0 ? 'end' : 'start')
      .attr('fill', 'hsl(var(--muted-foreground))').attr('font-size', isNarrow ? '9px' : '11px').attr('font-weight', '500')
      .text(isNarrow && lastCol ? (p.columns[col] || '').replace(/\s*\(.*\)$/, '') : (p.columns[col] || ''))
  }

  // Tooltip (positioned inside the chart wrapper, so it works inside transformed modals)
  const isPassThrough = (d: LaidNode) => d.col > 0 && d.outflow > 0
  const linkTip = (d: LaidLink): [string, string] => [
    `${d.source.name} → ${d.target.name}`,
    `${plural(d.value, p.unit)}\n${pct(d.value, d.source.value)} of ${d.source.name} · ${pct(d.value, total)} of everything tracked\nClick to list them`,
  ]
  const nodeTip = (d: LaidNode): [string, string] => {
    const head = isPassThrough(d)
      ? `${d.name} — ${fmt(d.active)} active`
      : `${d.name} — ${plural(d.value, p.unit)}`
    const lines = d.sourceLinks.length
      ? d.sourceLinks.map(l => `→ ${l.target.name}: ${fmt(l.value)} (${pct(l.value, d.value)})`)
      : d.targetLinks.map(l => `← ${l.source.name}: ${fmt(l.value)} (${pct(l.value, d.value)})`)
    const passed = isPassThrough(d) ? `${fmt(d.outflow)} more already ${p.doneWord}` : ''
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
    if (ev instanceof MouseEvent && ev.type !== 'focus') { x = ev.clientX - box.left + 14; y = ev.clientY - box.top + 14 }
    else {
      const r = (ev.currentTarget as Element).getBoundingClientRect()   // keyboard focus
      x = r.left - box.left + r.width / 2; y = r.bottom - box.top + 8
    }
    const w = tip.offsetWidth, h = tip.offsetHeight
    if (x + w > box.width) x = Math.max(0, x - w - 28)
    if (y + h > box.height + 40) y = Math.max(0, y - h - 28)
    tip.style.left = `${x}px`
    tip.style.top = `${y}px`
  }
  const hideTip = () => { if (tip) tip.style.opacity = '0' }
  const restOpacity = (d: LaidLink) => (getSelectedKey() === `link|${d.id}` ? LINK_HOT : LINK_REST)
  const activate = (ev: KeyboardEvent, run: () => void) => {
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); run() }
  }

  linkSel
    .attr('data-key', d => `link|${d.id}`).attr('data-kind', 'link').attr('data-rest', LINK_REST)
    .attr('tabindex', 0).attr('role', 'button').style('cursor', 'pointer')
    .attr('aria-label', d => `${d.source.name} to ${d.target.name}: ${plural(d.value, p.unit)}. Show list.`)
    .on('mouseover focus', function (ev: Event, d) { select(this).attr('opacity', LINK_HOT); showTip(ev, linkTip(d)) })
    .on('mousemove', moveTip)
    .on('mouseout blur', function (_ev: Event, d) { select(this).attr('opacity', restOpacity(d)); hideTip() })
    .on('click', (ev: Event, d) => { hideTip(); const r = (ev.currentTarget as Element).getBoundingClientRect(); onSelect('link', d.id, r.top + r.height / 2 - wrap.getBoundingClientRect().top) })
    .on('keydown', (ev: KeyboardEvent, d) => activate(ev, () => { const r = (ev.currentTarget as Element).getBoundingClientRect(); onSelect('link', d.id, r.top + r.height / 2 - wrap.getBoundingClientRect().top) }))

  nodeSel
    .attr('data-key', d => `node|${d.id}`).attr('data-kind', 'node')
    .attr('tabindex', 0).attr('role', 'button').style('cursor', 'pointer')
    .attr('aria-label', d => isPassThrough(d)
      ? `${d.name}: ${fmt(d.active)} active, ${fmt(d.outflow)} ${p.doneWord}. Show list.`
      : `${d.name}: ${plural(d.value, p.unit)}, ${pct(d.value, total)}. Show list.`)
    .on('mouseover focus', (ev: Event, d) => {
      linkSel.attr('opacity', l => (l.source === d || l.target === d) ? LINK_HOT : LINK_DIM)
      showTip(ev, nodeTip(d))
    })
    .on('mousemove', moveTip)
    .on('mouseout blur', () => { linkSel.attr('opacity', restOpacity); hideTip() })
    .on('click', (ev: Event, d) => { hideTip(); const r = (ev.currentTarget as Element).getBoundingClientRect(); onSelect('node', d.id, r.top + r.height / 2 - wrap.getBoundingClientRect().top) })
    .on('keydown', (ev: KeyboardEvent, d) => activate(ev, () => { const r = (ev.currentTarget as Element).getBoundingClientRect(); onSelect('node', d.id, r.top + r.height / 2 - wrap.getBoundingClientRect().top) }))

  // Invisible hit area for thin nodes
  nodeSel.append('rect')
    .attr('x', d => d.x0 - 4).attr('y', d => Math.min(drawnY(d), (d.y0 + d.y1) / 2 - 10))
    .attr('width', nodeW + 8).attr('height', d => Math.max(drawnH(d), 20)).attr('fill', 'transparent')

  // Labels. First column reads leftward, the rest rightward. A node with links leaving it
  // gets its label above, clear of those links. On narrow charts the count drops to a second line.
  const labelOff = isNarrow ? 6 : 10
  const above = (d: LaidNode) => d.col > 0 && d.sourceLinks.length > 0
  const twoLine = (d: LaidNode) => isNarrow && !above(d)
  const labelX = (d: LaidNode) => d.col === 0 ? d.x0 - labelOff : above(d) ? d.x0 : d.x1 + labelOff
  const countText = (d: LaidNode) => isPassThrough(d)
    ? `${fmt(d.active)} active · ${fmt(d.outflow)} ${p.doneWord}`
    : isNarrow ? fmt(d.value) : `${fmt(d.value)} · ${pct(d.value, total)}`

  // Narrow charts stack name over count; an "above" label stacks upward from the node.
  const label = nodeSel.append('text')
    .attr('x', labelX)
    .attr('y', d => above(d) ? drawnY(d) - 7 : (d.y0 + d.y1) / 2)
    .attr('dy', d => above(d) ? (isNarrow ? '-1.15em' : 0) : twoLine(d) ? '-0.2em' : '0.35em')
    .attr('text-anchor', d => d.col === 0 ? 'end' : 'start')
    .attr('font-size', labelFontSize)
    .style('paint-order', 'stroke').attr('stroke', halo).attr('stroke-width', 4).attr('stroke-linejoin', 'round')
  label.append('tspan').attr('fill', 'hsl(var(--foreground))').attr('font-weight', '500').text(d => d.name)
  label.append('tspan').attr('fill', 'hsl(var(--muted-foreground))')
    .attr('x', d => isNarrow ? labelX(d) : null)
    .attr('dx', isNarrow ? null : 8)
    .attr('dy', isNarrow ? '1.15em' : null)
    .text(countText)
}
