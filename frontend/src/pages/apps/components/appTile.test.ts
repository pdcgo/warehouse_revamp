import { describe, expect, it } from "vitest";

import { APP_TILE_TONES, appTileLetter, appTileTone } from "./appTile";

// THE LETTER TILE — its colour is one pure function of the name (stable on every screen and visit), its letter the
// name's first character.
describe("appTileTone", () => {
  it("gives the same tone for the same name, every time", () => {
    for (const name of ["San Warehouse Extension", "Label Printer Helper", "Root Tool", "Draft App", "Ā", ""]) {
      const first = appTileTone(name);
      for (let i = 0; i < 5; i++) expect(appTileTone(name)).toBe(first);
    }
  });

  it("ignores case and the spaces around the name", () => {
    expect(appTileTone("  label printer helper ")).toBe(appTileTone("Label Printer Helper"));
  });

  // Pinned values: a change of the hash or the hue list recolours every app the teams already know.
  it.each([
    ["San Warehouse Extension", "blue"],
    ["Label Printer Helper", "red"],
    ["Root Tool", "purple"],
    ["Stock Scanner", "teal"],
  ])("%s keeps its hue (%s)", (name, want) => {
    expect(appTileTone(name)).toBe(want);
  });

  it("spreads names over the hues", () => {
    const names = Array.from({ length: 90 }, (_, i) => `App ${i}`);
    const used = new Set(names.map(appTileTone));
    expect(used.size).toBeGreaterThanOrEqual(APP_TILE_TONES.length - 1);
  });
});

describe("appTileLetter", () => {
  it.each([
    ["San Warehouse Extension", "S"],
    ["  root tool", "R"],
    ["édition", "É"],
    ["", "?"],
    ["   ", "?"],
  ])("%j → %s", (name, want) => {
    expect(appTileLetter(name)).toBe(want);
  });
});
