/**
 * Lets the global controller handler drive the on-screen keyboard's
 * non-focusable shortcuts (Y = space, B = delete, Menu = done) without putting
 * transient callbacks in the global store.
 */

export type OskShortcut = "space" | "backspace" | "done" | { char: string };

let handler: ((action: OskShortcut) => void) | null = null;

export function setOskHandler(next: ((action: OskShortcut) => void) | null): void {
  handler = next;
}

export function oskShortcut(action: OskShortcut): void {
  handler?.(action);
}
