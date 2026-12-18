import type { InputBinding, InputProfile } from "../types";

/** Controller targets a keyboard or mouse source can drive, in editor order. */
export const INPUT_TARGETS: string[] = [
  "A",
  "B",
  "X",
  "Y",
  "LB",
  "RB",
  "LT",
  "RT",
  "L3",
  "R3",
  "Start",
  "Back",
  "DpadUp",
  "DpadDown",
  "DpadLeft",
  "DpadRight",
  "LeftStickUp",
  "LeftStickDown",
  "LeftStickLeft",
  "LeftStickRight",
  "RightStickUp",
  "RightStickDown",
  "RightStickLeft",
  "RightStickRight",
];

/** Physical pad buttons the guided mapping editor offers, in editor order. */
export const PAD_BUTTON_SOURCES: Array<{ source: string; label: string }> = [
  { source: "pad:South", label: "South" },
  { source: "pad:East", label: "East" },
  { source: "pad:West", label: "West" },
  { source: "pad:North", label: "North" },
  { source: "pad:LB", label: "LB" },
  { source: "pad:RB", label: "RB" },
  { source: "pad:LT", label: "LT" },
  { source: "pad:RT", label: "RT" },
  { source: "pad:L3", label: "L3" },
  { source: "pad:R3", label: "R3" },
  { source: "pad:Start", label: "Start" },
  { source: "pad:Back", label: "Back" },
  { source: "pad:DpadUp", label: "Dpad up" },
  { source: "pad:DpadDown", label: "Dpad down" },
  { source: "pad:DpadLeft", label: "Dpad left" },
  { source: "pad:DpadRight", label: "Dpad right" },
];

/** The backend default profile, mirrored so Reset matches a fresh game. */
export function defaultInputProfile(): InputProfile {
  const pairs: Array<[string, string]> = [
    ["key:KeyW", "LeftStickUp"],
    ["key:KeyA", "LeftStickLeft"],
    ["key:KeyS", "LeftStickDown"],
    ["key:KeyD", "LeftStickRight"],
    ["key:KeyI", "RightStickUp"],
    ["key:KeyJ", "RightStickLeft"],
    ["key:KeyK", "RightStickDown"],
    ["key:KeyL", "RightStickRight"],
    ["key:ArrowUp", "DpadUp"],
    ["key:ArrowDown", "DpadDown"],
    ["key:ArrowLeft", "DpadLeft"],
    ["key:ArrowRight", "DpadRight"],
    ["key:Space", "A"],
    ["key:ControlLeft", "B"],
    ["key:KeyE", "X"],
    ["key:KeyR", "Y"],
    ["key:KeyQ", "LB"],
    ["key:KeyF", "RB"],
    ["mouse:right", "LT"],
    ["mouse:left", "RT"],
    ["key:ShiftLeft", "L3"],
    ["mouse:middle", "R3"],
    ["key:Escape", "Start"],
    ["key:Tab", "Back"],
  ];
  return {
    bindings: pairs.map(([source, target]) => ({ source, target })),
    mouseSensitivity: 0.0035,
    mouseDeadzone: 0.12,
    mouseCurve: 1.4,
    mouseReturnHalfLifeMs: 90,
    physicalMode: "virtual",
    padDeadzone: 0.15,
    padMappings: [],
  };
}

/** Set one target binding, dropping anything using the same source or target. */
export function applyBinding(
  bindings: InputBinding[],
  target: string,
  source: string,
): InputBinding[] {
  return [
    ...bindings.filter((binding) => binding.target !== target && binding.source !== source),
    { source, target },
  ];
}

const KEY_LABELS: Record<string, string> = {
  Space: "Space",
  Escape: "Esc",
  Tab: "Tab",
  Backspace: "Backspace",
  Enter: "Enter",
  ShiftLeft: "Left Shift",
  ShiftRight: "Right Shift",
  ControlLeft: "Left Ctrl",
  ControlRight: "Right Ctrl",
  AltLeft: "Left Alt",
  AltRight: "Right Alt",
  MetaLeft: "Left Windows",
  MetaRight: "Right Windows",
  ArrowUp: "Up arrow",
  ArrowDown: "Down arrow",
  ArrowLeft: "Left arrow",
  ArrowRight: "Right arrow",
  CapsLock: "Caps Lock",
};

/** Friendly label for a stored source such as "key:KeyW" or "mouse:left". */
export function friendlySource(source: string): string {
  if (!source) return "Not bound";
  if (source === "mouse:left") return "Left mouse button";
  if (source === "mouse:right") return "Right mouse button";
  if (source === "mouse:middle") return "Middle mouse button";
  if (source.startsWith("pad:")) {
    const name = source.slice("pad:".length);
    const known = PAD_BUTTON_SOURCES.find((entry) => entry.source === source);
    return known ? `${known.label} button` : `${name} button`;
  }
  if (source.startsWith("key:")) {
    const code = source.slice("key:".length);
    if (KEY_LABELS[code]) return KEY_LABELS[code];
    if (/^Key[A-Z]$/.test(code)) return code.slice("Key".length);
    if (/^Digit[0-9]$/.test(code)) return code.slice("Digit".length);
    return code;
  }
  return source;
}

const TARGET_LABELS: Record<string, string> = {
  DpadUp: "Dpad up",
  DpadDown: "Dpad down",
  DpadLeft: "Dpad left",
  DpadRight: "Dpad right",
  LeftStickUp: "Left stick up",
  LeftStickDown: "Left stick down",
  LeftStickLeft: "Left stick left",
  LeftStickRight: "Left stick right",
  RightStickUp: "Right stick up",
  RightStickDown: "Right stick down",
  RightStickLeft: "Right stick left",
  RightStickRight: "Right stick right",
};

/** Friendly label for a controller target name. */
export function friendlyTarget(target: string): string {
  return TARGET_LABELS[target] ?? target;
}

/** Short id-safe slug for focus ids built from device names and sources. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}
