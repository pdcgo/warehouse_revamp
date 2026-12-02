// THE SECTIONS OF A SHOP'S PAGE, IN ORDER — the one list the navigation and the page both read, as the order page's
// `sections.ts` is (owner: *"what about add vertical tab like the order"*, then *"A"* —
// the-shop-page-has-the-order-pages-section-nav). The key is also the card's DOM id (`shop-section-<key>`), which the nav
// scrolls to; the icon is the card's title's and the nav item's, so "same picture = same place" holds.
//
//   Detail Toko · Akun Penarikan · Akses · Aktivitas
//
// ⚠ THE PAGE'S ORDER IS THIS ORDER. Stacked (below `lg`, a phone) the cards run Detail Toko, Akun Penarikan, Pengguna
// dengan Akses, Aktivitas Toko — the chips' order; from `lg` the grid places Aktivitas Toko under Akun Penarikan in the
// left panel and the access card beside them (a-shops-page-is-two-panels-detail-and-access).
import type { LucideIcon } from "lucide-react";
import { Activity, Store, Users, Wallet } from "lucide-react";

import type { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import type { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { flattenMenu, menuFor } from "../../layouts/nav";
import { FLASH_ON_LANDING } from "../../lib/useScrollSpy";

export type ShopSectionKey = "details" | "withdrawal" | "access" | "activity";

// ⚠ `navKey` IS A SHORT LABEL — the card keeps its full title ("Pengguna dengan Akses" is "Akses" in a 13rem column).
export const SHOP_SECTIONS: { key: ShopSectionKey; navKey: string; icon: LucideIcon }[] = [
  { key: "details", navKey: "shops.detail.nav.details", icon: Store },
  { key: "withdrawal", navKey: "shops.detail.nav.withdrawal", icon: Wallet },
  { key: "access", navKey: "shops.detail.nav.access", icon: Users },
  { key: "activity", navKey: "shops.detail.nav.activity", icon: Activity },
];

/** Every key, in order — the stable list `useScrollSpy` reads when the Aktivitas card is on the page. */
export const SHOP_SECTION_KEYS: ShopSectionKey[] = SHOP_SECTIONS.map((s) => s.key);

/** …and when it is not (a role offered none of its pages): the card and its nav item are gone together. */
export const SHOP_SECTION_KEYS_NO_ACTIVITY: ShopSectionKey[] = SHOP_SECTION_KEYS.filter((key) => key !== "activity");

/**
 * The sections scrolling may light while the two panels stand side by side (from `lg`) — the LEFT panel's. The access
 * card's top sits level with Detail Toko's, so it would win while the reader is halfway down the left panel; it lights
 * when clicked (the order page's rule: in two columns, the main column only).
 */
export const SHOP_LEFT_SECTIONS: ShopSectionKey[] = SHOP_SECTION_KEYS.filter((key) => key !== "access");
export const SHOP_LEFT_SECTIONS_NO_ACTIVITY: ShopSectionKey[] = SHOP_LEFT_SECTIONS.filter((key) => key !== "activity");

/** The DOM id a card carries and the nav scrolls to. */
export function shopSectionDomId(key: ShopSectionKey): string {
  return `shop-section-${key}`;
}

/** The icon a card shows in its title and its nav item. */
export function shopSectionIcon(key: ShopSectionKey): LucideIcon {
  return SHOP_SECTIONS.find((s) => s.key === key)!.icon;
}

/**
 * What a card needs to be a nav target: its id, a scroll margin that clears the phone's sticky chip strip (the page
 * publishes its height as `--detail-header-h`), and the blink a nav jump lands with (a-nav-jump-blinks-where-it-lands).
 */
export function shopSectionCard(key: ShopSectionKey) {
  return {
    id: shopSectionDomId(key),
    scrollMarginTop: "calc(var(--detail-header-h, 0px) + 1rem)",
    css: FLASH_ON_LANDING,
  };
}

// ── Aktivitas Toko ────────────────────────────────────────────────────────────────────────────────────────────────────

export type ShopActivityKey = "orders" | "entries" | "imports";

/** One shortcut: the page it opens (already narrowing by `?shop=`), and its copy. */
export interface ShopActivityRow {
  key: ShopActivityKey;
  /** The page's route — matched against the menu, and opened with `?shop=<id>`. */
  to: string;
  nameKey: string;
  hintKey: string;
}

// THE THREE PAGES THAT NARROW TO ONE SHOP FROM THEIR URL — each reads `?shop=` on open (`useUrlState("shop")`).
const ACTIVITY: ShopActivityRow[] = [
  { key: "orders", to: "/orders", nameKey: "shops.activity.orders.name", hintKey: "shops.activity.orders.hint" },
  {
    key: "entries",
    to: "/settlement/shop-entries",
    nameKey: "shops.activity.entries.name",
    hintKey: "shops.activity.entries.hint",
  },
  {
    key: "imports",
    to: "/settlement/imports",
    nameKey: "shops.activity.imports.name",
    hintKey: "shops.activity.imports.hint",
  },
];

/**
 * THE ROWS THIS PERSON IS OFFERED — a row only where their MENU offers that page (⚠ *my spec*, who sees a row): the same
 * `menuFor` the sidebar draws, so a role gate lives in one place (`nav.ts`) and a shortcut can never open a page the
 * menu hides. A CS sees Pesanan and Impor Laporan, not Entri Toko (a manager's); none at all → no card, no nav item.
 */
export function shopActivityRows(teamType: TeamType | undefined, role: Role | undefined): ShopActivityRow[] {
  const offered = new Set(flattenMenu(menuFor(teamType, role)).map((item) => item.to));

  return ACTIVITY.filter((row) => offered.has(row.to));
}
