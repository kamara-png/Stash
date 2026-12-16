import { describe, expect, it } from "vitest";

import { lineToPresets, parsePresets, presetsToJson, presetsToLine } from "./presets";

describe("launch presets", () => {
  it("round-trips JSON storage", () => {
    const presets = [
      { name: "Windowed", args: "-windowed" },
      { name: "VR", args: "-vr -dx11" },
    ];
    expect(parsePresets(presetsToJson(presets))).toEqual(presets);
  });

  it("tolerates missing or malformed stored values", () => {
    expect(parsePresets(null)).toEqual([]);
    expect(parsePresets("not json")).toEqual([]);
    expect(parsePresets('[{"name":"X"}]')).toEqual([]);
  });

  it("parses the one-line editor format", () => {
    expect(lineToPresets("Windowed = -windowed -noborder; Low = -dx11")).toEqual([
      { name: "Windowed", args: "-windowed -noborder" },
      { name: "Low", args: "-dx11" },
    ]);
    expect(lineToPresets("no separator here")).toEqual([]);
    expect(presetsToLine([{ name: "A", args: "-a" }])).toBe("A = -a");
  });
});
