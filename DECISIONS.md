# Decisions

Ambiguities resolved while building Stash. Update this file whenever a choice is
made that is not dictated by the build prompt.

## v0.4.9 (2027-01-02) - game page first-focus lands on PLAY, sturdier launcher-stub playtime

- **First direction lands on the primary action**: opening a game page left
  focus empty, so the first directional press went to the first element in
  reading order (the header). Focus candidates can now be marked `initial`
  (`spatial.ts`/`registry.ts`/`useFocusable.ts`, `initialFocus` on
  `FocusableButton`); with nothing focused, any direction lands on the
  initial candidate. The game page marks PLAY — or CLOSE GAME while the
  game is running — as initial, so the first press always lands there.
- **Next press reaches the panel icons**: plain spatial search from PLAY
  landed on the NEWS/MEDIA tabs below, not the star/game-options icons at
  the panel's bottom-right. PLAY/CLOSE GAME now override Down/Right to the
  favorite (star) button, star overrides Right to game-options and
  Up/Left back to the primary action, and game-options overrides
  Left/Up back to the star.
- **Playtime after launcher stubs exit**: the watcher re-walked the launched
  root's descendants every poll, so a real game spawned by a short-lived
  launcher helper became invisible once the helper exited and orphaned it
  (the Fortnite `gamelaunchhelper.exe` shape; the existing track-process
  remap to `FortniteClient-Win64-Shipping.exe` is unchanged). The watcher
  now remembers every descendant PID+name seen under the root
  (`adopt_descendants`), keeps tracking those PIDs after the parent dies,
  and prunes dead/recycled PIDs by name so a reused PID cannot resurrect a
  session. Outside-launched and URL games still rely on their track
  process name.
- **Bundled game runtimes (user request)**: Windows ships the DirectX core
  runtime but not the legacy June 2010 side-by-side components
  (`d3dx9_43.dll` etc.) older games link, and the VC++ runtime is likewise
  absent on a fresh PC — games normally install both, library games added
  without their installers may not. Stash now bundles Microsoft's official
  installers (dxwebsetup.exe SHA-256-pinned; vc_redist x64/x86 from the
  rolling aka.ms alias, Authenticode-verified in CI instead of a hash) and
  Settings → Game runtimes detects each piece (DLL probes in
  System32/SysWOW64) and installs it elevated only on the user's click,
  mirroring the usbip pattern. dxwebsetup downloads its components from
  Microsoft at install time (the full June 2010 redistributable is a
  ~100 MB self-extractor that first needs extraction; the VC++ exes are
  fully offline). GPU drivers are deliberately not bundled: per-GPU,
  signed, fast-moving, and owned by Windows Update/vendor apps.

## v0.4.8 (2026-12-28) - Stash Input setup errors in plain words, real usbip detection

- **Root cause of the reported "red error text"**: the Controls page claimed
  "Stash detects [the usbip-win2 driver] and explains", but no detection
  existed. On a machine with the driver present but no `usbip.exe` anywhere,
  starting a test failed in VIIPER with `409 Conflict: Failed to auto-attach
  device: exec: "usbip": executable file not found in %PATH%`, which the UI
  printed verbatim in danger red with no next step.
- **Detection**: `InputStatus` now reports `usbipFound` (PATH, then the usual
  usbip-win2 install dirs and next to the bundled sidecar) and
  `usbipDriverInstalled` (`mausbip.sys` on disk). The Controllers status list
  shows the exact missing piece, including the driver-present/tool-missing
  case. When Stash spawns VIIPER it now prepends the usbip directory to the
  daemon's PATH, because the usbip-win2 installer does not reliably add
  itself to PATH and VIIPER execs `usbip` by bare name. A daemon the user
  started by hand keeps its own environment; its failures are mapped to the
  same guidance.
- **Presentation**: raw daemon errors are logged (`tracing::warn`) and mapped
  by `friendly_input_error` (Rust) plus a frontend safety net
  (`friendlyInputError`) to a title + next step. Controls, the game-page
  launch error and the profile editor show an amber guidance panel for these
  setup problems; red is kept for unexpected errors. The permanent
  anti-cheat warnings moved from `--danger` to `--warning`. Game launches
  are unchanged: a Stash Input start failure still launches the game without
  input and toasts the (now friendly) reason.
