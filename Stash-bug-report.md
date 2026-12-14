# Stash — E2E test & bug report

Date: 14 Dec 2026 · Tested at commit `8907910` (backend exe rebuilt from that tree; frontend via Vite dev)
Method: automated suites + two read-only code audits (frontend / Rust) + live runtime flows with keyboard/mouse screenshots.

## Automated results (all passing)

- `npm run typecheck` ✅ · `npm test` 19/19 ✅ · `npm run build` ✅
- `cargo test --lib` 36/36 ✅ (incl. migrations idempotence, dimension gate)
- Existing test coverage is thin: frontend tests cover only pure helpers (`spatial`, `gamepad`, `format`) — none of the UI paths below.

## Runtime flows exercised live

Home carousel focus/glow/crossfade ✅ · View-more tile → Library ✅ · Library sort/search ✅ · Drawer (all items) ✅ ·
Search OSK open + mouse typing + Done + clear ✅ · Game page (icon tile, NEWS/MEDIA tabs, recorded
screenshots + artwork thumbs) ✅ · News list load ✅ · Controllers Xbox/PlayStation tabs ✅ ·
Quick Access (F1) open ✅ · Wi-Fi panel open ✅ · Settings Spotify section verified gone ✅ ·
Artwork modal 5 tabs + SGDB options load ✅ (earlier session).
Not exercised (destructive/slow): launching a real game, Close Stash exit, actual Spotify login, Add Game file picker, Windows Settings launch, screensaver after 90s idle.

Totals: **1 critical, 16 major, 20 minor** (37 findings; several overlap between sections — cross-referenced).

---

# Frontend bugs

## Critical

**FE-01 · OSK controller shortcuts are dead; OSK never takes focus on open** — `src/components/OnScreenKeyboard.tsx:77-92`, `src/app/Layout.tsx:200`
The OSK is mounted unconditionally and its setup effect runs once at app mount (`osk === null`), capturing stale `append`/`backspace` closures that early-return. `focusFirstInGroup("osk")` also only fires at mount.
Repro (confirmed live): open Search OSK → no key shows a focus ring; B/Y/Menu shortcuts do nothing; A re-activates the previously focused button. Mouse clicking keys works, masking it.
Fix direction: re-run the OSK setup effect when `osk` becomes non-null (or store handlers in refs), and focus the first OSK key on open.

## Major

**FE-02 · OSK renders behind modals** — `OnScreenKeyboard.tsx:117` (z-40) vs `Modal.tsx:48` (z-50)
Repro: controller mode → Add Game → focus Title → press A → keyboard appears *under* the modal backdrop, invisible/unclickable.

**FE-03 · Escape double-dispatch: closes modal AND navigates back** — `Modal.tsx:26-32` + `ControllerNav.tsx:63-82,206-214`
Both the modal's own Esc listener and the global handler fire; global dispatch knows nothing of local modal state.
Repro: GamePage options modal open → Esc closes it *and* navigates back to library. Same nested in Properties → Detect process. Esc while typing in a modal field closes the whole modal.

**FE-04 · Back/Esc/Menu dispatch unaware of Quick Access, Wi-Fi menu, card context menu** — `ControllerNav.tsx:63-82,126-135`
Repro: (a) F1 → B on /library opens drawer *behind* QAM; on other pages B navigates away leaving QAM open. (b) Wi-Fi menu open → Esc navigates back instead of closing menu. (c) Card context menu open → B navigates behind it. (d) Options modal → Menu opens drawer behind modal.
Fix direction: single overlay stack in uiStore; dispatch consults it top-down.

**FE-05 · Disabled FocusableButtons remain selectable by controller** — `FocusableButton.tsx:27-44`
`disabled` is spread to the DOM button but never forwarded to `useFocusable`; `selectFocused()` bypasses native disabled.
Repro: ArtworkModal "Use this artwork" while Applying… — pressing A again fires a second mutation. Same Add Game busy state, Settings update check.

**FE-06 · No focus containment in overlays** — `registry.ts:91-126`
`candidates()` includes page content behind modals/drawer/QAM/OSK. Overlays only move focus in initially.
Repro: open drawer/modal, press Right/Down repeatedly — ring walks onto hidden background controls; A activates them.

