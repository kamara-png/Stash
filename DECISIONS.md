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

## M4 — Artwork

- **Artwork travels with the game**: `Game.artwork` is filled by one extra
  query in `list_games`/`get_game` instead of a separate `get_artwork` command,
  which keeps the command list close to the spec and the UI to one round trip.
- **Key storage**: `keyring` 4 with the `v1` feature (Windows Credential
  Manager). If the credential store fails, the key goes into the settings table
  under `sgdbApiKeyFallback`; `sgdb_key_status` reports which source is used
  without ever returning the key itself. The key is never logged, exported or
  sent anywhere except steamgriddb.com.
- **rustls provider**: reqwest is built with `rustls-no-provider` and the ring
  provider is installed at startup. aws-lc-rs (the rustls default) needs CMake
  and NASM on Windows; ring builds with the MSVC toolchain alone. This keeps
  the "reqwest with rustls" requirement.
- **set_artwork source**: `{ type: "sgdb", remoteId, remoteUrl }` or
  `{ type: "local", path }`. SGDB URLs are validated against `*.steamgriddb.com`
  before download so the frontend can never make Stash fetch an arbitrary URL.
- **Paging**: the SGDB API returns 50 images per page while the picker shows 24;
  a requested offset is mapped onto the API page and sliced inside it, so no
  item is skipped or repeated.
- **Thumbnails**: the 300x450 grid thumbnail is saved as PNG
  (`grid_thumb.png`); original artwork bytes are stored unchanged.
- **Queue**: a semaphore (3 permits) plus an in-flight set keyed by game id.
  Network failures leave `metadata_status = 'pending'` so the game is retried;
  non-network failures mark it `error`.
- **Add Game live search**: the first SGDB match is selected by default, and up
  to 5 matches get cover thumbnails fetched in parallel.
- **Steam AppID**: only an exact name match after normalisation is accepted;
  otherwise it stays null as specified.

## M5 — News

- **RSS parser**: the `rss` crate (allowed alternative to quick-xml) parses
  Google News. RSS item ids are a stable hash of the item link.
- **Steam fallback**: a game with `news_source = 'steam'` but no Steam AppID
  uses the Google News feed, since the Steam news endpoint needs an app id.
- **Source labels**: official Steam announcements are labelled "Steam" and
  flagged Official; everything else keeps its `feedlabel` (the outlet).
- **Refresh rules**: startup and the six-hour background loop refresh games
  older than six hours; opening a Game Page calls `refresh_news(id)`, which the
  backend only acts on when the cached news is older than one hour.
- **Concurrency**: at most two news requests at once, spaced at least one second
  apart by a shared clock. The background loop waits while a game is running.
- **Unread badge**: the library dot is `unread official news from the last seven
  days`, exposed as `Game.unreadNews` filled by the command layer.
- **Offline**: feed errors are logged to `news_fetch_log` and the cached items
  stay visible with a "Last updated …" note; nothing is deleted on failure.
- **Pruning**: after each fetch only the newest 30 items per game are kept.
- **News is plain text**: summaries come from `news_clean`, which strips
  BBCode, HTML, entities and placeholders. Feed content is never inserted as
  HTML.

## M6 — Controller and Big Picture

- **Focus registry**: a module-level singleton with `useSyncExternalStore`,
  not React context, so the gamepad loop and pages share one current focus.
  Components opt in with `useFocusable`.
- **Spatial scoring**: primary axis distance + 2.5 × off-axis misalignment,
  multiplied by 0.75 for candidates in the same group. Explicit overrides are
  supported per element. The algorithm is pure and unit tested.
- **Tab / Shift+Tab** move between groups (sections), not individual items.
- **Menu button** opens a main menu modal containing Big Picture, Library, News
  and Settings. This satisfies both the button table ("Menu: main menu") and
  the Big Picture requirement ("toggle from the Menu button").
- **Big Picture** scales tokens (`--scale` 1.25, `--card-scale` 1.4) and puts
  the window in fullscreen; leaving it restores the window.
