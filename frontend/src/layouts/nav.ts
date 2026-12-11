import type { LucideIcon } from "lucide-react";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Bell,
  Boxes,
  Building2,
  CalendarRange,
  ChartColumn,
  ChartLine,
  CircleUser,
  ClipboardCheck,
  ClipboardList,
  Compass,
  Factory,
  FilePen,
  FileUp,
  FolderTree,
  Grid3x3,
  Handshake,
  House,
  Landmark,
  Layers,
  LayoutGrid,
  Package,
  PackageOpen,
  PackageSearch,
  Receipt,
  Scale,
  Send,
  Settings,
  ShoppingCart,
  Store,
  TrendingDown,
  Truck,
  Undo2,
  Users,
  Wallet,
} from "lucide-react";
import { Role } from "../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../gen/warehouse/team/v1/team_pb";
import { canImportSettlement, canManageUsers, canReadNotifications, canReportFound, isTeamManager } from "../lib/roles";
import { actsForEveryTeam } from "../features/team/rootTeamReach";

export interface MenuItem {
  to: string;
  // An i18n key (see src/i18n/locales) — the renderer translates it with t() (#97).
  label: string;
  icon: LucideIcon;
  // Other route prefixes this item OWNS without linking to. A screen reached from inside a page —
  // Drafts, a tab of Orders — is still that menu item's screen: without this it would light nothing
  // in the sidebar and leave the phone's top bar blank, which reads as having fallen out of the app.
  alsoMatches?: string[];
  // The item's name standing ALONE, where `label` leans on the group heading drawn over it — Penyelesaian ▸ *Daftar*
  // reads as a screen only under its heading. The browser tab has no heading over it, so it reads this one
  // (activeTitle; the-browser-tab-names-the-page-and-its-record). Unset: the label already names the screen.
  fullLabel?: string;
}

// A MenuGroup is a labelled section with child links — an expandable sub-menu in the sidebar (#95).
export interface MenuGroup {
  label: string;
  icon: LucideIcon;
  children: MenuItem[];
}

export type MenuEntry = MenuItem | MenuGroup;

export function isMenuGroup(entry: MenuEntry): entry is MenuGroup {
  return "children" in entry;
}

// ── Where am I? ─────────────────────────────────────────────────────────────────────────────────
//
// The route → menu matching lives HERE, beside the menu it matches against, because TWO components
// ask the question: the desktop SIDEBAR and the phone's TAB BAR light an item, and the phone's TOP BAR names it.
// Two copies of a longest-prefix rule is a title saying one screen while the highlight says another — and that
// disagreement would be invisible in review, because each half looks right on its own.

// A group's children are routes too, so both answers below are computed over the FLAT list.
export function flattenMenu(menu: MenuEntry[]): MenuItem[] {
  return menu.flatMap((entry) => (isMenuGroup(entry) ? entry.children : [entry]));
}

// A true path-SEGMENT prefix test: "/products" matches "/products" and "/products/123" but NOT
// "/products-x" (a bare startsWith would). "/" only ever matches itself.
function matchesPath(to: string, pathname: string): boolean {
  if (to === "/") {
    return pathname === "/";
  }

  return pathname === to || pathname.startsWith(`${to}/`);
}

// An item matches its own route, and any route it has CLAIMED without linking to (`alsoMatches`).
function matchesItem(item: MenuItem, pathname: string): boolean {
  return (
    matchesPath(item.to, pathname) ||
    (item.alsoMatches?.some((claimed) => matchesPath(claimed, pathname)) ?? false)
  );
}

// THE ACTIVE ROUTE IS THE LONGEST MATCHING PREFIX — so on /products/discover only "Discover Product"
// lights up, not "My Product" too, while a detail route like /products/123 still lights its parent
// "My Product" (#119). One winner, never a whole sub-menu at once.
export function activeRoute(menu: MenuEntry[], pathname: string): string | undefined {
  return flattenMenu(menu)
    .filter((item) => matchesItem(item, pathname))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to;
}

// The active item itself — the one longest-prefix winner every answer below reads.
function activeItem(menu: MenuEntry[], pathname: string): MenuItem | undefined {
  const to = activeRoute(menu, pathname);

  return flattenMenu(menu).find((item) => item.to === to);
}

// The active item's label (an i18n key) — what the phone's top bar says you are looking at.
export function activeLabel(menu: MenuEntry[], pathname: string): string {
  return activeItem(menu, pathname)?.label ?? "";
}

// THE BROWSER TAB'S SECTION (owner, the-browser-tab-names-the-page-and-its-record) — the SAME item activeLabel names and
// the sidebar lights, never a second route table; by its full name where its label leans on a group heading
// (`fullLabel`). An i18n key, or "" where no menu item matches — the tab then reads the app's name alone.
export function activeTitle(menu: MenuEntry[], pathname: string): string {
  const item = activeItem(menu, pathname);

  return item?.fullLabel ?? item?.label ?? "";
}