**FE-07 · Many plain controls unreachable by controller/keyboard** — selects in `SettingsPage.tsx:195-205`; News checkbox/chips `NewsPage.tsx:72-110`; almost all of `PropertiesModal.tsx:157-251` (incl. Save/Cancel); ArtworkModal tabs/pagination `ArtworkModal.tsx:133-158,296-311`; "See all"/confirm-remove `GamePage.tsx`; EmptyState CTA `EmptyState.tsx:47-53`; LibraryPage key banner button; AddGameModal fields.
Only registered focusables are spatial candidates and Tab/Enter are preventDefaulted, so native tabbing is blocked too. Controller-only users cannot change sort/glyphs, save properties, etc.

**FE-08 · Add Game queue second draft shows/saves first game's data** — `AddGameModal.tsx:99`, `Layout.tsx:174-190`
`useState(draft)` initializes once; `Layout` swaps `drafts[0]` with no `key`, so after saving draft 1 the form still shows draft 1. Saving again duplicates game 1; game 2 is never added.
Repro: add two executables at once → save → check fields.

**FE-09 · Backdrop ghost layer never clears (crossfade stack)** — `Layout.tsx:34-62`
On `url=null` only the top layer fades out; layers below stay at opacity 1 forever (stack never pruned).
Repro (confirmed live): focus card A then B on Home (stack [A,B]) → open Library (sets backdrop null) → B fades revealing **A permanently** behind the grid. Also explains stale hero art behind News/Controls pages.

**FE-10 · BigArtHome selected game goes stale under search filter** — `BigArtHome.tsx:36,50-58`
`selected` never revalidated against filtered `games`.
Repro (confirmed live): focus B, search a term matching only A → carousel shows A but header/backdrop still show B. Empty-result Home shows only the View-more tile over stale art (see FE-13).

**FE-11 · Pre-connected gamepad may never poll** — `gamepad.ts:136,141-158,169-170` vs `ControllerNav.tsx:185-195`
Poll loop gates on a `connected` set filled only by `gamepadconnected` events. The mount-time check fixes the drawer label/kind but doesn't seed the set — in the missed-event case the pad shows connected yet produces no input until replugged.

**FE-12 · GameCard context menu clipped in Home shelf** — `GameCard.tsx:280-295` inside `overflow-x-auto` (`BigArtHome.tsx:98`)
Overflow-x:auto forces overflow-y:auto, clipping the ~7-row menu to the carousel box. Works in Library grid, broken on Home.

## Minor (frontend)

**FE-13 · Home has no empty-result state** — `LibraryPage.tsx:119-144`. Search matching nothing (or all hidden) renders only the View-more tile, no explanation. Confirmed live with search "flej".

**FE-14 · Card image failure never resets** — `GameCard.tsx:121,132`. `imageFailed` persists for component lifetime; after Refresh metadata fixes art, card still shows grey motif until remount.

**FE-15 · Stale SGDB selection in Add Game** — `AddGameModal.tsx:126-130,182`. Title edits never clear auto-selected `sgdbGameId`; retitling attaches the wrong game's artwork.

**FE-16 · Unhandled rejections in game removal / batch adds** — `GamePage.tsx:140-145` (`remove()` no catch → silent failure); `Layout.tsx:108-121`, `addGame.ts:31`, `EmptyState.tsx:17-34` (`Promise.all` — one bad `.lnk` rejects whole batch, nothing queued, no error shown).

**FE-17 · Settings mutations fail silently; rapid toggles race** — `SettingsPage.tsx:229-238`. No `onError`/refetch; double-pressing a toggle before refetch sends the same value twice (second toggle lost).

**FE-18 · Already-running games not detected at launch** — `api.ts:38` (`runningGames` defined, never called), `events.ts:68-112`. Restart Stash mid-game → no Playing badge/timer until next start/stop event.

**FE-19 · News fetch errors masquerade as "no news"** — `NewsPage.tsx:34,134-142`, `GamePage.tsx:60-63,329-333`. No `isError` branch; error shows empty-state copy.

**FE-20 · Saved default-sort can clobber a manual choice** — `LibraryPage.tsx:52-60`, `LibraryGridPage.tsx:56-63`. If settings resolve after the user clicked a sort button, apply-once effect overwrites it. (Home sort state also has no UI and BigArtHome always re-sorts played-first.)

**FE-21 · Screenshot sync interval overlaps** — `GamePage.tsx:77-95`. 5s interval for the page's whole lifetime (even on News tab), no in-flight guard; slow backend calls can stack concurrent syncs.

**FE-22 · F1 dead while a text field is focused** — `ControllerNav.tsx:204-221`. `isText` early-return precedes the F1 check.

**FE-23 · Page-focus restore doesn't move DOM focus/scroll** — `registry.ts:163-170` vs `66-77`. `enterPage()` sets virtual id only; after Back, DOM focus is on `<body>` (Space activation / screen readers don't follow the ring).

