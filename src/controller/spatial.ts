/**
 * Pure spatial navigation: given candidate rectangles, pick the nearest one in
 * a direction. Kept free of the DOM so it can be unit tested.
 */

export type Direction = "up" | "down" | "left" | "right";

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Candidate {
  id: string;
  group: string;
  rect: Rect;
  /** Landing spot for the first directional press when nothing is focused. */
  initial?: boolean;
}

function center(rect: Rect): { x: number; y: number } {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

/**
 * Score a candidate in a direction, or null when it is not in that direction.
 * Lower is better. Misalignment is penalised heavily so the same row/column
 * wins, and elements in the same group get a preference.
 */
export function scoreCandidate(
  current: Candidate,
  candidate: Candidate,
  direction: Direction,
): number | null {
  const a = center(current.rect);
  const b = center(candidate.rect);
  const dx = b.x - a.x;
  const dy = b.y - a.y;

  let primary: number;
  let secondary: number;
  switch (direction) {
    case "left":
      primary = -dx;
      secondary = Math.abs(dy);
      break;
    case "right":
      primary = dx;
      secondary = Math.abs(dy);
      break;
    case "up":
      primary = -dy;
      secondary = Math.abs(dx);
      break;
    case "down":
      primary = dy;
      secondary = Math.abs(dx);
      break;
  }

  // Tolerance so slightly overlapping neighbours still count.
  if (primary <= 4) return null;

  const groupBonus = candidate.group === current.group ? 0.75 : 1;
  return (primary + secondary * 2.5) * groupBonus;
}

export function findNext(
  candidates: Candidate[],
  currentId: string | null,
  direction: Direction,
): string | null {
  if (candidates.length === 0) return null;
  const current = currentId
    ? candidates.find((candidate) => candidate.id === currentId)
    : undefined;
  if (!current) {
    // Nothing focused yet: a page may nominate an initial landing spot (the
    // game page's PLAY button), so the first press in any direction lands
    // there instead of wherever reading order happens to start.
    const initial = candidates.find((candidate) => candidate.initial);
    if (initial) return initial.id;
    // Otherwise start at the first element in reading order, but never on a
    // window control (they sit at y=0 and would win the sort) unless they
    // are the only candidates.
    const nonWindow = candidates.filter((candidate) => candidate.group !== "window");
    const pool = nonWindow.length > 0 ? nonWindow : candidates;
    return [...pool].sort(
      (a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left,
    )[0].id;
  }

  let best: { id: string; score: number } | null = null;
  for (const candidate of candidates) {
    if (candidate.id === currentId) continue;
    const score = scoreCandidate(current, candidate, direction);
    if (score !== null && (best === null || score < best.score)) {
      best = { id: candidate.id, score };
    }
  }
  return best?.id ?? null;
}

/** Move to the first element of the next/previous group (Tab / Shift+Tab). */
export function nextGroupTarget(
  candidates: Candidate[],
  currentId: string | null,
  backwards: boolean,
): string | null {
  if (candidates.length === 0) return null;

  // Groups in the order their first element appears, except the window
  // controls group, which is always last: its buttons span the full title
  // bar height (top = 0) and would otherwise be the first Tab stop.
  const groups: string[] = [];
  for (const candidate of [...candidates].sort(
    (a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left,
  )) {
    if (!groups.includes(candidate.group)) groups.push(candidate.group);
  }
  const windowIndex = groups.indexOf("window");
  if (windowIndex >= 0 && windowIndex < groups.length - 1) {
    groups.splice(windowIndex, 1);
    groups.push("window");
  }
  if (groups.length === 0) return null;

  const current = currentId
    ? candidates.find((candidate) => candidate.id === currentId)
    : undefined;
  if (!current) {
    const group = backwards ? groups[groups.length - 1] : groups[0];
    return firstInGroup(candidates, group);
  }

  const index = groups.indexOf(current.group);
  const targetIndex = backwards
    ? (index - 1 + groups.length) % groups.length
    : (index + 1) % groups.length;
  return firstInGroup(candidates, groups[targetIndex]);
}

function firstInGroup(candidates: Candidate[], group: string): string | null {
  const inGroup = candidates
    .filter((candidate) => candidate.group === group)
    .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
  return inGroup[0]?.id ?? null;
}