// The group the active route lives in, if any — the one the sidebar must open so the highlighted
// item is not hidden inside a shut drawer.
export function owningGroupLabel(menu: MenuEntry[], activeTo: string | undefined): string | undefined {
  const group = menu.find(
    (entry) => isMenuGroup(entry) && entry.children.some((child) => child.to === activeTo),
  );

  return group && isMenuGroup(group) ? group.label : undefined;
}

const HOME: MenuItem = { to: "/", label: "nav.home", icon: House };
// NOTIFIKASI — the team's notification feed as a menu item and a page of its own (owner, *"make it have menu and remove
// the icon"*, notifications-open-from-a-menu-item-and-their-page): right under Beranda, in the lead section with no
// heading, the menu's own bell glyph as its icon. Its unread count is the sidebar's (Sidebar.tsx), from the shell's live
// feed. Exported for the sidebar and the phone's More sheet, which draws it as its own first line.
export const NOTIFICATIONS: MenuItem = { to: "/notifications", label: "nav.notifications", icon: Bell };
const TEAMS: MenuItem = { to: "/teams", label: "nav.teams", icon: Building2 };
const CATEGORIES: MenuItem = { to: "/categories", label: "nav.categories", icon: FolderTree };
const SHIPPING: MenuItem = { to: "/shipping", label: "nav.shipping", icon: Truck };
// The catalogue of a team that OWNS products — the root team's picked selling team. A warehouse's own Produk is
// WAREHOUSE_PRODUCTS, under its Inventaris's path.
const PRODUCTS: MenuItem = { to: "/products", label: "nav.products", icon: Package };
const SHOPS: MenuItem = { to: "/shops", label: "nav.shops", icon: Store };
// The selling team's Orders. The phone's bottom bar carries it as one tab.
const ORDERS: MenuItem = { to: "/outbound/orders", label: "nav.orders", icon: ShoppingCart };
const ORDER_DRAFTS: MenuItem = { to: "/outbound/order-drafts", label: "nav.orderDrafts", icon: FilePen };
// The phone's Orders tab CLAIMS the drafts (`alsoMatches`): the bar has no Drafts tab — the list is reached from More —
// and with no top bar the lit tab is the shell's one statement of where you are, so standing on Drafts lights the tab of
// the group it belongs to. The sidebar does not need it: Drafts is an item of its own there.
const ORDERS_TAB: MenuItem = { ...ORDERS, alsoMatches: [ORDER_DRAFTS.to] };

// ORDERS AND ITS DRAFTS, SIDE BY SIDE (owner: *"draft perlu dipisahkan dari list pesanan, dia jadi list sendiri"*,
// `the-drafts-are-a-list-of-their-own`). The drafts were a TAB of the order list; now they are a list of their own, and
// a list of its own needs a way in. They were one group, Pesanan ▸ Daftar · Draf; since
// the-selling-menu-has-barang-masuk-and-barang-keluar both are children of Barang Keluar, each under its FULL name —
// Pesanan · Draf Pesanan — because the heading over them no longer says "Pesanan".