**FE-24 · Accessibility gaps** — `ControlsPage.tsx:147-160` layout tabs have no `aria-pressed`; `GamePage.tsx:277-297` tabs lack `aria-controls`/`tabpanel` wiring.

**FE-25 · Dead code / remnants** — unused icons (`LinkIcon`, `CirclePlayIcon`, `CheckIcon`, `AchievementIcon`, `SlidersIcon`, `GridIcon`, `FriendIcon`), unused `NewsCard bigArt` variant, unused `placeholderGradient` (`artwork.ts:34`), hardcoded Spotify green `#1db954` left in Wi-Fi "Connected" label (`TitleBar.tsx:161`), stale QuickAccess comment about a nonexistent Friends tab (`QuickAccess.tsx:65-66`).

---

# Rust backend bugs

## Major

**BE-01 · Path traversal via unvalidated `game_id`; imported games undeletable** — `commands/games.rs:80-83`, `commands/screenshots.rs:113-115,145,203`, `commands/artwork.rs:262-268,209-243`, `services/metadata_queue.rs:161,164-173`, `commands/data.rs:106-149`
Only `remove_game` UUID-validates. `screenshots/<id>` is created/listed for any string; `set_artwork` writes/deletes `{kind}.*` files under `artwork/<id>` for a nonexistent game *before* the FK upsert fails; `import_library` inserts JSON ids verbatim — a crafted export (`id="../../…"`, status pending) then writes/deletes outside `artwork/` via background refresh, and `remove_game` refuses non-UUIDs so it can never be deleted in UI.
Repro: `invoke('sync_game_screenshots',{gameId:'..\\..\\tmp\\evil'})` creates dirs; or import crafted export + "fix missing artwork".

**BE-02 · Screenshot watermark misfiles other games' captures** — `commands/screenshots.rs:134-141,165-171`
`since = MAX(started_at)` over all history: any shared-folder capture after this game's last-ever session start is copied in, whenever/whatsoever taken. Files are never revalidated.
Repro (confirmed live): this machine's NFS Media tab contains 7 screenshots including Stash UI captures taken while testing other screens. Play B at 10:00, screenshot A at 12:30 → open B's Media → A's shot permanently filed under B.
Fix direction: only import shared-folder files inside an actual session window (started_at..ended_at of the latest completed session, or now if still running), dedupe by content hash.

**BE-03 · SGDB key leaked to webview in fallback storage mode** — `commands/settings.rs:12-20`, `services/secrets.rs:18,31-41,87-93`
If Credential Manager fails, key lands in settings table as `sgdbApiKeyFallback`, and unfiltered `get_settings` returns it to JS — breaking the "never leaves the process" invariant. (Export correctly filters `*key*/*secret*/*token*`.)
Fix direction: strip secret keys in `get_settings`; never accept them via `update_settings`.

**BE-04 · Wi-Fi parsing is English-only; netsh decoded as UTF-8** — `commands/wifi.rs:31,58-59,69-72,91-93`
Labels (`State/SSID/Signal`) and value `connected` are matched in English; netsh output is localized, and stdout may be OEM codepage (non-ASCII SSIDs get U+FFFD and can never reconnect).

**BE-05 · Redirects bypass host allowlists (SSRF); SGDB download unbounded** — `services/steamgriddb.rs:311-332`, `services/news_images.rs:122-146`, `lib.rs:61-67`
Initial URL is allowlisted but reqwest follows ≤10 redirects to any host (incl. 127.0.0.1/LAN) — contradicting `news_images.rs`'s own claim. `Sgdb::download` buffers the whole body with no size cap.
Fix direction: redirect policy none/manual with per-hop allowlist; cap download bytes like news images (5MB).

## Minor (backend)

**BE-06 · `signal_percent` never populated** — `commands/wifi.rs:68-73`. Signal line comes after SSID in netsh output but the branch requires `ssid.is_none()`. Verified against live output: `signal=None` while connected at 62%.

**BE-07 · Wi-Fi connect only works for saved profiles; all failures say "unavailable"** — `commands/wifi.rs:28-30,86-110`. Menu lists visible neighbours but `wlan connect name=` needs a saved profile; netsh stdout/stderr discarded, every failure maps to "Wi-Fi is unavailable on this PC" (misleading toast in UI).

**BE-08 · Artwork picker pagination breaks under dimension filtering** — `commands/artwork.rs:125-164`. Slice math on unfiltered page, then filter drops items → early `hasMore:false`, items skipped. "No item ever skipped" comment is false under filtering.

