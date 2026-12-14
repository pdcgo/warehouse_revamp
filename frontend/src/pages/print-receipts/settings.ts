// HOW A RESI PRINTS — every setting and its default, in one pure place, so the settings card, the preview and the printed
// page cannot disagree (owner, 2026-12-02, the-print-page-previews-each-label):
//
//   paper     width × height in mm — default 100 × 150 (a-resi-prints-on-100-by-150-by-default)
//   sku       the order's lines — each SKU, its name and how many — under the label; off by default
//             (the-sku-list-prints-under-the-label)
//   warning   the unboxing warning box at the paper's foot; off by default (the-warning-box-prints-at-the-labels-foot)
//   invert    the box white with a black rule and black words, instead of black with white
//
// Remembered on THIS DEVICE (the-label-settings-are-remembered, as Cetak Label's): a warehouse prints on the same paper
// every day. Only what differs from the defaults is stored, so a default that changes later still reaches a device that
// never touched it. Confirm after printing is NOT here — it is on whenever the page opens, never remembered
// (the-print-page-and-the-courier-count-prototype-is-accepted).

export interface ResiSettings {
  paperWidth: number;
  paperHeight: number;
  sku: boolean;
  warning: boolean;
  invert: boolean;
}

export const DEFAULT_RESI_SETTINGS: ResiSettings = {
  paperWidth: 100,
  paperHeight: 150,
  sku: false,
  warning: false,
  invert: false,
};

/** The paper a typo cannot make — no 0 mm label, no poster. */
export const PAPER_BOUNDS = { min: 50, max: 300 } as const;

export const RESI_SETTINGS_KEY = "print-receipts.settings.v1";
/**
 * The unboxing switch the page had before (the-unboxing-warning-is-one-sentence-on-each-label) — `"on"` on a device that
 * turned it on. Read once, as the warning's starting value, so that device opens with its warning still on.
 */
export const LEGACY_UNBOXING_KEY = "print-receipts.unboxing.v1";

function clamp(n: unknown, fallback: number): number {
  const v = typeof n === "number" && Number.isFinite(n) ? n : fallback;
  return Math.min(PAPER_BOUNDS.max, Math.max(PAPER_BOUNDS.min, v));
}

/** Any stored or typed object, held to the bounds — an older or hand-edited value never breaks the page. */
export function normaliseResi(raw: Partial<ResiSettings> | null | undefined): ResiSettings {
  const s = { ...DEFAULT_RESI_SETTINGS, ...(raw ?? {}) };
  const d = DEFAULT_RESI_SETTINGS;

  return {
    paperWidth: clamp(s.paperWidth, d.paperWidth),
    paperHeight: clamp(s.paperHeight, d.paperHeight),
    sku: typeof s.sku === "boolean" ? s.sku : d.sku,
    warning: typeof s.warning === "boolean" ? s.warning : d.warning,
    invert: typeof s.invert === "boolean" ? s.invert : d.invert,
  };
}

/** This device's settings — or the defaults, when storage is empty, refuses, or holds something unreadable. */
export function loadResiSettings(): ResiSettings {
  try {
    const raw = window.localStorage.getItem(RESI_SETTINGS_KEY);
    if (raw) return normaliseResi(JSON.parse(raw) as Partial<ResiSettings>);

    return normaliseResi({ warning: window.localStorage.getItem(LEGACY_UNBOXING_KEY) === "on" });
  } catch {
    return DEFAULT_RESI_SETTINGS;
  }
}

/** Store only what differs from the defaults; an untouched page stores nothing. The old switch's key is let go. */
export function saveResiSettings(settings: ResiSettings) {
  try {
    window.localStorage.removeItem(LEGACY_UNBOXING_KEY);
    const changed = Object.fromEntries(
      Object.entries(settings).filter(([key, value]) => DEFAULT_RESI_SETTINGS[key as keyof ResiSettings] !== value),
    );
    if (Object.keys(changed).length === 0) {
      window.localStorage.removeItem(RESI_SETTINGS_KEY);
      return;
    }
    window.localStorage.setItem(RESI_SETTINGS_KEY, JSON.stringify(changed));
  } catch {
    // Storage refused (a private window, blocked site data) — the settings still hold for this visit.
  }
}

// ── The paper's arithmetic — every figure in mm ─────────────────────────────────────────────────────────────────────

/**
 * The warning box: its height. It fills the paper's width and sits on its very foot, no margin and no rounded corner
 * (owner: *"warning memenuhi kertas tanpa margin atau padding dari kertas dan tidak rounded"*).
 */
export const WARNING_MM = { height: 21 } as const;

/** The SKU list under the label: its gap above, each row's height, and at most how many rows before "+n more". */
export const SKU_MM = { gap: 1.5, row: 3.6, maxRows: 8 } as const;

/** How many SKU rows a paper draws for `lines` lines — the cap's own row included when some are left off. */
export function skuRowsOf(lines: number): number {
  return lines <= SKU_MM.maxRows ? lines : SKU_MM.maxRows + 1;
}

/**
 * WHERE THE LABEL SITS on the paper — the label's own picture down to its last inked row (its blank foot is cut, which
 * is where the warning goes), as wide as the paper, or smaller when that is too tall for what the SKU list and the
 * warning leave. Width and height in mm.
 */
export function labelFitOf(
  page: { width: number; content: number },
  s: ResiSettings,
  extras: { skuRows: number; warning: boolean },
): { width: number; height: number } {
  const below =
    (extras.skuRows > 0 ? SKU_MM.gap + extras.skuRows * SKU_MM.row : 0) +
    (extras.warning ? WARNING_MM.height : 0);
  const room = Math.max(10, s.paperHeight - below);
  const ratio = page.content > 0 ? page.content / page.width : 1;
  const fullHeight = s.paperWidth * ratio;

  if (fullHeight <= room) return { width: s.paperWidth, height: fullHeight };

  return { width: room / ratio, height: room };
}

/** 1 mm in CSS px — what the preview's zoom is worked out from. */
export const PX_PER_MM = 96 / 25.4;
