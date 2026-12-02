import type { Chosen, LabelState } from "./types";

// A LABEL THAT IS "TIDAK VALID", AND THE CHECK IS SIMPLE (owner, 2026-12-02: *"resi tidak valid checknya sesimpel dia tidak
// ada, tidak pdf atau gambar, atau awbnya tidak memenuhi regex /^[a-zA-Z0-9-|]$/g"*, a-label-is-invalid-by-three-simple-checks)
// — three things, in this order:
//
//   noLabel   no file attached
//   awb       the resi is empty or holds anything but letters, digits, "-" and "|"
//   notFile   the file is neither a PDF nor a picture — it cannot be drawn
//
// and, before any of them, an order this warehouse does not ship (absent from the read) — not here to print.
//
// An invalid label CAN be ticked — *Tidak valid* ticks them all (the-awb-list-ticks-by-group) — and one whose file is drawn
// (a resi outside the pattern) prints; the others have nothing to print, and the toast names them.
//
// ⚠ THE PATTERN IS ONE OR MORE. As written in chat, `/^[a-zA-Z0-9-|]$/g` matches a resi of exactly ONE character, which
// would make every real resi invalid; read as meant, it is the set of characters a resi may hold. Without `g` — a `g`
// regex keeps its place between tests and answers every other call wrongly.
export const AWB_PATTERN = /^[A-Za-z0-9|-]+$/;

export type InvalidReason = "notHere" | "noLabel" | "awb" | "notFile";

export type Validity = { kind: "valid" } | { kind: "loading" } | { kind: "invalid"; reason: InvalidReason };

/** Whether the resi itself is one a label can carry. */
export function awbIsValid(receiptCode: string): boolean {
  return AWB_PATTERN.test(receiptCode.trim());
}

/** Where one order's label stands — valid, still being read, or invalid and why. */
export function validityOf(chosen: Chosen, label: LabelState): Validity {
  const order = chosen.order;
  if (!order) return chosen.loading ? { kind: "loading" } : { kind: "invalid", reason: "notHere" };
  if (!order.hasLabel) return { kind: "invalid", reason: "noLabel" };
  if (label.kind === "trouble") {
    return {
      kind: "invalid",
      reason: label.trouble === "notShippedHere" ? "notHere" : label.trouble === "noLabel" ? "noLabel" : "notFile",
    };
  }
  if (!awbIsValid(order.receiptCode)) return { kind: "invalid", reason: "awb" };
  if (label.kind === "loading") return { kind: "loading" };
  if (label.kind === "noLabel") return { kind: "invalid", reason: "noLabel" };
  return { kind: "valid" };
}

/** Whether a label can go to the printer at all — its file is drawn. An invalid resi's can; no file, or a bad one, cannot. */
export function printableOf(label: LabelState): boolean {
  return label.kind === "ready";
}
