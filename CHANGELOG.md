# Changelog

All notable changes to this project will be documented in this file. See [standard-version](https://github.com/conventional-changelog/standard-version) for commit guidelines.

### [0.5.2](https://github.com/bbidwell85/Totality/compare/v0.5.1...v0.5.2) (2027-01-01)


### Bug Fixes

* Sankey chart crash in production — d3-transition tree-shaken ([0092396](https://github.com/bbidwell85/Totality/commit/0092396f8933fd798a95b4559613df0f59610d6b))

### [0.5.1](https://github.com/bbidwell85/Totality/compare/v0.4.6...v0.5.1) (2027-01-01)


### ⚠ BREAKING CHANGES

* Jellyfin, Emby, Kodi, KodiLocal, KodiMySQL,
LocalFolder, and MediaMonkey providers have been removed.

Deleted (25 files, ~20K lines):
- Provider implementations: jellyfin-emby/, kodi/, local/, mediamonkey/
- Discovery services: JellyfinDiscovery, EmbyDiscovery, KodiLocalDiscovery,
  KodiMySQLConnection, MediaMonkeyDiscovery
- IPC handlers: jellyfin.ts, mood.ts (tag sync)
- UI flows: JellyfinAuthFlow, KodiConnectionFlow, KodiMySQLFlow,
  LocalFolderFlow, MediaMonkeyConnectionFlow, MoodSyncPanel
- NFS mapping UI and IPC handlers

Modified (25 files):
- ProviderType narrowed to 'plex' everywhere
- ProviderFactory simplified to single case
- Schema CHECK constraints updated
- Validation schemas: removed Jellyfin/Kodi/LocalFolder configs
- IPC channel map and preload: removed ~40 non-Plex bindings
- Sources IPC: removed kodi/mediamonkey/local handlers
- Music IPC: Plex-only scan/cancel routing
- LiveMonitoringService: removed file-watcher infrastructure
- SourceManager: removed Jellyfin/Emby auth
- TaskQueueService: Plex-only music scan
- Settings UI: removed NFS mappings, monitoring trimmed to Plex
- AddSourceModal, SourceCard, Sidebar: Plex-only UI
- TopBar, App.tsx: removed Tag Sync panel

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

### Features

* completeness badges + upgrade badges on posters, audit fixes ([c6331e5](https://github.com/bbidwell85/Totality/commit/c6331e5f7acf6697e41554cbdf38a616c4226246))
* dashboard cards redesign, issues node, upgrade baseline reset ([e3d59de](https://github.com/bbidwell85/Totality/commit/e3d59de27329a130fd0edd523490b922ddaffcd5))
* frameless window, media issues, quality scoring overhaul, pipeline Sankey ([3838466](https://github.com/bbidwell85/Totality/commit/383846604b5f5387de9495711c037ae3764ba29b))
* motion polish — slide panels, modal zoom, popover entry ([cc05b77](https://github.com/bbidwell85/Totality/commit/cc05b77d739e1989f69eeccf3bd37b7c215fd8bd))
* pipeline redesign, dashboard layout, quality scoring, incremental scan fixes ([dc670c3](https://github.com/bbidwell85/Totality/commit/dc670c3674ce0a14c7a9a244149a4a35927d415d))
* pipeline snapshot IPC — consistent data in single call ([772f603](https://github.com/bbidwell85/Totality/commit/772f6036e1b1dc6604946c91ae8a7338a5cc0ba3))
* Plex-only — remove all non-Plex providers ([da59fd9](https://github.com/bbidwell85/Totality/commit/da59fd9b516e9ce0589b57f7106b01de7ae8d078))
* quality trend chart — stacked area showing tier distribution over time ([42b2a87](https://github.com/bbidwell85/Totality/commit/42b2a87b755b7dbfde3588967cb7aa925ec96358))
* quality UX overhaul — progress card, arc gauge, performance fixes ([564592d](https://github.com/bbidwell85/Totality/commit/564592ddeaaf10c8b27a4b7156e4177b7ac1af99))
* remove FFprobe/FFmpeg, SKILL.md compliance for PlexAuthFlow ([05a8f75](https://github.com/bbidwell85/Totality/commit/05a8f75c8f4f92757e116fba40f24c0c1e8b76da)), closes [#e5a00](https://github.com/bbidwell85/Totality/issues/e5a00)
* Sankey link draw animation + app overview doc ([1984eee](https://github.com/bbidwell85/Totality/commit/1984eee66163303ca7849a8e3a72164e2dc67039))
* tablet layout — sidebar, TopBar, Dashboard, responsive grids ([dd67e80](https://github.com/bbidwell85/Totality/commit/dd67e809c8ed79953eb1d6776f811775407f6e17))


### Bug Fixes

* 6 expert audit findings — data correctness before release ([8e3d4c9](https://github.com/bbidwell85/Totality/commit/8e3d4c98e8b4a197d8dbeb2be6f0dc693aa1ffda))
* add pipeline snapshot diagnostic logging ([5d37f3b](https://github.com/bbidwell85/Totality/commit/5d37f3b029421d643dd46c4d0bb819a107c9aea9))
* add sql.js dev dependency for test suite ([b9eafbc](https://github.com/bbidwell85/Totality/commit/b9eafbc31ea264cb0b8e9dc051e3074441dfae3c))
* add Trakt logo to About modal with proper attribution ([fabf6d4](https://github.com/bbidwell85/Totality/commit/fabf6d44c30165338ba6dd1dc0d6d9f7026ec837))
* audit — memory leaks, stale closures, dead code removal ([f5c6068](https://github.com/bbidwell85/Totality/commit/f5c60687f8be161c4a5c9f3e43e6e984501e7f50))
* audit — SETTING_KEYS migration, dead code removal, minor fixes ([2046b16](https://github.com/bbidwell85/Totality/commit/2046b16e40367ab0af0da7199f9f5a5c9c6658a8))
* audit findings — encryption, validation, cleanup, and stale refs ([26ebbe8](https://github.com/bbidwell85/Totality/commit/26ebbe89214b795a600b252ccb1e88482b49cafd))
* audit findings — IPC validation, data integrity, security, performance ([ad6cfc2](https://github.com/bbidwell85/Totality/commit/ad6cfc2aa52f39e3853d1c8ef17608ad0fad69e7))
* audit fixes — data integrity, shared scoring, dead code removal ([14a7f21](https://github.com/bbidwell85/Totality/commit/14a7f215a368f1b0b2b41b7002e2c0d0c58b8663))
* collection completeness — enforce total = owned + missing invariant ([1d4464f](https://github.com/bbidwell85/Totality/commit/1d4464fa93bb85d2aab8821d2ae9c6ceff80d577))
* Dashboard Error in production — setState during render ([9d6fd6e](https://github.com/bbidwell85/Totality/commit/9d6fd6ebf7e037ab806b0d9d34679c00e9077f6e))
* dashboard re-applies data when pipeline snapshot arrives ([e52adf3](https://github.com/bbidwell85/Totality/commit/e52adf368ef8b0f514911412d04c1c98bfaa3af8))
* dashboard SKILL.md compliance — tab selection, Badge, typo ([d26d1d6](https://github.com/bbidwell85/Totality/commit/d26d1d637647e886ffc2ec51f16628343c81f5aa))
* dashboard View details buttons use Button variant=secondary ([3f6eed9](https://github.com/bbidwell85/Totality/commit/3f6eed9b7a509f362ddf2058fc5e3a64727aa87b))
* deduplicate collections across libraries in dashboard ([ccec5c5](https://github.com/bbidwell85/Totality/commit/ccec5c5eb951cc98dc5cddd3b1c5fb4c6f800303))
* filmography person add — sourceId scoping and button UX ([90af635](https://github.com/bbidwell85/Totality/commit/90af635be3e3fbc097a17f25bad1a4adf6883b3b))
* incremental scan detects file replacements via media fingerprint ([6b964b0](https://github.com/bbidwell85/Totality/commit/6b964b04e5fcdb96f9d4067944a045020fb9e54c))
* incremental scan uses Plex timestamps, not processing time ([362eb66](https://github.com/bbidwell85/Totality/commit/362eb66adb6c17e0a01ff23c479f285422091e42))
* mobile audit — listener leak, message validation, portrait lock ([34710e0](https://github.com/bbidwell85/Totality/commit/34710e057cc9a785126fc88dd92bd27b6e0ed876))
* mobile audit — splash persistence, manifest icons, viewport height ([ff04880](https://github.com/bbidwell85/Totality/commit/ff048800938f875ab16b226954b17fce0bf29762))
* ownership detection in wishlist search and barcode scanner ([54622c6](https://github.com/bbidwell85/Totality/commit/54622c6eb4e6fbbe80eb91a71ba93970912d12e0))
* pipeline Sankey shows all upgrade wishlist items regardless of source ([f172ca1](https://github.com/bbidwell85/Totality/commit/f172ca1f7b9677670586af92f6d1ca62ce1a0664))
* post-refactor cleanup — dead code, deps, stale references ([606773e](https://github.com/bbidwell85/Totality/commit/606773e3f0ca6ee62d3117ecd3a47f7d62a12562))
* remove dead migration files that reference sql.js types ([602723f](https://github.com/bbidwell85/Totality/commit/602723f44ff7e6fd6f996eced9ddffe9fcde0178))
* show connection error instead of misleading "all caught up" ([8910702](https://github.com/bbidwell85/Totality/commit/8910702703ba727c028cdbed98f5127ba81ffa71))
* surface pipeline errors in Sankey charts and app logs ([48aed2b](https://github.com/bbidwell85/Totality/commit/48aed2b7b1c3c7aea3a3385bfacd7d27cd105e17))
* test suite cleanup for Plex-only release ([742d87f](https://github.com/bbidwell85/Totality/commit/742d87ff258e71178d6fd4d91f27ccff703a67f2))
* upgrade wishlist auto-completion requires actual file change ([81b3680](https://github.com/bbidwell85/Totality/commit/81b3680f90bf199acd28046de3b2d4671ca521de))
* wishlist season completion — don't complete specific seasons based on other seasons ([f5c3b1d](https://github.com/bbidwell85/Totality/commit/f5c3b1d38dedfc2448487a622a39f3abf3fef2a8))

## [0.5.0](https://github.com/bbidwell85/Totality/compare/v0.4.6...v0.5.0) (2026-12-31)


### Features

* **Progress charts:** New Sankey flow charts on the Dashboard visualizing upgrade pipeline (backlog → wishlist → upgraded) and missing content pipeline (collections, series, wishlist) with animated link transitions
* **Plex-only release:** Streamlined for Plex — removed all non-Plex providers for a leaner, faster experience

### Bug Fixes

* **Wishlist auto-completion:** Fixed false completion from old upgrades — now requires `upgraded_at > added_at` and checks specific seasons only
* **Wishlist duplicates:** Episodes from the same season can now both be wishlisted; completed items no longer block re-adding
* **Quality scoring:** Settings hash prevents false upgrade detection when scoring thresholds change
* **Deletion safety:** 80% threshold guard prevents partial Plex API responses from wiping valid library items
* **Upgrade history:** TMDB-based history transfer preserves upgrade tracking when Plex reassigns rating keys
* **Incremental scan:** Media fingerprint comparison (container, bitrate, size, codec, resolution) detects file replacements even when Plex doesn't update timestamps
* **Collection modal:** Now shows all owned movies instead of only those on the current page
* **Trakt attribution:** Added official Trakt brand logo per branding guidelines

### Performance

* **Dashboard IPC reduction:** 30 IPC calls per reload reduced to 12 — upgrade/completeness/issues data read from pipeline snapshot, settings and exclusions fetched via batch APIs
* **Post-scan event coalescing:** Series analysis, quality analysis, and wishlist checks now complete before emitting a single `library:updated` event (previously 2–4 independent events)
* **Prepared statement cache:** Hot-path database queries (`getSetting`, `getQualityScore`, `upsertQualityScore`) use cached prepared statements
* **N+1 query fix:** Ownership check uses batch quality score lookup instead of per-item queries
* **SQL-side filtering:** Pipeline snapshot filters incomplete collections/series in SQL instead of fetching all rows and filtering in JavaScript
* **Library reload debounce:** Scan completion reloads now route through debounced handler

### [0.4.6](https://github.com/bbidwell85/Totality/compare/v0.4.5...v0.4.6) (2026-11-16)


### Bug Fixes

* resolve TypeScript strict mode errors breaking CI build ([de7fa0d](https://github.com/bbidwell85/Totality/commit/de7fa0d8fab78aaef177f8149c1bf9aa8efbcc1e))

### [0.4.5](https://github.com/bbidwell85/Totality/compare/v0.4.4...v0.4.5) (2026-11-16)


### ⚠ BREAKING CHANGES

* AI chat panel, Gemini API key settings, and all
ai:* IPC channels have been removed.

Co-Authored-By: Claude Opus 4.6 (1M context) <noreply@anthropic.com>

### Features

* auto-install downloaded update on quit ([af920f8](https://github.com/bbidwell85/Totality/commit/af920f8ab6d740b9c1ee583e634115276d86d412))
* barcode scanner ownership and quality display ([bcb54b3](https://github.com/bbidwell85/Totality/commit/bcb54b35d64e26dd48a92c41b9505313f17aa266))
* enhanced system tray with live status ([47b5d33](https://github.com/bbidwell85/Totality/commit/47b5d3399ead98ac2ca5066aae0f6bfba63e2f78))
* global keyboard shortcuts ([6cf23fc](https://github.com/bbidwell85/Totality/commit/6cf23fcd3614b11260cb4be8b65050440fff20f2))
* mobile Plex-style alphabet scrubber for library navigation ([c739944](https://github.com/bbidwell85/Totality/commit/c739944fbd88594e71b9077db1308807f3b8e3c4))
* remove AI/Gemini chat and analysis features ([197c461](https://github.com/bbidwell85/Totality/commit/197c4614da61a7eb7f2b9892235d1e1be6c45c48))
* scope all dashboard analytics to selected source ([7ec7ab8](https://github.com/bbidwell85/Totality/commit/7ec7ab8289888950d4e0a2da96915f2d4d6725ec))
* upgrade globalSearch to FTS5 with prefix matching and consistency check ([5209abf](https://github.com/bbidwell85/Totality/commit/5209abf188598675a9600bb2897c40566f2e03ee))
* wishlist search ownership via direct TMDB ID matching ([27f6411](https://github.com/bbidwell85/Totality/commit/27f6411cabd5d21fa543c403c0560025bc9998a5))


### Bug Fixes

* clear PlexProvider.warnedSkippedItems at scan start to prevent memory leak ([21046f6](https://github.com/bbidwell85/Totality/commit/21046f62edc9baff171d13b58ac1ad0ad7e89ec7))
* collection card distinction and completeness tab counts ([88df620](https://github.com/bbidwell85/Totality/commit/88df620ae086d5803a272a764504c088f449cfec))
* dashboard tabs auto-switch for music-only libraries ([9ae12cf](https://github.com/bbidwell85/Totality/commit/9ae12cf1364c6aad5b2ecbfa7d49480516e2fd63))
* flush-edge poster badges across all library views ([727aded](https://github.com/bbidwell85/Totality/commit/727aded3898f79bc5f0aa20d2afd7b637a71258a))
* include all tables in database JSON export ([2368c1f](https://github.com/bbidwell85/Totality/commit/2368c1fe0aac52c2020584fa7af59ed8ffff289e))
* library type flags reflect selected source ([8c45407](https://github.com/bbidwell85/Totality/commit/8c45407609c459e31c6a9327085f153597ea2f22))
* merge collection icon and count into single edge badge ([7310a01](https://github.com/bbidwell85/Totality/commit/7310a018055e2b8b03c4dc36eaf04420a214257e))
* mobile scrubber uses offset-jump instead of filtering ([13900c4](https://github.com/bbidwell85/Totality/commit/13900c462a8d02e57e9bc2430a67804291d9ac4b))
* polish notification icons and app loading screen ([dad8bf8](https://github.com/bbidwell85/Totality/commit/dad8bf88c113b3b8180a8581698bab1a64be66b7))
* strip brand prefix from UPCitemdb titles in barcode scanner ([a6259aa](https://github.com/bbidwell85/Totality/commit/a6259aac9a9b8e13312b04218b9117d0ad24f86b))
* UX feedback improvements across panels ([74e3861](https://github.com/bbidwell85/Totality/commit/74e38615b7681335fc0c1ae80dc9ea9a1c6f1fe6))

### [0.4.4](https://github.com/bbidwell85/Totality/compare/v0.4.3...v0.4.4) (2026-11-05)


### Features

* barcode scanner for mobile wishlist + client log forwarding ([2ce67a7](https://github.com/bbidwell85/Totality/commit/2ce67a7a0a62eaa52784ef874480c8b118e5dfff))
* mobile web audit fixes, scan UI, deep linking, search navigation ([e158b92](https://github.com/bbidwell85/Totality/commit/e158b920558e0791e9a1a02263e14ca5215c616c))


### Bug Fixes

* comprehensive audit — security, quality scoring, resilience ([57b3441](https://github.com/bbidwell85/Totality/commit/57b344131a1c7fed5a19ba19a4aa1e57a057c8f4))
* mobile web polish, session persistence, shared server filtering ([65716d5](https://github.com/bbidwell85/Totality/commit/65716d5f8ea41d241b7940d2f705aaa2245b2e55))
* scan detection, resolution classification, monitoring optimization ([e3501b3](https://github.com/bbidwell85/Totality/commit/e3501b373ae25093a6955d65d5b88954d133175d))
* scan reconciliation efficiency and detection gaps ([5f184be](https://github.com/bbidwell85/Totality/commit/5f184bef508e94d85549abff345727a81b854699))

### [0.4.3](https://github.com/bbidwell85/Totality/compare/v0.4.2...v0.4.3) (2026-11-01)


### Bug Fixes

* alphabet filter incorrectly applied to album list in artist detail ([66b6b04](https://github.com/bbidwell85/Totality/commit/66b6b048f6b0725d0d6baf85350fb3df13984152))
* cap music completeness percentage at 100% ([69b1d20](https://github.com/bbidwell85/Totality/commit/69b1d20d3832b58f360d7949e7d3605cdecd5f88))
* search, logging, UI polish — multiple improvements ([7e89506](https://github.com/bbidwell85/Totality/commit/7e89506e17d978983cd20f02f828b637eea11e0f))

### [0.4.2](https://github.com/bbidwell85/Totality/compare/v0.4.1...v0.4.2) (2026-10-31)


### New Feature (Beta)

* **Web Access** — Access Totality from your phone or any browser on your network. Includes HTTPS with self-signed certificates, PIN-based authentication, escalating lockout security, IP allowlisting, and WebSocket-based real-time communication. Enable in Settings > General > Web Access.


### Bug Fixes

**Database & Data Integrity**
* Fixed database constraint violations that could crash scan operations
* Fixed stale data after source deletion — shared artist completeness records no longer incorrectly removed
* Fixed person completeness records becoming orphaned on source deletion
* Fixed sort stability across all paginated queries

**Wishlist & Auto-Completion**
* Fixed wishlist items not auto-completing for TV shows (TMDB series ID mismatch)
* Fixed auto-completion not triggering after music scans, series analysis, and quality re-analysis
* Fixed movie, album, and track completion skipping items without TMDB/MusicBrainz IDs
* Fixed "Add to Wishlist" failing on web client (Zod validation rejected proxy URLs)
* Fixed "Mark as Completed" button not working
* Fixed wishlist badge counting completed items instead of active only
* Fixed wishlist filter rejecting 'tv' and 'music' filter types

**Scanning & Monitoring**
* Fixed quality upgrade notifications not firing from live monitoring
* Fixed monitoring resume race condition with new scan tasks
* Fixed music library UI not refreshing after quality re-analysis
* Fixed excessive log noise when Plex server is unreachable
* Added safety guards to KodiLocal and KodiMySQL providers to prevent data wipe on DB read failure

**Memory & Performance**
* Fixed unbounded memory growth in WebServerService rate limit maps
* Fixed ReleaseAlertService and LiveMonitoringService startup timer leaks
* Fixed state updates after component unmount in MediaBrowser
* Replaced expensive 10,000-track fetch with targeted single-track lookup
* Fixed Dashboard race condition causing stale data on rapid source switching
* Fixed release alert duplicate notifications after app restart (IDs now persisted)
* Added periodic image cache pruning (hourly, was startup-only)
* Fixed incomplete stats invalidation after exclusion changes

**Mobile & Touch**
* Fixed iOS standalone app not filling full screen (gap below tab bar)
* Fixed tab bar background not extending to physical screen bottom
* Fixed hover effects getting stuck on touch devices after tapping
* Fixed thumbnail scale-on-hover triggering during touch scroll
* Fixed detail modal overscroll bounce on iOS
* Fixed "Add to Wishlist" button too small to tap (28px to 44px touch target)
* Fixed missing albums grid rendering as single column on mobile

**Image Caching**
* Web/mobile clients now route TMDB and CoverArtArchive images through the server's 7-day disk cache instead of loading from external CDNs on every session


### Optimizations

* WAN image proxy with disk caching, thumbnail sizing, and extended timeout
* Security hardening with escalating lockouts and IP allowlist
* Input validation added to notification and mood sync IPC handlers
* TMDB cache purge on startup to prevent unbounded growth
* Dashboard data loading with request deduplication to prevent stale overwrites

### [0.4.1](https://github.com/bbidwell85/Totality/compare/v0.4.0...v0.4.1) (2026-10-06)


### Features

* add "Reset Library Data" option that preserves settings and exclusions ([4a4c8cf](https://github.com/bbidwell85/Totality/commit/4a4c8cf8f27975aadb6cac836273574c9b171e2a))
* adopt AnimatedNumber across all views ([5cbb1da](https://github.com/bbidwell85/Totality/commit/5cbb1da3920b8197930c7e0417ed13e8fee3bc2d))
* animated numbers (odometer style) for Dashboard bento cards ([c9d7497](https://github.com/bbidwell85/Totality/commit/c9d7497e71ffe0be454ec1eb50ea8a00bde2b4d4))
* improve CSV export — enriched columns, music upgrades, Excel BOM ([22b874d](https://github.com/bbidwell85/Totality/commit/22b874dd4d0342d7bb4371d3cfb585a35af2f915))
* live data population during scans and completeness analysis ([373ab79](https://github.com/bbidwell85/Totality/commit/373ab79aed6e952d3ac448c46f5acf72f0d78965))


### Bug Fixes

* address audit findings — cache purge, error logging, monitoring timing ([51cad3d](https://github.com/bbidwell85/Totality/commit/51cad3db32c62061353278e69c099077e5e0de94))
* AnimatedNumber now animates on Dashboard data refreshes ([df13f15](https://github.com/bbidwell85/Totality/commit/df13f15fdd85f0ca604fff2eb8ff97e0c51e40b5))
* clean up WishlistSearch debounce timer on unmount ([51e11fd](https://github.com/bbidwell85/Totality/commit/51e11fde69c6960993833e8e2b191a4293c8e6ca))
* comprehensive stability audit — 20+ bug fixes, typed DB interface, generic pagination ([19391b3](https://github.com/bbidwell85/Totality/commit/19391b3dcd28087a372bc7dbeea649c413fb5346))
* Dashboard wishlist counts now update reactively on add/remove ([1c5faac](https://github.com/bbidwell85/Totality/commit/1c5faacf25bc205f13da06cc35e1f7660605103f))
* Dashboard wishlist counts update when items added/removed ([b2e684f](https://github.com/bbidwell85/Totality/commit/b2e684f0bbccbd191e534c6fb890bbdf4cbc9974))
* eliminate Dashboard flash on data refresh ([8bae8f4](https://github.com/bbidwell85/Totality/commit/8bae8f4411a1fe6d60923382c5ef081a01dbd12b))
* emit library:updated after music-scan to refresh UI ([2f9aa44](https://github.com/bbidwell85/Totality/commit/2f9aa4446c904cf484108904dfc38eeaed080d52))
* Mark as Completed button now works on wishlist items ([55dbefd](https://github.com/bbidwell85/Totality/commit/55dbefdc261e75448a715fffb7ef5f4b2321839f))
* monitoring resume race condition — cancel pending timer on new task ([2c2abbf](https://github.com/bbidwell85/Totality/commit/2c2abbf99408f5731de91ed70b4399df6c54e8ed))
* multiple UI/UX improvements across library and dashboard ([63aec74](https://github.com/bbidwell85/Totality/commit/63aec744a1dfcf283fb1456bb851296fe8af692d))
* multiple wishlist panel bugs ([11d42c7](https://github.com/bbidwell85/Totality/commit/11d42c7c6fb2da80e7e517d4c04945412b368a9e))
* port exportWorkingCSV to BetterSQLiteService + update CLAUDE.md ([6b45865](https://github.com/bbidwell85/Totality/commit/6b458659db90242fcf61e924789cf84199aa7d0f))
* reduce log noise when Plex server is unreachable during monitoring ([142aabc](https://github.com/bbidwell85/Totality/commit/142aabc7f942935953e0ee342855b96a6461e2e1))
* remove auto-navigate to library on scan completion ([e1bd28b](https://github.com/bbidwell85/Totality/commit/e1bd28bdffc1160c7954836d9412b8bbad874ad7))
* remove duplicate All filter button in wishlist panel ([6a4af42](https://github.com/bbidwell85/Totality/commit/6a4af42a32d02d05c88c5dd0d4eb3c6c8c008739))
* resolve 3 TypeScript compilation errors blocking build ([2fb81e2](https://github.com/bbidwell85/Totality/commit/2fb81e2a50ce9b02d4fdc3073db5578533fca7ef))
* two stale data bugs in source deletion cleanup ([57cfcdd](https://github.com/bbidwell85/Totality/commit/57cfcdd6e54eb7ba3b6b12eddaf5a19f99176866))
* wishlist filter pills now wrap when panel is narrow ([0150a79](https://github.com/bbidwell85/Totality/commit/0150a79a864af3fc2d3a12a946f119488808d9b8))

## [0.4.0](https://github.com/bbidwell85/totality/compare/v0.3.2...v0.4.0) (2026-10-02)


### Features

* completeness UX improvements — ignored episode fix, empty season exclusion, collection bulk dismiss, theatrical lag filter ([a960524](https://github.com/bbidwell85/totality/commit/a96052426ee5a90274d3f3661b48b82f36d7cd40))
* library card two-column layout with wishlist data ([0046ecb](https://github.com/bbidwell85/totality/commit/0046ecb947a2b71a4d3bca5dd2b8f1c7adf3fda4))
* major feature expansion — watchlist sync, ratings, dashboard redesign, settings reorganization ([24facce](https://github.com/bbidwell85/totality/commit/24faccef9b12710a157fca28581208a7007a87db))
* major release — dashboard bento redesign, ARR removal, AI improvements, UI overhaul ([9cdba31](https://github.com/bbidwell85/totality/commit/9cdba31b65eb32cf3a1f8a3828f6af4f3b94ff83))
* Radarr/Sonarr/Lidarr integration + MediaBrowser hook extraction ([0e20b8c](https://github.com/bbidwell85/totality/commit/0e20b8c9ee2d1ad088c98f7df3ac4f873267114a))
* show episode count per season in TV show season grid ([e6e53be](https://github.com/bbidwell85/totality/commit/e6e53be6871648ee5b29d9e7cb06adddc5f5d96e))
* UI improvements — queue panel in TopBar, undo on dismiss, inline confirm, filter condensing ([bed80e4](https://github.com/bbidwell85/totality/commit/bed80e43e24501dd81a563223ea4900f6cfc0acd))


### Bug Fixes

* make all panels pure overlays — remove push behavior in Library view ([3cf3a4a](https://github.com/bbidwell85/totality/commit/3cf3a4a29290b20c1abe74c9e8dfe7bab041e27a))
* resolve all 45 npm audit vulnerabilities ([d205882](https://github.com/bbidwell85/totality/commit/d2058822cf4d951ca91c791225fdb25a0676c20f))

### [0.3.2](https://github.com/bbidwell85/totality/compare/v0.3.1...v0.3.2) (2026-04-07)


### Features

* add 75% opacity and backdrop blur to Tag Sync panel ([fc2cb93](https://github.com/bbidwell85/totality/commit/fc2cb938d83c68043e1c0eda0168736e5eb82cc1))
* add genre extraction from Plex and Kodi, generalize tag sync ([0061527](https://github.com/bbidwell85/totality/commit/00615274044c086ac4ca6dbbbf572d1353f8b7d8))
* add genre write support for MediaMonkey and Kodi ([7499f56](https://github.com/bbidwell85/totality/commit/7499f56fed81f886971886452b4202fd02ffb5c8))
* add Kodi mood write with safety guards ([ebce11a](https://github.com/bbidwell85/totality/commit/ebce11a26c98fdf36d94277250f927b6523e1d7d))
* add MediaMonkey provider with mood extraction and FFmpeg co-install ([fc66e2b](https://github.com/bbidwell85/totality/commit/fc66e2b2b81a25589cca01328bd1d2278ab51221))
* add mood sync comparison UI and Plex mood write ([f807447](https://github.com/bbidwell85/totality/commit/f807447009117256fa39f24494e72b7fa3e37808))
* add Overwrite/Append mode toggle for mood sync ([95eebb6](https://github.com/bbidwell85/totality/commit/95eebb66e33446e3a69cac95e8362e085ec49f90))
* add per-track sync animation and failure indicators ([57a0677](https://github.com/bbidwell85/totality/commit/57a0677e506575b8266c1e921cc701f2babc2cd3))
* add search, selective sync, and source comparison to Mood Sync panel ([7684667](https://github.com/bbidwell85/totality/commit/7684667e749eb322b85e1ff46f017b97be21cb28))
* auto-completeness after scans, live refresh, UI polish ([bcbb3ea](https://github.com/bbidwell85/totality/commit/bcbb3eaf4d72ea2a30bccde9fc8112cf773ed108))
* dual-field comparison view with difference highlighting ([b108cad](https://github.com/bbidwell85/totality/commit/b108caddffe400b4a131522e93fee641f46c34de))
* fetch Plex mood tags during music scan ([1bd10aa](https://github.com/bbidwell85/totality/commit/1bd10aa59e68a9d6772f38bce4a25258f2d30664))
* generalize sync to support mood and genre fields ([d719d41](https://github.com/bbidwell85/totality/commit/d719d4177f29c33bd83026d8b2ff7e67133ea0fc))
* move Mood Sync to dedicated panel with TopBar button ([d081681](https://github.com/bbidwell85/totality/commit/d0816817a79dcd9b316423a090c14a306aafe02c))
* restructure Tag Sync panel into logical steps ([60bd9b4](https://github.com/bbidwell85/totality/commit/60bd9b401540f281e83991296db0dd2a50ae1517))
* show genre and mood in music track details modal header ([b325ac5](https://github.com/bbidwell85/totality/commit/b325ac59694819bea785af0b8ace1e80584d5db5))
* support mood sync to read-only targets (MediaMonkey, Kodi Local) ([b00966b](https://github.com/bbidwell85/totality/commit/b00966bcf0f75f503d8914a176375ccea6c3521f))
* write mood tags to MediaMonkey database with safety guards ([637e3ab](https://github.com/bbidwell85/totality/commit/637e3ab7b8dc514dcf419beec9ee19135a1572d2))


### Bug Fixes

* 5 high-priority issues from pre-release audit ([828c9d6](https://github.com/bbidwell85/totality/commit/828c9d6fdde4cf0ed5555a5d2da3ebc7f9e72c68))
* align MoodSyncPanel with settings tab design patterns ([f363dbc](https://github.com/bbidwell85/totality/commit/f363dbcadf582c4a261c1862208f07fa2ca7384e))
* ambiguous source_id column in getIncompleteSeries query ([d1163ec](https://github.com/bbidwell85/totality/commit/d1163ec47b6efb39afb38b10d0ff2ec1b51a0e57))
* audit cleanup — lint warnings, ProviderType parity, queue guard, tag sync fixes ([71a7dbc](https://github.com/bbidwell85/totality/commit/71a7dbc73edc9069e1c93e94d594706e0b9e989c))
* centralize all deletion cleanup in database methods ([51573fc](https://github.com/bbidwell85/totality/commit/51573fc7b67d220c53751cdfe4e7126a3c698941))
* change mood sync logging from warn to log level ([4432ec1](https://github.com/bbidwell85/totality/commit/4432ec1449d751c06367ace3121342fbd3e5cf1e))
* code review cleanup — security, performance, accessibility ([e0c00b4](https://github.com/bbidwell85/totality/commit/e0c00b475c1b4203f7a8ed06422a78304e58aee1))
* comprehensive data layer audit — 42 findings across 9 categories ([809f53d](https://github.com/bbidwell85/totality/commit/809f53d8208ca0b66cf76e7e292378bc60df0345))
* comprehensive stale data cleanup after Plex deletions ([a20a246](https://github.com/bbidwell85/totality/commit/a20a2460059cd9ecb729a0c7641392f0932dfed2))
* dashboard data accuracy — 5 issues from comprehensive audit ([6e31df6](https://github.com/bbidwell85/totality/commit/6e31df672657133eaf2bb58cede4c3099c3763d7))
* deleted Plex items persisting on dashboard after rescan ([8c95587](https://github.com/bbidwell85/totality/commit/8c95587e32f5e8e8f7c8b30dd8050f37e247e49f))
* don't recalculate collections from empty join table, refresh dashboard on analysis complete ([18d2733](https://github.com/bbidwell85/totality/commit/18d27332b0fd4a6fc9cf9cf579a66c162798c946))
* fetch Plex mood tags via per-mood-tag endpoint ([17ea67b](https://github.com/bbidwell85/totality/commit/17ea67b6cb9334242371ecd76bd318c04ae7fa76))
* filter tag sync panel to only show supported providers ([06bab74](https://github.com/bbidwell85/totality/commit/06bab74bab3d0e5ded89729d3c66d7139ed11e53))
* increase Tag Sync panel opacity from 75% to 90% ([1bc480f](https://github.com/bbidwell85/totality/commit/1bc480f4a3c5bc221c7fda8cab06ff363688696e))
* move MoodSyncPanel outside dashboard-only block ([1d03b67](https://github.com/bbidwell85/totality/commit/1d03b672503490c9b7208c3860c80af1df56deab))
* optimize mood sync — count queries, shared utils, reduced memory ([3f43fb7](https://github.com/bbidwell85/totality/commit/3f43fb7e446d2c27245396a6a24b19cf0118de55))
* preserve mood data during rescans with COALESCE ([351289d](https://github.com/bbidwell85/totality/commit/351289d5a8638698951b639fd50e570385d54e14))
* QA architecture — transactions, debounce, safety guards ([e38d6a8](https://github.com/bbidwell85/totality/commit/e38d6a80519fc9b27311d53b203b35e454f8525e))
* redesign MoodSyncPanel to match WishlistPanel patterns ([3ba3c4d](https://github.com/bbidwell85/totality/commit/3ba3c4dc2d023bc4793e4c967d58d4a501fcb80f))
* remove broken recalculateCollectionStats, add library:updated listener ([8814974](https://github.com/bbidwell85/totality/commit/8814974c6d8b0760d73ba381b0aa2ca53025c149))
* replace field tabs with radio buttons, fix genre label text ([d001d61](https://github.com/bbidwell85/totality/commit/d001d619c8c1c4e883020c375bb7960afd41e55c))
* replace Music icon with Tags icon for Tag Sync panel ([42d4562](https://github.com/bbidwell85/totality/commit/42d45622149a889e3d700951c5fce3399309f39b))
* resolve FTS tokenizer and orphan index errors in MM5 write ([42ab98e](https://github.com/bbidwell85/totality/commit/42ab98e00e2945be82bf4b823d08cd3db842173e))
* revert COALESCE on mood upsert — rescans must reflect actual data ([66ee06c](https://github.com/bbidwell85/totality/commit/66ee06cff57a44cc0bd0f6a0790c411a63143c7a))
* set Tag Sync panel opacity to 90% ([8539973](https://github.com/bbidwell85/totality/commit/8539973e92761600e9e1855fc819400e251c412f))
* show sync success in panel after Kodi/MediaMonkey writes ([c5b19ab](https://github.com/bbidwell85/totality/commit/c5b19ab9b1ee1785e71d39fe5cbc7cec7a85a6be))
* split comma-separated moods from MediaMonkey into individual tags ([a9736a1](https://github.com/bbidwell85/totality/commit/a9736a1f08cc30d33e60af55a84a2cec810fbaf1))
* update album track_count and artist counts on track deletion ([9f80c50](https://github.com/bbidwell85/totality/commit/9f80c5055480cde49d05b717e4ff8f03c25f3258))
* update collections inline after movie deletion (no TMDB API calls) ([254fa9c](https://github.com/bbidwell85/totality/commit/254fa9c1155ae11a27158eceda5ed5b465450e37))
* update collections inside deleteMediaItem, not in caller ([7d9618b](https://github.com/bbidwell85/totality/commit/7d9618b12bec70eea726e972bf58be27448e969f))
* update local DB after mood sync to reflect changes in comparison ([432949d](https://github.com/bbidwell85/totality/commit/432949d59465b07b4caae5266cc6ef28da9bdaa6))
* update series completeness inline instead of deleting it ([90da795](https://github.com/bbidwell85/totality/commit/90da795898e826d17f629f014fb8be9cdecbc59e))
* update write log messages from "mood updates" to "tag updates" ([a41cba4](https://github.com/bbidwell85/totality/commit/a41cba42886334da7f8c32265dac3533afdd8583))
* use bg-card/95 for Tag Sync panel background tint ([8827c9f](https://github.com/bbidwell85/totality/commit/8827c9fb3e3dd6de18c43baddc5f93e650b29af8))
* use theme card color at 90% opacity for Tag Sync panel ([3a3dc1a](https://github.com/bbidwell85/totality/commit/3a3dc1a1f828d6f5009c932182851c29cd036cc1))
* validate collection ownership during orphan cleanup ([bea616b](https://github.com/bbidwell85/totality/commit/bea616b0eff5b41df657609357834f61bad65bde))

### [0.3.1](https://github.com/bbidwell85/totality/compare/v0.3.0...v0.3.1) (2026-03-26)


### Features

* notifications system, TopBar modernization, and UI refinements ([3b0509c](https://github.com/bbidwell85/totality/commit/3b0509cfee15160aabad3dfe53fb3a09ca3e5f07))


### Bug Fixes

* multiple library view and dashboard bug fixes ([7244f5d](https://github.com/bbidwell85/totality/commit/7244f5d11f6f9d247c950745a511ad9be9525cb9))
* switch coverage provider from v8 to istanbul ([d567bae](https://github.com/bbidwell85/totality/commit/d567bae70e7631f5cc90ff34992b772548425ce5))

## [0.3.0](https://github.com/bbidwell85/totality/compare/v0.2.3...v0.3.0) (2026-03-22)


### Features

* major dependency upgrades — Electron 41, Vite 6, ESLint 9 ([22f4eda](https://github.com/bbidwell85/totality/commit/22f4edaf8e0ece79856126bd4a265817c184547d))
* migrate to Tailwind CSS 4 and fix library scrollbar styling ([b757501](https://github.com/bbidwell85/totality/commit/b7575017c8e1d8b7380a842ba800618aaf14e916))
* quality scoring overhaul, preference persistence, and UI improvements ([56a3343](https://github.com/bbidwell85/totality/commit/56a3343b31fe87754b09122366ca887be6363edb))

### [0.2.3](https://github.com/bbidwell85/totality/compare/v0.2.2...v0.2.3) (2026-03-21)


### Bug Fixes

* resolve TypeScript build errors across all platforms ([85aa558](https://github.com/bbidwell85/totality/commit/85aa5582e3f222eceb6123f59a32c8fa9a3878df))

### [0.2.2](https://github.com/bbidwell85/totality/compare/v0.2.1...v0.2.2) (2026-03-21)


### Features

* major UI consistency overhaul, search navigation, and UX improvements ([a44b04c](https://github.com/bbidwell85/totality/commit/a44b04ce9ad3092f32d14529b28ffea5184d71cd))
* major UI polish, bug fixes, security audit fixes, and memory optimization ([ce7f1d5](https://github.com/bbidwell85/totality/commit/ce7f1d5cc748181d184aae21a31e2e944da333d3))

### [0.2.1](https://github.com/bbidwell85/totality/compare/v0.2.0...v0.2.1) (2026-03-18)


### Bug Fixes

* resolve NOT NULL constraint failures in collection/series analysis and AI panel reactivity ([122683c](https://github.com/bbidwell85/totality/commit/122683cca1e0e521d1e99fb22512099301ec973b))

## [0.2.0](https://github.com/bbidwell85/totality/compare/v0.1.19...v0.2.0) (2026-03-17)


### Features

* add AI music tools, security audit fixes, faster startup, and UI improvements ([d498c6d](https://github.com/bbidwell85/totality/commit/d498c6d32c4c5c29c3655e488416b87e5928fe99))
* enhance AI chat, add verbose logging, and expose file logging settings ([6380def](https://github.com/bbidwell85/totality/commit/6380def3b190eb238f2682c4d82e6527b31c7f85))
* improve AI assistant, fix quality scoring, and clean up stale Plex items ([f9ac451](https://github.com/bbidwell85/totality/commit/f9ac4515ce45ff652f1d04714c47c63de7532260))
* replace Claude AI with Gemini, add TMDB search tool, and optimize token usage ([af6628a](https://github.com/bbidwell85/totality/commit/af6628aa77e2f2f2717f1b44920f1e12ea3089ea))

### [0.1.19](https://github.com/bbidwell85/totality/compare/v0.1.18...v0.1.19) (2026-02-20)


### Features

* add codec efficiency UI and correct AV1 default to 2.5x ([688e51f](https://github.com/bbidwell85/totality/commit/688e51f714f87ece7f6657ec8559b2f8b25d9faf))
* add copy-to-clipboard button for Handbrake extra options ([1ce98f7](https://github.com/bbidwell85/totality/commit/1ce98f74c2fc8363e8a9cb741be8ac9287d5e785))
* add item count stats bars to Movies and TV Shows views ([451d678](https://github.com/bbidwell85/totality/commit/451d6785aed5ce9550c736a656857c710e7f217d))
* add sort title support, fix Emby collections, and scope completeness by source ([fbf1c9c](https://github.com/bbidwell85/totality/commit/fbf1c9c2bafde18cf51426ed241a6ac051106a63))
* add task queue persistence (H3) and file-based logging (M5) ([d32db18](https://github.com/bbidwell85/totality/commit/d32db180aa2ac5c2036fc8b717fc2659eec1ce42))
* auto-complete wishlist items when library content is added or upgraded ([70aa951](https://github.com/bbidwell85/totality/commit/70aa9515ea9d905a3c8fc15440e713427d1c2f3d))


### Bug Fixes

* add Zod validation to all unvalidated IPC handlers ([4071c8c](https://github.com/bbidwell85/totality/commit/4071c8c5ef9d4ba20396c8dba4c42644899aae29))
* address remaining medium-priority production findings ([b8580c0](https://github.com/bbidwell85/totality/commit/b8580c0f647cec2fe04916cc60f4cd47e8118675))
* bugs, security, performance, and infrastructure fixes from full audit ([00d0aab](https://github.com/bbidwell85/totality/commit/00d0aabe36b2a5b39637de52ea09ede5d6a32a0f))
* completeness panel stats now account for dismissed items and EP/Singles toggle ([34200a9](https://github.com/bbidwell85/totality/commit/34200a97197ccf70d70088467c5b9ceabe563288))
* consolidate Quality settings tab — move codec efficiency into Video Quality card, slim threshold bars ([7c163f7](https://github.com/bbidwell85/totality/commit/7c163f7b8cfbbf6dad60ed0ff4bad31bdc59398d))
* correct Emby/Jellyfin video bitrate to exclude audio from container bitrate ([079df25](https://github.com/bbidwell85/totality/commit/079df2583ce6d52f6d31c53bca1ccda08cf87c1a))
* harden security, performance, and reliability ([6565ae4](https://github.com/bbidwell85/totality/commit/6565ae4a39468e283974510c4633db99151cd295))
* live-update dashboard and completeness panel when EP/Singles settings change ([0e91a26](https://github.com/bbidwell85/totality/commit/0e91a26595780534d3b54b8ddec75268c1f5fddd))
* low-priority hardening (symlink check, query limit) ([3812979](https://github.com/bbidwell85/totality/commit/38129794e4a225102ad35d26cce5cd9ccc7478c2))
* move EP/Singles filtering server-side and add live settings refresh ([b863056](https://github.com/bbidwell85/totality/commit/b8630567a8a73a6f6c9de85cbdacf7e858477782))
* split MediaBrowser into view components, improve network detection, remove dead code ([baceca5](https://github.com/bbidwell85/totality/commit/baceca55c41486d968885ae8cfeac0814e30ee20))

### [0.1.18](https://github.com/bbidwell85/totality/compare/v0.1.17...v0.1.18) (2026-02-16)


### Features

* add source type and codec dedup to version labels, per-source scan button, and video bitrate display ([bc667e8](https://github.com/bbidwell85/totality/commit/bc667e8c2d14637f03eb32c678f89701e2d034f5))
* log multi-select with copy, consistent icons, and external link handling ([897c33a](https://github.com/bbidwell85/totality/commit/897c33ada6e37c13ab55e580fd70bf945e56b460))
* multi-version grouping for Kodi/local providers, minimize to tray, and quality fixes ([ba4edf3](https://github.com/bbidwell85/totality/commit/ba4edf312d14189a9df72cd8fcc4216e83528be3))
* multi-version tracking with smart edition naming and Linux sandbox fix ([b35108c](https://github.com/bbidwell85/totality/commit/b35108cf9bdf9c096f8d36af50d56042905e01a0))
* open Plex login and TMDB link in default browser ([e860b82](https://github.com/bbidwell85/totality/commit/e860b827c2e7cf6432f34a4a3edf154a57614e8f))
* per-version split scores, deduplicate MediaDetails modal, and UI polish ([cd608d7](https://github.com/bbidwell85/totality/commit/cd608d7e1935478b6778bc84fdf299c65112c83f))


### Bug Fixes

* match completeness panel dropdowns to app-wide select styling ([ece74fa](https://github.com/bbidwell85/totality/commit/ece74faceac79892b3b82422f5c200d4aa845b2d))
* resolve TypeScript error in LocalFolderProvider source type check ([8aa600a](https://github.com/bbidwell85/totality/commit/8aa600a6a7eda8c5af8636b814e4b63b684ee6c3))
* static axios imports and dashboard collections threshold ([4c3402e](https://github.com/bbidwell85/totality/commit/4c3402e603844808692a9af1392cb034420d035d))
* use video-only bitrate instead of container bitrate and add General settings tab ([5113b4a](https://github.com/bbidwell85/totality/commit/5113b4ae1256aac9c4b095aca44d18b0a3b9f1c1))

### [0.1.17](https://github.com/bbidwell85/totality/compare/v0.1.16...v0.1.17) (2026-02-13)


### Bug Fixes

* use explicit NSIS artifact name to prevent auto-update 404 ([e211634](https://github.com/bbidwell85/totality/commit/e211634272e55daf73a816e41a3a035826d121f3))

### [0.1.16](https://github.com/bbidwell85/totality/compare/v0.1.15...v0.1.16) (2026-02-13)


### Features

* add server-side pagination for movies/albums, dashboard improvements, and library enhancements ([3017f28](https://github.com/bbidwell85/totality/commit/3017f28d166de967b4662d18f0a1cdbeade3e20f))


### Bug Fixes

* add missing pagination filters and server-side artist pagination ([7a002d3](https://github.com/bbidwell85/totality/commit/7a002d3b38fb2fadd5e620f333533b7e37b2fe94))
* allow auto-update checks in dev mode for testing ([f5f6389](https://github.com/bbidwell85/totality/commit/f5f6389a277a39f2423e8b665d87de3b468077c9))
* handle hyphenated AC-3 codec in audio quality scoring ([61410eb](https://github.com/bbidwell85/totality/commit/61410ebc6acbaf066cc565ff548ae0999c9857f8))
* modal overlay z-index, missing filter validation, collections filter, and cleanup ([40f38aa](https://github.com/bbidwell85/totality/commit/40f38aa44ded5d64a0607a24d781b42264dfc16d))

### [0.1.15](https://github.com/bbidwell85/totality/compare/v0.1.14...v0.1.15) (2026-02-11)


### Features

* add auto-update with electron-updater and GitHub Releases ([3f0a6ab](https://github.com/bbidwell85/totality/commit/3f0a6ab7c4525e5cab14efa33a5db6dd480f9444))


### Bug Fixes

* deduplicate concurrent getLibraries calls, return empty on timeout ([7eb201d](https://github.com/bbidwell85/totality/commit/7eb201d53d9d4fcb4f89f472b960ffdaa43c7cab))
* deduplicate Plex error logging, redact IPs, fix triple FFprobe log ([ad6a07e](https://github.com/bbidwell85/totality/commit/ad6a07e4ed0d2931464ce5379ceb759eca6d09e2))
* try all Plex connections before failing, show friendly error message ([8fe0bf5](https://github.com/bbidwell85/totality/commit/8fe0bf5e156621db0fb3aa91f22053af254caa69))

### [0.1.14](https://github.com/bbidwell85/totality/compare/v0.1.13...v0.1.14) (2026-02-11)


### Features

* enrich log exports with diagnostics, silent failure warnings, and scan summaries ([fa9d47d](https://github.com/bbidwell85/totality/commit/fa9d47dbab4b2b64797fb3acef8685fa2c3a5098))
* include connected sources and server versions in log exports ([ce69c46](https://github.com/bbidwell85/totality/commit/ce69c464ddcb85b26068303f925b31c1a0fb82c0))


### Bug Fixes

* handle HTTP 303/308 redirects in FFprobe download ([89e8aab](https://github.com/bbidwell85/totality/commit/89e8aabc5a6234439fd6b0d413e7910f417fcfb3))
* hide FFprobe uninstall button for system-installed FFprobe ([cdedb05](https://github.com/bbidwell85/totality/commit/cdedb05e721c56e673e82694c37f839b463a53ec))
* Kodi music scan now responds to cancellation from activity monitor ([6d55522](https://github.com/bbidwell85/totality/commit/6d555220c7a9540ad26e59f2b519fc19562b095e))
* Kodi scan now responds to cancellation from activity monitor ([c44f350](https://github.com/bbidwell85/totality/commit/c44f3503dc5ba142ec632e60a30315248bfe4f46))
* paginate Plex API calls to avoid locking PMS database ([98e4d28](https://github.com/bbidwell85/totality/commit/98e4d289697637e2bf1dcc805e749f861adfa491))
* redact personal information from logs and exports ([d0d3cab](https://github.com/bbidwell85/totality/commit/d0d3cab175bbcb2c2663c2fb0c89507c4d8cb957))
* redact remaining file paths, URLs, and credentials from all log statements ([97b7997](https://github.com/bbidwell85/totality/commit/97b79972f674e686592448fa1600e1364a62f425))
* sanitize home directory from log entries to prevent username leaks ([ed17ace](https://github.com/bbidwell85/totality/commit/ed17ace531a32a5ad1b2c1b61e975d80d52ec607))
* serialize concurrent getLibraries calls in KodiLocalProvider ([4662fa1](https://github.com/bbidwell85/totality/commit/4662fa1242d10f38d9d25e0c97dd7e3a72bb5beb))
* treat task cancellations as cancelled not failed, handle Kodi DB not ready ([dd68c4e](https://github.com/bbidwell85/totality/commit/dd68c4e64bad2316d882bc72763d2eae35196b08))

### [0.1.10](https://github.com/bbidwell85/totality/compare/v0.1.9...v0.1.10) (2026-02-08)


### Bug Fixes

* dashboard columns now fill full height, add screenshots to README ([77ef429](https://github.com/bbidwell85/totality/commit/77ef4292363a7f988cce2abb1b6bea2212ad224b))

### [0.1.9-beta.0](https://github.com/bbidwell85/totality/compare/v0.1.8...v0.1.9-beta.0) (2026-02-07)


### Bug Fixes

* use full Developer ID Application identity for macOS signing ([5958a20](https://github.com/bbidwell85/totality/commit/5958a20d0f94fc4609eb7d7158c7c5ae3e03adbb))

### [0.1.8](https://github.com/bbidwell85/totality/compare/v0.1.7...v0.1.8) (2026-02-07)


### Features

* filter Dashboard content by selected source ([5627f0a](https://github.com/bbidwell85/totality/commit/5627f0abda6eaa407ba6cb3216ee435cc4f3c9f0))


### Bug Fixes

* join quality_scores table in getMediaItems for upgrade icons ([c101396](https://github.com/bbidwell85/totality/commit/c10139656a179bdff79b4c4d5c8ed1fbc7edcf53))

### [0.1.7](https://github.com/bbidwell85/totality/compare/v0.1.6...v0.1.7) (2026-02-06)


### Features

* add Zod validation to critical IPC handlers ([5552d58](https://github.com/bbidwell85/totality/commit/5552d586d6156dfc499c714b67d94ac33acf9d15))
* implement strategic performance improvements ([a8be43d](https://github.com/bbidwell85/totality/commit/a8be43db25d4b8e364f87c032bd6e19dc7a3b198))


### Bug Fixes

* add request timeouts to TMDB and Plex API calls ([3ea9231](https://github.com/bbidwell85/totality/commit/3ea923137876f5261069056bfabd6980af9c9007))
* replace error: any with error: unknown across codebase ([9f84c0c](https://github.com/bbidwell85/totality/commit/9f84c0cbb2f5795419c51e0bcd3e381fb455e437))
* resolve all ESLint warnings with proper TypeScript types ([4c7af4b](https://github.com/bbidwell85/totality/commit/4c7af4b798efb73226e4fc6188b64e06d76473e9))
* resolve database service compatibility issues ([613902b](https://github.com/bbidwell85/totality/commit/613902b414576cb9222ad6265e92bc57e00f3bc9))
* resolve memory leaks in LiveMonitoringService ([99a69e3](https://github.com/bbidwell85/totality/commit/99a69e336ca1c2d82eb61efbd0664c20dc992e20))
* **security:** prevent path traversal and restrict shell.openExternal URLs ([51f63c1](https://github.com/bbidwell85/totality/commit/51f63c11fd459940149178fdb5c99561dba00cfe))

### [0.1.6](https://github.com/bbidwell85/totality/compare/v0.1.5...v0.1.6) (2026-02-06)


### Features

* UI improvements for theming, dashboard, and search ([c69cb87](https://github.com/bbidwell85/totality/commit/c69cb87cfe1805e09cda1d6640c4303d464cb2a5))

### [0.1.5](https://github.com/bbidwell85/totality/compare/v0.1.5...v0.1.5) (2026-02-03)


### Bug Fixes

* externalize chokidar and fsevents for macOS CI builds ([1c7188e](https://github.com/bbidwell85/totality/commit/1c7188ecf6937e45a457539788cf0547d56b7c16))
* resolve TypeScript strict mode errors for CI builds ([dceb7b4](https://github.com/bbidwell85/totality/commit/dceb7b4f143a9fd1c62734b5d2768bd22d2d13dd))

### [0.1.4](https://github.com/bbidwell85/totality/compare/v0.1.5...v0.1.4) (2026-02-03)


### Bug Fixes

* resolve TypeScript strict mode errors for CI builds ([dceb7b4](https://github.com/bbidwell85/totality/commit/dceb7b4f143a9fd1c62734b5d2768bd22d2d13dd))

### [0.1.3](https://github.com/bbidwell85/totality/compare/v0.1.5...v0.1.3) (2026-02-03)

### [0.1.2](https://github.com/bbidwell85/totality/compare/v0.1.5...v0.1.2) (2026-02-03)

### 0.1.1 (2026-02-03)


### Features

* add keyboard navigation infrastructure (disabled by default) ([7e63f2b](https://github.com/bbidwell85/totality/commit/7e63f2b846040ee9f30318894435dbdc79b8be32))
* redesign settings tabs and add smooth queue drag-and-drop ([5a7154e](https://github.com/bbidwell85/totality/commit/5a7154e38bfaa5674e6b17f173169de6b0619852))
