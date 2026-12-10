# SNAPSHOT

Last updated: 2026-12-08. Upstream phantomptr/ps5upload v13.1.23 / b915e3ab.

The Rust engine and React client retain this fork's PKG output folder and installer.
Convert Games now opens the Zstd NAS converter; Workshop remains alongside it.
PKG Installer (screens/PkgInstaller) shows one card per game (game, updates, DLC) grouped by
client/src/lib/pkgGroups.ts, with kind chips, Missing/Installed/Everything, sort and grouping
kept per browser, and the PS5's install status on every row ("On PS5" instead of Install).
Install queues in place through the pkgLibrary store (no hand-off to /send); headers are read
first and names come from their TITLE.
There are no LZ4 packing controls: upstream 12.5.0's LZ4 options are hidden and inert (ZSTD_ONLY in
FpkgConvert/ImageOptions.tsx), and fpkg_api refuses ampr_lz4 on /api/exfat/build and /api/folder/build.
Workshop defaults to Zstd packs; the engine's tested runtime is upstream's ampr-emu-ng 0.4.1
(zstd_packs.rs, release SHA-256 verified). Existing LZ4 readers remain to support existing files and archives.

The current PS5-LZ4-NAS backend is vendored at vendor/ps5-lz4-nas from 6e580691 (full tracked source tree).
Local patches restrict packing to Zstd, select level 5 by default and bind HTTP to loopback.
The combined web UI image installs Forge 0.6.2 (static Linux CLI, SHA-256 pinned) and builds ampr-emu-ng
ae5e1d1 (v0.5.2, Rust 1.100.0, payload SDK v0.45),
including corresponding runtime source and licenses. The engine proxies /api/nas-zstd
and its subpaths to private port 19124 under its existing access guard (19114 is the engine's HTTPS since upstream 13.x). Binary downloads
stream through a bounded channel; HTML API/store links retain reverse-proxy prefixes.
A Python supervisor manages the engine, NAS request agent and private UI together.

Mount /ps5 read-only for originals, /zstd writable for outputs; state is in
/data/ps5lz4 on the existing data volume. Never share a state directory with a second
standalone converter worker. engine/compose.yaml documents the mounts.

Docker is the only automatic build workflow. The old LZ4-only watcher has been removed.
Local checks: TypeScript, Vite, Python codec/default/source-retention tests, UI script
syntax. The cloud sandbox can run the Rust tests (BearSSL is vendored in third_party/bearssl since upstream 13.x; build ps5upload-unrar first for the RAR tests; IPv6 and hub tests fail only for lack of IPv6 there). Fork routes sit sorted in mcp/catalog_routes.rs; api/openapi.json comes from ps5upload-apidoc.

Trail-code 0.29.0: refreshed local code map (3555 files), with current Zstd-only
learnings in .trail/learnings. The generated map stays in ignored .trail/cache/.

2026-11-12: merged upstream 12.4.12 (streaming tar/Zstd upload, audit fixes, media
playback and cross-user save restore fixes). Ported the per-codec NAS queue/report
fix: an old LZ4 report cannot mark a new Zstd request done. The previous combined
Docker build (104e2d41, run 43004788346) completed successfully.

Validation for the update: TypeScript and 91 converter/queue UI tests passed;
five NAS Zstd tests passed, including the cross-codec report regression.

Mounted Zstd library discovery: nas-supervisor.py includes the configured Zstd output
in PS5UPLOAD_BROWSE_ROOTS and PS5UPLOAD_COLLECTION_ROOTS when it exists, retaining
older docker-run deployments' other roots. Collection merges these extra local roots
with saved roots on read, ignoring missing folders and duplicates. Preferences and
game files are not rewritten. Compose accepts PS5UPLOAD_ZSTD_PATH for its /zstd bind.
configure-zstd-folder.py adds that bind to a named docker-run NAS updater once,
without executing it or replacing an existing different /zstd mapping.

2026-11-13: applied the upstream v12.4.12..v12.4.14 delta, preserving the fork
Zstd converter, mounted library roots and Docker-only automatic workflow policy.
Includes larger cheats, download timestamp preservation and the revised Share page.
Trail build/ask was attempted but automatic review blocked its external telemetry;
this session used local source inspection and checks instead.

Validation: TypeScript and Vite production build passed; 53 focused Share/API/queue
tests and 11 Python NAS tests passed. Workflow triggers remain Docker-only.
Rust and full Docker verification run in GitHub Actions.

2026-11-13: imported all tracked PS5-LZ4-NAS source at 6e580691, including
installer scripts, receiver overlay, tests, tools, notices and reference workflows.
Updated the combined runtime build to 0a5670a (merged read-priority/KCD2 fix),
matching the standalone image. Vendored workflows remain inactive below vendor/.
Removed the remaining LZ4 card from the compression dialog; invalid choices leave
Zstd selected. API and CLI continue to reject LZ4 packing. Dashboard default is 5.
README now presents the NAS fork with bundled upstream example screenshots,
installation/mount instructions and credits; the full upstream guide is retained
as UPSTREAM_README.md. Screenshots are labelled upstream previews, not live NAS data.
Docker CI checks Python and UI policy regressions before publishing the web UI.
Validation: 11 integration tests + 15 imported Python tests passed (7 binary/tool
integration tests skipped), plus both imported Node UI suites and shell/JS/Python
syntax checks. Full runtime compilation and image validation run in Docker CI.

2026-11-14: merged v12.4.18: fixed-port router diagnostics for Play Together and
persistent Tailscale pause when the console is offline. Version files synced to
12.4.18. Fixed the estimate test fixture (kind is required for packed inputs),
which blocked verify-nas and therefore web UI publication in run 43482308835.
Current combined runtime is ampr-emu-ng 0.4.0 (920e917), Forge 0.5.5.
