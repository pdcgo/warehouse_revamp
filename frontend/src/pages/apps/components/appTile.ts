// AN APP'S LETTER TILE COLOUR — the tile an app without an icon (or with one that will not load) shows
// (apps-get-a-detail-page-an-icon-and-a-markdown-guide: *"no icon → the app's first letter on a coloured tile"*).
//
// ONE pure function of the NAME, so an app keeps its colour on every screen, every visit and every device, and two
// apps beside each other mostly differ. A categorical colour (CLAUDE.md: a hue tells things apart, it says nothing good
// or bad), from Chakra's own hue palettes — never the app's status tones (success, error …), which mean something.

/** The tile hues, in a fixed order — Chakra palettes with `.subtle` / `.fg` / `.muted` tokens. Gray is left out. */
export const APP_TILE_TONES = ["blue", "teal", "green", "orange", "purple", "pink", "cyan", "red", "yellow"] as const;

export type AppTileTone = (typeof APP_TILE_TONES)[number];

/**
 * The tone of an app's letter tile: a 32-bit FNV-1a hash of the trimmed, lower-cased name, modulo the hues. The same
 * name always gives the same hue (a rename may change it); case and surrounding spaces do not.
 */
export function appTileTone(name: string): AppTileTone {
  let hash = 0x811c9dc5;
  for (const ch of name.trim().toLowerCase()) {
    hash ^= ch.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }

  return APP_TILE_TONES[hash % APP_TILE_TONES.length]!;
}

/** The tile's letter: the name's first character, upper-cased — `?` for a name with none. */
export function appTileLetter(name: string): string {
  const first = [...name.trim()][0];

  return first ? first.toLocaleUpperCase() : "?";
}
