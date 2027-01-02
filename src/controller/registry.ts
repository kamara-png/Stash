/**
 * Virtual focus for controller and keyboard navigation.
 *
 * Every focusable element registers itself with an id, a group and callbacks.
 * Movement uses the pure spatial search in `spatial.ts` over live bounding
 * rectangles. The last focused element per page is remembered so Back returns
 * to the exact card you left.
 */

import { useSyncExternalStore } from "react";

import { findNext, nextGroupTarget } from "./spatial";
import type { Candidate, Direction } from "./spatial";

export interface FocusEntry {
  id: string;
  group: string;
  getElement: () => HTMLElement | null;
  onSelect: () => void;
  onOptions?: () => void;
  getOverrides?: () => Partial<Record<Direction, string>> | undefined;
  disabled?: boolean;
  /** First directional press with nothing focused lands here (see spatial.ts). */
  initial?: boolean;
}

const entries = new Map<string, FocusEntry>();
const listeners = new Set<() => void>();
const lastFocusByPage = new Map<string, string>();
let focusedId: string | null = null;
let currentPageKey = "/";

function notify() {
  listeners.forEach((listener) => listener());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getFocusedId(): string | null {
  return focusedId;
}

export function useFocusedId(): string | null {
  return useSyncExternalStore(subscribe, getFocusedId, () => null);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function scrollIntoView(element: HTMLElement, group: string) {
  // Grid rows stay centred; lists and forms scroll the minimum amount.
  element.scrollIntoView({
    block: group === "grid" ? "center" : "nearest",
    inline: "nearest",
    behavior: prefersReducedMotion() ? "auto" : "smooth",
  });
}

export function setFocused(id: string | null): void {
  focusedId = id;
  if (id) {
    const entry = entries.get(id);
    const element = entry?.getElement();
    if (element) {
      element.focus({ preventScroll: true });
      scrollIntoView(element, entry?.group ?? "default");
    }
  }
  notify();
}

export function register(id: string, entry: FocusEntry): void {
  entries.set(id, entry);
}

export function unregister(id: string): void {
  entries.delete(id);
  if (focusedId === id) {
    focusedId = null;
    notify();
  }
}

/**
 * The topmost open overlay, if any. Overlay roots carry `data-overlay`
 * ("osk" | "modal" | "qam" | "wifi-menu" | "clock-menu" | "drawer") and are
 * mounted only while open, so the first match in priority order wins and
 * focus is contained inside it (Steam-style modal navigation).
 */
function activeOverlayScope(): string | null {
  if (typeof document === "undefined") return null;
  for (const scope of ["osk", "modal", "qam", "wifi-menu", "clock-menu", "bell-menu", "drawer"]) {
    if (document.querySelector(`[data-overlay="${scope}"]`)) return scope;
  }
  return null;
}

function candidates(): Candidate[] {
  const result: Candidate[] = [];
  const scope = activeOverlayScope();
  for (const entry of entries.values()) {
    if (entry.disabled) continue;
    const element = entry.getElement();
    if (!element) continue;
    if (scope && !element.closest(`[data-overlay="${scope}"]`)) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    result.push({
      id: entry.id,
      group: entry.group,
      initial: entry.initial,
      rect: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      },
    });
  }
  return result;
}

export function moveFocus(direction: Direction): void {
  const current = focusedId ? entries.get(focusedId) : undefined;
  const all = candidates();

  // Explicit overrides win, e.g. Up from the top grid row goes to the tabs.
  const override = current?.getOverrides?.()?.[direction];
  if (override && all.some((candidate) => candidate.id === override)) {
    setFocused(override);
    return;
  }

  const target = findNext(all, focusedId, direction);
  if (target) setFocused(target);
}

export function moveGroup(backwards: boolean): void {
  const target = nextGroupTarget(candidates(), focusedId, backwards);
  if (target) setFocused(target);
}

export function selectFocused(): boolean {
  const entry = focusedId ? entries.get(focusedId) : undefined;
  if (!entry || entry.disabled) return false;
  entry.onSelect();
  return true;
}

export function optionsFocused(): boolean {
  const entry = focusedId ? entries.get(focusedId) : undefined;
  if (!entry?.onOptions) return false;
  entry.onOptions();
  return true;
}

/** Focus the first registered element of a group (used when a modal opens). */
export function focusFirstInGroup(group: string): boolean {
  const inGroup = candidates()
    .filter((candidate) => candidate.group === group)
    .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
  const first = inGroup[0];
  if (!first) return false;
  setFocused(first.id);
  return true;
}

/** Call on route changes: saves the old page's focus and restores the new one. */
export function enterPage(key: string): void {
  if (focusedId) lastFocusByPage.set(currentPageKey, focusedId);
  currentPageKey = key;
  const remembered = lastFocusByPage.get(key);
  focusedId = remembered && entries.has(remembered) ? remembered : null;
  notify();
}

/** Called by a modal before it takes focus, so closing can restore it. */
export function captureFocus(): string | null {
  return focusedId;
}

export function restoreFocus(id: string | null): void {
  if (id && entries.has(id)) setFocused(id);
  else setFocused(null);
}
