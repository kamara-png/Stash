/**
 * Gamepad polling helpers. The pure parts (direction detection and the
 * hold-to-repeat timing) are unit tested; `useGamepad` runs the RAF loop.
 */

import { useEffect, useRef } from "react";

import type { Direction } from "./spatial";

export type GamepadAction =
  | "select"
  | "back"
  | "options"
  | "search"
  | "tabPrev"
  | "tabNext"
  | "pageUp"
  | "pageDown"
  | "view"
  | "menu";

/** Standard-mapping button index → action. */
export const BUTTON_ACTIONS: Record<number, GamepadAction> = {
  0: "select", // A / Cross
  1: "back", // B / Circle
  2: "options", // X / Square
  3: "search", // Y / Triangle
  4: "tabPrev", // LB
  5: "tabNext", // RB
  6: "pageUp", // LT
  7: "pageDown", // RT
  8: "view", // View / Create
  9: "menu", // Menu / Options
};

export const STICK_DEADZONE = 0.5;
export const INITIAL_REPEAT_MS = 400;
export const REPEAT_MS = 110;

export interface RepeatState {
  direction: Direction | null;
  nextAt: number;
}

export const idleRepeat: RepeatState = { direction: null, nextAt: 0 };

/** Direction from the d-pad (which wins) or the left stick. */
export function directionFromPad(
  buttons: ReadonlyArray<{ pressed: boolean }>,
  axes: ReadonlyArray<number>,
  deadzone: number = STICK_DEADZONE,
): Direction | null {
  if (buttons[12]?.pressed) return "up";
  if (buttons[13]?.pressed) return "down";
  if (buttons[14]?.pressed) return "left";
  if (buttons[15]?.pressed) return "right";

  const x = axes[0] ?? 0;
  const y = axes[1] ?? 0;
  const ax = Math.abs(x) > deadzone ? x : 0;
  const ay = Math.abs(y) > deadzone ? y : 0;
  if (ax === 0 && ay === 0) return null;
  if (Math.abs(ax) >= Math.abs(ay)) return ax > 0 ? "right" : "left";
  return ay > 0 ? "down" : "up";
}

/**
 * Hold-to-repeat: fires immediately on a new direction, then after 400 ms,
 * then every 110 ms.
 */
export function nextRepeat(
  state: RepeatState,
  direction: Direction | null,
  now: number,
): { fire: Direction | null; state: RepeatState } {
  if (!direction) return { fire: null, state: idleRepeat };
  if (state.direction !== direction) {
    return { fire: direction, state: { direction, nextAt: now + INITIAL_REPEAT_MS } };
  }
  if (now >= state.nextAt) {
    return { fire: direction, state: { direction, nextAt: now + REPEAT_MS } };
  }
  return { fire: null, state };
}

export function isPlayStationGamepad(id: string): boolean {
  // Xbox pads are sometimes also called "Wireless Controller", so rule them
  // out before applying the Sony markers (vendor id 054c, DualSense, …).
  if (/xbox|microsoft/i.test(id)) return false;
  return /dualsense|dualshock|playstation|wireless controller|054c|sony/i.test(id);
}

/** Short rumble on Play when the controller supports it. */
export function rumble(): void {
  try {
    const pads = navigator.getGamepads?.() ?? [];
    for (const pad of pads) {
      if (!pad) continue;
      const actuator = (
        pad as unknown as {
          vibrationActuator?: {
            playEffect?: (type: string, params: Record<string, number>) => Promise<unknown>;
          };
        }
      ).vibrationActuator;
      if (actuator?.playEffect) {
        void actuator
          .playEffect("dual-rumble", {
            duration: 120,
            strongMagnitude: 0.35,
            weakMagnitude: 0.5,
          })
          .catch(() => undefined);
        return;
      }
    }
  } catch {
    // Vibration is a nicety; never let it break a launch.
  }
}

export interface GamepadHandlers {
  onDirection: (direction: Direction) => void;
  onAction: (action: GamepadAction) => void;
  onScroll: (deltaY: number) => void;
  onConnected: (id: string) => void;
  onDisconnected: () => void;
}

/** Poll only while the window is visible, focused and a pad is connected. */
export function useGamepad(handlers: GamepadHandlers): void {
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    const connected = new Set<number>();
    const previousButtons = new Map<number, boolean[]>();
    let repeat: RepeatState = idleRepeat;
    let raf = 0;

    const onConnected = (event: GamepadEvent) => {
      connected.add(event.gamepad.index);
      latest.current.onConnected(event.gamepad.id);
    };
    const onDisconnected = (event: GamepadEvent) => {
      connected.delete(event.gamepad.index);
      if (connected.size === 0) {
        repeat = idleRepeat;
        latest.current.onDisconnected();
      }
    };
    window.addEventListener("gamepadconnected", onConnected);
    window.addEventListener("gamepaddisconnected", onDisconnected);

    // Seed pads connected before we started listening (their connect event
    // may already have fired), so polling works without a replug.
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (pad && !connected.has(pad.index)) {
        connected.add(pad.index);
        latest.current.onConnected(pad.id);
      }
    }

    const active = () =>
      document.visibilityState === "visible" &&
      document.hasFocus() &&
      connected.size > 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!active()) {
        // Mirror "no direction held" so releasing while unfocused doesn't
        // trigger a repeat burst when focus returns.
        repeat = idleRepeat;
        return;
      }

      for (const pad of navigator.getGamepads()) {
        if (!pad || !connected.has(pad.index)) continue;

        // Buttons fire on press, never while held.
        const previous = previousButtons.get(pad.index) ?? [];
        pad.buttons.forEach((button, index) => {
          if (button.pressed && !previous[index]) {
            const action = BUTTON_ACTIONS[index];
            if (action) latest.current.onAction(action);
          }
        });
        previousButtons.set(
          pad.index,
          pad.buttons.map((button) => button.pressed),
        );

        const direction = directionFromPad(pad.buttons, pad.axes);
        const result = nextRepeat(repeat, direction, now);
        repeat = result.state;
        if (result.fire) latest.current.onDirection(result.fire);

        // Right stick scrolls long content continuously.
        const rightY = pad.axes[3] ?? 0;
        if (Math.abs(rightY) > STICK_DEADZONE) {
          latest.current.onScroll(rightY * 16);
        }
        break;
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("gamepadconnected", onConnected);
      window.removeEventListener("gamepaddisconnected", onDisconnected);
    };
  }, []);
}