// The WAREHOUSE's Orders — the orders shipping FROM this building (#151), which is the work its crew
// walks, boxes and hands to a courier.
//
// It carries the SAME LABEL as the selling team's Orders above, deliberately: it is the same subject
// read from the other end. `OrderList` is one RPC that matches EITHER side of an order, so a warehouse
// passing its own team id is asking the warehouse's half of the same question — and calling the menu
// item anything else would make the crew learn a second word for the thing in front of them.
//
// A DIFFERENT ROUTE, though, because it is a different screen: /outbound/orders is the selling team's list, with
// its shops, its money and its New Order button, none of which a warehouse has. /outbound/orders/:orderId stays
// shared — the crew that shipped an order can open it and read what it was. Both under Barang Keluar's path
// (an-order-and-a-warehouses-product-follow-their-group-too), as separate names.
const WAREHOUSE_ORDERS: MenuItem = {
  to: "/outbound/warehouse-orders",
  label: "nav.orders",
  icon: ShoppingCart,
};
const INVENTORY: MenuItem = { to: "/inventory", label: "nav.inventory", icon: Boxes };
// THE ANALYTIC SCREEN (docs/business/analytic/rpc_provide.md) — offered with its first served metric, the order metrics
// (the-analytic-screen-is-accepted: "route and menu entry, with the first real metric"). Every member of a selling or a
// warehouse team reads every metric of the team (every-member-reads-every-metric-of-their-team), so it is not
// role-gated; what each reader sees is the service's answer (a-warehouse-reads-the-orders-it-ships). It sits right
// after Home, in the lead section (the-analytic-entry-follows-home).
const ANALYTIC: MenuItem = { to: "/analytic", label: "nav.analytic", icon: ChartLine };
const EXPENSES: MenuItem = { to: "/expenses", label: "nav.expenses", icon: Receipt };
// The WAREHOUSE's money screen, read day by day: the handling fees it charged, less its expenses.
// ⚠ It used to serve a SELLING team too, reading expected margin from `revenue_service`. That service
// was removed and its statistics deferred, so the selling half is gone until they are rebuilt — see
// docs/business/settlement/context_decision.md#revenue-service-is-removed-and-statistics-deferred.
const STATEMENT: MenuItem = { to: "/statement", label: "nav.statement", icon: CalendarRange };
// The ledger of what teams owe each other (#185). A TOP-LEVEL section rather than a child of the
// selling team's money group, because a WAREHOUSE team has no money section at all today and this is
// where its income actually lives.
const LIABILITY: MenuItem = { to: "/liability", label: "nav.liability", icon: Handshake };
// The MARKETPLACE payout ledger — what the platform actually paid us for each order, ranked by loss.
// SELLING ONLY: a warehouse has no marketplace relationship and no orders of its own, so the screen
// would be permanently empty for it. Same role set as Liability — this is money, not operations.
const SETTLEMENT: MenuItem = { to: "/settlement", label: "nav.settlement", icon: Scale };
// The reports folded from that ledger. Same audience as the list it summarises.
const SETTLEMENT_REPORT: MenuItem = {
  to: "/settlement/report",
  label: "nav.settlementReport",
  icon: TrendingDown,
};
// The platform statements that FEED that ledger. A wider audience than the two above: CS and up import
// (cs-and-up-import-daily), so a CS who never opens the ledger still finds the screen they upload on.
const SETTLEMENT_IMPORTS: MenuItem = {
  to: "/settlement/imports",
  label: "nav.settlementImports",
  icon: FileUp,
};
// A shop's OWN settlement rows — withdrawals, shop-level fees, statement lines no order matched
// (the-shop-entries-page-is-accepted: "Entri Toko, the fourth child of the Penyelesaian group"; "the menu line follows the
// list's and report's").
const SETTLEMENT_SHOP_ENTRIES: MenuItem = {
  to: "/settlement/shop-entries",
  label: "nav.settlementShopEntries",
  icon: Wallet,
};

// THE THREE AS ONE SUB-MENU (owner: *"aku ingin menu keuangan lebih simpel"* — on the proposal: *"penyelesaian oke gitu"*,
// `settlement-is-one-sub-menu`): the payouts, their report and their imports are one subject — what the marketplace paid
// — and as three siblings they repeated "Penyelesaian" three times. Under the group heading the children need only say
// which screen: Daftar · Laporan · Impor. The routes are unchanged; only the menu moved, as Suppliers' did.
function settlementFor(role: Role | undefined): MenuEntry | undefined {
  const children: MenuItem[] = [];
  // Each keeps its full name for the browser tab, which has no group heading over it (`fullLabel`).
  if (isTeamManager(role)) {
    children.push({ ...SETTLEMENT, label: "nav.settlementList", fullLabel: SETTLEMENT.label });
    children.push({ ...SETTLEMENT_REPORT, label: "nav.settlementReportShort", fullLabel: SETTLEMENT_REPORT.label });
  }
  if (canImportSettlement(role)) {
    children.push({ ...SETTLEMENT_IMPORTS, label: "nav.settlementImportsShort", fullLabel: SETTLEMENT_IMPORTS.label });
  }
  if (isTeamManager(role)) {
    children.push({
      ...SETTLEMENT_SHOP_ENTRIES,
      label: "nav.settlementShopEntriesShort",
      fullLabel: SETTLEMENT_SHOP_ENTRIES.label,
    });
  }

  // A group of one is a heading over a single link — a CS, who only imports, gets that link flat, its full name.
  if (children.length === 0) return undefined;
  if (children.length === 1) return children[0]!.to === SETTLEMENT_IMPORTS.to ? SETTLEMENT_IMPORTS : SETTLEMENT;
  return { label: "nav.settlement", icon: Scale, children };
}
// The money a team actually HOLDS — its bank, wallet and cash accounts (docs/business/financial_account).
// Every member of a selling or warehouse team sees it (seeing-is-team-wide-moving-is-admin-and-up); the
// page hides the buttons that move money from anyone below admin, and the server refuses them anyway.
const FINANCIAL_ACCOUNTS: MenuItem = { to: "/financial-accounts", label: "nav.financialAccounts", icon: Landmark };

// THE ROOT TEAM HOLDS ITS OWN MONEY (the-root-team-manages-its-own-and-every-teams-money, its first row): head office's
// bank accounts and its costs, on the same screens a warehouse has — for the root team's own two roles, Root and the
// Administrator. The admin team (TeamType.ADMIN) is not named there and has no accounts.
function rootTeamHoldsMoney(teamType: TeamType | undefined, role: Role | undefined): boolean {
  return teamType === TeamType.ROOT && (role === Role.ROOT || role === Role.ADMINISTRATOR);
}

