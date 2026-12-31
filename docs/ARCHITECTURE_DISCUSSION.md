# Architecture Discussion Document

## Context

The data flow Sankey visualization revealed several architectural patterns worth discussing with an expert before the Plex-only release. This is not a code change plan — it's a discussion framework for architectural decisions.

## Current Architecture (strengths)

1. **Single source of truth**: SQLite database, WAL mode, accessed only by main process
2. **Clean security boundary**: Zod-validated IPC, contextBridge, no nodeIntegration
3. **Event-driven sync**: library:updated, wishlist-changed, scan:completed events
4. **Background task serialization**: Task queue with dedup, pause, cancel
5. **Provider abstraction**: Even with Plex-only, the provider pattern enables future expansion

## Areas for Expert Discussion

### 1. IPC Aggregation Layer

**Current**: The Dashboard makes ~30 individual IPC calls across 3 tiers. Each call is a separate `ipcRenderer.invoke` → `ipcMain.handle` round-trip.

**Question**: Should we introduce aggregated IPC endpoints that batch related queries?

**Example**: `getDashboardSnapshot(sourceId)` returns all upgrade lists, completeness stats, quality distribution, wishlist counts in a single response.

**Tradeoffs**:
- Pro: Fewer IPC calls, guaranteed consistent snapshot, simpler renderer code
- Con: Larger response payloads, less granular caching, tighter coupling between views and backend

### 2. Context vs Direct IPC

**Current**: Some UI components use React contexts (WishlistContext, SourceContext), others make direct IPC calls (Dashboard, Library browser, pipeline hook).

**Question**: Should ALL data access go through contexts/hooks, or is direct IPC appropriate for some use cases?

**Consideration**: Contexts are good for globally-shared state (wishlist items, source list). Direct IPC is simpler for view-specific data that doesn't need sharing (paginated library items, detail modal data).

### 3. Data Refresh Coordination

**Current**: Multiple independent useEffect listeners respond to the same events. A `library:updated` event triggers separate reloads in Dashboard, pipeline hook, and Library browser — each making their own IPC calls.

**Question**: Should we introduce a refresh coordinator that:
- Receives change events
- Determines which views are mounted and need data
- Batches the necessary queries
- Distributes results to subscribers

**Risk**: Over-engineering. The current debounced approach works and is simple to understand.

### 4. Quality Scoring Pipeline

**Current**: Quality analysis runs inline during scans (synchronous scoring of each item) and also as a standalone task queue job. The scoring formula exists in two places (QualityAnalyzer main process + shared audioScoring.ts).

**Question**: Should quality scoring be a purely post-scan pipeline stage? Currently it's tightly coupled with the scan loop.

### 5. Completeness as Derived State

**Current**: Completeness data (series, collections, music) is stored in separate tables and must be explicitly kept in sync with media changes. `deleteMediaItem` manually updates `series_completeness`, `movie_collections`, etc.

**Question**: Should completeness be computed on-read (view/materialized) rather than stored and manually maintained? The `total = owned + missing` invariant has been a recurring source of bugs because it requires every write path to maintain it.

**Tradeoff**: Computed on-read is always correct but slower. Stored is fast but requires maintenance at every mutation point.

## What We Need From the Expert

1. **Priority assessment**: Which of these areas would have the highest impact on reliability and maintainability?
2. **Scope recommendation**: Which changes are worth making before the Plex-only release vs. deferring to a future version?
3. **Implementation depth**: For each recommended change, how deep should the refactor go?
4. **Testing strategy**: What testing approach would give the highest confidence in the data flow correctness?

## Supporting Materials

- `docs/APP_OVERVIEW.md` — full application description
- `docs/DATA_FLOW_AUDIT.md` — data flow documentation with known redundancies
- `sandbox/data-flow-sankey.html` — interactive visualization
- `release/plex-only` branch — 896 tests passing, zero TS errors
