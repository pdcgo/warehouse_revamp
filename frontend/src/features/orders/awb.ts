// WHAT A RESI MAY HOLD — letters, digits, "-" and "|" (owner, 2026-12-02: *"awbnya tidak memenuhi regex
// /^[a-zA-Z0-9-|]$/g"*, a-label-is-invalid-by-three-simple-checks). Shared by the print page's validity and the order
// list's *Cari di Tumpukan* (find-in-the-pile-is-a-list-of-resi), so a resi is valid by one rule wherever it is typed.
//
// ⚠ THE PATTERN IS ONE OR MORE. As written in chat, `/^[a-zA-Z0-9-|]$/g` matches a resi of exactly ONE character, which
// would make every real resi invalid; read as meant, it is the set of characters a resi may hold. Without `g` — a `g`
// regex keeps its place between tests and answers every other call wrongly.
export const AWB_PATTERN = /^[A-Za-z0-9|-]+$/;

/** Whether the resi itself is one a label can carry. */
export function awbIsValid(receiptCode: string): boolean {
  return AWB_PATTERN.test(receiptCode.trim());
}
