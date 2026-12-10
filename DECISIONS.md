# Decisions

Ambiguities resolved while building Stash. Update this file whenever a choice is
made that is not dictated by the build prompt.

## M1 — Foundation

- **Scaffold**: created with `create-tauri-app@4.7.5`, `react-ts` template, Tauri 2,
  npm. Package/Cargo names changed from `tauri-app` to `stash`; library crate is
  `stash_lib`.
- **Router**: `HashRouter` instead of `BrowserRouter`. Tauri serves the frontend
  from a custom scheme; hash routing avoids 404s on refresh and deep links.
- **Single SQLite connection**: wrapped in `std::sync::Mutex` and shared via
  `tauri::State`. Commands are short and SQLite serialises writes, so one
  connection avoids pool overhead. The process watcher (M3) will use the same
  guard rather than opening a second connection.
- **Full schema up front**: migration 1 creates every table and index from
  section 5, even those only used in later milestones. This keeps later work to
  queries and commands, and avoids risky ALTER TABLE migrations.
- **Corrupted database**: on open failure the file is moved to
  `stash.db.corrupt-{timestamp}`, the newest `backups/*.db` is restored if one
  exists, otherwise a fresh database is created. A toast will be added in M7.
- **Custom title bar**: window decorations are off. The window controls call
  Tauri APIs directly; only the permissions actually used are granted.
- **CSP**: strict by default. `ws://localhost:*` and `ws://127.0.0.1:*` are
  allowed solely so Vite HMR works in development; the shipped app makes no
  outbound browser connections. `style-src` includes `'unsafe-inline'` because
  React sets inline style attributes.
- **Fonts**: variable-weight Inter and Space Grotesk (latin + latin-ext woff2)
  downloaded from Google Fonts at build time and committed under
  `src/styles/fonts`. No network requests for fonts at runtime.
- **Logging guard**: the non-blocking writer's guard is intentionally leaked so
  it lives for the process lifetime; the app is a single long-lived instance.
- **Exact versions**: `package.json` pins the versions actually installed by
  npm on 2026-12-10. Cargo versions will be pinned to the resolved `Cargo.lock`
  versions after the first successful build.
- **Cargo HTTP**: `src-tauri/.cargo/config.toml` sets `multiplexing = false`.
  Parallel registry downloads fail DNS resolution on this machine; serial
  downloads work. This is machine-specific but harmless elsewhere.

## M2 — Add and launch

- **Cargo deps pinned**: exact `=x.y.z` versions in `Cargo.toml` from the
  resolved `Cargo.lock` (tauri 2.13.0, rusqlite 0.32.1, lnk 0.6.4, windows
  0.62.2, etc.).
- **Argument splitting**: implemented locally in `services/args.rs` instead of
  adding `shell-words`, because no extra library is allowed without a decision.
  Handles quotes, `\"` escapes and trailing backslashes.
- **Admin launch**: uses `windows::Win32::UI::Shell::ShellExecuteW` with the
  `runas` verb (the feature is `Win32_UI_Shell`, not `Win32_System_Shell`).
  Error 740 from a normal spawn also falls back to this path.
- **Shortcut resolving**: `lnk` 0.6.4 with `encoding::WINDOWS_1252` for legacy
  non-Unicode shortcuts; target from `link_target()` with `relative_path()` as
  fallback, args/working dir from `StringData`. `.url` files are parsed as
  `URL=`/`Name=` lines.
- **Title suggestion**: ProductName from the executable's version resource is
  preferred when plausible, otherwise walk up past generic folders. Dotted
  version numbers (`v1.2.3`) are stripped before word splitting.
- **Open install folder**: uses `tauri_plugin_opener::reveal_item_in_dir`, not a
  shell command.
- **GamePatch fields**: `Option` fields mean "leave unchanged"; there is no way
  to explicitly clear a field to null in M2.
- **Drag & drop**: `WebviewWindow.onDragDropEvent` needs no extra capability —
  `core:default` already grants the underlying event permissions. Adding
  `core:window:allow-on-drag-drop-event` breaks the build (no such permission).
- **Multiple files**: each dropped/picked file is queued as a draft and the Add
  Game modal is shown once per draft, with an "Add and continue" counter.
- **Change artwork / Refresh metadata / Detect process**: intentionally
  no-ops in M2; they arrive with M3 and M4.

## M3 — Playtime

- **Session durations** use wall-clock timestamps rather than a monotonic
  clock: the sleep rule is defined in wall time ("gap longer than 5 minutes"),
  and Windows monotonic clocks do not reliably exclude sleep. The live timer in
  the UI ticks from `startedAt`. Durations are clamped to be non-negative so a
  backwards clock can never corrupt totals.
- **Sleep detection** compares the wall clock between polls. On a gap larger
  than 5 minutes the old session ends at its last heartbeat and a new session
  starts if the game is still running; the window is not restored in between.
- **"This week"** means the rolling last 7 days, not a calendar week.
- **14-day chart** attributes each session to the local date it started.
- **URL games without Track process** create no session: there is no process to
  time, so Stash would otherwise record a bogus 60-second session. If the user
  sets Track process for a URL game it is tracked like any other.
- **Outside-launch sessions** never restore the Stash window when they end;
  only games Stash launched itself do (and only if `restoreOnGameClose` is on).
- **Startup repair**: a session resumes only if the game's Track process is
  currently running; otherwise it closes at its last heartbeat. Sessions with
  no Track process are closed.
- **Force quit** kills the tracked process name, the spawned PID and its
  descendants, then asks the watcher to finalise immediately.
- **Process polling** uses sysinfo with processes-only refresh; the watcher
  runs only while a session is active (or the 15-second outside-launch scan
  when that setting is on).

## API verification (checked 2026-12-10 against live endpoints / official docs)

- **SteamGridDB**: live docs are at `https://www.steamgriddb.com/api`. The
  canonical base URL is **`https://steamgriddb.com/api/v2`** (no `www`, unlike
  the prompt). Auth is `Authorization: Bearer <token>`. Endpoints and query
  params confirmed: `/search/autocomplete/{term}`, `/grids/game/{id}`,
  `/heroes/game/{id}`, `/logos/game/{id}`, `/icons/game/{id}` with multi-value
  params (`styles`, `dimensions`, `mimes`, `types`) comma-delimited and single
  params (`nsfw`, `humor`, `types`) as `false`/`static`. Known grid dimensions
  include `600x900`, `342x482`, `660x930`; hero `1920x620`/`3840x1240`. Image
  objects include `id`, `url`, `score`, `style`, `mime`, `width`, `height`.
  Caveat: `style=official` is documented for icons/logos but not for grids
  (which use `alternate`, `blurred`, `white_logo`, `material`, `no_logo`), so
  "prefer official" will only be applied where the style is supported; all
  kinds otherwise select by highest `score`.
- **Steam store search**: `https://store.steampowered.com/api/storesearch/?term=...&l=english&cc=US`
  verified — returns `{ total, items: [{ id, name, tiny_image, ... }] }`.
- **Steam news**: `https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/`
  verified with `appid`, `count`, `maxlength`, `format=json`. Response is
  `{ appnews: { newsitems: [{ gid, title, url, author, contents, feedlabel,
  date, feedname, ... }] } }` and needs no API key.
- **Google News RSS**: `https://news.google.com/rss/search?q=...&hl=en-US&gl=US&ceid=US:en`
  verified — standard RSS 2.0 with `<item><title><link><guid><pubDate>` and a
  `<source url="...">` element carrying the outlet name. It is available, so
  no games need to be forced to `news_source='off'` during build.