- **E2E pass on the 0.4.8 build** (live UIA + screenshots; found before
  tagging): the already-friendly backend message missed the frontend
  patterns and fell back to red on Controls — patterns extended and every
  Controls-section start/stop error now renders the guidance panel. Also
  fixed from the same pass: Home showed a lone View-more tile for a
  no-match search (now explains the search/filter is hiding everything)
  and could keep a stale selected game in the header after filtering
  (selection is now validated against the filtered list); Home launch
  errors reuse the friendly panel.
- **Window scaling**: the frameless window had no grabbable borders and a
  900x600 floor, so it looked unscalable despite `resizable: true`. Added
  edge/corner resize grips (`startResizeDragging`) and lowered the
  minimum to 640x420. Layout verified at
  760x520 physical and maximized: title bar fits, content scrolls. First
  E2E drag attempt did nothing: `core:window:allow-start-resize-dragging`
  was missing from capabilities, so the JS call was rejected (and
  swallowed). Permission added; failures now log to the console.
  Double-click-titlebar maximize was dropped: neither a React
  `onDoubleClick` toggle nor Tauri's native drag-region toggle fired under
  synthetic double-clicks in E2E, so the release notes don't claim it. The
  Maximize button (verified) is the way to fill the screen; edge/corner
  drags are verified with real synthetic drags (shrink, grow, and the
  640x420 minimum clamp all followed the pointer).
- **usbip-win2 bundled (user request)**: the upstream signed installer
  (`USBip-0.9.8.1-x64.exe`, BSD-2-Clause, SHA-256 pinned in CI like the
  VIIPER sidecar) now ships inside the Stash installer as a resource.
  Controls shows an "Install usbip-win2 (administrator)" button whenever
  the tool or driver is missing; clicking it runs the bundled installer
  via an elevated `Start-Process -Verb RunAs -Wait` (user can cancel the
  UAC prompt; cancellations map to a friendly message, raw errors only in
  the log). This supersedes the earlier "never bundles its installer"
  stance at the user's explicit request while keeping the
  never-silent/never-elevated-itself properties.

## v0.4.6 (2026-12-25) - bundled SteamGridDB key, artwork out of the box

- **Bundled fallback key**: `secrets::load()` falls back to a key compiled in
  at build time. `build.rs` forwards `STASH_SGDB_API_KEY` (the
  `STEAMGRIDDB_API_KEY` GitHub secret in CI) as `STASH_SGDB_BUNDLED_KEY` via
  `cargo:rustc-env`, so changing the secret invalidates the cached build
  instead of silently shipping a stale keyless binary. A user's own key
  (Credential Manager, then settings fallback) always wins; the bundled key
  only fills the gap so artwork works with zero setup. `secrets::status()`
  reports it as source "bundled", which the Settings indicator and the
  library/add-game key prompts already understand via `hasKey`. Tradeoff
  accepted: the key can be extracted from the binary, all users share one
  quota, and rotating it means shipping a new build. The key itself is never
  committed to the repo; builds without the variable stay bring-your-own-key.
  (The `@tormak/tauri-steamgriddb` wrapper was not used: it still requires
  the caller to supply a key, and targets Tauri v1.)

## v0.4.5 (2026-12-22) - update UX, sleep to tray, resizable popups, per-version What's New

- **One shared updater store** (`src/lib/updater.ts`): the Settings check, the
  drawer button, the bell notification and both popups all read/write the same
  state, so an update found by the silent startup check shows its dot on
  "Check for updates" and its entry in the notification panel with no user
  action. Marking notifications read records the seen version in localStorage.
- **Install modes**: "restart" (existing) and "close" (installs, stops Stash
  Input, exits without reopening) are offered in both the update popup and
  Settings; Close Stash shows "Update and close" only when an update is known.
  On Windows the installer may already exit the app, so the terminal
  relaunch/exit after a successful install is best-effort.
- **Sleep to tray**: hides the window only — no Input stop, no playtime change,
  same as the existing close-to-tray/tray toggle behaviour.
- **Resizable popups**: `Modal` now uses CSS `resize: both` (mouse drag on the
  bottom-right corner) with sensible min/max sizes. The app window itself was
  already `resizable: true` in tauri.conf.json.
- **What's New per version**: notes are keyed by version in WhatsNew.tsx and
  every version after the user's last-seen one (up to current) is listed,
  instead of one hardcoded list being shown for every update. Bump the version
  AND add its CHANGES_BY_VERSION entry together.

## v0.4.4 (2026-12-21) - fit window to screen on startup

