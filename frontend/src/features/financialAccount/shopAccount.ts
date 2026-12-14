import type { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { canMoveAccountMoney } from "../../lib/roles";

/**
 * WHO SETS A SHOP'S WITHDRAWAL ACCOUNT FROM THE SHOP'S SIDE — the Shops list's *Atur Akun Toko* and the shop page's
 * *Hubungkan Akun* / *Ganti Akun* (the-withdrawal-account-is-set-from-the-shop-side). They call the same
 * FinancialAccountShopSet the account page's *Arahkan* calls, so they follow that page's own rule, unchanged: `canWrite`
 * (a monitored team writes nothing) and `canMoveAccountMoney` (the shop link is an account write — admin and up, Root
 * acting in the team included) — and a closed shop takes no new link at all
 * (a-closed-shop-takes-no-new-account-link).
 *
 * `writable` is `canWrite(current)`'s answer, passed in so this stays a plain function the unit tests reach without
 * the team provider.
 *
 * ⚠ UX ONLY, like every role helper: FinancialAccountShopSet's policy and its shop check are the boundary.
 */
export function canSetShopAccount(who: { writable: boolean; role: Role | undefined }, shopClosed: boolean): boolean {
  return who.writable && canMoveAccountMoney(who.role) && !shopClosed;
}

/** What Save does to a shop's link: its first account, a move off the one it names now, or nothing to do. */
export type ShopLinkMove = "first" | "moves" | "already";

/** The move a shop makes when it is pointed at `accountId` — `current` is the account it withdraws into now (or none). */
export function shopLinkMove(current: { id: bigint } | null, accountId: bigint): ShopLinkMove {
  if (!current) return "first";

  return current.id === accountId ? "already" : "moves";
}