// THE ACCOUNTS AND WHAT MOVES THEM, ONE SUB-MENU (owner: *"ketiganya jadi 1 menu dan submenu apa bisa?"* — on the
// proposal: *"pakai usulanmu, kedepannya kita ingin menu di samping tidak kepanjangan"*, `the-accounts-hold-what-moves-them`).
// An account is where the money sits; an expense is paid FROM one and a team payment moves money between two
// (an-expense-must-name-the-account-that-paid, a-team-payment-posts-on-accept) — so Biaya and Kewajiban sit under it,
// with the account report the menu never offered before:
//
//   Akun Keuangan ▸  Daftar Akun · Laporan Akun · Biaya · Kewajiban
//
// Every member sees the accounts and their report (seeing-is-team-wide-moving-is-admin-and-up); Biaya and Kewajiban are
// both team types' managers' — a warehouse records its expenses too since a-warehouse-records-its-expenses, in the same
// place as a selling team's.
// Settlement stays a group of its own: its withdrawals do reach an account, but its job — matching what a
// marketplace paid per order — is another.
function accountsFor(teamType: TeamType | undefined, role: Role | undefined): MenuGroup {
  const children: MenuItem[] = [
    { ...FINANCIAL_ACCOUNTS, label: "nav.accountsList" },
    { to: "/financial-accounts/report", label: "nav.accountsReport", icon: ChartColumn },
  ];
  // Costs (#170) are the MANAGER's: ExpenseList is scoped to the team's managers on the server too — a selling team's,
  // and a warehouse's since it records its own (a-warehouse-records-its-expenses). Its staff, like a selling CS, never.
  // The ROOT team's too — head office records its own costs (the-root-team-manages-its-own-and-every-teams-money), for
  // its two roles, Root and the Administrator.
  if (
    ((teamType === TeamType.SELLING || teamType === TeamType.WAREHOUSE) && isTeamManager(role)) ||
    rootTeamHoldsMoney(teamType, role)
  ) {
    children.push(EXPENSES);
  }
  // Liability is back office for both team types that can be a counterparty — a selling team owes its warehouse, a
  // warehouse is owed by the teams it fulfils for; isTeamManager is the role set the RPCs are policed on. Not the root
  // team: its RPCs admit Root, but no liability ever names the root team as a party, so its own list is always empty.
  if (teamType !== TeamType.ROOT && isTeamManager(role)) {
    children.push(LIABILITY);
  }

  return { label: "nav.financialAccounts", icon: Landmark, children };
}
const USERS: MenuItem = { to: "/users", label: "nav.users", icon: Users };
const SETTINGS: MenuItem = { to: "/settings", label: "nav.settings", icon: Settings };
// The person's own page. On a desktop it is offered from the user card, not the menu (`the-sidebar-is-in-sections`).
export const PROFILE: MenuItem = { to: "/profile", label: "nav.profile", icon: CircleUser };
// APLIKASI — the apps Root publishes and the teams download (root-publishes-apps-and-the-teams-download-them).
const APPS: MenuItem = { to: "/apps", label: "nav.apps", icon: LayoutGrid };

// A selling team's Products is a sub-menu (#106): "My Product" (the team's own catalogue) and
// "Discover Product" (products across ALL teams, to order from). A warehouse team keeps the flat
// Products item.
const PRODUCTS_GROUP: MenuGroup = {
  label: "nav.products",
  icon: Package,
  children: [
    { to: "/products", label: "nav.myProduct", icon: Package },
    { to: "/products/discover", label: "nav.discoverProduct", icon: Compass },
    // The team's picking recipes (docs/business/product/product_bundle.md) — a catalogue thing: which products go
    // together, never stock.
    { to: "/products/bundles", label: "nav.bundles", icon: PackageOpen },
  ],
};

// A selling team's Suppliers is a sub-menu of its own, the same shape as Products (owner): "My Supplier" — the
// suppliers this team keeps — "Discover Supplier" — every team's, searched across teams
// (manage-and-discover-are-two-pages) — and "Supplier Report", suppliers ranked by what every team restocked from them
// (the-figures-are-a-statistics-tab-and-a-supplier-report). It used to be three children of Inventories, where it
// read as a kind of stock; a supplier is who the stock comes FROM.
//
// Its routes are /suppliers — the group's own path, as every group's is since a-route-follows-its-menu-group.
const SUPPLIERS_GROUP: MenuGroup = {
  label: "nav.suppliers",
  icon: Factory,
  children: [
    { to: "/suppliers", label: "nav.mySupplier", icon: Factory },
    { to: "/suppliers/discover", label: "nav.discoverSupplier", icon: Compass },
    { to: "/suppliers/report", label: "nav.supplierReport", icon: ChartColumn },
  ],
};

