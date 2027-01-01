// WHERE THE ADMIN TEAM'S *PEMASOK* LIVES (the-admin-team-manages-every-teams-suppliers) — the list, its archive (a page of
// its own, the-archive-is-a-page-of-its-own) and one supplier's page. ONE place builds every link to them, so the list's
// rows, the archive's rows and the supplier page's way back cannot drift apart.
//
// A supplier's page carries the team that KEEPS it in its address, `?team=<id>`: the admin team's own id is refused on
// one supplier's reads (#569), so the page must know which selling team to read it as before the record arrives. A row
// knows it (the list reads it); a typed address without it opens no supplier (the page says to open it from the list).

/** The list — every selling team's live suppliers. */
export const ADMIN_SUPPLIERS_PATH = "/admin-suppliers";
/** The archive — the same list, archived suppliers only. */
export const ADMIN_SUPPLIERS_ARCHIVE_PATH = `${ADMIN_SUPPLIERS_PATH}/archived`;
/** The search parameter naming the team that keeps the supplier, on its page. */
export const SUPPLIER_TEAM_PARAM = "team";

/** One supplier's page, with the team that keeps it. */
export function adminSupplierPath(supplier: { id: bigint; teamId: bigint }): string {
  return `${ADMIN_SUPPLIERS_PATH}/${supplier.id}?${SUPPLIER_TEAM_PARAM}=${supplier.teamId}`;
}

/** Back from a supplier's page — the list, or the archive for an archived one. */
export function adminSuppliersBackPath(archived: boolean): string {
  return archived ? ADMIN_SUPPLIERS_ARCHIVE_PATH : ADMIN_SUPPLIERS_PATH;
}

/** The keeping team a supplier page's address names — 0n when it names none (or a malformed one). */
export function supplierTeamOf(search: URLSearchParams): bigint {
  const raw = search.get(SUPPLIER_TEAM_PARAM);
  if (!raw || !/^\d+$/.test(raw)) {
    return 0n;
  }

  return BigInt(raw);
}
