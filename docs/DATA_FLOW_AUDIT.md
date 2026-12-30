# Data Flow Audit

How Totality loads, stores, and consumes data across the wishlist, pipeline charts, and quality analysis systems. Written for expert review.

## Architecture overview

Totality is an Electron app with three processes:

1. **Main process** — Node.js: database (better-sqlite3), IPC handlers, provider APIs, services
2. **Preload** — secure bridge exposing `window.electronAPI` via `contextBridge`
3. **Renderer** — React 18: contexts for state, components for UI, no direct Node.js access

Data flows: **Database → IPC handler → preload → renderer context/component**. Changes propagate via IPC events (`library:updated`, `wishlist:changed`, `settings:changed`).

---

## 1. Wishlist system

### Storage

**Table:** `wishlist_items` (`src/main/database/schema.ts`)

Key columns: `id`, `media_type` (movie/season/episode/album/track), `title`, `reason` (missing/upgrade), `status` (active/completed), `tmdb_id`, `musicbrainz_id`, `media_item_id`, `season_number`, `current_quality_tier`, `priority` (1-5), `poster_url`, `notes`.

No `source_id` column — wishlist is intentionally global across all sources.

### Duplicate detection

`BetterSQLiteService.wishlistItemExists()` checks in order:
1. `media_item_id` match (exact media item link)
2. `tmdb_id` + `season_number` match (TV seasons share the same show TMDB ID)
3. `musicbrainz_id` match

This is called by `addWishlistItem()` and `addWishlistItemsBulk()` to prevent duplicates.

### IPC handlers

**File:** `src/main/ipc/wishlist.ts`

| Channel | Purpose |
|---------|---------|
| `wishlist:add` | Add single item (auto-fetches TMDB poster if missing) |
| `wishlist:addBulk` | Batch add (Plex/Trakt sync, CSV import) |
| `wishlist:update` | Update priority, notes, status |
| `wishlist:remove` | Delete by ID |
| `wishlist:getAll` | Query with filters (reason, status, media_type, search) |
| `wishlist:getById` | Single item by ID |
| `wishlist:getCount` | Total count |
| `wishlist:checkExists` | Existence check by TMDB/MusicBrainz/media_item_id + season |
| `wishlist:getCountsByReason` | Breakdown: missing/upgrade × active/completed |
| `wishlist:exportCsv` | Branded CSV export |

### Renderer — WishlistContext (intended single source of truth)

**File:** `src/renderer/src/contexts/WishlistContext.tsx`

Provides: `items[]`, `count`, `counts` (by reason), `filters`, `region`, `addItem`, `removeItem`, `updateItem`, `markCompleted`, `checkExists`, `addBulk`.

Loads data on mount and re-loads when `wishlist:changed` event fires. All CRUD operations emit the event so other listeners refresh.

**Consumers using context correctly:**
- `AddToWishlistButton.tsx` — reads `items` to match by ID/title/season
- `WishlistPanel.tsx` — reads `items`, `count`, `counts` for display
- `WishlistItemCard.tsx` — uses context methods for update/remove
- `MediaBrowser.tsx` — reads `count` for badge
- `TopBar.tsx` — reads `count` for badge

### Known redundancy: Dashboard

**File:** `src/renderer/src/components/dashboard/Dashboard.tsx`

Dashboard calls `window.electronAPI.wishlistGetCountsByReason()` directly in `loadDashboardData()` (Tier 3 calls) and stores the result in its own `wishlistCounts` state. This duplicates data already available from `useWishlist().counts`.

### Known redundancy: PipelineCard

**File:** `src/renderer/src/components/dashboard/pipeline/PipelineCard.tsx`

PipelineCard makes **three** direct IPC calls on every load:
```
wishlistGetAll({ reason: 'upgrade', status: 'active' })
wishlistGetAll({ reason: 'missing', status: 'active' })
wishlistGetAll({ reason: 'missing', status: 'completed' })
```

These bypass WishlistContext entirely. The same data is available from `useWishlist().items` with client-side filtering.

**Impact:** 4 redundant IPC round-trips per dashboard load cycle.

### Dead code

**File:** `src/renderer/src/components/dashboard/UpgradeSankey.tsx`

This is the original 870-line monolith that was replaced by the `pipeline/` module folder. Dashboard now imports from `./pipeline` (which exports `PipelineCard` as `UpgradeSankey`). The old file is never imported anywhere and should be deleted.

---

## 2. Pipeline chart data flow

### Data loading

**File:** `src/renderer/src/components/dashboard/pipeline/PipelineCard.tsx`

Loads 11 data sources in parallel via `Promise.all`:

| Call | Purpose | Used by |
|------|---------|---------|
| `getMediaItems({ needsUpgrade: true, type: 'movie' })` | Movie upgrade backlog | upgrade graph |
| `getMediaItems({ needsUpgrade: true, type: 'episode' })` | TV upgrade backlog | upgrade graph |
| `wishlistGetAll({ reason: 'upgrade', status: 'active' })` | Upgrade wishlist | upgrade graph |
| `getRecentlyUpgraded(365, sourceId)` | Upgraded items (past year) | upgrade graph |
| `musicGetAlbumsNeedingUpgrade(undefined, sourceId)` | Music upgrade backlog | upgrade graph |
| `musicGetRecentlyUpgradedMusic(365, sourceId)` | Upgraded music | upgrade graph |
| `wishlistGetAll({ reason: 'missing', status: 'active' })` | Missing wishlist (active) | missing graph |
| `wishlistGetAll({ reason: 'missing', status: 'completed' })` | Missing wishlist (completed) | missing graph |
| `collectionsGetIncomplete(sourceId)` | Collection gaps | missing graph |
| `seriesGetIncomplete(sourceId)` | Series gaps | missing graph |
| `getMediaIssues(sourceId)` | Media issues | upgrade graph |

All calls pass `sourceId` for per-source scoping, except wishlist calls (wishlist is global).

### Graph building

**File:** `src/renderer/src/components/dashboard/pipeline/pipelineData.ts`

Two builder functions transform raw data into Sankey graph structures:

**`buildUpgrade(raw, isDark)`** — Quality upgrades pipeline
- Column 0 (Started as): SD, 720p, 1080p, 4K, music tiers, Has issues
- Column 1 (Status): No action, Wishlist
- Column 2 (Upgraded): tier + quality label (e.g., "1080p High")
- Wishlist items matched to backlog by `media_item_id`
- Issue items matched to wishlist by title+series (case-insensitive)
- Unmatched wishlist items placed by their `current_quality_tier`

**`buildMissing(raw, isDark)`** — Missing content pipeline
- Column 0: Collections, Series, Other
- Column 1: No action, Wishlist
- Column 2: Acquired
- Wishlist entries matched to gap items by TMDB ID, title+year, or series+season+episode

Both return `PipelineResult` with: graph, metrics, notes, columns, completionPct, tierBreakdown.

### Rendering

**`SankeyChart.tsx`** — D3 imperative SVG rendering. Uses `ResizeObserver` for width/height. Custom link paths connect to rounded node corners. Theme-aware colors from `pipelineConstants.ts`.

**`PipelineSummary.tsx`** — Metrics row + progress bar. Compact mode (dashboard card) or expanded.

**`PipelineDetailPopover.tsx`** — Floating draggable popover showing items for a selected node/link. Includes filter, sort, wishlist buttons, virtualized list.

### Dashboard integration

**File:** `src/renderer/src/components/dashboard/Dashboard.tsx`

Two cards in a 2-column grid:
- "Quality upgrades" card — `<UpgradeSankey filter="upgrade" />`
- "Missing content" card — `<UpgradeSankey filter="missing" />`

Each card has a "View details" link that opens a full-screen expanded view showing only that pipeline's Sankey chart.

**Note:** Each card renders its own `PipelineCard` instance. Both instances load ALL 11 data sources independently, then filter to show only the requested pipeline. This means the data is loaded twice — once for each card.

---

## 3. Quality and file data flow

### Scoring engine

**File:** `src/main/services/QualityAnalyzer.ts`

Scoring flow per media item:
1. Resolution → tier (SD < 720p < 1080p < 4K)
2. Bitrate vs configurable thresholds → 0-100 score per tier
3. Codec efficiency multiplier: H.264 (1.0×), HEVC (2.0×), AV1 (2.5×), VP9 (1.8×)
4. Audio scored separately: bitrate normalized to 6-channel equivalent
5. Overall = video × weight + audio × (1 - weight), default 70/30 split
6. Quality label: ≥75 = HIGH, ≥50 = MEDIUM, < 50 = LOW

### Storage

**Table:** `quality_scores` — one row per media item

Key columns: `media_item_id`, `quality_tier`, `tier_quality`, `tier_score`, `bitrate_tier_score`, `audio_tier_score`, `overall_score`, `needs_upgrade`, `previous_quality_tier`, `upgraded_at`, `issues` (JSON).

Upgrade detection in `upsertQualityScore()`: compares new tier/level against existing. Tier rank change (SD → 1080p) or within-tier level change (LOW → HIGH) sets `previous_quality_tier` and `upgraded_at`.

### Consumers

