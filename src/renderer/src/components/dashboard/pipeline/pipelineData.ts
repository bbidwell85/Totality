// Pipeline data types, helpers, and graph builders

import {
  UPGRADE_WINDOW_DAYS, TIER_ORDER, MUSIC_TIER_ORDER, MUSIC_TIER_LABELS,
  getTierColors, getStatusColors,
} from './pipelineConstants'

// ============================================================================
// TYPES
// ============================================================================

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyItem = Record<string, any>

export interface GraphNode {
  id: string; col: number; name: string; color: string; order: number; hint?: string
  count: number
  outflow: number
  active: number
  items: AnyItem[]
}

export interface GraphLink {
  id: string; source: string; target: string; value: number; items: AnyItem[]
}

export interface Graph {
  nodes: GraphNode[]; links: GraphLink[]; total: number
  node: (id: string) => GraphNode | undefined
}

export type PipelineName = 'upgrade' | 'missing'

export interface Metric {
  label: string; short: string; value: number; color: string
}

export interface TierCount {
  tier: string; count: number; color: string
}

export interface PipelineResult {
  title: string
  graph: Graph
  notes: string[]
  columns: string[]
  unit: string
  doneWord: string
  metrics: Metric[]
  completionPct: number
  tierBreakdown: TierCount[]
}

export interface Selection {
  pipeline: PipelineName; kind: 'node' | 'link'; id: string; anchorY?: number; anchorX?: number
}

export interface DetailRow {
  title: string; sub: string; poster: string | null; sortKey: string; search: string
  /** Original item data for wishlist/actions */
  item: AnyItem
}

// ============================================================================
// HELPERS
// ============================================================================

export const arr = (v: unknown): AnyItem[] => Array.isArray(v) ? v : []
export const key = (v: unknown): string | null =>
  (v === null || v === undefined || v === '') ? null : String(v)
export const lower = (v: unknown): string => String(v ?? '').trim().toLowerCase()
export const fmt = (n: number) => Number(n).toLocaleString()
export const plural = (n: number, one: string, many?: string) =>
  `${fmt(n)} ${n === 1 ? one : (many || one + 's')}`

export function pct(part: number, whole: number) {
  if (!(whole > 0) || !(part > 0)) return '0%'
  const p = part / whole * 100
  if (p < 1) return '<1%'
  if (p > 99 && p < 100) return '>99%'
  return Math.round(p) + '%'
}

export function pctNum(part: number, whole: number): number {
  if (!(whole > 0) || !(part > 0)) return 0
  return Math.round(part / whole * 100)
}

export function uniqueBy<T>(list: T[], keyFn: (item: T) => string | null): T[] {
  const seen = new Set<string>(), out: T[] = []
  for (const item of list) {
    const k = keyFn(item)
    if (k !== null) { if (seen.has(k)) continue; seen.add(k) }
    out.push(item)
  }
  return out
}

export function parseList(v: unknown): AnyItem[] {
  if (Array.isArray(v)) return v
  if (typeof v !== 'string' || !v) return []
  try { const parsed: unknown = JSON.parse(v); return Array.isArray(parsed) ? parsed : [] }
  catch { return [] }
}

export function tmdbPoster(path: unknown): string | null {
  if (!path || typeof path !== 'string') return null
  return /^https?:\/\//i.test(path) ? path : `https://image.tmdb.org/t/p/w92${path}`
}

export function safePosterUrl(url: unknown): string | null {
  if (!url || typeof url !== 'string') return null
  try {
    const parsed = new URL(url)
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') ? url : null
  } catch { return null }
}

// ============================================================================
// GRAPH BUILDER
// ============================================================================

