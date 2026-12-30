/**
 * ROM and disc image helpers. Pure functions shared by the add-game flow,
 * the properties editor and the game page.
 *
 * `ROM_SYSTEMS` maps a system id to its display label and the file
 * extensions (lowercase, no dot) used by that system's ROMs and disc
 * images. Generic disc/container extensions (iso, chd, cue, ...) appear
 * under the first disc system that commonly uses them, so
 * `systemForPath` resolves an ambiguous extension to a sensible system
 * while `ROM_PICKER_EXTENSIONS` still lists every extension once.
 */
export const ROM_SYSTEMS: Record<string, { label: string; extensions: string[] }> = {
  nes: { label: "NES", extensions: ["nes", "fds", "unf", "unif"] },
  snes: { label: "Super Nintendo", extensions: ["smc", "sfc", "swc", "fig", "bs"] },
  gb: { label: "Game Boy", extensions: ["gb"] },
  gbc: { label: "Game Boy Color", extensions: ["gbc"] },
  gba: { label: "Game Boy Advance", extensions: ["gba", "agb"] },
  nds: { label: "Nintendo DS", extensions: ["nds"] },
  n64: { label: "Nintendo 64", extensions: ["n64", "z64", "v64"] },
  gamecube: { label: "GameCube", extensions: ["gcm", "gcz", "rvz"] },
  wii: { label: "Wii", extensions: ["wbfs", "wad"] },
  ps1: {
    label: "PlayStation",
    extensions: ["cue", "bin", "img", "ccd", "m3u"],
  },
  ps2: { label: "PlayStation 2", extensions: ["iso", "chd", "mdf", "nrg"] },
  psp: { label: "PlayStation Portable", extensions: ["cso", "pbp", "pbx"] },
  genesis: { label: "Genesis", extensions: ["md", "smd", "gen", "sg"] },
  sms: { label: "Master System", extensions: ["sms"] },
  gg: { label: "Game Gear", extensions: ["gg"] },
  pce: { label: "PC Engine", extensions: ["pce", "hes"] },
  lynx: { label: "Atari Lynx", extensions: ["lnx"] },
  ws: { label: "WonderSwan", extensions: ["ws", "wsc"] },
  vb: { label: "Virtual Boy", extensions: ["vb", "vboy"] },
  a26: { label: "Atari 2600", extensions: ["a26"] },
  a78: { label: "Atari 7800", extensions: ["a78"] },
  col: { label: "ColecoVision", extensions: ["col", "rom"] },
  int: { label: "Intellivision", extensions: ["int"] },
  jaguar: { label: "Atari Jaguar", extensions: ["jag", "j64", "abs", "cof"] },
  saturn: { label: "Sega Saturn", extensions: ["cue", "iso", "mds", "mdf", "chd"] },
  dreamcast: { label: "Dreamcast", extensions: ["gdi", "cdi", "chd"] },
  tg16: { label: "TurboGrafx-16", extensions: ["pce", "chd", "cue"] },
  atari7800: { label: "Atari 7800", extensions: ["a78"] },
};

/** Flat, de-duplicated extension list for file picker filters. */
export const ROM_PICKER_EXTENSIONS: string[] = Array.from(
  new Set(Object.values(ROM_SYSTEMS).flatMap(({ extensions }) => extensions)),
);

const EXTENSION_TO_SYSTEM = new Map<string, string>();
for (const [system, { extensions }] of Object.entries(ROM_SYSTEMS)) {
  for (const extension of extensions) {
    if (!EXTENSION_TO_SYSTEM.has(extension)) {
      EXTENSION_TO_SYSTEM.set(extension, system);
    }
  }
}

function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

function extensionOf(path: string): string | null {
  const name = fileNameOf(path).trim().toLowerCase();
  const dot = name.lastIndexOf(".");
  // No dot, a leading dot only (dotfile) or a trailing dot means no extension.
  if (dot <= 0 || dot === name.length - 1) return null;
  return name.slice(dot + 1);
}

/** System id for a ROM/disc image path, by extension, or null if unknown. */
export function systemForPath(path: string | null | undefined): string | null {
  if (!path) return null;
  const extension = extensionOf(path);
  if (!extension) return null;
  return EXTENSION_TO_SYSTEM.get(extension) ?? null;
}

/** True when the path looks like a ROM or disc image for a known system. */
export function isRomPath(path: string | null | undefined): boolean {
  return systemForPath(path) !== null;
}

/**
 * Display label for a system id. Known ids use their `ROM_SYSTEMS` label;
 * unknown ids are prettified (separators become spaces, words capitalized).
 */
export function systemLabel(system: string | null | undefined): string {
  if (!system) return "";
  const known = ROM_SYSTEMS[system];
  if (known) return known.label;
  return system
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ") || system;
}

/**
 * Human readable title from a ROM file name: directory and extension are
 * stripped, underscores, dots and hyphens become spaces, and whitespace is
 * collapsed. Letter case is kept as-is.
 */
export function prettyRomTitle(path: string | null | undefined): string {
  if (!path) return "";
  const name = fileNameOf(path).trim();
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  return stem.replace(/[._\-]+/g, " ").replace(/\s+/g, " ").trim();
}
