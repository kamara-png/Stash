# Stash

A fast, beautiful, controller-friendly game launcher for Windows. Stash does not
sell, download or install games — you add games that are already on your PC, and
Stash handles artwork, launching, playtime and news.

> Status: **Milestone 4 — Artwork**. Games can be added, launched and timed,
> and Stash now fetches covers, banners, logos and icons from SteamGridDB using
> your own key, with a picker for alternatives and local images. News and
> controller support arrive in later milestones.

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

The full checklist is built up alongside the milestones:

- [ ] Add an `.exe`, a `.lnk` and a `steam://rungameid/...` URL
- [ ] Launch a game started through another launcher and see it tracked
- [ ] Kill Stash mid-game, restart and confirm playtime is recovered
- [ ] Start Stash offline and confirm launching and playtime still work
- [ ] Walk through every screen with an Xbox controller and a PlayStation controller

## License

Private project. All rights reserved.