- **Window restored fullscreen/oversized after display changes**: a stale
  window-state (`fullscreen: true`, 1920×1080) at 150% scaling restored a
  clamped full-screen window with content cut off at the edges, and the
  config default (1280×800 logical) exceeds a 720p logical display outright.
  Setup now checks the restored window against the current monitor: if it is
  fullscreen or extends outside the monitor, exit fullscreen and fit it to
  92% of the screen, centered. Windows that already fit (including
  maximized) are untouched.

## v0.4.3 (2026-12-21) - Fortnite (Xbox) playtime recording fix

- **Xbox Fortnite never recorded**: the Xbox entry launches via
  `gamelaunchhelper.exe`, a short-lived stub that exits while
  `FortniteClient-Win64-Shipping.exe` keeps running. The v0.4.1 remap only
  covered Epic's `FortniteLauncher.exe` and only new inserts, so launches
  recorded ~20 s and an already-open Fortnite was never picked up by the
  outside tracker (it watches for the helper name). `effective_track_process`
  (insert + update) now remaps the Xbox helper too — gated on the game being
  recognisably Fortnite, since the stub is generic — and migration 6
  retargets existing rows. Verified live: with Fortnite already open, Stash
  opened an `outside` session within 15 s of starting and heartbeats advanced.

## v0.4.2 (2026-12-20) - installer VIIPER lock fix

- **"Error opening file for writing: viiper.exe" on update**: Stash spawns the
  bundled VIIPER server detached, so the daemon can outlive Stash and lock its
  own file during NSIS install/update. Tauri supports NSIS installer hooks
  (`bundle.nsis.installerHooks`, `src-tauri/installer-hooks.nsh`): pre-install
  and pre-uninstall now taskkill `stash.exe` and `viiper.exe` and wait before
  files are replaced. No app code changes.

## v0.4.1 (2026-12-20) - drawer links, anti-cheat gate, close confirmation, Fortnite tracking

- **Website/GitHub buttons**: they used `window.open` and `target="_blank"`
  inside the WebView, which never reaches the system browser. Both now use
  the opener plugin (same path as news/SGDB links). Both URLs verified live
  (HTTP 200).
