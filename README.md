# Stash

A fast, beautiful, controller-friendly game launcher for Windows. Stash does not
sell, download or install games — you add games that are already on your PC, and
Stash handles artwork, launching, playtime and news.

## Download

Website and documentation: [stash-launcher.vercel.app](https://stash-launcher.vercel.app)

Grab the latest installer from the [Releases page](https://github.com/kamara-png/Stash/releases).
Once installed, Stash can update itself: **Settings → About → Check for updates**.

> Status: **v0.4.9** - game page controller navigation fix: the first direction press after opening a game lands on PLAY (or CLOSE GAME while running), the next reaches the star/game-options icons instead of the tabs below, playtime now follows the real game process after short-lived launcher helpers (Fortnite/Brawlhalla-style) exit, and Settings → Game runtimes installs missing legacy DirectX / VC++ runtimes from Microsoft installers bundled in the app. Followed by v0.4.8 - scalable window (grab any edge/corner to resize, down to 640x420), usbip-win2 bundled in the installer with a one-click administrator install from Controls, and Stash Input errors explained in plain words: the Controllers page now shows the real setup status (VIIPER daemon, usbip-win2 tool and driver, HidHide) with the next install step instead of raw technical error text, start failures are friendly guidance panels instead of red errors, and the always-on anti-cheat warnings are amber instead of alarm red. Followed by v0.4.7 - Close Game button on the game page while a game is running: it asks the game to close normally (save prompts included) instead of killing it, falling back to force quit only when the game has no window to ask. Followed by v0.4.6 - bundled SteamGridDB key: covers, banners and logos download automatically with no setup, and your own free key in Settings still overrides it. Followed by v0.4.5 - update UX: Check for updates in the menu above Close Stash (dot on the button and a bell notification when an update is ready), install-and-restart or install-and-close from the update popup, update-and-close from Close Stash, Sleep to tray, resizable popups, and per-version What's New notes. Followed by v0.4.4 - window fit fix: a stale fullscreen/window-state no longer restores oversized after display resolution or scaling changes; on startup the window is exited from fullscreen and fit to 92% of the current screen when it doesn't fit. Followed by v0.4.3 - Fortnite playtime recording fix: the Xbox version boots through the short-lived gamelaunchhelper.exe, which Stash tracked instead of FortniteClient-Win64-Shipping.exe, so sessions ended after seconds and an already-open Fortnite was never recorded (migration 6 retargets existing entries; the outside tracker now picks up a running Fortnite within ~15 s). Followed by v0.4.2 - installer fix: updates no longer fail with "Error opening file for writing: viiper.exe" when the VIIPER daemon is running. Followed by v0.4.1 - Website/GitHub drawer links fixed, anti-cheat detection with warn-and-confirm for Stash Input, Close Stash confirmation, and correct Fortnite playtime tracking. Followed by v0.4.0 - Stash Input: per-game keyboard/mouse to virtual Xbox 360 pad (VIIPER sidecar, driver install always asks first), profile editor, physical pad passthrough/remapping and HidHide-aware warnings. Off by default per game. Followed by v0.3.3, where the selection ring is back to its original offset
> outline style, following v0.3.2's white logo everywhere, v0.3.1's
> clearer focus highlight in Settings and across your games, and v0.3.0's
> import scanner (Steam/Epic/folder), collections, tags,
> completion status, ratings and notes, launch presets, automatic save
> backups, full backup bundles including artwork, a Stats page with a random
> backlog pick, a library health check, screenshot hero setting, Steam
> trailers, optional real Steam achievements, Quick Access power actions, and
> a what's-new panel. Library, launching, playtime, artwork, news, controller,
> tray, data tools, installer and self-updates remain intact. Emulation/ROM
> support was explicitly deferred.

## Prerequisites

- Windows 10 or 11 (x64)
- [Node.js](https://nodejs.org/) (LTS) with npm
- [Rust](https://www.rust-lang.org/tools/install) (stable, MSVC toolchain)
- [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
  with the **Desktop development with C++** workload
- [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)
  (present on most Windows 11 installs)

## Getting a SteamGridDB key (needed for artwork, from M4)

1. Create a free account at [steamgriddb.com](https://www.steamgriddb.com/).
2. Open **Preferences → API** and generate a key.
3. Paste it into Stash's Settings screen. It is stored in Windows Credential
   Manager. Never commit a key to this repository.

## Development

```powershell
npm install
npm run tauri dev
```

Useful checks:

```powershell
npm run typecheck   # tsc --noEmit
npm test            # Vitest
npm run build       # frontend production build
cd src-tauri
cargo clippy --all-targets -- -D warnings
cargo test
```

## Build the installer

```powershell
npm run tauri build
```

The NSIS installer is written to `src-tauri/target/release/bundle/nsis/`.

## Releasing and auto-updates

Pushing a tag like `v0.1.0` runs the GitHub Actions workflow, which builds the
installer, signs the updater artifacts and publishes a GitHub Release. The
in-app updater reads
`https://github.com/kamara-png/Stash/releases/latest/download/latest.json`.

The updater signing keypair was generated with `npm run tauri signer generate`:

- the **public** key is embedded in `src-tauri/tauri.conf.json`;
- the **private** key file (`src-tauri/updater.key`, git-ignored) must be added to
  the repository's Actions secrets as `TAURI_SIGNING_PRIVATE_KEY` (with
  `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if it has a password), and then kept in a
  password manager. Losing it means existing installs cannot auto-update.

## Data and privacy

Everything is local, under `%APPDATA%\com.ckay.stash` (the Tauri app data folder):

- `stash.db` — SQLite database (WAL mode)
- `artwork/<game-id>/` — downloaded images and thumbnails
- `backups/` — daily database backups (last 5)
- `logs/` — rotating logs (last 7 days)

No account, cloud sync or telemetry. The only outbound requests are to
SteamGridDB (with your own key), Steam and Google News, and all of them are made
by the Rust backend.

## Icons

The icons in `src-tauri/icons` are the white Stash mark on transparent,
regenerated from `public/logo.svg` with `tauri icon` in v0.3.2, so the
taskbar and installer icons match the in-app logo.

## Decisions

Ambiguities and deliberate trade-offs are recorded in [DECISIONS.md](DECISIONS.md).

## Stash Input (v0.4.0, anti-cheat gate in v0.4.1)

Per game, optionally turn your keyboard and mouse into a virtual Xbox 360 pad
(Properties → Stash Input). Off by default. Warning: online anti-cheat may
block or ban virtual/simulated input; use it only for offline games you trust.
From v0.4.1, detected anti-cheat (Steam category, a running anti-cheat
service, or Fortnite's EasyAntiCheat) makes every launch ask you to confirm
the ban risk first, or launch without Stash Input. No detection never proves
a game is safe.

Setup, once: install the signed usbip-win2 driver (admin) — the installer
ships inside Stash, so Controls offers a one-click install when it's
missing — or from
[github.com/vadimgrn/usbip-win2](https://github.com/vadimgrn/usbip-win2), and
start the VIIPER daemon (bundled next to Stash, started on demand; or install
from [github.com/Alia5/VIIPER](https://github.com/Alia5/VIIPER)). Ctrl+Alt+F10
always turns Stash Input off instantly. The GPL licence, source offer and all
third-party credits ship in `licenses/` (see THIRD-PARTY.md there).

Manual checks for Stash Input (need the driver, a game, or hardware):

- [ ] Controls → Stash Input → Start browser test, open hardwaretester.com/gamepad: pad appears, WASD and mouse move the sticks, Space/E/R/Q/F and mouse buttons register.
- [ ] Stop, then start again (second start in one session works).
- [ ] Real controller-only game with Stash Input on: virtual pad detected at startup, play feels right.
- [ ] Physical pad connected at launch: warning dialog with Recheck / Launch anyway; virtual slot shown on the game page.
- [ ] Anti-cheat game (for example Fortnite or a VAC title) with Stash Input on: ban-risk confirm dialog appears; "Launch without Stash Input" plays normally with no pad.
- [ ] Fortnite playtime: add via FortniteLauncher.exe with Track process FortniteClient-Win64-Shipping.exe; playtime grows while you play.
- [ ] Alt-Tab away: normal keyboard; back: capture resumes within ~50 ms.
- [ ] Ctrl+Alt+F10 mid-game: input off, keys pass through again.
- [ ] Raw Input game: suppressed keys do not also reach the game.
- [ ] Game running as administrator: elevated warning appears (keys may not register).

Automated checks already run for 0.4.1: `cargo test`, `cargo clippy -D warnings`,
`npm test`, `npm run typecheck`, `npm run build`, full Tauri build.

## Manual test checklist

Automated tests cover the logic (`npm test`, `cargo test`); these flows need a
real PC and a human:

- [ ] Add a game from an `.exe`, from a `.lnk` shortcut and from a
      `steam://rungameid/...` URL; each appears and launches.
- [ ] Add the same executable twice: Stash refuses the duplicate.
- [ ] Play a game for two minutes: the Game Page shows about two minutes and
      the 14-day chart gains a bar.
- [ ] Start a game through another launcher with **Track process** set: the
      session is recorded as "outside".
- [ ] Kill Stash mid-game, restart: the session is recovered (at most 30 s
      lost).
- [ ] Start Stash offline: launching and playtime still work; cached news is
      shown with a "Last updated" note.
- [ ] Add a SteamGridDB key, add a well-known game: cover, banner and logo
      appear within a few seconds and still show when offline.
- [ ] Steam game shows its latest news; a non-Steam game shows web results or
      a clean empty state.
- [ ] Full controller walkthrough with an Xbox pad and with a PlayStation pad:
      tabs, grid, options menu, modals, on-screen keyboard, Big Picture.
- [ ] Close the window: Stash stays in the tray; the tray menu can reopen it,
      launch a recent game, enter Big Picture and quit.
- [ ] Export the library, remove a game, import the file: the game returns
      with its playtime.
- [ ] Sleep the PC during a session: the sleep time is not counted.

## License

Private project. All rights reserved.
