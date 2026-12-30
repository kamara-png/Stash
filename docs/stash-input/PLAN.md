# Stash Input plan (shared source of truth)

Status: shipped in v0.4.0 (2026-12-19), anti-cheat gate added in v0.4.1,
plain-words setup guidance in v0.4.8. All phases below are complete. What
remains open is the manual hardware checklist at the end of this file (needs
the usbip-win2 driver, a real game, or hardware). Driver install / elevation
still require explicit owner approval and are never automated. This file is
kept as the design record; DECISIONS.md is the version-by-version history.

## Confirmed from the repo (2026-12-18)

- Latest tag v0.3.3; next feature release is v0.4.0. Pushing a `v*` tag runs
  `.github/workflows/build-windows.yml` (tauri-action, updater signing).
- Launch funnels through `launch_impl` (`src-tauri/src/commands/launch.rs`):
  pre-launch work (save backup) already happens before spawn and never blocks.
  Stash Input virtual pad creation goes right after it, before spawn, with
  cleanup if spawn fails.
- Session cleanup funnels through `process_watch::finalize()` End mode
  (normal end, startup timeout, force quit). SleepSplit must NOT stop input.
  Cleanup also needs the repair-on-startup bypass path covered.
- DB is at schema version 3 (`db/migrations.rs`). Per-game input settings:
  Migration 4 adds `games.input_enabled INTEGER NOT NULL DEFAULT 0` and
  `games.input_profile TEXT` (JSON, the `launch_presets` precedent).
- No sidecar/externalBin exists yet; `tauri.conf.json` bundle block is minimal.
  No shell plugin: spawn the sidecar with `std::process::Command` from the
  resource dir, or drive it in-process via the MIT client crate.
- `windows` 0.62.2 is already a dependency. XInput state is in
  `Win32_UI_Input_XboxController` (`XInputGetState`); LL hooks message loop
  helpers are in `Win32_UI_WindowsAndMessaging` (already enabled).

## Design decisions

- Mapping logic is pure Rust (`services/input/mapping.rs`): key/button state in,
  `PadState` out. Opposite stick directions cancel; diagonals clamped to the
  unit circle; mouse right stick with sensitivity, deadzone compensation,
  response curve, and decay back to centre when the mouse stops.
- Panic chord Ctrl+Alt+F10 is hard-coded, never remappable, checked before
  profile bindings.
- Virtual pad sits behind a trait. The production backend talks to the VIIPER
  daemon as a separate process via the MIT client crate (pending research
  confirmation); libVIIPER/GPL code is never linked into Stash. A no-op/null
  backend keeps tests and machines without the driver working: Stash Input
  then reports "not available" and never blocks launching.
- Capture/suppress only while a window of the tracked process tree is the
  foreground window (`GetForegroundWindow` pid + descendants), except test
  mode, which skips the focus rule for https://hardwaretester.com/gamepad.
- Physical-pad preflight: before launch with Stash Input enabled, XInput slots
  are probed. Any connected slot other than Stash's own virtual pad triggers
  the "disconnect the real pad" warning with Recheck / Launch anyway, and the
  virtual pad's slot is shown after creation.
- Physical controller to virtual Xbox (after Phase 3): gamepad reading via
  `gilrs` 0.11.2 (pure-Rust-facing; the brief allowed "SDL3 or gilrs" and
  SDL3's crate needs CMake/native SDL3 to build, which this machine lacks, so
  SDL3 was not verifiable here). Positional mapping (South/East/West/North)
  is isolated in `physical.rs` so SDL3 can replace the reader later. Guided
  per-controller remapping saved per game, keyboard and pad merge into one
  `PadState`, HidHide cloaking by explicit CLI calls only when already
  installed (install always asks first, restores visibility on every exit
  path, warns if hiding fails).
- Research (input-researcher, primary sources): VIIPER server GPL-3.0-or-later,
  `viiper-client` 0.10.1 MIT over TCP :3242; usbip-win2 0.9.8.1 BSD-2 signed
  (no test-signing for the signed x64 build; never bundle its test CA).
  LL-hook suppression with a nonzero return also hides the key from Raw
  Input games in the normal separate-process case; it does not work into an
  elevated foreground window from a medium-integrity process (warn instead).
  VIIPER has no slot API: identify our slot by pulsing a button and scanning
  `XInputGetState`.
- Privacy: keystrokes are never logged, stored, or transmitted. Profiles store
  binding names (e.g. `KeyW`), never typed text.

## Shipping obligations (resolved)

- VIIPER server is GPL-3.0: if shipped, ship it as a separate unmodified (or
  with source offer) sidecar binary with its licence and copyright notices,
  not linked into Stash. Client crate is MIT. usbip-win2 driver must be
  installed by the user with admin rights; Stash only detects and explains.

## Phases

- [x] Phase 0: agents created (`.opencode/agents/`, OpenCode v2.6.0 format),
      repo explored, this plan. Research done (VIIPER usable, see Pricing
      section; gilrs chosen over SDL3 for buildability on this machine).
- [x] Phase 1: pure mapping + hook + virtual pad, test mode for browser
      tester. Unit tested; VIIPER daemon ping/add verified live over TCP.
- [x] Phase 2: launch integration (pad before spawn, cleanup in finalize
      End mode, spawn-failure cleanup, quit paths, crash-resume restart),
      first-run driver explanation in Controls and on start errors.
- [x] Phase 3: per-game JSON profiles (Migration 4) + editor UI (click
      button, press key / choose mouse button), sliders, reset.
- [x] Phase 3b: physical pad to virtual Xbox via gilrs, guided mapping with
      pad capture, keyboard+pad merge, keys mode, HidHide CLI wrapper
      (detect only, install never automated).
- [x] Phase 4: physical controller to keyboard/mouse via SendInput (keys
      mode above, with stuck-key release on reader stop).
- [x] Release prep: 0.4.0 everywhere; cargo test (59) + clippy, npm test
      (24) + typecheck + build, full Tauri NSIS build; input-reviewer pass
      with all blockers/majors fixed. Shipped as v0.4.0 (2026-12-19);
      followed by the v0.4.1 anti-cheat gate and the v0.4.8 detection and
      friendly-error pass (see DECISIONS.md).

## Manual checks only the owner can do (needs driver/game/hardware)

- Install usbip-win2 + run VIIPER daemon; hardwaretester.com/gamepad shows the
  virtual pad; sticks/buttons/triggers correct in a real game.
- Raw Input games: confirm suppressed keys do not also reach the game.
- Elevated game window: confirm the integrity warning path.
- Alt-Tab away: keyboard behaves normally; Alt-Tab back: capture resumes.
