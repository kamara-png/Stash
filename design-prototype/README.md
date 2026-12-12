# Stash · Desktop UI prototype

A clickable, connected walkthrough of the Stash store-and-launcher UI, designed
at **1440 × 900** and adapting down to **1024 × 640**. It is self-contained
(no build step, no network, no real brands) and lives beside the real app.

## Open it

Double-click `index.html`, or serve the folder:

```powershell
npx serve design-prototype
```

Everything works offline: fonts are bundled in `fonts/`.

## Controls

- **Mouse**: everything is clickable.
- **Keyboard / controller**: arrow keys (or d-pad / left stick) move a spatial
  focus, `Enter` / gamepad A activates, `Escape` / B goes back,
  `Tab` / `Shift+Tab` cycle through controls.
- **Reduced motion**: Settings → Appearance → Reduced motion (also respects
  the short 150–250 ms transitions everywhere else).

## What's in here

- `index.html` – the shell
- `css/tokens.css` – colours, type, spacing, radii, motion tokens
- `css/app.css` – shell layout and the component library
- `css/screens.css` – per-screen styles
- `js/data.js` – invented games, prices, friends and notifications
- `js/screens.js` – every screen
- `js/app.js` – router, state, actions and focus navigation

Screens, in flow order: loading → update → sign in (with a failed-login state) →
store (search, filters, grid/list, skeletons, no-results) → game page → cart →
checkout → confirmation → install → library (empty state) → library detail →
launch → in-game overlay → profile → notifications → settings → exit → closing.
Community and Friends sit off the rail, and the rail footer links to the
**style guide** and the **flow map**.

All five required states are reachable: failed login (Demo button on sign-in),
not enough disk space (buy Comet Drift, 34 GB, with 24 GB free), empty library
(Preview button), no search results (search "zzzz") and skeleton loaders
(first visit to the store).

## 1440 × 900 → 1024 × 640

At 1024 × 640 the structure is unchanged but compressed: the rail drops from
224 px to 76 px and shows icons only, page padding goes 32 → 20 px, the bars
lose 8 px each, hero type steps from 46 → 34 px and game grids fall back to
150 px cards. Content keeps scrolling instead of clipping, and the navigation
order is identical at both sizes.
