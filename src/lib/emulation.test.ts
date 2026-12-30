import { describe, expect, it } from "vitest";

import {
  ROM_PICKER_EXTENSIONS,
  ROM_SYSTEMS,
  isRomPath,
  prettyRomTitle,
  systemForPath,
  systemLabel,
} from "./emulation";

describe("ROM_SYSTEMS", () => {
  const required = [
    "nes",
    "snes",
    "gb",
    "gbc",
    "gba",
    "nds",
    "n64",
    "gamecube",
    "wii",
    "ps1",
    "ps2",
    "psp",
    "genesis",
    "sms",
    "gg",
    "pce",
    "lynx",
    "ws",
    "vb",
    "a26",
    "a78",
    "col",
    "int",
    "jaguar",
    "saturn",
    "dreamcast",
    "tg16",
    "atari7800",
  ];

  it("covers every required system with a label and extensions", () => {
    for (const system of required) {
      expect(ROM_SYSTEMS[system], system).toBeDefined();
      expect(ROM_SYSTEMS[system].label.length, system).toBeGreaterThan(0);
      expect(ROM_SYSTEMS[system].extensions.length, system).toBeGreaterThan(0);
    }
  });

  it("uses lowercase extensions without dots", () => {
    for (const { extensions } of Object.values(ROM_SYSTEMS)) {
      for (const extension of extensions) {
        expect(extension).toBe(extension.toLowerCase());
        expect(extension).not.toContain(".");
        expect(extension).not.toContain(" ");
      }
    }
  });

  it("gives genesis its md, smd and gen extensions", () => {
    expect(ROM_SYSTEMS.genesis.extensions).toEqual(
      expect.arrayContaining(["md", "smd", "gen"]),
    );
  });

  it("lists the generic disc and container images", () => {
    for (const extension of ["iso", "chd", "cue", "pbp", "cso", "gcz", "rvz", "wbfs", "m3u"]) {
      expect(ROM_PICKER_EXTENSIONS, extension).toContain(extension);
    }
  });
});

describe("ROM_PICKER_EXTENSIONS", () => {
  it("is flat and de-duplicated", () => {
    expect(new Set(ROM_PICKER_EXTENSIONS).size).toBe(ROM_PICKER_EXTENSIONS.length);
    const fromSystems = new Set(
      Object.values(ROM_SYSTEMS).flatMap(({ extensions }) => extensions),
    );
    expect(new Set(ROM_PICKER_EXTENSIONS)).toEqual(fromSystems);
  });
});

describe("systemForPath", () => {
  it("identifies cartridge systems by extension", () => {
    expect(systemForPath("Super_Mario_World.smc")).toBe("snes");
    expect(systemForPath("contra.nes")).toBe("nes");
    expect(systemForPath("tetris.gb")).toBe("gb");
    expect(systemForPath("pokemon.gbc")).toBe("gbc");
    expect(systemForPath("pokemon-emerald.gba")).toBe("gba");
    expect(systemForPath("mario-kart.nds")).toBe("nds");
    expect(systemForPath("mario64.z64")).toBe("n64");
    expect(systemForPath("sonic.md")).toBe("genesis");
    expect(systemForPath("sonic.smd")).toBe("genesis");
    expect(systemForPath("sonic.gen")).toBe("genesis");
    expect(systemForPath("alex.sms")).toBe("sms");
    expect(systemForPath("columns.gg")).toBe("gg");
    expect(systemForPath("dracula.pce")).toBe("pce");
    expect(systemForPath("electrocop.lnx")).toBe("lynx");
    expect(systemForPath("wsc.wsc")).toBe("ws");
    expect(systemForPath("wario-land.vb")).toBe("vb");
    expect(systemForPath("pitfall.a26")).toBe("a26");
    expect(systemForPath("ballblazer.a78")).toBe("a78");
    expect(systemForPath("donkey-kong.col")).toBe("col");
    expect(systemForPath("astrosmash.int")).toBe("int");
    expect(systemForPath("avp.jag")).toBe("jaguar");
  });

  it("identifies disc systems and container images", () => {
    expect(systemForPath("game.gcm")).toBe("gamecube");
    expect(systemForPath("game.gcz")).toBe("gamecube");
    expect(systemForPath("game.rvz")).toBe("gamecube");
    expect(systemForPath("game.wbfs")).toBe("wii");
    expect(systemForPath("disc.cue")).toBe("ps1");
    expect(systemForPath("disc.iso")).toBe("ps2");
    expect(systemForPath("game.chd")).toBe("ps2");
    expect(systemForPath("game.cso")).toBe("psp");
    expect(systemForPath("game.pbp")).toBe("psp");
    expect(systemForPath("game.m3u")).toBe("ps1");
    expect(systemForPath("sonic.gdi")).toBe("dreamcast");
    expect(systemForPath("nights.cue")).toBe("ps1");
  });

  it("strips directories with either separator", () => {
    expect(systemForPath("C:\\roms\\pokemon-emerald.gba")).toBe("gba");
    expect(systemForPath("roms/snes/Super_Mario_World.smc")).toBe("snes");
    expect(systemForPath("C:\\roms\\mixed/separators\\mario64.n64")).toBe("n64");
  });

  it("matches extensions case-insensitively", () => {
    expect(systemForPath("GAME.GBA")).toBe("gba");
    expect(systemForPath("Game.SmC")).toBe("snes");
    expect(systemForPath("DISC.ISO")).toBe("ps2");
  });

  it("uses the last extension only", () => {
    expect(systemForPath("game.gba.backup")).toBeNull();
    expect(systemForPath("my.game.iso")).toBe("ps2");
  });

  it("returns null for unknown or missing extensions", () => {
    expect(systemForPath("game.exe")).toBeNull();
    expect(systemForPath("notes.txt")).toBeNull();
    expect(systemForPath("no-extension")).toBeNull();
    expect(systemForPath("trailingdot.")).toBeNull();
    expect(systemForPath(".gba")).toBeNull();
    expect(systemForPath("")).toBeNull();
    expect(systemForPath(null)).toBeNull();
    expect(systemForPath(undefined)).toBeNull();
  });
});

