# Stash

A fast, beautiful, controller-friendly game launcher for Windows. Stash does not
sell, download or install games — you add games that are already on your PC, and
Stash handles artwork, launching, playtime and news.

> Status: **Milestone 7 — Tray, settings and polish**. Stash now lives in the
> system tray, starts with Windows if asked, hides on close, backs up its
> database daily, and can export/import your library. The library grid is
> virtualized for large collections. Packaging is the last step.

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

The icons in `src-tauri/icons` are placeholders from the Tauri template. The
owner will replace them with the final brand artwork.

## Decisions

Ambiguities and deliberate trade-offs are recorded in [DECISIONS.md](DECISIONS.md).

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