| Component | What it reads | How |
|-----------|---------------|-----|
| Dashboard upgrade lists | `getMediaItems({ needsUpgrade: true })` | Direct IPC |
| MediaDetails arc gauge | `tier_score`, `bitrate_tier_score`, `audio_tier_score` | Via `getMediaItemById()` |
| MediaDetails audio section | Live-calculates from audio tracks (not DB `audio_tier_score`) | Client-side `getTrackAudioTierScore()` |
| PipelineCard | `getMediaItems({ needsUpgrade })`, `getRecentlyUpgraded()`, `musicGetAlbumsNeedingUpgrade()` | Direct IPC |
| Library browser | `quality_tier`, `tier_quality` for display | Joined in `getMediaItems()` SQL |

### Music quality

**File:** `src/main/services/MusicQualityAnalyzer.ts`

Tiers: Ultra (hi-res lossless) > High (CD lossless) > High Lossy (≥256 kbps) > Medium (≥160 kbps MP3) > Low (< 160 kbps).

**Table:** `music_quality_scores` — one row per album. Same upgrade tracking as video.

### Incremental scan change detection

**File:** `src/main/providers/plex/PlexProvider.ts`

Current approach: fetch ALL items from Plex basic list, compare each item's Plex `updatedAt` against DB `updated_at`. Only process items where Plex timestamp is newer. This catches file replacements, metadata edits, and new additions without relying on Plex's filter parameters.

---

## 4. Known issues for review

### Data duplication

1. **Dashboard `wishlistCounts`** — loads `wishlistGetCountsByReason()` independently; should use `useWishlist().counts`
2. **PipelineCard × 2** — both card instances load all 11 data sources; the data could be loaded once and shared
3. **PipelineCard wishlist calls** — 3 direct `wishlistGetAll()` calls bypass WishlistContext
4. **MediaDetails audio score** — live-calculates from tracks because DB `audio_tier_score` can be stale. This is a workaround, not a fix for the root cause (scores not re-computed when formula changes)

### Dead code

- `src/renderer/src/components/dashboard/UpgradeSankey.tsx` — 870 lines, never imported, replaced by `pipeline/` folder

### Potential improvements

- **Single PipelineCard data load**: Instead of two card instances each loading all data, load once at the Dashboard level and pass the model down as a prop
- **WishlistContext for all wishlist reads**: Dashboard and PipelineCard should read from context instead of making direct IPC calls
- **Quality score freshness**: When scoring formula changes, scores become stale until the next scan. A re-scoring mechanism that doesn't trigger false upgrade detection would eliminate the need for the `scoring_baseline_v1` migration pattern
- **Incremental scan efficiency**: The current approach fetches the full item list from Plex on every poll. A lighter approach would fetch only the library's `updatedAt` timestamp (one API call) and compare against the last scan time before fetching items

---

## File reference

### Main process
| File | Role |
|------|------|
| `src/main/database/schema.ts` | Table definitions |
| `src/main/database/BetterSQLiteService.ts` | All database queries |
| `src/main/database/DatabaseInterface.ts` | Type interface |
| `src/main/ipc/wishlist.ts` | Wishlist CRUD handlers |
| `src/main/ipc/database.ts` | Media item queries |
| `src/main/ipc/quality.ts` | Quality analysis handlers |
| `src/main/ipc/music.ts` | Music scan, quality, completeness |
| `src/main/ipc/series.ts` | Series completeness |
| `src/main/ipc/collections.ts` | Collection completeness |
| `src/main/services/QualityAnalyzer.ts` | Video/audio scoring engine |
| `src/main/services/MusicQualityAnalyzer.ts` | Music scoring |
| `src/main/providers/plex/PlexProvider.ts` | Plex scan + change detection |

### Preload
| File | Role |
|------|------|
| `src/preload/index.ts` | All `window.electronAPI` bindings |

### Renderer
| File | Role |
|------|------|
| `src/renderer/src/contexts/WishlistContext.tsx` | Wishlist state (intended source of truth) |
| `src/renderer/src/components/dashboard/Dashboard.tsx` | Dashboard layout + data loading |
| `src/renderer/src/components/dashboard/pipeline/PipelineCard.tsx` | Pipeline chart orchestrator |
| `src/renderer/src/components/dashboard/pipeline/pipelineData.ts` | Graph builders |
| `src/renderer/src/components/dashboard/pipeline/SankeyChart.tsx` | D3 chart rendering |
| `src/renderer/src/components/dashboard/pipeline/PipelineDetailPopover.tsx` | Detail popover |
| `src/renderer/src/components/dashboard/pipeline/PipelineSummary.tsx` | Compact summary |
| `src/renderer/src/components/wishlist/AddToWishlistButton.tsx` | Wishlist toggle (uses context) |
| `src/renderer/src/components/wishlist/WishlistPanel.tsx` | Full wishlist view |
| `src/renderer/src/components/library/MediaDetails.tsx` | Media detail modal |
| `src/renderer/src/components/library/MediaBrowser.tsx` | Library browser |
| `src/renderer/src/components/dashboard/UpgradeSankey.tsx` | **Dead code** — delete |