// "Restock" is ONE entry (#122): there used to be a Restock that was really the stock list (a
// leftover of the superseded "pick a warehouse and receive there" design) plus a separate Restock
// Requests. They were the same job, so Restock is now the request flow itself, and it reads
// differently depending on who you are: a SELLING team creates requests, a WAREHOUSE team accepts
// them. The on-hand list survives under the name it actually deserves — "Stock".
const RESTOCK: MenuItem = { to: "/inbound/restock", label: "nav.restock", icon: ClipboardList };
// Custom shipments — *Kirim Paket* — the last of Barang Keluar on both sides: right after a warehouse's Transfer Keluar
// (custom-shipments-sit-in-inventories-after-transfer), after a selling team's order drafts
// (the-selling-menu-has-barang-masuk-and-barang-keluar). The selling team asks for a parcel that is not an order, the
// warehouse picks, packs and hands it over (the-selling-team-asks-the-warehouse-ships).
const CUSTOM_SHIPMENTS: MenuItem = { to: "/outbound/custom-shipments", label: "nav.customShipments", icon: Send };

// ── A selling team's menu: its THINGS, then IN and OUT ─────────────────────────────────────────────
//
// THE SELLING MENU HAS BARANG MASUK AND BARANG KELUAR (owner, the-selling-menu-has-barang-masuk-and-barang-keluar) — the
// warehouse's shape (the-warehouse-menu-is-three-groups): what the team keeps, then what comes in, then what goes out.
//
//   OPERASIONAL   Produk ▸         Produk Saya · Temukan Produk · Bundel
//                 Pemasok ▸        Pemasok Saya · Temukan Pemasok · Laporan Pemasok
//                 Toko
//                 Barang Masuk ▸   Restok · Transfer Stok
//                 Barang Keluar ▸  Pesanan · Draf Pesanan · Kirim Paket
//
// Its Inventaris group (#95) is gone: the restock it asks for and the transfer it opens are the two ways its stock
// reaches a warehouse — from a supplier, from another warehouse (the-team-opens-the-sender-ships-the-receiver-accepts) —
// and its orders and the parcel it asks a warehouse to send are the two ways stock leaves.
const SELLING_INBOUND: MenuGroup = {
  label: "nav.inbound",
  icon: ArrowDownToLine,
  children: [RESTOCK, { to: "/inbound/transfer", label: "nav.warehouseTransfer", icon: ArrowLeftRight }],
};

const SELLING_OUTBOUND: MenuGroup = {
  label: "nav.outbound",
  icon: ArrowUpFromLine,
  children: [ORDERS, ORDER_DRAFTS, CUSTOM_SHIPMENTS],
};

// ── A warehouse's menu: FOUR GROUPS ────────────────────────────────────────────────────────────────
//
// THE WAREHOUSE MENU IS THREE GROUPS (owner, the-warehouse-menu-is-three-groups — it folded the Inventaris section of
// the-warehouse-menu-parts-things-from-work into a group, *"kepanjangan"*): its things, what arrives, what leaves — and a
// fourth since, the count and what it finds (opname-and-found-stock-are-adjustment-and-audit):
//
//   OPERASIONAL   Inventaris ▸           Produk · Batch · Rak
//                 Barang Masuk ▸         Restok · Retur · Transfer Masuk
//                 Barang Keluar ▸        Pesanan · Transfer Keluar · Kirim Paket
//                 Penyesuaian & Audit ▸  Stok Opname · Stok Ditemukan
//
// ⚠ The warehouse's ORDER QUEUE was briefly a child of Inventories, as "Picking", and that was wrong on both counts
// (owner): the screen is a list of ORDERS, so it says Orders, and orders are not a kind of inventory. It is a kind of
// OUTBOUND — goods leaving the building — so Barang Keluar is where it is now, and it leads that group.
//
// THE PATH FOLLOWS THE GROUP (owner, a-route-follows-its-menu-group), on both team types: Barang Masuk's lines are under
// /inbound, Barang Keluar's under /outbound, Penyesuaian & Audit's under /adjustment, Inventaris's under /inventories —
// and, with no exception (an-order-and-a-warehouses-product-follow-their-group-too), the orders under /outbound and a
// warehouse's Produk under /inventories. A selling team's Produk group is its own path, /products, as Pemasok's is
// /suppliers.

// A WAREHOUSE'S PRODUK — the catalogue it holds, read for its stock (the warehouse view of ProductsPage); a line of its
// Inventaris, so under that group's path, beside a product's own page (/inventories/products/:id).
const WAREHOUSE_PRODUCTS: MenuItem = { to: "/inventories/products", label: "nav.products", icon: Package };

