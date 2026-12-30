import { fireEvent, render, screen } from "@testing-library/react";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getFocusedId, selectFocused, setFocused } from "../controller/registry";
import { FocusableButton } from "./FocusableButton";

describe("FocusableButton", () => {
  beforeEach(() => {
    act(() => setFocused(null));
  });

  it("fires onSelect on click", () => {
    const onSelect = vi.fn();
    render(<FocusableButton onSelect={onSelect}>Play</FocusableButton>);
    fireEvent.click(screen.getByText("Play"));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("fires onSelect via registry selectFocused when focused (controller A button)", () => {
    const onSelect = vi.fn();
    render(
      <FocusableButton id="fb-play" onSelect={onSelect}>
        Play
      </FocusableButton>,
    );
    act(() => setFocused("fb-play"));
    expect(getFocusedId()).toBe("fb-play");
    let handled = false;
    act(() => {
      handled = selectFocused();
    });
    expect(handled).toBe(true);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("gets the focus-ring class when registry focus lands on it", () => {
    const onSelect = vi.fn();
    render(
      <FocusableButton id="fb-ring" className="base-cls" onSelect={onSelect}>
        Ring target
      </FocusableButton>,
    );
    const button = screen.getByText("Ring target");
    expect(button.className).not.toContain("focus-ring");
    act(() => setFocused("fb-ring"));
    expect(screen.getByText("Ring target").className).toContain("focus-ring");
    expect(screen.getByText("Ring target").className).toContain("base-cls");
  });

  // FE-05 regression: a disabled button must not be selectable by controller.
  it("FE-05: disabled button does not fire onSelect via registry selectFocused", () => {
    const onSelect = vi.fn();
    render(
      <FocusableButton id="fb-disabled" disabled onSelect={onSelect}>
        Nope
      </FocusableButton>,
    );
    const button = screen.getByText("Nope") as HTMLButtonElement;
    expect(button.disabled).toBe(true);

    act(() => setFocused("fb-disabled"));
    let handled = true;
    act(() => {
      handled = selectFocused();
    });
    expect(handled).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("FE-05: disabled button does not fire onSelect on click", () => {
    const onSelect = vi.fn();
    render(
      <FocusableButton disabled onSelect={onSelect}>
        Nope click
      </FocusableButton>,
    );
    fireEvent.click(screen.getByText("Nope click"));
    expect(onSelect).not.toHaveBeenCalled();
  });
});