- **Anti-cheat (owner chose warn-and-confirm over hard-disable)**: detection
  is cached per game (Migration 5) from Steam category 8 ("Valve Anti-Cheat
  enabled", verified live), a running anti-cheat service (sc.exe list), and
  local heuristics (Fortnite/EasyAntiCheat). Detected games still launch;
  Stash Input only runs after confirming the ban-risk dialog, or the game
  launches without it. Tray/grid launches never simulate input silently.
  Absence of detection is never presented as safety.
- **Close Stash confirmation**: the drawer power action now confirms first
  (games keep running; Stash Input stops and playtime tracking ends).
- **Fortnite playtime**: launch with FortniteLauncher.exe, track
  FortniteClient-Win64-Shipping.exe. Epic scans now default the track
  process accordingly, and Properties shows the tip for Fortnite titles.

## v0.4.0 (2026-12-19) - Stash Input

- **Virtual pad**: VIIPER server (GPL-3.0-or-later) ships as a separate,
  unmodified sidecar binary (`viiper-windows-amd64.exe` v0.10.1, downloaded
  pinned in CI, gitignored locally) driven over its public TCP API by the MIT
  `viiper-client` 0.10.1 crate. No libVIIPER/GPL code links into Stash.
  Licences plus a GPL source offer ship as bundle resources
  (`src-tauri/licenses/THIRD-PARTY.md`). usbip-win2 (BSD-2, signed x64) is
  never bundled or installed by Stash: it needs an admin install, always
  asked first and done by the user.
- **Capture**: `WH_KEYBOARD_LL` + `WH_MOUSE_LL` hooks and Raw Input mouse
  (deliberately no keyboard Raw Input registration in this process, which
  would stop LL delivery to ourselves) on one thread with a message loop.
  Bound keys are swallowed only while a window of the tracked process tree
  is foreground (50 ms cheap check, 500 ms full refresh), except browser
  test mode. Per Microsoft docs a nonzero LL return also hides the key from
  Raw Input games in the normal separate-process case; elevated foreground
  windows are detected and warned about (UIPI).
- **Slot identity**: VIIPER has no slot API, so the pad pulses A and
  `XInputGetState` is scanned (2.5 s). No slot means start aborts before
  hooks install, so keys are never swallowed with no pad.
- **Lifecycle**: pad created before game spawn (some games probe at
  startup), cleanup in `process_watch::finalize` End mode only (never on
  SleepSplit; the dead-on-wake branch stops input explicitly), spawn-failure
  cleanup in `launch_impl`, quit paths (tray, drawer) stop input first,
  crash-resumed sessions restart input after the manager is managed.
  One runtime at a time, serialised by an op lock; start always replaces a
  finished engine (panic chord Ctrl+Alt+F10 or sidecar death).
- **Profiles**: Migration 4 columns `input_enabled` (default 0) and
  `input_profile` JSON (binding names only, never typed text). Pure mapping
  in Rust with unit tests: opposite directions cancel, diagonals clamp to
  the unit circle, mouse stick has sensitivity/deadzone-compensation/curve/
  exponential return-to-centre.
- **Physical pads**: `gilrs` 0.11.2 (the brief allowed SDL3 or gilrs, and
  SDL3's crate needs CMake/native SDL3 which this machine lacks; positional
  South/East/West/North mapping is isolated so SDL3 can swap in later).
  Guided per-controller remapping (capture from pad in the editor), saved
  per game; keyboard and pad merge into one pad state; keys mode uses
  SendInput. HidHide (MIT) is detected, never installed; cloaking needs
  exact device-instance paths (USB companion path included) and is always
  restored on exit.
- **Not verified here**: anything needing the usbip-win2 driver, a real
  game, or hardware (hardwaretester pad, Raw Input double-delivery,
  elevated-game warning, alt-tab timing, stop/start twice). Manual
  checklist is in the README.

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
- **Close game** (the button beside the playing timer) posts `WM_CLOSE` to
  the game's visible windows so it can save and exit normally; the watcher
  finalises when the process actually exits, so a save prompt stays up.
  With no window to ask it falls back to the force-quit kill. Force quit
  stays in the game options for hung games.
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

## v0.2.3 patch (2026-12-12)

Surgical patch only. No new routes, milestones, dependencies or unrelated
screen redesigns.

- **Version**: bumped `package.json`, `src-tauri/Cargo.toml`, the single
  `version` field in `src-tauri/tauri.conf.json` (the second src-tauri version
  field is the Cargo package version), `Cargo.lock`, both stale root fields in
  `package-lock.json`, and the README status line to `0.2.3`. Settings → About
  and the nav drawer read `get_app_version` (`CARGO_PKG_VERSION`), so they
  follow the Cargo version; the About fallback string was also updated. The
  HTTP user agent now says `Stash/0.2.3`. Publishing the `v0.2.3` tag was not
  performed here (see gaps).
- **Palette**: switched `tokens.css` from the v0.2.0 plum/marigold palette to
  the browser-verified slate-blue/cyan register (`#101822` → `#1b2838`,
  `#66c0f4`/`#1a9fff`, `#c7d5e0`/`#8f98a0`). The ember progress line keeps its
  shape and now ends in blue. Hard-coded purple scrims in Layout, Library and
  Game were changed to slate. Focus ring stays 2px + glow + 1.03 scale.
- **News images**: added `services/news_images.rs` and the `get_news_image`
  command. The webview sends the feed URL to Rust; Rust allows only an exact
  host list (Steam static CDNs and Google/G_static image hosts), requires
  `image/png|jpeg|webp`, enforces a 5 MB limit (Content-Length plus the
  downloaded bytes), sniffs and decodes the image, then caches it under
  `$APPDATA/news-images` with a hashed filename (temp-file + rename). The
  asset-protocol scope was extended to that folder; the CSP no longer allows
  arbitrary `https:` images (only the SteamGridDB CDN used by the artwork
  picker). `NewsCard` resolves the returned path with `convertFileSrc` and
  renders no image area at all when the proxy fails or exceeds an 8 s timeout.
- **News layout**: deleted `gradientFor()` and every placeholder/initial/icon
  fallback. Each item is one full-width row: fixed 240×135 (`--news-thumb-w`/
  `--news-thumb-h`, both 1.4× in Big Picture) `object-cover` thumbnail on the
  left, text on the right. First four rows use `loading="eager"`, the rest
  `lazy`; every image is `decoding="async"` with a fixed 16:9 box. Filters,
  unread dot, Official badge, last-updated note, skeletons and empty state
  are unchanged. The Game Page news list uses the same row component.
- **"Image 1" / S mark**: the owner confirmed the marked element was the
  letter-"S" badge. Removed it from the real header (`Layout.tsx`) and all
  `rail-logo`/`loading-logo` nodes in the prototype (loading, update, sign-in,
  install and closing screens) plus the two CSS rules that drew the S. No
  `display:none` hack, commented markup or stray `S` marks remain. No other
  decorative image was deleted.
- **Cover sizing**: real cover cards and prototype store tiles now share one
  token (`--card-width`); both use the 2:3 `--card-aspect` box. Real cover
  images use `object-contain` over a neutral `--surface-1` letterbox instead
  of `object-cover`; no object-position crop or scale-to-fill. The prototype
  covers are CSS gradients (there are no `<img>` assets in it), so
  `object-fit` is not applicable there — only the shared sizing token is.
- **Game detail**: `GamePage` was rebuilt to the browser-verified Big Picture
  detail layout — full-bleed banner with bottom/left slate scrim, title +
  year, translucent panel with the large circular blue play button, PLAY,
  YOU'VE PLAYED / LAST PLAYED / STEAM CLOUD rows, derived achievement tiles
  with a `+N` chip, and illustrative friend avatar circles. Contextual tabs
  and bottom nav use real routes: COMMUNITY/PROFILE had no route, so they
  became CONTROLS and GAME. Achievements are derived from local playtime and
  favourites (no Steam achievement data is fetched); friends are illustrative.
  "STEAM CLOUD: Synchronized" is a visual replica label, not a claim of Stash
  cloud-sync integration. Hint bar asks for `[A] SELECT [B] BACK [≡] OPTIONS`.
- **Icons**: added `components/icons.tsx` with original 24px-grid SVGs
  (magnifier, gear, Wi-Fi, clock, link, green check/play, circular play,
  star, controller, achievement, friend) and upgraded the hint-bar glyphs to
  filled circular A/B/X/Y and PlayStation symbol SVGs. No icon fonts, remote
  icons or trademarked artwork.
- **Controller guide**: replaced the hand-drawn `PadDiagram` with three
  original local SVGs in `public/controllers/` (Xbox, PlayStation, Generic),
  640×360 with baked-in labels and gradients — authored for Stash, no
  third-party source and no licence/hotlink dependency. They are decorative
  (`aria-hidden`); the Legend remains the accessible source of truth. A fixed
  `aspect-[16/9]` box prevents layout shift when switching tabs; the keyboard
  diagram and all four tabs are unchanged.
- **Browser verification (real Chromium, via a temporary local IPC stub
  because `getCurrentWindow()` cannot mount outside Tauri)**: at 1440×900 and
  1024×640 the news list showed one item per row, the proxied image in the
  first row only, and pure text cards (zero `<img>`, zero gradient elements)
  for the no-image/failed items; the Home header had no "S"; cover boxes were
  2:3 with `object-contain`; the Game Page showed the panel, achievements
  chip, friend circles, tabs and nav without horizontal overflow; Xbox,
  PlayStation and Generic tabs each loaded a 640×360 SVG with the matching
  legend, and the Keyboard tab still rendered. `data-big-picture="true"` and
  `--scale: 1.25` were active. The temporary harness and tab were removed.

### Gaps / not verified here

- `cargo clippy --all-targets -- -D warnings` and `cargo test` could not run:
  the Rust toolchain is installed but no MSVC `cl.exe` (or any C compiler) is
  available in this environment, so `ring`/`libsqlite3-sys`/`vswhom-sys`
  build scripts fail. The new Rust code is reviewed but not compiled; it is
  rustfmt-clean (`rustfmt --check src\services\news_images.rs` passes). The
  pre-existing tree is not rustfmt-clean under this toolchain, so no
  whole-tree reformat was kept.
- The news proxy's real network path (allowlist, MIME/size rejection, disk
  cache, asset URL) was not exercised end-to-end, because the Tauri backend
  cannot be built here. The browser check mocked `get_news_image`.
