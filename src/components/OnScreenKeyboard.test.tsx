import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { oskShortcut } from "../controller/oskBridge";
import { getFocusedId, setFocused } from "../controller/registry";
import { useUiStore } from "../store/uiStore";
import { OnScreenKeyboard } from "./OnScreenKeyboard";

function openOsk(value: string, onCommit: (value: string) => void) {
  act(() => {
    useUiStore.getState().openOsk(value, onCommit);
  });
}

describe("OnScreenKeyboard", () => {
  beforeEach(() => {
    act(() => {
      useUiStore.setState({ osk: null });
      setFocused(null);
    });
  });

  afterEach(() => {
    act(() => {
      useUiStore.setState({ osk: null });
      setFocused(null);
    });
  });

  it("renders nothing when osk is null", () => {
    const { container } = render(<OnScreenKeyboard />);
    expect(container.querySelector('[data-overlay="osk"]')).toBeNull();
    expect(screen.queryByText("On-screen keyboard")).toBeNull();
  });

  it("renders letter keys and the current value when open (FE-01/FE-02)", () => {
    const onCommit = vi.fn();
    render(<OnScreenKeyboard />);
    openOsk("", onCommit);

    const root = document.querySelector('[data-overlay="osk"]');
    expect(root).toBeTruthy();
    // FE-02 fix: OSK now sits above the modal overlay (z-50).
    expect(root?.className).toContain("z-[70]");
    expect(screen.getByText("q")).toBeTruthy();
    expect(screen.getByText("a")).toBeTruthy();
    expect(screen.getByText("Delete")).toBeTruthy();
    expect(screen.getByText("Space")).toBeTruthy();
    expect(screen.getByText("Done")).toBeTruthy();
  });

  it("clicking a letter key appends to the store value and commits it", () => {
    const onCommit = vi.fn();
    render(<OnScreenKeyboard />);
    openOsk("", onCommit);

    fireEvent.click(screen.getByText("q"));
    expect(useUiStore.getState().osk?.value).toBe("q");
    expect(onCommit).toHaveBeenLastCalledWith("q");

    fireEvent.click(screen.getByText("a"));
    expect(useUiStore.getState().osk?.value).toBe("qa");
    expect(onCommit).toHaveBeenLastCalledWith("qa");
  });

  it("Delete key removes the last character and commits", () => {
    const onCommit = vi.fn();
    render(<OnScreenKeyboard />);
    openOsk("ab", onCommit);

    fireEvent.click(screen.getByText("Delete"));
    expect(useUiStore.getState().osk?.value).toBe("a");
    expect(onCommit).toHaveBeenLastCalledWith("a");
  });

  it("Space key appends a space", () => {
    const onCommit = vi.fn();
    render(<OnScreenKeyboard />);
    openOsk("a", onCommit);

    fireEvent.click(screen.getByText("Space"));
    expect(useUiStore.getState().osk?.value).toBe("a ");
    expect(onCommit).toHaveBeenLastCalledWith("a ");
  });

  it("Done key closes the OSK in the store", () => {
    const onCommit = vi.fn();
    render(<OnScreenKeyboard />);
    openOsk("", onCommit);

    fireEvent.click(screen.getByText("Done"));
    expect(useUiStore.getState().osk).toBeNull();
  });

  it("controller shortcut via oskBridge appends a char while open (FE-01)", () => {
    const onCommit = vi.fn();
    render(<OnScreenKeyboard />);
    openOsk("", onCommit);

    act(() => oskShortcut({ char: "z" }));
    expect(useUiStore.getState().osk?.value).toBe("z");
    expect(onCommit).toHaveBeenLastCalledWith("z");

    act(() => oskShortcut("backspace"));
    expect(useUiStore.getState().osk?.value).toBe("");
    expect(onCommit).toHaveBeenLastCalledWith("");
  });

  it("oskBridge shortcut does nothing after the OSK closes", () => {
    const onCommit = vi.fn();
    render(<OnScreenKeyboard />);
    openOsk("a", onCommit);
    act(() => useUiStore.getState().closeOsk());
    onCommit.mockClear();

    act(() => oskShortcut({ char: "z" }));
    expect(onCommit).not.toHaveBeenCalled();
    expect(useUiStore.getState().osk).toBeNull();
  });

  it("takes focus on open: first OSK key is focused after the open timer (FE-01)", async () => {
    const onCommit = vi.fn();
    render(<OnScreenKeyboard />);
    openOsk("", onCommit);

    // The component focuses the first key from a zero-delay timer.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });

    const focusedId = getFocusedId();
    expect(focusedId).toBeTruthy();
    expect(focusedId?.startsWith("osk-")).toBe(true);
    // The focused key carries the ring class.
    const ringed = document.querySelector(".focus-ring");
    expect(ringed).toBeTruthy();
    expect(ringed?.textContent).toBeTruthy();
  });
});