// Racks are the WAREHOUSE's own registry of its shelves (#129). It IS the placement list
// (the-racks-page-is-the-placement-list): a selling team never reads a rack, so it has no placement screen at all.
const RACKS: MenuItem = { to: "/inventories/racks", label: "nav.racks", icon: Grid3x3 };
// Batches — the deliveries of stock as cost layers (#209), a warehouse's own view of its inventory.
const BATCHES: MenuItem = { to: "/inventories/batches", label: "nav.batches", icon: Layers };
// Opname — a physical stock count reconciled against the system (stock-take). A warehouse's own job.
const OPNAME: MenuItem = { to: "/adjustment/opname/sessions", label: "nav.opname", icon: ClipboardCheck };
// Returns — a restock's mirror image (#163), goods arriving to be counted, placed, and partly written off.
const RETURNS: MenuItem = { to: "/inbound/returns", label: "nav.returns", icon: Undo2 };

// Found Stock — the found requests a found at the shelf waits in (an-adjust-found-waits-for-the-owner-or-admin). Exported
// for the sidebar, whose count rides this item.
export const FOUND_STOCK: MenuItem = { to: "/adjustment/found-stock", label: "nav.foundStock", icon: PackageSearch };

// A WAREHOUSE'S TWO TRANSFER LINES (owner, a-warehouses-incoming-transfers-are-their-own-line): the transfers leaving it —
// *Transfer Keluar*, to pick and send — and those coming to it — *Transfer Masuk*, to sign for and count. One page, its
// direction set by the line (WarehouseTransferWarehousePage). Each is under its group's path
// (a-route-follows-its-menu-group), and so is every transfer's own page and accept page — so the prefix alone lights the
// right line, a transfer coming here and its accept page Transfer Masuk.
export const TRANSFER_OUT: MenuItem = { to: "/outbound/transfer", label: "nav.transferOut", icon: ArrowLeftRight };
export const TRANSFER_IN: MenuItem = { to: "/inbound/transfer", label: "nav.transferIn", icon: ArrowLeftRight };

// INVENTARIS — what is in the building: the catalogue it holds, the deliveries as cost layers, the shelves — Batch
// above Rak (owner).
const WAREHOUSE_INVENTORIES: MenuGroup = {
  label: "nav.inventories",
  icon: Boxes,
  children: [WAREHOUSE_PRODUCTS, BATCHES, RACKS],
};

// BARANG MASUK — what arrives: a restock first, a return under it — a return is a restock's mirror image (#163) — and a
// transfer from another warehouse.
const WAREHOUSE_INBOUND: MenuGroup = {
  label: "nav.inbound",
  icon: ArrowDownToLine,
  children: [RESTOCK, RETURNS, TRANSFER_IN],
};

// BARANG KELUAR — what leaves: the orders first — the crew's day — a transfer to another warehouse, and *Kirim Paket*
// right after it (custom-shipments-sit-in-inventories-after-transfer — after the transfer still, now in this group).
const WAREHOUSE_OUTBOUND: MenuGroup = {
  label: "nav.outbound",
  icon: ArrowUpFromLine,
  children: [WAREHOUSE_ORDERS, TRANSFER_OUT, CUSTOM_SHIPMENTS],
};

// PENYESUAIAN & AUDIT — the count and what it finds (owner, opname-and-found-stock-are-adjustment-and-audit): a count
// corrects the stock both ways, so it is neither in nor out, and Found Stock sits right after it
// (found-stock-sits-after-stock-opname-with-its-count). Found Stock is the Owner's and Admin's to decide and Staff's to
// report (the-reporter-may-withdraw-their-found); the admin team's monitor reads it as the warehouse Owner. Its count of
// the waiting requests is the sidebar's (Sidebar.tsx), for the deciders only — on the group's line while shut.
//
// A role that may not see Found Stock gets Stok Opname as a line — a group of one is a heading over a single link.
function warehouseAdjustment(role: Role | undefined): MenuEntry {
  if (!canReportFound(role)) {
    return OPNAME;
  }

  return { label: "nav.adjustmentAudit", icon: ClipboardCheck, children: [OPNAME, FOUND_STOCK] };
}

// THE MENU IS IN SECTIONS (owner, `the-sidebar-is-in-sections`) — the team's work, its money, its people — each
// under a small heading, so eleven links read as three groups rather than one column. Home leads with no heading.
// A section with nothing in it for this team and role is left out, heading and all.
export interface MenuSection {
  /** The heading's i18n key — none for the lead section, Home, which every team opens on. */
  label?: string;
  /**
   * A headless section's name (`lead` when none is given) — its test id and React key. A headless section that is not
   * the lead one is drawn with a small gap above it instead of a heading (apps-prototype-is-accepted).
   */
  id?: string;
  entries: MenuEntry[];
}

