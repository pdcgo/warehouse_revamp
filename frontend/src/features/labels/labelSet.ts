import type { ReactNode } from "react";

import type { PrintLabel } from "./LabelPaper";

// WHAT CETAK LABEL PRINTS, WHICHEVER TRANSACTION IT IS OF — a restock's labels (pages/restock-labels) and an incoming stock
// transfer's (pages/warehouse-transfer-labels) are one page (LabelsView); each screen brings its data in this shape, and its
// words.

/** One label of a transaction: a product, where it is put, and how many are there. */
export interface RunLabel extends PrintLabel {
  productId: bigint;
  /** 0 when the source names none. */
  batchId: bigint;
  quantity: bigint;
}

/**
 * WHICH TRANSACTION — its number, as the address carries it (`?ids=503,502`). Another kind on the same print has a prefix
 * (a supplier's reshipping among the restocks, `in-902`), so two with the same number stay two.
 */
export type SourceId = string;

/**
 * ONE TRANSACTION'S LABELS.
 *
 *   loading       not in yet
 *   error         the read failed, or it is not this warehouse's to read (unknown, or another's)
 *   notPrintable  neither Tiba nor Diterima — it has no labels, and says so
 *   ready         Diterima — one per placement; Tiba — its own lines, one per product, no placement
 */
export interface LabelSet {
  id: SourceId;
  state: "loading" | "error" | "notPrintable" | "ready";
  error: unknown;
  /** Signed for and not counted yet. */
  arrived: boolean;
  labels: RunLabel[];
  /** Broken and missing units — they never became stock, so they have no label. */
  excludedCount: bigint;
}

/** How one transaction is named beside its number — its status badge, and the parcel it came in. */
export interface LabelSource {
  /** Its number as it is drawn; `#<id>` when left out. */
  number?: ReactNode;
  status: ReactNode;
  receipt: string;
}

/** What the page says, in the words of what is printed — restocks, or transfers. */
export interface LabelWords {
  selectTeam: string;
  warehouseOnly: string;
  heading: (id: string) => string;
  /** Several on the page — how many, for the badge beside the title (*3 Restok*). */
  headingMany: (count: number) => string;
  back: (id: string) => string;
  /** The only one on the page has no labels yet; and the button to its own page. */
  notPrintable: { title: (id: string) => string; text: string; open: string };
  /** Said once for a Tiba one: no placement, and where the counts come from. */
  arrivedNote: (id: SourceId) => string;
  /** How many of a line a Tiba one's label stands for. */
  expected: (count: number, id: SourceId) => string;
  /** The card naming every transaction on the print. */
  list: { title: string; remove: (id: string) => string; jump: (id: string) => string; full: string };
}

/** What is printed — in the test ids and the page's own anchors. */
export type LabelKind = "restock" | "transfer";

/** AT MOST 50 A PRINT (at-most-fifty-restocks-a-print) — a list's largest page, so one tick of its head fills it. */
export const LABELS_MAX_SOURCES = 50;