- Big Picture fullscreen window toggling, real gamepad/OSK/rumble, tray,
  updater, offline news and the Xbox/PlayStation hardware walkthrough remain
  manual checks on a PC with WebView2 and a controller.
- No `v0.2.3` tag was pushed: the tree is uncommitted and pushing triggers a
  signed release workflow; create the tag after the Rust checks pass on a
  machine with MSVC Build Tools.

## v0.2.4 (2026-12-13) — Figma plum redesign, generic controller, sidebar panel

- **Source designs**: the owner's Figma exports on the Desktop
  (`homepage without drawer.svg`, `homepage with drawer.svg`,
  `Generic_Controller_Card.svg`, all 1920×1080 / card frames). Text in the
  exports is outlined paths, so the frames were rendered to PNG and sampled:
  ground `#21172E`, cream `#F4F1E8`, lavender `#DEC2F7`/`#C696EB`/`#D4ACFA`,
  hero `#50366B`, muted lavender `#B9A8CB`.
- **Palette**: `tokens.css` now carries the plum register globally (all pages
  follow). Focus is a lavender double ring (bright outline offset 3px + glow),
  matching the focused Play button in the design. Hard-coded slate scrims in
  Layout/GamePage became plum `rgba(33,23,46,…)`; the ember line ends cream.