function makeGraph() {
  const nodes = new Map<string, GraphNode>()
  const links = new Map<string, GraphLink>()
  return {
    node(col: number, name: string, color: string, order: number, hint?: string) {
      const id = col + ':' + name
      if (!nodes.has(id))
        nodes.set(id, { id, col, name, color, order, hint, count: 0, outflow: 0, active: 0, items: [] })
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
      const linkList = [...links.values()].sort((a, b) =>
        at(a.source) - at(b.source) || at(a.target) - at(b.target))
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
          // Use stable string key for dedup (not object identity — spread-copies break identity)
          const movedKeys = new Set(out.flatMap(l => l.items.map(i => key(i.id) ?? key(i.title))))
          n.items = inc.flatMap(l => l.items).filter(i => !movedKeys.has(key(i.id) ?? key(i.title)))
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

/** Strip trailing quality level from tier strings: "1080p LOW" → "1080p" */
const normalizeTier = (t: unknown): string => {
  const s = String(t ?? '').trim()
  return s.replace(/\s+(LOW|MEDIUM|HIGH)$/i, '') || s
}

export function buildUpgrade(raw: AnyItem, isDark = true): PipelineResult {
  const TIER_COLORS = getTierColors(isDark)
  const C = getStatusColors(isDark)
  const g = makeGraph()
  const notes: string[] = []
  const backlog = uniqueBy(arr(raw.upgrades), i => key(i.id))
  const upgraded = uniqueBy(arr(raw.upgraded), i => key(i.id))
  const musicBacklog = uniqueBy(arr(raw.musicUpgrades), i => key(i.id))
  const musicUpgraded = uniqueBy(arr(raw.musicUpgraded), i => key(i.album_id))
  const wishlistRaw = arr(raw.upgradeWishlist).length ? arr(raw.upgradeWishlist) : arr(raw.wishlist)
  const wishlist = uniqueBy(wishlistRaw, w => key(w.media_item_id) ?? (w.id != null ? 'entry:' + w.id : null))

  const unknownTiers = new Set<string>()
  const tierLabel = (t: string) => MUSIC_TIER_LABELS[t] || t
  const tierNode = (col: number, tier: unknown, prefix = '', hdrFormat?: unknown) => {
    let t = key(tier) || 'Unknown tier'
    // Split 4K into SDR/HDR when hdr info is available
    if (t === '4K' && hdrFormat != null) {
      const hdr = String(hdrFormat || '').trim()
      t = hdr && hdr !== 'None' && hdr !== 'none' ? '4K HDR' : '4K SDR'
    }
    const isMusic = MUSIC_TIER_ORDER.includes(t)
    const order = isMusic
      ? TIER_ORDER.length + MUSIC_TIER_ORDER.indexOf(t)
      : TIER_ORDER.indexOf(t) >= 0 ? TIER_ORDER.indexOf(t) : (() => { unknownTiers.add(t); return TIER_ORDER.length + MUSIC_TIER_ORDER.length + [...unknownTiers].indexOf(t) })()
    return g.node(col, prefix + tierLabel(t), TIER_COLORS[t] || C.unknownTier, order)
  }
  const sIdle = () => g.node(1, 'No action', C.idle, 0, 'Flagged for an upgrade, no action taken yet')
  const sWish = () => g.node(1, 'Wishlist', C.wishlist, 1, 'Titles on the upgrade wishlist, plus those already upgraded')

  const backlogById = new Map(backlog.map(i => [key(i.id), i]))
  const upgradedIds = new Set(upgraded.map(u => key(u.id)))
  const wishedIds = new Set<string>()
  const issueWished = new Set<number>()
  let offBacklog = 0, stillFlagged = 0

  // Build issue lookup by title+series for matching wishlist items
  const issueLookup = new Set(
    arr(raw.mediaIssues).map(i => `${(i.title || '').toLowerCase()}|${(i.series_title || '').toLowerCase()}`)
  )
  const isIssueItem = (w: AnyItem): boolean =>
    issueLookup.has(`${(w.title || '').toLowerCase()}|${(w.series_title || '').toLowerCase()}`)

  // Build a set of all media_item_ids in the current source (backlog + upgraded + music + issues)
  const sourceItemIds = new Set<string>()
  for (const item of backlog) { const id = key(item.id); if (id) sourceItemIds.add(id) }
  for (const u of upgraded) { const id = key(u.id); if (id) sourceItemIds.add(id) }
  for (const album of musicBacklog) { const id = key(album.id); if (id) sourceItemIds.add(id) }
  for (const issue of arr(raw.mediaIssues)) { const id = key(issue.media_item_id || issue.id); if (id) sourceItemIds.add(id) }

  // Active wishlist items: tier -> wishlist
  for (const w of wishlist) {
    const id = key(w.media_item_id)
    const match = id !== null ? backlogById.get(id) : undefined
    if (match && id !== null) {
      wishedIds.add(id)
      g.link(tierNode(0, match.quality_tier, '', match.hdr_format), sWish(), match)
      // If this wishlisted item is also a media issue, track it so it doesn't also flow to No action
      if (isIssueItem(match) || isIssueItem(w)) {
        for (let i = 0; i < arr(raw.mediaIssues).length; i++) {
          const issue = arr(raw.mediaIssues)[i]
          if ((issue.title || '').toLowerCase() === (match.title || '').toLowerCase() &&
              (issue.series_title || '').toLowerCase() === (match.series_title || '').toLowerCase()) {
            issueWished.add(i)
          }
        }
      }
    }
    else if (id !== null && upgradedIds.has(id)) { /* stale — already upgraded */ }
    // Skip wishlist items linked to a different source's media_item_id
    else if (id !== null && !sourceItemIds.has(id)) { /* belongs to another source */ }
    else if (isIssueItem(w)) {
      // Item matches a media issue — route from the matching issue-type node
      const matchedIssue = arr(raw.mediaIssues).find(iss =>
        (iss.title || '').toLowerCase() === (w.title || '').toLowerCase() &&
        (iss.series_title || '').toLowerCase() === (w.series_title || '').toLowerCase())
      const issueType = matchedIssue?.issue_type || 'no_media'
      const issueLabel = issueType === 'missing_audio' ? 'Missing audio' : issueType === 'missing_video' ? 'Missing video' : 'No media file'
      const baseOrder = TIER_ORDER.length + MUSIC_TIER_ORDER.length + 100
      const typeOrder = issueType === 'missing_audio' ? 0 : issueType === 'missing_video' ? 1 : 2
      const issueNode = g.node(0, issueLabel, C.issues, baseOrder + typeOrder)
      g.link(issueNode, sWish(), { ...w, quality_tier: 'issues' })
      // Track which issues are wishlisted so we don't also link them to No action
      for (let i = 0; i < arr(raw.mediaIssues).length; i++) {
        const issue = arr(raw.mediaIssues)[i]
        if ((issue.title || '').toLowerCase() === (w.title || '').toLowerCase() &&
            (issue.series_title || '').toLowerCase() === (w.series_title || '').toLowerCase()) {
          issueWished.add(i)
        }
      }
    }
    else { offBacklog++; g.link(tierNode(0, w.current_quality_tier), sWish(), { ...w, quality_tier: w.current_quality_tier }) }
  }
  // Video backlog items not on wishlist: tier -> no action
  for (const item of backlog) {
    const id = key(item.id)
    if (id === null || !wishedIds.has(id)) g.link(tierNode(0, item.quality_tier, '', item.hdr_format), sIdle(), item)
  }
  // Quality label for the upgraded column: "SD High", "1080p Medium"
  const qualityLabel = (tier: unknown, quality: unknown): string => {
    const t = tierLabel(key(tier) || 'Unknown')
    const q = String(quality || 'Unknown')
    const qWord = q === 'HIGH' ? 'High' : q === 'MEDIUM' ? 'Medium' : q === 'LOW' ? 'Low' : q
    return `${t} ${qWord}`
  }

  // Video upgraded items: tier -> wishlist -> "tier quality" node
  for (const u of upgraded) {
    if (backlogById.has(key(u.id))) stillFlagged++
    g.link(tierNode(0, normalizeTier(u.previous_quality_tier)), sWish(), u)
    const label = qualityLabel(u.quality_tier, u.tier_quality)
    const t = key(u.quality_tier) || 'Unknown'
    const order = TIER_ORDER.indexOf(t) >= 0 ? TIER_ORDER.indexOf(t) * 10 : 100
    const qOrder = u.tier_quality === 'HIGH' ? 0 : u.tier_quality === 'MEDIUM' ? 1 : 2
    g.link(sWish(), g.node(2, label, TIER_COLORS[t] || C.unknownTier, order + qOrder), u)
  }
  // Music backlog: tier -> no action
  for (const album of musicBacklog) {
    g.link(tierNode(0, album.quality_tier), sIdle(), { ...album, title: album.title, poster_url: album.thumb_url })
  }
  // Music upgraded: tier -> wishlist -> "tier quality" node
  for (const u of musicUpgraded) {
    g.link(tierNode(0, normalizeTier(u.previous_quality_tier)), sWish(), u)
    const label = qualityLabel(u.quality_tier, u.tier_quality)
    const t = key(u.quality_tier) || 'Unknown'
    const order = MUSIC_TIER_ORDER.indexOf(t) >= 0 ? (TIER_ORDER.length + MUSIC_TIER_ORDER.indexOf(t)) * 10 : 100
    const qOrder = u.tier_quality === 'HIGH' ? 0 : u.tier_quality === 'MEDIUM' ? 1 : 2
    g.link(sWish(), g.node(2, label, TIER_COLORS[t] || C.unknownTier, order + qOrder), u)
  }

  // Media issues: split by type in column 0 — unwishlisted ones flow to "No action"
  const issues = arr(raw.mediaIssues)
  if (issues.length > 0) {
    const issueLabels: Record<string, string> = {
      missing_audio: 'Missing audio',
      missing_video: 'Missing video',
      no_media: 'No media file',
    }
    const issueHints: Record<string, string> = {
      missing_audio: 'Files with no audio tracks detected',
      missing_video: 'Files with no video stream detected',
      no_media: 'Items with no playable media file',
    }
    const baseOrder = TIER_ORDER.length + MUSIC_TIER_ORDER.length + 100
    for (let i = 0; i < issues.length; i++) {
      if (!issueWished.has(i)) {
        const issueType = issues[i].issue_type || 'no_media'
        const label = issueLabels[issueType] || 'Has issues'
        const hint = issueHints[issueType] || 'Media files with detected problems'
        const typeOrder = issueType === 'missing_audio' ? 0 : issueType === 'missing_video' ? 1 : 2
        const issueNode = g.node(0, label, C.issues, baseOrder + typeOrder, hint)
        g.link(issueNode, sIdle(), issues[i])
      }
    }
  }

  if (offBacklog) notes.push(`${plural(offBacklog, 'wishlisted title')} ${offBacklog === 1 ? 'is' : 'are'} no longer flagged for an upgrade — shown using the quality tier saved when added.`)
  if (stillFlagged) notes.push(`${plural(stillFlagged, 'title')} ${stillFlagged === 1 ? 'was' : 'were'} upgraded but ${stillFlagged === 1 ? 'is' : 'are'} still below target quality — ${stillFlagged === 1 ? 'it appears' : 'they appear'} in both columns.`)
  if (unknownTiers.size) notes.push(`Unrecognised quality tier${unknownTiers.size > 1 ? 's' : ''}: ${[...unknownTiers].join(', ')}.`)

  const graph = g.finish()

  // Annotate tier nodes with dominant codec info
  for (const n of graph.nodes) {
    if (n.col !== 0 || !n.items.length) continue
    const codecs = new Map<string, number>()
    for (const i of n.items) {
      const c = (i.video_codec || i.best_audio_codec || '').toUpperCase()
      if (c) codecs.set(c, (codecs.get(c) || 0) + 1)
    }
    if (codecs.size > 0) {
      const sorted = [...codecs.entries()].sort((a, b) => b[1] - a[1])
      const codecSummary = sorted.slice(0, 3).map(([c, count]) => `${c}: ${count}`).join(', ')
      n.hint = (n.hint ? n.hint + '\n' : '') + `Codecs: ${codecSummary}`
    }
  }

  const wish = graph.node('1:Wishlist')
  const noAction = graph.node('1:No action')?.count ?? 0
  const wishActive = wish?.active ?? 0
  const done = wish?.outflow ?? 0
  const totalNeeding = noAction + wishActive + done

  // Tier breakdown: count per starting tier
  const tierBreakdown: TierCount[] = graph.nodes
    .filter(n => n.col === 0)
    .map(n => ({ tier: n.name, count: n.count, color: n.color }))

  return {
    title: 'Quality upgrades', graph, notes, unit: 'title', doneWord: 'upgraded',
    columns: ['Started as', 'Status', UPGRADE_WINDOW_DAYS === 365 ? 'Upgraded (past year)' : `Upgraded (past ${UPGRADE_WINDOW_DAYS} days)`],
    metrics: [
      { label: 'Need upgrade, not on wishlist', short: 'No action', value: noAction, color: C.idle },
      { label: 'On upgrade wishlist', short: 'Wishlist', value: wishActive, color: C.wishlist },
      { label: 'Upgraded', short: 'Upgraded', value: done, color: C.done },
    ],
    completionPct: pctNum(done, totalNeeding),
    tierBreakdown,
  }
}

export function buildMissing(raw: AnyItem, isDark = true): PipelineResult {
  const C = getStatusColors(isDark)
  const g = makeGraph()
  const notes: string[] = []
  const colItems = uniqueBy(arr(raw.missingCollectionItems), i => key(i.id))
  const serItems = uniqueBy(arr(raw.missingSeriesItems), i => key(i.id))
  const musItems = uniqueBy(arr(raw.missingMusicItems), i => key(i.id))
  const active = uniqueBy(arr(raw.missingWishlistActive), w => key(w.id))
  const completed = uniqueBy(arr(raw.missingWishlistCompleted), w => key(w.id))
  const itemLevel = colItems.length > 0 || serItems.length > 0 || musItems.length > 0

  const nCol = () => g.node(0, 'Collections', C.collection, 0, 'Movies missing from collections you own part of')
  const ENDED = new Set(['Ended', 'Canceled', 'ended', 'canceled'])
  const nSerFor = (item: AnyItem) => ENDED.has(item.series_status || '')
    ? g.node(0, 'Ended series', C.series, 2, 'Episodes from ended or canceled series')
    : g.node(0, 'Returning series', C.series, 1, 'Episodes from currently airing series')
  const nMus = () => g.node(0, 'Music', C.music, 3, 'Albums missing from artists in your library')
  const nOther = () => g.node(0, 'Other', C.other, 4, "Wishlist entries that don't match a current collection, series, or music gap")
  const sIdle = () => g.node(1, 'No action', C.idle, 0, 'Missing, no action taken yet')
  const sWish = () => g.node(1, 'Wishlist', C.wishlist, 1, 'Items on the purchase wishlist, plus those already acquired')
  const sDone = () => g.node(2, 'Acquired', C.done, 0, 'Completed purchase wishlist entries')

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
  const musByArtist = new Map<string, AnyItem[]>()
  for (const i of musItems) {
    const artist = lower(i.parent || i.artist_name)
    const list = musByArtist.get(artist)
    if (list) list.push(i); else musByArtist.set(artist, [i])
  }
  const TV = new Set(['episode', 'season', 'series', 'show', 'tv'])
  const MUSIC = new Set(['album', 'track'])
  function matchEntry(w: AnyItem): AnyItem[] {
    if (TV.has(lower(w.media_type))) {
      let list = serByParent.get(seriesName(w.series_title || w.title)) || []
      if (w.season_number != null) list = list.filter(i => Number(i.season_number) === Number(w.season_number))
      if (w.episode_number != null) list = list.filter(i => Number(i.episode_number) === Number(w.episode_number))
      return list
    }
    if (MUSIC.has(lower(w.media_type))) {
      const artist = lower(w.artist_name || '')
      const list = musByArtist.get(artist) || []
      // Match by musicbrainz_id or title
      const mbId = key(w.musicbrainz_id)
      const hit = list.find(i => (mbId && key(i.musicbrainz_id) === mbId) || lower(i.title) === lower(w.title))
      return hit ? [hit] : []
    }
    const tmdb = key(w.tmdb_id)
    const hit = (tmdb && colByTmdb.get(tmdb)) || (w.title && w.year && colByTitleYear.get(lower(w.title) + '|' + w.year))
    return hit ? [hit] : []
  }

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
    const linkGap = (source: string, i: AnyItem) => {
      const status = gapStatus.get(String(i.id))
      g.link(source, status ? sWish() : sIdle(), i)
      if (status === 'done') g.link(sWish(), sDone(), i)
    }
    for (const i of colItems) linkGap(nCol(), i)
    for (const i of serItems) linkGap(nSerFor(i), i)
    for (const i of musItems) linkGap(nMus(), i)
  } else {
    if (raw.collectionGaps > 0) g.link(nCol(), sIdle(), null, Number(raw.collectionGaps))
    if (raw.seriesGaps > 0) g.link(nSerFor({}), sIdle(), null, Number(raw.seriesGaps))
    if (raw.musicGaps > 0) g.link(nMus(), sIdle(), null, Number(raw.musicGaps))
  }
  const entryCount = active.length + completed.length
  if (unitsFromEntries !== entryCount) {
    notes.push(`${plural(entryCount, 'wishlist entry', 'wishlist entries')} cover${entryCount === 1 ? 's' : ''} ${plural(unitsFromEntries, 'missing item')} (a season or series entry counts every missing episode).`)
  }

  const graph = g.finish()
  const wish = graph.node('1:Wishlist')
  const noAction = graph.node('1:No action')?.count ?? 0
  const wishActive = wish?.active ?? 0
  const done = wish?.outflow ?? 0
  const totalMissing = noAction + wishActive + done

  const tierBreakdown: TierCount[] = graph.nodes
    .filter(n => n.col === 0)
    .map(n => ({ tier: n.name, count: n.count, color: n.color }))

  return {
    title: 'Missing content', graph, notes, unit: 'item', doneWord: 'acquired',
    columns: ['Where the gap is', 'Status', 'Acquired'],
    metrics: [
      { label: 'Missing, not on wishlist', short: 'No action', value: noAction, color: C.idle },
      { label: 'On purchase wishlist', short: 'Wishlist', value: wishActive, color: C.wishlist },
      { label: 'Acquired', short: 'Acquired', value: done, color: C.done },
    ],
    completionPct: pctNum(done, totalMissing),
    tierBreakdown,
  }
}

// ============================================================================
// DETAIL ROWS
// ============================================================================

export function describe(item: AnyItem): DetailRow {
  const title: string = item.title || item.name || 'Untitled'
  const series: string | null = item.series_title || (item.source === 'series' ? item.parent : null)
  const pad = (n: unknown) => String(n).padStart(2, '0')
  const ep = item.season_number != null && item.episode_number != null
    ? `S${pad(item.season_number)}E${pad(item.episode_number)}`
    : item.season_number != null ? `Season ${item.season_number}` : ''
  const collection: string | null = item.collection_name || (item.source === 'collection' ? item.parent : null)
  const tier = item.previous_quality_tier
    ? `${item.previous_quality_tier} → ${item.quality_tier || '?'}`
    : (item.quality_tier || '')
  const issue = parseList(item.issues)[0]
  // Music codec/bitrate info for music items
  const musicInfo = item.artist_name && item.best_audio_codec
    ? `${(item.best_audio_codec || '').toUpperCase()}${item.best_audio_bitrate ? ' ' + Math.round(item.best_audio_bitrate) + 'kbps' : ''}`
    : ''
  const showSeries = !!series && series !== title
  const seriesBit = showSeries ? [series, ep].filter(Boolean).join(' ') : ep
  return {
    title,
    sub: [seriesBit, collection, item.artist_name && !series ? item.artist_name : '', item.year, tier, musicInfo, typeof issue === 'string' ? issue : ''].filter(Boolean).join(' · '),
    poster: safePosterUrl(item.poster_url),
    sortKey: showSeries ? `${series} ${ep} ${title}` : title,
    search: lower([title, series, collection, item.year].filter(Boolean).join(' ')),
    item,
  }
}

export function sortRows(items: AnyItem[]): DetailRow[] {
  return items.map(describe).sort((a, b) => a.sortKey.localeCompare(b.sortKey, undefined, { numeric: true }))
}
