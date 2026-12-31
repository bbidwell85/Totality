# Totality — Application Overview

## What it does

Totality is a desktop application that connects to a Plex media server and analyzes the quality of every movie, TV episode, and music album in the user's library. It identifies files that could be replaced with higher-quality versions, tracks missing content from collections and series, and provides a wishlist-driven workflow for managing upgrades and acquisitions.

The core value proposition: a user with thousands of media files can see at a glance which ones are low quality, which collections are incomplete, and what they should prioritize upgrading — without manually inspecting each file.

## Technology stack

| Layer | Technology |
|-------|-----------|
| Framework | Electron 41 (Chromium + Node.js) |
| Frontend | React 18, TypeScript, Vite 6, Tailwind CSS 4 |
| Database | SQLite via better-sqlite3 (native, WAL mode) |
| Charts | D3.js + d3-sankey (imperative SVG rendering) |
| Virtualization | react-window (large list performance) |
| Build | Vite + vite-plugin-electron, electron-builder for packaging |
| Platform | Windows (primary), macOS, Linux |

**Codebase size:** ~180 TypeScript/TSX files, ~68,000 lines of code.

## Architecture

### Three-process Electron model

```
Main Process (Node.js)
├── Database (better-sqlite3, WAL mode)
├── IPC Handlers (Zod-validated inputs)
├── Plex Provider (API communication)
├── Services (quality analysis, completeness, monitoring)
└── Background tasks (scan queue, live monitoring)

Preload Script (contextBridge)
└── window.electronAPI (typed IPC methods)

Renderer Process (React)
├── Contexts (Source, Wishlist, Theme, Navigation)
├── Dashboard (pipeline charts, upgrade/completeness lists)
├── Library Browser (movies, TV, music with virtual scrolling)
├── Settings (quality thresholds, monitoring, appearance)
└── UI Components (Button, Card, Modal, Badge, etc.)
```

### Data flow

All data lives in a single SQLite database (`%APPDATA%/totality/totality-v2.db`). The renderer never accesses the database directly — all reads and writes go through IPC handlers in the main process. Event-driven synchronization (`library:updated`, `wishlist-changed`, `settings:changed`, `scan:completed`) keeps the UI reactive.

## Core features

### 1. Library scanning

Totality connects to Plex via OAuth, discovers servers, and scans all configured libraries (movies, TV shows, music). For each media item, it extracts:

- Video: resolution, bitrate, codec, HDR format
- Audio: codec, channels, bitrate, language, object audio (Atmos)
- File: path, size, container format

**Incremental scanning:** Live monitoring polls Plex periodically, comparing each item's `updatedAt` timestamp against the database. Only changed items are re-processed, so file replacements are detected automatically without full rescans.

**Scan safety:** Bulk deletion is refused when the API returns zero items (prevents accidental library wipe from API failures).

### 2. Quality scoring

Each media item receives a quality score (0-100) based on:

1. **Resolution tier:** SD, 720p, 1080p, 4K
2. **Bitrate vs. configurable thresholds** per tier (medium/high)
3. **Codec efficiency multipliers:** H.264 (1.0×), HEVC (2.0×), AV1 (2.5×), VP9 (1.8×)
4. **Audio scoring:** Bitrate normalized to 6-channel equivalent, lossless = 100
5. **Overall:** Video × weight + Audio × (1 - weight), default 70/30

Quality label: HIGH (≥75), MEDIUM (≥50), LOW (<50). Items scored LOW are flagged as needing upgrade.

**Music quality tiers:** Hi-Res > Lossless > High Lossy (≥256kbps) > Medium > Low

The scoring formula is centralized in `src/shared/audioScoring.ts` (audio) and `src/main/services/QualityAnalyzer.ts` (video + overall) to prevent drift between the main process and renderer.

### 3. Completeness analysis

**Series completeness:** Compares owned episodes against TMDB's episode list per season. Tracks missing episodes, missing seasons, and overall percentage. Enforces `total = owned + missing` invariant.

**Collection completeness:** Compares owned movies in a franchise collection (e.g., "The Dark Knight Collection") against TMDB's collection parts. Supports theatrical lag filtering (grace period for new theatrical releases).