- **Load-bearing CSS fix — cascade layers**: every `text-[var(--text-*)]`
  size utility (148 in 18 files) generated `color:var(--text-*)` in Tailwind
  v4 (invalid for size tokens), so intended font sizes never applied and
  colour was poisoned on elements combining size + colour classes (the hero
  Play label rendered cream-on-lavender). All became
  `text-[length:var(--text-*)]`. In the same pass `global.css` was wrapped in
  `@layer base`: unlayered CSS outranks Tailwind's layered utilities in v4,
  so `button{color:inherit}` silently beat every button text-colour utility.
- **Homepage**: footer-less Figma header (large Stash wordmark, live clock +
  wifi icon + controller avatar cluster; "Add a game" kept as a quiet text
  action), wide `page-pad` TV margins, hero with giant cream title, lavender
  Play button as a real `FocusableButton` (it was a plain button before), and
  a lavender-moon/plum-peaks fallback motif when a game has no hero art.
  Game cards carry their title inside the artwork (no below-card rows),
  fill the 2:3 box (`object-cover`, replacing the letterboxed
  `object-contain` from v0.2.3 for this design), and art-less cards use flat
  plum shades with simple lavender motifs (circle/orbit/waves/grid/peaks)
  hashed from the title. A compact News strip (accent bar + game name +
  headline, new `compact` NewsCard variant) shows the latest four cached
  headlines under the grid. `--banner-h` stayed 320px and `--card-width`
  went 192→150px so a Big Picture row matches the frame density.
- **Virtual grid measure**: `parseFloat` on the `calc(150px * var(--card-scale))`
  token always failed and fell back to 168px, mis-sizing rows (visible now
  that titles sit inside cards). It measures a probe element using the token.
- **Sidebar panel**: the overlay drawer became the Figma side panel that
  pushes content (rounded plum panel, controller status header, icon nav:
  Home, News, Add a game, Settings, Controllers, "Big Art Mode" = Big
  Picture toggle). "Library"/"Playtime" nav items were not duplicated — Home
  is the library route and playtime lives in the panel's widget. The widget
  aggregates real per-game stats (`get_playtime_stats` for played games) into
  "This week" hours + a seven-day bar chart; the Figma profile name/avatar
  letter were replaced with the actual glyph style/input mode (no fake user).
  The exploded controller-card SVGs were not adopted as Controls artwork
  (white-background sprite sheets); instead a **Generic glyph style**
  (A/B/X/Y face, L/R shoulders, ZL/ZR triggers, − view, ≡ panel) was added
  to Settings → Button glyphs, and hint-bar menu labels read "Panel".
  Header/hints are right-aligned lavender circles on transparent ground.
- **Verification**: `tsc`, vitest (19), and a clean `vite build` pass. Browser
  screenshots (temporary Tauri IPC stub in the gitignored `dist/` only,
  removed by rebuilding) at 1920×1080 with/without the panel and at
  1440×900 match the Figma frames; the stub and its screenshots are not
  committed. Rust was not compiled here (no MSVC `cl.exe` on this machine);
  the only Rust change is the version bump + user-agent string, and the
  `v0.2.4` tag triggers the signed release workflow like v0.2.3.

## v0.2.5 (2026-12-13) — Big Art home is the only mode; always-on window controls

- **Correction superseding the v0.2.4 toggle framing**: Big Art Mode is a
  Home-screen presentation inside Big Picture, not a separate redesign of
  every page and not a switchable alternative home. Per the owner's final
  direction there is now **no other mode**: the app opens fullscreen in Big
  Picture scale (`bigPicture` defaults true) and the library route renders
  only the Big Art home. The v0.2.4 standard homepage (hero banner, sort/
  filter bar, virtualised grid, news strip), the Big Picture drawer/QAM
  toggles, the Settings Big Art toggle, `VirtualGameGrid`, and the NewsCard
  `compact` variant were removed. Search (header OSK) and the saved default
  sort still shape the carousel list; hidden games follow `showHidden`.
