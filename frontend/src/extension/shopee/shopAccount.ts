import { textOf } from "./getOneOrder";

// SELLER CENTRE'S ACCOUNT READS → WHAT `ShopUsername` ANSWERS. The account reader (accountReader.ts) asks Seller
// Centre's own `shop_info` (its sign-in check) and `user_info` — the reads San Remote's `status` uses — and hands back
// the part of each this file reads, raw; this file turns them into the shop's username, id and name
// (*ShopeeOrderService.ShopUsername*, docs/technical/frontend/san_warehouse_extension_decision.md). Pure, so it is
// unit-tested here and never runs inside the page.
//
// ⚠ my spec — the mapping:
//   username ← `user_info.data.user_name` (Shopee's word for it; lowercase as Shopee keeps it), trimmed — REQUIRED: none
//     (missing, not text, blank) → not signed in, and the call fails `failed_precondition` "not signed in to Seller
//     Centre" — a session that names no user is no session to read a shop from ·
//   `user_info` answering a code other than 0 → not signed in, with Shopee's code and message (before the username is
//     looked at) ·
//   shop id ← `shop_info.data.shop_id` — a whole number above 0, else unset ·
//   shop name ← `shop_info.data.name`, trimmed — blank or not text → unset.
// A `*` is text here (the `*` rule covers only the buyer's own details, *The `*` rule covers only the buyer's own
// details*): the account is the shop's own.

/** The two account reads as far as the mapping reads them — every value `unknown`, because it comes from a page: each is
 *  checked here before it is used. */
export interface ShopeeAccount {
  /** `GET /api/selleraccount/user_info/` — its `code` (0 = answered), Shopee's `message`, and `data.user_name`. */
  user_info: { code: unknown; message: unknown; data: { user_name: unknown } };
  /** `GET /api/selleraccount/shop_info/` (the sign-in check, so it answered code 0) — `data.shop_id`, `data.name`. */
  shop_info: { data: { shop_id: unknown; name: unknown } };
}

/** What the reads say: the shop's username, its id and name when Shopee gave them — or not signed in, and why (the call
 *  then fails `failed_precondition`). */
export type ShopUsernameRead =
  | { signedIn: true; username: string; shopId?: bigint; shopName?: string }
  | { signedIn: false; reason: string };

/** The shop's username, id and name from Seller Centre's account reads — see the mapping above. */
export function shopUsernameOf(account: ShopeeAccount): ShopUsernameRead {
  const user = account.user_info;

  if (user.code !== 0) {
    return { signedIn: false, reason: `the account does not read (${String(user.code)} ${typeof user.message === "string" ? user.message : ""})` };
  }

  const username = textOf(user.data.user_name);

  if (username === undefined) {
    return { signedIn: false, reason: "Seller Centre names no user" };
  }

  const shopId = account.shop_info.data.shop_id;

  return {
    signedIn: true,
    username,
    shopId: typeof shopId === "number" && Number.isSafeInteger(shopId) && shopId > 0 ? BigInt(shopId) : undefined,
    shopName: textOf(account.shop_info.data.name),
  };
}
