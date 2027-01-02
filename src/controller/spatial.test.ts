import { describe, expect, it } from "vitest";

import { findNext, nextGroupTarget } from "./spatial";
import type { Candidate } from "./spatial";

function cell(id: string, left: number, top: number, group = "grid"): Candidate {
  return { id, group, rect: { left, top, width: 100, height: 100 } };
}

// 3x3 grid at 100px pitch.
const grid: Candidate[] = [];
for (let row = 0; row < 3; row += 1) {
  for (let col = 0; col < 3; col += 1) {
    grid.push(cell(`r${row}c${col}`, col * 100, row * 100));
  }
}

describe("findNext", () => {
  it("moves to the nearest neighbour in each direction", () => {
    expect(findNext(grid, "r1c1", "left")).toBe("r1c0");
    expect(findNext(grid, "r1c1", "right")).toBe("r1c2");
    expect(findNext(grid, "r1c1", "up")).toBe("r0c1");
    expect(findNext(grid, "r1c1", "down")).toBe("r2c1");
  });

  it("prefers the same row over a diagonal element", () => {
    // A tall element on the right, slightly offset vertically, should still win
    // over something far above.
    const candidates = [
      cell("start", 100, 100),
      cell("aligned", 200, 110),
      cell("far", 210, -300),
    ];
    expect(findNext(candidates, "start", "right")).toBe("aligned");
  });

  it("returns null at the edge", () => {
    expect(findNext(grid, "r0c0", "up")).toBeNull();
    expect(findNext(grid, "r0c0", "left")).toBeNull();
  });

  it("starts at the first element when nothing is focused", () => {
    expect(findNext(grid, null, "down")).toBe("r0c0");
  });

  it("lands on the initial candidate first, whatever the direction", () => {
    // The game page nominates PLAY: no matter which way the first press
    // goes, focus lands there rather than on the header in reading order.
    const candidates: Candidate[] = [
      { ...cell("logo", 16, 8, "header") },
      { ...cell("game-play", 200, 400, "actions"), initial: true },
      { ...cell("game-favorite", 1500, 700, "actions") },
    ];
    expect(findNext(candidates, null, "down")).toBe("game-play");
    expect(findNext(candidates, null, "up")).toBe("game-play");
    expect(findNext(candidates, null, "left")).toBe("game-play");
    expect(findNext(candidates, null, "right")).toBe("game-play");
  });

  it("can jump to another group, e.g. from the grid up to the tabs", () => {
    const candidates = [
      cell("tab-library", 0, 0, "tabs"),
      cell("tab-news", 120, 0, "tabs"),
      ...grid.map((entry) => ({
        ...entry,
        rect: { ...entry.rect, top: entry.rect.top + 200 },
      })),
    ];
    // The middle grid column (x=150) is closest to the second tab (x=170).
    expect(findNext(candidates, "r0c1", "up")).toBe("tab-news");
  });
});

describe("window controls are last", () => {
  // Window buttons span the full title-bar height (top = 0), so without
  // special handling they win every reading-order sort and Tab would land
  // on Minimize (and Right/Right/Enter would hit Close).
  const candidates = [
    cell("window-min", 1700, 0, "window"),
    cell("window-max", 1800, 0, "window"),
    cell("window-close", 1900, 0, "window"),
    cell("logo", 16, 8, "header"),
    cell("bell", 1450, 12, "header"),
    cell("wifi", 1520, 12, "header"),
    cell("clock", 1600, 12, "header"),
    cell("tile", 100, 400, "shelf"),
  ];

  it("arrow-first navigation starts at the logo, not Minimize", () => {
    expect(findNext(candidates, null, "down")).toBe("logo");
  });

  it("Tab starts at the header and cycles window controls last", () => {
    expect(nextGroupTarget(candidates, null, false)).toBe("logo");
    expect(nextGroupTarget(candidates, "tile", false)).toBe("window-min");
    expect(nextGroupTarget(candidates, "window-close", false)).toBe("logo");
    expect(nextGroupTarget(candidates, "logo", true)).toBe("window-min");
  });
});

describe("nextGroupTarget", () => {
  it("cycles through groups in both directions", () => {
    const candidates = [
      cell("tab", 0, 0, "tabs"),
      cell("card", 0, 100, "grid"),
      cell("play", 0, 300, "actions"),
    ];
    expect(nextGroupTarget(candidates, "card", false)).toBe("play");
    expect(nextGroupTarget(candidates, "card", true)).toBe("tab");
    expect(nextGroupTarget(candidates, "play", false)).toBe("tab");
  });
});