describe("isRomPath", () => {
  it("is true for ROM and disc image paths", () => {
    expect(isRomPath("C:\\roms\\pokemon-emerald.gba")).toBe(true);
    expect(isRomPath("roms/disc.chd")).toBe(true);
    expect(isRomPath("roms/disc.cue")).toBe(true);
    expect(isRomPath("roms/game.ISO")).toBe(true);
  });

  it("is false for executables, shortcuts and unknown files", () => {
    expect(isRomPath("game.exe")).toBe(false);
    expect(isRomPath("game.lnk")).toBe(false);
    expect(isRomPath("readme.txt")).toBe(false);
    expect(isRomPath("")).toBe(false);
    expect(isRomPath(null)).toBe(false);
    expect(isRomPath(undefined)).toBe(false);
  });
});

describe("systemLabel", () => {
  it("returns the display label for known systems", () => {
    expect(systemLabel("nes")).toBe("NES");
    expect(systemLabel("snes")).toBe("Super Nintendo");
    expect(systemLabel("gba")).toBe("Game Boy Advance");
    expect(systemLabel("ps1")).toBe("PlayStation");
    expect(systemLabel("ps2")).toBe("PlayStation 2");
    expect(systemLabel("gamecube")).toBe("GameCube");
    expect(systemLabel("genesis")).toBe("Genesis");
  });

  it("prettifies unknown system ids", () => {
    expect(systemLabel("my-system")).toBe("My System");
    expect(systemLabel("cool_handheld")).toBe("Cool Handheld");
    expect(systemLabel("custom")).toBe("Custom");
  });

  it("returns an empty string for empty input", () => {
    expect(systemLabel("")).toBe("");
    expect(systemLabel(null)).toBe("");
    expect(systemLabel(undefined)).toBe("");
  });
});

describe("prettyRomTitle", () => {
  it("strips directory and extension and turns underscores into spaces", () => {
    expect(prettyRomTitle("Super_Mario_World.smc")).toBe("Super Mario World");
  });

  it("strips Windows directories and turns hyphens into spaces", () => {
    expect(prettyRomTitle("C:\\roms\\pokemon-emerald.gba")).toBe("pokemon emerald");
  });

  it("strips POSIX directories", () => {
    expect(prettyRomTitle("/home/user/roms/zelda-link_to_the_past.sfc")).toBe(
      "zelda link to the past",
    );
  });

  it("turns dots inside the stem into spaces", () => {
    expect(prettyRomTitle("Pokemon.Emerald.gba")).toBe("Pokemon Emerald");
  });

  it("collapses repeated separators and whitespace", () => {
    expect(prettyRomTitle("C:\\roms\\Super__Mario...World 64.n64")).toBe("Super Mario World 64");
    expect(prettyRomTitle("game - part_one.chd")).toBe("game part one");
  });

  it("keeps the original case", () => {
    expect(prettyRomTitle("CHRONO_trigger.SMC")).toBe("CHRONO trigger");
  });

  it("handles files without an extension", () => {
    expect(prettyRomTitle("C:\\roms\\Homebrew_Game")).toBe("Homebrew Game");
  });

  it("returns an empty string for empty input", () => {
    expect(prettyRomTitle("")).toBe("");
    expect(prettyRomTitle(null)).toBe("");
    expect(prettyRomTitle(undefined)).toBe("");
  });
});
