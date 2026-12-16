import type { LaunchPreset } from "../types";

/** Parse the stored JSON text (`[{name, args}]`) into presets. */
export function parsePresets(raw: string | null | undefined): LaunchPreset[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.flatMap((item) => {
      if (typeof item !== "object" || item === null) return [];
      const { name, args } = item as { name?: unknown; args?: unknown };
      if (typeof name !== "string" || typeof args !== "string") return [];
      const trimmedName = name.trim();
      return trimmedName ? [{ name: trimmedName, args }] : [];
    });
  } catch {
    return [];
  }
}

export function presetsToJson(presets: LaunchPreset[]): string {
  return presets.length > 0 ? JSON.stringify(presets) : "";
}

/**
 * One-line preset editor format: `Name = args; Other = -windowed`.
 * Semicolons separate presets (args themselves rarely contain them).
 */
export function presetsToLine(presets: LaunchPreset[]): string {
  return presets.map((p) => `${p.name} = ${p.args}`).join("; ");
}

export function lineToPresets(line: string): LaunchPreset[] {
  return line
    .split(";")
    .flatMap((part) => {
      const eq = part.indexOf("=");
      if (eq === -1) return [];
      const name = part.slice(0, eq).trim();
      const args = part.slice(eq + 1).trim();
      return name ? [{ name, args }] : [];
    });
}