- **On-screen keyboard** reuses the focus system (group `osk`): A types, B
  deletes, Y adds a space, Menu confirms, exactly as specified. A Shift key lets
  API keys keep their original case.
- **Glyph detection**: Xbox unless the gamepad id matches Sony markers
  (DualSense/DualShock/PlayStation/`Wireless Controller`/vendor 054c); ids that
  mention Xbox or Microsoft are excluded first. The Settings override
  (Auto/Xbox/PlayStation) wins.
- **Rumble** uses `vibrationActuator.playEffect("dual-rumble")` when present,
  and only on Play, respecting the vibration setting.
- **Cursor**: hidden via CSS in controller mode; the ring is suppressed in
  mouse mode by CSS rather than by conditional classes.
- **Gamepad loop** stops (state reset) when the window is hidden, unfocused or
  no pad is connected, keeping idle CPU near zero.
- **Known gap**: the main lists, actions, modals and OSK are navigable, but not
  every text field in Properties is wired to the on-screen keyboard yet.

## M8 — Packaging and self-updates

- **Installer**: NSIS, per-user. Verified on this machine: silent install,
  launch and clean uninstall all succeed. A run on a separate clean Windows 11
  PC remains a manual check.
- **Icons**: placeholders from the Tauri template (noted in the README).
- **CI**: `tauri-action` on `v*` tags builds, signs and publishes the GitHub
  Release, which is the download link on the Releases page.
- **Updater** (stretch goal, requested by the owner): `tauri-plugin-updater`
  plus `tauri-plugin-process` for the restart. Endpoint:
  `https://github.com/kamara-png/Stash/releases/latest/download/latest.json`.
  The UI exposes it in Settings → About as "Check for updates", showing the
  version, download progress and an install-and-restart action.
- **Signing keys**: generated with `tauri signer generate`. The public key is in
  `tauri.conf.json`; the private key lives in git-ignored `src-tauri/updater.key`
  and must be copied to the repository's `TAURI_SIGNING_PRIVATE_KEY` secret and
  then kept somewhere safe.

## M7 — Tray, settings and polish

- **Tray menu is rebuilt** after every launch, session end and library import
  because Tauri menus are static once attached; this keeps the five recent
  games current.
- **First hide-to-tray notice** is a one-time native dialog (flag
  `trayNoticeShown`), since the notification plugin is not in the allowed
  plugin list.
- **Backups** use `VACUUM INTO`, which produces a consistent snapshot even with
  WAL active, and keep the five newest files.
- **Export/import format** is versioned JSON: games, sessions and settings.
  Secrets (any key containing key/secret/token) are excluded. Import merges,
  skips duplicates by id or launch target, keeps session ids where free,
  recomputes per-game totals from sessions, and marks imported games
  `pending` so artwork can be re-fetched (artwork files are not exported).
- **Start with Windows** toggles the autostart plugin's login entry.
- **Library virtualization** is row-based with the fixed `--card-width` token,
  using `@tanstack/react-virtual` against the main scroll container
  (`scrollMargin` accounts for the header and filter bar above the grid).
- **Pause while gaming**: decorative animations pause via CSS, the news
  scheduler waits, and the gamepad loop already stops when the window is
  unfocused. The process watcher keeps running because it is timing the game.
- **"This week"** in Settings' default sort options refers to the same rolling
  seven days as the stats.

## API verification (checked 2026-12-10 against live endpoints / official docs)

- **SteamGridDB**: live docs are at `https://www.steamgriddb.com/api`. The
  base URL is **`https://www.steamgriddb.com/api/v2`**: `steamgriddb.com`
  301-redirects to `www`, so the www host is called directly. Verified with a
  live key: `/search/autocomplete/portal` returns results, and a double slash
  (`/autocomplete//portal`) returns 404, so search terms are pushed onto a
  path without a trailing slash. Auth is `Authorization: Bearer <token>`. Endpoints and query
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