**BE-09 · Blocking IO/process work inside async commands** — `commands/wifi.rs` (`Command::output`), `commands/screenshots.rs` (`reg query` + full scans + copies), `commands/artwork.rs:239` + `metadata_queue.rs:149-196` (sync image decode/resize). No timeouts; hung netsh/reg wedges a tokio worker.

**BE-10 · Elevated launches lose argument quoting** — `services/launcher.rs:25` (`args.join(" ")`) vs correct parsing in `services/args.rs`. `runAsAdmin` game with `--save "C:\My Games\save slot"` gets split into multiple args.

**BE-11 · Partial screenshot copies permanent + silent** — `commands/screenshots.rs:187-195`. Direct-to-final copy, errors swallowed via `is_ok()`, `exists()` check then treats truncated file as done forever. Concurrent syncs race.

**BE-12 · Concurrent artwork saves race on fixed `.tmp` name; reset bypasses queue** — `metadata_queue.rs:176-180`, `commands/artwork.rs:272-278`. Same-kind saves can clobber each other's temp file / DB row mismatch; `reset_artwork` spawns outside `MetadataQueue` dedupe/semaphore.

**BE-13 · Duplicate launches → duplicate sessions/watchers** — `commands/launch.rs:88-102`, `services/process_watch.rs:153-164,266`. No already-running guard; second launch overwrites manager entry (first watcher unstoppable, premature window restore/session rows duplicated).

**BE-14 · Deleting a game orphans screenshots; failed folder cleanup unrecoverable** — `commands/games.rs:85-96`. `screenshots/<id>` never removed; if `artwork/` removal fails, game row already deleted so retry hits NotFound before cleanup.

**BE-15 · Corrupt-DB recovery ignores WAL sidecars** — `db/mod.rs:28-34,59-92`. Only `stash.db` is quarantined/restored; stale `-wal`/`-shm` remain next to the replacement file.

**BE-16 · All DB errors reported as "Game not found"** — `db/games.rs:31-35`. Every rusqlite error maps to NotFound (lock/corruption/IO misreported to UI).

Checked OK (backend agent): no reachable `unwrap`/`expect` panics on user data; MIGRATION_2 rebuild verified safe with FK on (rows preserved, `wide` inserts work); netsh argv has no shell injection; `process:allow-exit`/close-to-tray paths correct.

---

# Runtime-only findings (this testing session)

**RT-01 · Bell badge undercounts unread notifications** — `TitleBar.tsx` StatusCluster.
Badge counts games with `unreadNews=true`, but Quick Access lists unread items from the news query. Live: QAM showed 5 unread Fortnite items while the bell showed no badge. Fix: count unread *items* (same query as QAM) or fix the per-game flag maintenance.

**RT-02 · Quick Access initial focus lands off-screen** — `QuickAccess.tsx:96-104` + `registry.ts` `focusFirstInGroup`.
Live: F1 → focus ring clipped at the panel's bottom edge; first item not scrolled into view (panel doesn't scroll to focused element). Related to FE-23.

**RT-03 · Spatial Right from last Home tile jumps to title-bar bell** — `spatial.ts` scoring + candidates.
Live: ←/→ flow …→ View-more tile → Right jumps focus to the bell in the title bar instead of stopping. Consider excluding cross-region jumps at row ends or scoring penalty for large vertical distance.

**RT-04 · Focus ring around the logo button is oversized** — `TitleBar.tsx` menu button `.focus-ring`.
Live: ring renders as a large white box around the whole logo button (outline-offset on a wide button). Cosmetic; consider ring on icon area only or smaller offset for icon buttons.

---

# Suggested fix order for the next agent

1. BE-01 (traversal/undeletable imports) — security/data-loss first.
2. FE-01 + FE-02 (OSK focus/z-index) — controller text entry is core to a 10-foot UI.
3. FE-03/FE-04/FE-06 (overlay-aware Back dispatch + focus containment) — one coherent piece; fixes Esc-destroys-modal-input class of bugs.
4. FE-09/FE-10/FE-13 + RT-01 (backdrop lifecycle: prune stack on null, validate selected vs filtered list, Home empty state, bell badge source).
5. BE-02 + BE-11 (screenshot session-window attribution, atomic copies) — Media correctness.
6. BE-03 (secret filtering), BE-05 (redirect policy + download cap).
7. FE-05/FE-07/FE-08 (disabled focusable forwarding, plain-control reachability, Add Game queue key).
8. BE-06/BE-07/BE-04 (Wi-Fi signal/locale/connect errors), FE-11/FE-12, then minors in numeric order per section.