// menuSectionsFor picks the navigation for the CURRENT TEAM'S TYPE and the caller's role in it.
//
// ⚠ THIS IS UX, NOT SECURITY. Hiding a menu item hides nothing: the RPC behind it is still
// reachable, and the only thing that actually stops the call is the server's access interceptor.
// Never move a check from the backend into here.
export function menuSectionsFor(teamType: TeamType | undefined, role: Role | undefined): MenuSection[] {
  const operations: MenuEntry[] = [];
  const finance: MenuEntry[] = [];
  const team: MenuEntry[] = [];

  if (teamType === TeamType.ROOT || teamType === TeamType.ADMIN) {
    // Teams is the single home for every team type — warehouses are the Warehouses TAB here (#59).
    operations.push(TEAMS);
    // Categories are one GLOBAL taxonomy, curated by root/admin — same gate as Teams.
    operations.push(CATEGORIES);
    // Shipping channels are one GLOBAL courier catalogue, and only ROOT curates it
    // (only-root-manages-channels, docs/business/shipment). An admin would see a page of writes the
    // server refuses — so the item is offered to root alone.
    if (role === Role.ROOT) {
      operations.push(SHIPPING);
    }
    // THE ROOT TEAM'S PRODUK (the-root-team-picks-a-selling-team-to-manage-its-products, as
    // the-root-team-products-prototype-is-accepted drew it) — directly ABOVE Inventory, for Root and the System
    // Administrator: its page picks a selling team and manages that team's catalogue (RootTeamScope). A flat item, not a
    // selling team's Products group — Discover and Bundles are a selling team's own. The admin team is left as it is, and
    // the phone's bottom bar too: Produk is in the More sheet, between Pengiriman and Inventaris.
    if (actsForEveryTeam(teamType, role)) {
      operations.push(PRODUCTS);
    }
    // Stock lives at warehouses; root/admin oversee every warehouse's inventory (they pick one).
    operations.push(INVENTORY);
  }

  // A warehouse team's Products is a child of its Inventaris; a selling team gets the Products sub-menu — My
  // Product + Discover Product (#106). Root/admin teams have no products of their own.
  //
  // A WAREHOUSE'S OPERATIONS ARE FOUR GROUPS (the-warehouse-menu-is-three-groups,
  // opname-and-found-stock-are-adjustment-and-audit, drawn above WAREHOUSE_INVENTORIES): its things, what arrives, what
  // leaves, and the count with what it finds.
  if (teamType === TeamType.WAREHOUSE) {
    operations.push(WAREHOUSE_INVENTORIES, WAREHOUSE_INBOUND, WAREHOUSE_OUTBOUND, warehouseAdjustment(role));
  }
  // A SELLING TEAM'S OPERATIONS ARE ITS THINGS, THEN IN AND OUT (the-selling-menu-has-barang-masuk-and-barang-keluar, drawn
  // above SELLING_INBOUND): Products, Suppliers — a selling team's alone, a warehouse does not own the suppliers a selling
  // team orders from (#212) — and Shops (#66), then Barang Masuk and Barang Keluar, its orders (#68) leading the latter.
  if (teamType === TeamType.SELLING) {
    operations.push(PRODUCTS_GROUP, SUPPLIERS_GROUP, SHOPS);
    operations.push(SELLING_INBOUND, SELLING_OUTBOUND);

    // ⚠ NO Revenue, Profit or Statement item for a selling team any more. All three were made
    // ENTIRELY of `revenue_service`'s expected margin, and that service has been removed with its
    // statistics deferred. Expenses stays because it never read revenue at all — it is in the accounts group.
  }

  // THE MONEY SECTION IS TWO GROUPS FOR A SELLING TEAM (`the-accounts-hold-what-moves-them`, `the-sidebar-stays-short`):
  // the accounts with what moves them, then settlement. The accounts lead — where the money is, before the flows.
  // The ROOT team's own accounts and Biaya too, for Root and the Administrator (rootTeamHoldsMoney) — no Kewajiban there.
  if (teamType === TeamType.SELLING || teamType === TeamType.WAREHOUSE || rootTeamHoldsMoney(teamType, role)) {
    finance.push(accountsFor(teamType, role));
  }

  // A WAREHOUSE gets the daily statement too (owner, 2026-08-14), even though it has none of the
  // selling team's money screens.
  //
  // It reads a DIFFERENT income column — the handling fees it charged, from liability_service, because
  // a warehouse has no orders and therefore no margin. Its costs are its own expenses, and those already
  // include the stock it writes off (#211), which is the number a warehouse actually runs on.
  if (teamType === TeamType.WAREHOUSE && isTeamManager(role)) {
    finance.push(STATEMENT);
  }

  // Settlement — the payouts, their report, their imports — one sub-menu (`settlement-is-one-sub-menu`). Selling only.
  if (teamType === TeamType.SELLING) {
    const settlement = settlementFor(role);
    if (settlement) finance.push(settlement);
  }

  // Users is offered to anyone who could plausibly manage a team's membership. The backend
  // decides for real.
  if (canManageUsers(role)) {
    team.push(USERS);
  }

  // Team settings — the current team's picture and name (issues #43/#44). Same managers who may
  // edit the team; the backend's TeamUpdate policy is the real gate.
  if (isTeamManager(role)) {
    team.push(SETTINGS);
  }

  // THE LEAD SECTION is Home, then Notifikasi, then Analytic. Analytic sat right after Home (owner,
  // the-analytic-entry-follows-home) — the figures of the whole team, read across every section below, so they sit above
  // all of them. Every team type that has metrics gets it: root reads every team's, a warehouse the orders it ships —
  // counts only (a-warehouse-sees-no-seller-money) — a selling team its own.
  // NOTIFIKASI took the place right under Beranda since (owner, notifications-open-from-a-menu-item-and-their-page, the
  // later word), for every role that has the team's feed (canReadNotifications) — not the admin team's own roles.
  const lead: MenuEntry[] = [HOME];
  if (canReadNotifications(role)) {
    lead.push(NOTIFICATIONS);
  }
  if (
    teamType === TeamType.ROOT ||
    teamType === TeamType.ADMIN ||
    teamType === TeamType.WAREHOUSE ||
    teamType === TeamType.SELLING
  ) {
    lead.push(ANALYTIC);
  }

  // APLIKASI IS THE LAST LINE, in a section of its own with NO heading (root-publishes-apps-and-the-teams-download-them;
  // apps-prototype-is-accepted: a small gap above it, so it no longer reads as part of Tim). Root, selling and warehouse
  // teams — never the admin team. Which apps a team finds on it is the server's answer (AppList), not the menu's.
  const apps: MenuEntry[] = [];
  if (teamType === TeamType.ROOT || teamType === TeamType.SELLING || teamType === TeamType.WAREHOUSE) {
    apps.push(APPS);
  }

  const sections: MenuSection[] = [
    { entries: lead },
    { label: "nav.sectionOperations", entries: operations },
    { label: "nav.sectionFinance", entries: finance },
    { label: "nav.sectionTeam", entries: team },
    { id: "apps", entries: apps },
  ];

  return sections.filter((section) => section.entries.length > 0);
}