**Music completeness:** Compares owned albums against MusicBrainz's discography per artist. Configurable inclusion of EPs and singles.

**Person/filmography completeness:** Tracks director, actor, writer, composer filmographies against TMDB.

### 4. Pipeline visualization (Sankey charts)

Two interactive D3 Sankey diagrams visualize the upgrade and acquisition workflow:

**Quality upgrades pipeline:**
- Column 0 "Started as": SD, 720p, 1080p, music tiers, "Has issues"
- Column 1 "Status": No action, Wishlist
- Column 2 "Upgraded to": tier + quality rating (e.g., "1080p High")

**Missing content pipeline:**
- Column 0 "Where the gap is": Collections, Series, Other
- Column 1 "Status": No action, Wishlist
- Column 2: Acquired

Features: clickable nodes with detail popover (draggable, filterable, sortable, with wishlist buttons), theme-aware colors (dark/light), link animations, tier breakdown chips.

### 5. Wishlist system

Global wishlist (not source-scoped) for tracking items to upgrade or acquire. Supports:

- Add from any view (dashboard, library, detail modal, pipeline popover)
- Priority (1-5 stars), notes, status (active/completed)
- Duplicate detection by TMDB ID + season number, MusicBrainz ID, or media item ID
- Plex watchlist and Trakt sync (import with preview)
- Store links for purchase (region-configurable)
- CSV export
- Auto-completion when missing items are detected in library

### 6. Dashboard

Two bento cards (Quality upgrades + Missing content) with compact summaries, plus two scrollable list columns:

- **Upgrades:** Movies, TV, Music tabs with virtual scrolling, sort/filter, dismiss with undo
- **Completeness:** Collections, Series, Music, Filmography tabs with expandable rows showing missing items

### 7. Library browser

Virtual-scrolled grid/list views for movies, TV shows (with season/episode drill-down), and music (artist → album → track). Features:

- Alphabet navigation (desktop sidebar, mobile scrubber)
- Pagination with offset tracking
- Detail modal with quality arc gauge, audio track selection, version comparison
- Completeness panel (slide-out)

### 8. Background systems

- **Task queue:** Serialized background tasks (scans, completeness analysis) with pause/resume/cancel/reorder. Deduplication by type + source + library. Max depth 50.
- **Live monitoring:** Polls Plex at configurable intervals. Detects additions, deletions, and file replacements. Pauses during manual scans. Per-source overlapping-poll guard.
- **Notifications:** Source changes, scan completion, quality upgrades detected, errors. Push-based delivery to renderer.
- **Release alerts:** Checks TMDB for digital/physical release dates on wishlist items.

### 9. Web/mobile access

Optional HTTPS web server for mobile access. Features:
- Self-signed TLS (auto-regenerates when network IPs change)
- Custom cert support (`%APPDATA%/totality/tls/`)
- PIN-based authentication with session management
- Image proxy with SSRF prevention (hostname whitelist)
- 7-day disk cache for images

### 10. Settings

- Quality thresholds (video/audio per tier, codec multipliers)
- Monitoring intervals and behavior
- 14 visual themes (dark, slate, ember, midnight, etc.) with dark/light/system modes
- TMDB and MusicBrainz API keys
- Library enable/disable per source
- Exclusion management (dismissed items)
- Database export/import/reset

## Security model

- `contextIsolation: true`, `nodeIntegration: false`
- All IPC inputs validated with Zod schemas
- Credentials encrypted at rest via Electron's `safeStorage` API (DPAPI on Windows, Keychain on macOS)
- Image proxy whitelist (private IPs + `.plex.direct` only; `X-Plex-Token` requires private/Plex hostname)
- `shell.openExternal` validated via SafeUrlSchema
- Pre-migration database backup

## Database schema (key tables)

