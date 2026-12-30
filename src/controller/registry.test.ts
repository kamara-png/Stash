import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  focusFirstInGroup,
  getFocusedId,
  moveFocus,
  register,
  selectFocused,
  setFocused,
  unregister,
} from "./registry";

interface FakeEntry {
  id: string;
  el: HTMLButtonElement;
  onSelect: () => void;
}

/** Append a button with a fixed rect so spatial sorting is deterministic. */
function makeButton(
  id: string,
  top: number,
  left: number,
  group = "test-group",
  disabled = false,
): FakeEntry {
  const el = document.createElement("button");
  el.textContent = id;
  el.getBoundingClientRect = () =>
    ({
      x: left,
      y: top,
      left,
      top,
      right: left + 20,
      bottom: top + 20,
      width: 20,
      height: 20,
      toJSON: () => ({}),
    }) as DOMRect;
  document.body.appendChild(el);
  const onSelect = vi.fn();
  register(id, {
    id,
    group,
    disabled,
    getElement: () => el,
    onSelect,
  });
  return { id, el, onSelect };
}

describe("registry", () => {
  const made: FakeEntry[] = [];

  beforeEach(() => {
    setFocused(null);
  });

  afterEach(() => {
    for (const entry of made.splice(0)) {
      unregister(entry.id);
      entry.el.remove();
    }
    setFocused(null);
  });

  function track(entry: FakeEntry): FakeEntry {
    made.push(entry);
    return entry;
  }

  it("focusFirstInGroup focuses the topmost-then-leftmost entry in the group", () => {
    track(makeButton("reg-b", 100, 0));
    track(makeButton("reg-a", 0, 50));
    track(makeButton("reg-c", 0, 10));
    // An entry in another group, even higher up, must be ignored.
    track(makeButton("reg-other", -50, 0, "other-group"));

    expect(focusFirstInGroup("test-group")).toBe(true);
    expect(getFocusedId()).toBe("reg-c");
  });

  it("focusFirstInGroup returns false for an unknown group", () => {
    track(makeButton("reg-only", 0, 0));
    expect(focusFirstInGroup("no-such-group")).toBe(false);
  });

  it("focusFirstInGroup skips disabled entries", () => {
    track(makeButton("reg-dis", 0, 0, "test-group", true));
    track(makeButton("reg-ok", 10, 0));
    expect(focusFirstInGroup("test-group")).toBe(true);
    expect(getFocusedId()).toBe("reg-ok");
  });

  it("moveFocus right moves to the nearest candidate in that direction", () => {
    track(makeButton("reg-left", 0, 0));
    track(makeButton("reg-right", 0, 100));
    setFocused("reg-left");
    moveFocus("right");
    expect(getFocusedId()).toBe("reg-right");
  });

  it("selectFocused fires onSelect for an enabled focused entry", () => {
    const entry = track(makeButton("reg-sel", 0, 0));
    setFocused("reg-sel");
    expect(selectFocused()).toBe(true);
    expect(entry.onSelect).toHaveBeenCalledTimes(1);
  });

  it("selectFocused returns false and does not fire for a disabled entry (FE-05)", () => {
    const entry = track(makeButton("reg-no", 0, 0, "test-group", true));
    setFocused("reg-no");
    expect(selectFocused()).toBe(false);
    expect(entry.onSelect).not.toHaveBeenCalled();
  });

  it("candidates respect overlay containment: entries outside the top overlay are excluded (FE-06)", () => {
    const overlay = document.createElement("div");
    overlay.setAttribute("data-overlay", "modal");
    document.body.appendChild(overlay);
    try {
      const outside = track(makeButton("reg-outside", 0, 0));
      expect(outside.el.closest('[data-overlay="modal"]')).toBeNull();

      // focusFirstInGroup must not land outside the open modal overlay.
      expect(focusFirstInGroup("test-group")).toBe(false);
    } finally {
      overlay.remove();
    }
  });
});