- **Big Art home** (`pages/BigArtHome.tsx`): the selected game's hero/grid
  artwork fills the viewport behind the UI (Layout backdrop, Big Art
  gradient: vivid top → dark bottom), a Recently Played carousel
  (portrait cards at `calc(182px * scale)`, focus drives background +
  metadata via `GameCard.onFocusChange`), selected-game metadata with
  last-two-weeks playtime from `get_playtime_stats`, and
  WHAT'S NEW / FRIENDS / RECOMMENDED tabs — What's New is a new vertical
  `NewsCard` `bigArt` variant over cached news; Friends honestly shows the
  player's own recent activity (Stash has no friends service — no invented
  people); Recommended is favourites → most played → unplayed adds.
  LB/RB cycle tabs via new `PageActions.tabPrev/tabNext` overrides in
  ControllerNav instead of cycling routes.
- **Window controls always visible**: `TitleBar` is no longer hidden in
  fullscreen — transparent/drag-region bar with minimize/maximize-or-
  restore/close chips at the top-right over the artwork (Fortnite-style),
  per the owner's request. The duplicated STASH brand text was dropped
  (the app header carries the wordmark).
- **Quick Access** (`components/QuickAccess.tsx`, F1 or header avatar):
  right slide-over with unread-news notifications and quick toggles
  (Screensaver, Interface sounds). The Guide+A chord is not bound (standard
  mapping has no guide button action); F1 + avatar button are the entries.
- **Screensaver** (`components/Screensaver.tsx`): 90 s idle in Big Picture
  (mouse/keyboard/gamepad polling; never over modals/OSK/drawer/QAM)
  cycles library hero/grid art every 12 s; any input wakes to the prior
  screen. Toggle: Settings → Home → Screensaver in Big Picture.
- **Not built, deliberately**: Store/Downloads/Friends-Chat/Profile/Power
  pages do not exist in Stash and were not invented; the Steam Menu
  equivalent is the existing drawer (Home, News, Add a game, Settings,
  Controllers). The Figma prototype link shared for confirmation returned
  404 unauthenticated, so the implementation follows the written spec plus
  the Figma homepage exports already in hand.
- **Verification**: typecheck + 19 tests + clean build pass. Browser
  screenshots (temporary IPC stub in gitignored `dist/`, rebuilt clean
  afterwards) at 1920×1080 confirm the Big Art home over full-bleed art,
  Quick Access panel, Friends tab activity, and always-visible title-bar
  controls; the stub's per-game stats are synthetic. Screensaver idle
  timing was code-reviewed but not screenshot-verified. Rust unchanged
  except the version bump/user agent; `v0.2.5` tag triggers the signed
  OTA release workflow.

## v0.3.0 (2026-12-16) — scanner, organisation, backups, stats (no emulation)

- **Emulation deferred by owner direction**: no ROM/emulator launch type,
  systems or cores were added. Everything below is launcher-library work.
- **Schema (Migration 3)**: nullable `games` columns for description,
  developer, release year, user rating (0–5), completion status
  (`owned/backlog/playing/completed/abandoned`), notes, comma-joined tags,
  save path and launch presets (JSON text), plus `collections` and
  `game_collections`. Serde defaults on the new `Game` fields keep pre-0.3.0
  exports importable; export version is now 2.
- **Scanner** (`services/scan.rs`): Steam libraries parsed from
  `libraryfolders.vdf` + `appmanifest_*.acf` (added as `steam://rungameid/`
  URL games with AppID), Epic `.item` manifests, and recursive folder scans
  (`.exe` with an uninstaller/setup denylist, `.lnk`, `.url`). Nothing is
  added until the user confirms in ScanModal; duplicates are skipped by the
  existing target check and counted.
- **Save backups** (`services/saves.rs`): optional per-game save folder/file
  copied to `save-backups/<game-id>/<timestamp>/` before launch (setting
  `saveBackups`, default on) and on demand from the game menu; newest 10 kept.
  Failures never block a launch.
- **Launch presets**: stored as JSON, edited as one `Name = args; …` line,
  applied as a per-launch `argsOverride` so the saved arguments stay intact.
- **Full backup bundles**: a picked folder receives `stash-library.json`, a
  `VACUUM INTO stash.db` snapshot and copies of `artwork/`, `screenshots/`
  and `news-images/`. Restore re-imports the JSON and copies media back into
  UUID-named folders only.