// The whole menu as one list — what "where am I" matches against, the phone's sheet draws and the bottom bar is
// filtered by. The sections in order, then PROFILE: the desktop offers it from the user card rather than the
// menu (`the-sidebar-is-in-sections` — it is the person's, not the team's), but it is still a screen of this app
// and has to light up and be named when you stand on it.
export function menuFor(teamType: TeamType | undefined, role: Role | undefined): MenuEntry[] {
  return [...menuSectionsFor(teamType, role).flatMap((section) => section.entries), PROFILE];
}

// ── The mobile bottom bar ───────────────────────────────────────────────────────────────────────
//
// THREE destinations plus "More", and the three are a DECISION, not the first three menu entries.
// A bottom bar is the only navigation a thumb reaches without a second tap, so it holds the screens
// a person returns to all day — the rest of the menu is one tap away in the More sheet, which is
// where a reference screen (Categories, Shipping, Settings) belongs.
//
// ⚠ IT IS FILTERED AGAINST THE REAL MENU, never listed independently. A tab whose route the current
// team's menu does not contain is a tab offering work this team does not do — and the role gates in
// menuFor are exactly the kind of thing a hand-kept second list stops honouring.
//
// The LABEL is the bar's own, though: a selling team's "/products" is the group child "My Product",
// and a tab that narrow reads as a different screen from the Products the sidebar shows.
function bottomBarCandidates(teamType: TeamType | undefined): MenuItem[] {
  switch (teamType) {
    // A warehouse crew's day: the orders to pack, and the stock arriving to be counted.
    case TeamType.WAREHOUSE:
      return [HOME, WAREHOUSE_ORDERS, RESTOCK];
    // A selling team's: the orders they are taking, and the catalogue they take them from.
    case TeamType.SELLING:
      return [HOME, ORDERS_TAB, PRODUCTS];
    // Root/admin oversee — the teams, and the stock those teams hold.
    case TeamType.ROOT:
    case TeamType.ADMIN:
      return [HOME, TEAMS, INVENTORY];
    default:
      return [HOME];
  }
}

// The bottom bar for the current team — at most three items, every one of them in this team's menu.
export function bottomBarFor(teamType: TeamType | undefined, role: Role | undefined): MenuItem[] {
  const routes = new Set(flattenMenu(menuFor(teamType, role)).map((item) => item.to));

  return bottomBarCandidates(teamType).filter((item) => routes.has(item.to));
}
