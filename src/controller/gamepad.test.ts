import { describe, expect, it } from "vitest";

import {
  INITIAL_REPEAT_MS,
  REPEAT_MS,
  directionFromPad,
  idleRepeat,
  isPlayStationGamepad,
  nextRepeat,
} from "./gamepad";

const noButtons = Array.from({ length: 16 }, () => ({ pressed: false }));

function withDpad(index: number) {
  return noButtons.map((button, i) => (i === index ? { pressed: true } : button));
}

describe("directionFromPad", () => {
  it("reads the d-pad", () => {
    expect(directionFromPad(withDpad(12), [])).toBe("up");
    expect(directionFromPad(withDpad(13), [])).toBe("down");
    expect(directionFromPad(withDpad(14), [])).toBe("left");
    expect(directionFromPad(withDpad(15), [])).toBe("right");
  });

  it("applies the 0.5 deadzone to the left stick", () => {
    expect(directionFromPad(noButtons, [0.4, 0])).toBeNull();
    expect(directionFromPad(noButtons, [-0.9, 0.2])).toBe("left");
    expect(directionFromPad(noButtons, [0.2, 0.8])).toBe("down");
  });

  it("picks the dominant axis", () => {
    expect(directionFromPad(noButtons, [0.7, 0.9])).toBe("down");
    expect(directionFromPad(noButtons, [0.9, 0.7])).toBe("right");
  });
});

describe("nextRepeat", () => {
  it("fires immediately, then after 400 ms, then every 110 ms", () => {
    const first = nextRepeat(idleRepeat, "right", 1000);
    expect(first.fire).toBe("right");
    expect(first.state.nextAt).toBe(1000 + INITIAL_REPEAT_MS);

    const held = nextRepeat(first.state, "right", 1100);
    expect(held.fire).toBeNull();

    const repeat1 = nextRepeat(first.state, "right", 1400);
    expect(repeat1.fire).toBe("right");
    expect(repeat1.state.nextAt).toBe(1400 + REPEAT_MS);

    const repeat2 = nextRepeat(repeat1.state, "right", 1510);
    expect(repeat2.fire).toBe("right");
  });

  it("restarts the delay when the direction changes or is released", () => {
    const first = nextRepeat(idleRepeat, "right", 1000);
    const changed = nextRepeat(first.state, "down", 1050);
    expect(changed.fire).toBe("down");
    expect(changed.state.nextAt).toBe(1050 + INITIAL_REPEAT_MS);

    const released = nextRepeat(first.state, null, 1100);
    expect(released.fire).toBeNull();
    expect(released.state).toEqual(idleRepeat);
  });
});

describe("isPlayStationGamepad", () => {
  it("detects Sony pads by name or vendor id", () => {
    expect(isPlayStationGamepad("DualSense Wireless Controller")).toBe(true);
    expect(isPlayStationGamepad("Wireless Controller (STANDARD GAMEPAD Vendor: 054c)")).toBe(true);
    expect(isPlayStationGamepad("Xbox Wireless Controller")).toBe(false);
  });
});