| Table | Purpose |
|-------|---------|
| `media_sources` | Plex server connections |
| `media_items` | Movies/episodes with video/audio specs |
| `quality_scores` | Tier-based scores, upgrade tracking |
| `media_item_versions` | Multi-version files per item |
| `series_completeness` | TV series ownership + missing episodes (JSON) |
| `movie_collections` | Franchise collections + missing movies (JSON) |
| `music_artists/albums/tracks` | Music library data |
| `music_quality_scores` | Audio quality tiers |
| `artist_completeness` | MusicBrainz discography tracking |
| `wishlist_items` | Shopping list with priority/status |
| `exclusions` | Dismissed items (by type) |
| `person_completeness` | Filmography tracking |
| `task_queue` | Background task persistence |
| `notifications` | Event log |
| `settings` | Key-value configuration |
| `quality_snapshots` | Historical quality distribution |
| `media_issues` | Detected file problems |

## Design system

The UI follows a custom design system documented in `docs/SKILL.md` with hard rules:

- Plus Jakarta Sans font (400/500/600 weights only)
- Named typography scale (display through micro, never text-xs/sm/base/lg)
- Semantic color tokens only (no hardcoded hex in components)
- Radius scale: 4px (chips) / 8px (controls) / 16px (cards) / full (pills)
- Selection state: `bg-foreground text-background`
- Only animate: opacity, transform, background-color, border-color, color, box-shadow, filter
- Shared components: Button, Card, Input, Select, Badge, Modal

## File structure

```
src/
├── main/                          # Electron main process
│   ├── database/                  # SQLite service, schema, migrations
│   ├── ipc/                       # IPC handlers (sources, database, quality, music, etc.)
│   ├── providers/plex/            # Plex API integration
│   ├── services/                  # Business logic (quality, completeness, monitoring, etc.)
│   ├── types/                     # TypeScript type definitions
│   └── validation/                # Zod schemas
├── preload/                       # Context bridge (window.electronAPI)
├── renderer/src/                  # React frontend
│   ├── components/
│   │   ├── dashboard/pipeline/    # Sankey chart modules
│   │   ├── library/               # Media browser, detail modal
│   │   ├── sources/               # Plex auth flow, source cards
│   │   ├── settings/tabs/         # Settings panels
│   │   ├── ui/                    # Shared components
│   │   └── wishlist/              # Wishlist panel, cards
│   ├── contexts/                  # React state (Source, Wishlist, Theme, etc.)
│   └── styles/                    # CSS, design tokens
└── shared/                        # Code shared between main + renderer
    ├── audioScoring.ts            # Shared audio scoring formula
    ├── settingKeys.ts             # Setting key constants
    └── ipcChannelMap.ts           # IPC channel registry
```

## Current state

- **Version:** 0.4.6 (pre-release)
- **Branch:** `release/plex-only` — Plex-only release
- **Codebase:** ~180 files, ~68,000 lines of TypeScript/TSX
- **Tests:** 896 passing, 36 test files, zero failures
- **TypeScript:** Zero errors, zero lint errors
- **Providers removed:** Jellyfin, Emby, Kodi, KodiLocal, KodiMySQL, LocalFolder, MediaMonkey (~20,000 lines)
- **Features removed:** FFprobe/FFmpeg (~3,400 lines), MoodSync/tag sync, NFS mappings
- **Dependencies removed:** sql.js, mysql2, chokidar, adm-zip
- **Recent fixes:**
  - IPC validation (Zod on all Plex auth handlers)
  - Data integrity (wishlist orphan cleanup on media deletion, stale completion revert)
  - Security (image proxy X-Plex-Token whitelist bypass closed)
  - Performance (batch mode for missing items, per-source poll guard)
  - Wishlist season completion (no longer marks unowned seasons as complete)
  - Upgrade auto-completion (requires actual file change, not formula recalculation)
  - Incremental scan (uses Plex timestamps, not processing time)
  - Media issue notifications (only new issues per scan, not all historical)
  - Motion polish (slide panels, modal zoom, Sankey link animation)

## Supporting documentation

- `docs/DATA_FLOW_AUDIT.md` — data architecture and resolved redundancies
- `docs/ARCHITECTURE_DISCUSSION.md` — architectural improvement areas for expert review
- `sandbox/data-flow-sankey.html` — interactive data flow visualization
- `sandbox/sankey-poc.html` — marketing Sankey chart POC