- **Steam achievements (opt-in)**: user's own Steam Web API key (Credential
  Manager, `steam-api-key` account, settings fallback stripped from
  `get_settings`/`update_settings` like the SGDB fallback) + SteamID64
  setting. Without both, the Game Page simply omits the stat. Trailers use
  the public storefront API; CSP gained a narrow `media-src` for Steam CDNs.
- **Power actions**: Sleep/Restart/Shut down from Quick Access via
  `rundll32`/`shutdown.exe` behind a two-step confirm; `cancel_shutdown`
  aborts a pending shutdown.
- **Focus ring dulled (owner request)**: the pure-white 3px offset outline +
  5px halo + 20px/50% glow became a 2px inset hairline (80% accent) with a
  10px/24% glow at 1.02 scale. An inset `box-shadow` follows each element's
  own border-radius, so ring corners match the tile instead of floating
  outside it as a rounder halo.
- **Dead code removed** (agent-audited, reference-verified): five unused
  icons, `placeholderGradient`, the unused `.ember` progress CSS, four unused
  tokens, the `ModalName "confirm"` member, template `public/tauri.svg`/
  `vite.svg`, and the JS deps `@tanstack/react-virtual`,
  `@tormak/tauri-steamgriddb`, `@testing-library/react` (zero imports). The
  three registered-but-never-called commands (`delete_collection`,
  `list_save_backups`, `running_games`) were removed as a set
  (wrapper + command + registration). Tier-2 de-exports (no size win) and
  the `PageActions` extension seam / autostart JS dep were kept.
- **Repo size**: the folder was ~50 GB, of which `src-tauri/target` (gitignored
  build output) was 49.87 GB. `cargo clean` after verification returns the
  folder to ~200 MB; CI rebuilds via `rust-cache`.
- **Deferred**: multi-monitor Big Picture placement and Guide-button chord
  (no reliable gamepad API for the Guide button). Not verified on real
  Steam/Epic installs, a real gamepad walkthrough of the new modals, or a
  clean-room upgrade from 0.2.x — typecheck, 24 frontend tests, 40 Rust
  tests, clippy `-D warnings` and the production build all pass.

## v0.3.1 (2026-12-16) — focus highlight made clear again

- **Focus ring strengthened (owner request, reversing the 0.3.0 dulling)**:
  the selection could not be found on bright game covers or on the small
  Settings toggles. `.focus-ring` is now a full-opacity white ring drawn
  inside *and* just outside the element (3px at base scale, 18px/55% glow,
  1.04 scale), with a thin dark band beyond the outer ring for legibility
  against light artwork; both shadows still follow the element's own
  border-radius. Text inputs (Settings keys, Properties system IDs, modal
  fields) also take the ring — they registered controller focus but never
  rendered it — without the scale-up, which would overflow their rows.

## v0.3.2 (2026-12-16) — white logo everywhere

- **Brand mark turned white (owner request)**: `public/logo.svg` fills are
  now white (inheriting the root fill for classless paths), so the title
  bar, the empty-library tile and the favicon all show the white mark. The
  title-bar treatment inverts with it: a dark drop-shadow replaces the
  white glow that made the black mark pop. The empty-library tile drops
  its white background for a bordered dark surface so the mark stays
  visible. App icons (`src-tauri/icons`, all PNG sizes, ICO, ICNS, Store
  logos) were regenerated with `tauri icon` from a white recolour of the
  existing alpha mask, so the taskbar/installer icon matches.

## v0.3.3 (2026-12-16) - original offset focus ring restored, plain punctuation in code

- **Focus ring reverted to the pre-0.3.0 original (owner request)**: the
  v0.3.1 double box-shadow ring was too thick. `.focus-ring` and its tokens
  are restored exactly as they were at v0.2.9: a 3px white outline offset
  3px from the element (the small gap shows even on white buttons), a soft
  halo, 20px/50% glow, 1.04 scale. Text inputs keep the ring added in
  0.3.1, minus the scale-up.
- **Plain punctuation in code (owner request)**: every em dash character
  in `src` and `src-tauri/src` (comments, strings, JSX text) is now a
  comma, colon, or plain hyphen, and the one `&amp;` in UI text now reads
  "and". There were no `&mdash;` or literal `\u2014` sequences in code to
  remove. Two kinds of `&` intentionally remain: the `&&` logic operators
  (removing them would break the program), and the `&amp;`/`&lt;`/`&gt;`
  strings in the news HTML decoder and its test fixtures, which exist
  precisely to handle escaped entities in feeds.
