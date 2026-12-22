import { focusManager, keepPreviousData, QueryClient } from "@tanstack/react-query";

// The app's ONE QueryClient, and the conventions every query in it follows (#174).
//
// This file exists so the answers live in one place, the way `theme.ts` owns density: a default
// argued once here beats the same argument re-had in thirty `useQuery` calls, differently each time.

// ── Defaults ────────────────────────────────────────────────────────────────────────────────────
//
// ⚠ `staleTime: 0` — ALWAYS FRESH (owner). This reverses the 30s window this file used to argue for,
// and the reasoning is worth keeping because the old argument was not wrong, it was answering a
// different question.
//
// The 30s window optimised for REQUEST COUNT: a warehouse record is changed deliberately, so re-asking
// the server a second after it answered looked like waste. What it actually bought was a window in
// which the screen can be confidently wrong — and the people using this app work in pairs, on a shared
// stock level, from a scanner and a phone at the same shelf. "The number I am reading was true half a
// minute ago" is not a property a stock count can have. Freshness here is correctness, not polish.
//
// This is only affordable because of `listQuery` below. Fresh-on-every-mount WITHOUT keeping the
// previous rows on screen would blank a table on every tab, page and filter change — trading a stale
// screen for a flickering one. The two decisions are a pair; do not adopt one without the other.
//
// `refetchOnWindowFocus: false` SURVIVES the change, because it answers a third question. This app is
// used with a warehouse scanner and a spreadsheet open beside it, so the window loses and regains
// focus constantly. A refetch on every alt-tab is a request storm nobody asked for, and staleness is
// already handled by refetching whenever the screen actually asks a question.
//
// `retry: 1` — a Connect error is usually a real answer (NotFound, PermissionDenied, a validation
// violation), not a blip. Retrying those three times delays the error message the user needs to see
// by seconds and changes nothing. One retry still covers a dropped connection.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 0,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

// WHAT "FOCUS" MEANS for the few queries that opt into `refetchOnWindowFocus` (Produk (Thoni), owner 2026-11-18).
// TanStack v5 listens for `visibilitychange` only — it fires when a browser TAB is hidden and shown, and NEVER when the
// person alt-tabs from another application (the scanner tool, a spreadsheet, the editor) back to the browser: the tab was
// visible the whole time. The window's `focus` is added back so that return counts too. Every query left on the default
// above ignores both, so this changes nothing for them.
if (typeof window !== "undefined") {
  focusManager.setEventListener((onFocus) => {
    // Coming back to a tab fires both events; TanStack runs one refetch for them (it joins a fetch already in flight).
    const refocused = () => onFocus();
    window.addEventListener("visibilitychange", refocused, false);
    window.addEventListener("focus", refocused, false);
    return () => {
      window.removeEventListener("visibilitychange", refocused);
      window.removeEventListener("focus", refocused);
    };
  });
}

// ── Two opt-ins, because "always fresh" is not free everywhere ──────────────────────────────────
//
// Spread these into a `useQuery` rather than hand-writing the option, so the REASON travels with the
// setting and a reader can find every list or picker feed by searching for one name.

// `listQuery` — for a paginated or filtered LIST.
//
// `keepPreviousData` keeps the rows that are already on screen while the next answer loads, instead of
// dropping `data` to undefined and tearing the table down. Switching tab, turning a page or changing a
// filter then reads as the same table answering a new question, rather than as a screen that vanished.
//
// ⚠ NOT a global default, and that is the point. It is right when the key change REFINES the same
// question (page 2, the Fulfilled tab, supplier = Ani) and wrong when the key change picks a DIFFERENT
// SUBJECT — a by-id detail hook keyed on product 5 would spend a beat showing product 5's name under a
// URL that already says product 9, which reads as the wrong record having loaded. There are two dozen
// such hooks; they stay on the plain default.
//
// Pair it at the call site with `<RefreshOverlay busy={query.isFetching && !query.isPending}>`, or the
// kept rows give no sign that a newer answer is on its way.
export const listQuery = {
  placeholderData: keepPreviousData,
} as const;

// `listQueryWhile(sent)` — `listQuery` for a read the SCREEN may refuse to send: a report over a range longer than a
// year (a-metric-reads-at-most-a-year), which the page answers with a line under the picker instead of a request.
//
// ⚠ WHILE REFUSED, NOTHING IS KEPT. TanStack keeps the previous answer as a DISABLED query's placeholder too, so
// `enabled: false` alone leaves the last window's figures on screen — with no overlay, since nothing is fetching —
// under a picker that already names the refused window, where they read as that window's (backlog #130). The report
// is then NOT LOADED: the page draws what it draws on a refused range opened straight from the URL — `—` figures, no
// rows, no as-of. Allowed again, it is `listQuery`, unchanged.
export const listQueryWhile = (sent: boolean): { placeholderData: typeof keepPreviousData | undefined } =>
  sent ? listQuery : { placeholderData: undefined };

// `referenceQuery` — for a PICKER FEED or a name lookup.
//
// Reference data (the teams in a dropdown, a debounced product search, a team's shops) is read to
// LABEL something, not to work from. It is re-read every time a dropdown mounts, several times per
// screen, and a stale courier name is a cosmetic problem where a stale stock count is not — so this is
// the one place the always-fresh default is bought out, deliberately and by name.
//
// Every picker reads through a query hook now, so no picker keeps a cache of its own: `RackSelect`
// (`useRacks`, on the plain always-fresh default) and, since #121, `CategorySelect`, `SupplierSelect`, the
// four product pickers on `ProductPickerShell` and the courier catalogue (features/shipment/queries.ts
// `useShipmentChannelCatalogue`) on this buy-out. Not bought out, deliberately: the product pickers'
// READY/ONGOING figures and the stocked pickers' pages, which are stock (features/products/pickerQueries.ts).
export const referenceQuery = {
  staleTime: 5 * 60_000,
} as const;

// ── Query keys ──────────────────────────────────────────────────────────────────────────────────
//
// ⚠ THE TEAM GOES IN THE KEY. ALWAYS.
//
// Almost everything here is team-scoped: the backend reads `team_id` off the request message
// (`use_scope`), so the SAME RPC with the SAME filters returns different rows for different teams.
// A key that omits the team makes those two answers share one cache entry — and one team would see
// another team's rows. That is the worst bug this app can have, and it would arrive silently: the
// screen looks right, the numbers are simply somebody else's.
//
// It is the same rule the backend already enforces on the wire. The team is part of the DATA'S
// IDENTITY, not an ambient setting — so it belongs in the key, not in a closure.
//
// The shape is `[domain, teamId, params]`:
//
//   queryKey: key.expenses(teamId, { month, kind, page, pageSize })
//
// `domain` first so `invalidateQueries({ queryKey: ["expenses"] })` clears every expense query
// regardless of team or filter — prefix matching is why the order is not arbitrary.
//
// `teamId` is a bigint, and a bigint is NOT JSON-serialisable — TanStack hashes keys with
// JSON.stringify, which throws on one. Every helper below converts it to a string, which is also why
// callers should use these helpers rather than hand-rolling an array.
type Params = Record<string, unknown> | undefined;

const scope = (domain: string, teamId: bigint | undefined, params?: Params) =>
  [domain, teamId?.toString() ?? "none", ...(params ? [params] : [])] as const;

// Global reference data — deliberately NOT team-scoped, because it is the same for everyone.
// Regions, the courier catalogue and a resi's tracking are the only things in this app that are, and they are listed
// here rather than left to judgement, so "does this need a team?" is answered by looking.
const global = (domain: string, params?: Params) =>
  [domain, ...(params ? [params] : [])] as const;

export const key = {
  expenses: (teamId: bigint | undefined, params?: Params) => scope("expenses", teamId, params),
  revenue: (teamId: bigint | undefined, params?: Params) => scope("revenue", teamId, params),
  products: (teamId: bigint | undefined, params?: Params) => scope("products", teamId, params),
  // A team's bundles (picking recipes). Its own prefix: no product write changes a bundle, and no bundle write changes
  // a product or an order (the-order-keeps-only-product-lines).
  bundles: (teamId: bigint | undefined, params?: Params) => scope("bundles", teamId, params),
  orders: (teamId: bigint | undefined, params?: Params) => scope("orders", teamId, params),
  // Drafts are their OWN domain, not a filter on orders (#195). A draft is not an order, and sharing
  // the `orders` prefix would mean promoting one invalidates every order query and vice versa —
  // which is exactly the entanglement the separate table was chosen to avoid.
  orderDrafts: (teamId: bigint | undefined, params?: Params) => scope("orderDrafts", teamId, params),
  shops: (teamId: bigint | undefined, params?: Params) => scope("shops", teamId, params),
  // The team's return warehouse. Its own prefix: a save changes no order, so it must not refetch them.
  returnConfiguration: (teamId: bigint | undefined, params?: Params) => scope("returnConfiguration", teamId, params),
  // The team's return maps (the-return-map-is-selling-services-and-read-by-ids). Its own prefix: a map written at the
  // pick changes no order and no return warehouse.
  returnMaps: (teamId: bigint | undefined, params?: Params) => scope("returnMaps", teamId, params),
  // A warehouse's fee. Its own prefix: saving a rate changes no order and no list.
  warehouseFee: (teamId: bigint | undefined, params?: Params) => scope("warehouseFee", teamId, params),
  // A warehouse's PROFILE — its weekly hours, its location, its closures — and whether it receives orders now
  // (a-closed-day-warns-and-never-refuses), keyed by the WAREHOUSE (a warehouse is a team, as `racks` is keyed). One
  // prefix per warehouse: a closure added there re-reads its profile and its receiving state, and no other warehouse's.
  warehouseInfo: (warehouseId: bigint | undefined, params?: Params) => scope("warehouseInfo", warehouseId, params),
  inventory: (teamId: bigint | undefined, params?: Params) => scope("inventory", teamId, params),
  racks: (teamId: bigint | undefined, params?: Params) => scope("racks", teamId, params),
  restock: (teamId: bigint | undefined, params?: Params) => scope("restock", teamId, params),
  // Its OWN prefix, not a filter on `restock`: a transfer is not a purchase, and its writes move stock at two
  // warehouses, so they refresh `inventory` as well (features/warehouseTransfer/queries.ts).
  warehouseTransfer: (teamId: bigint | undefined, params?: Params) => scope("warehouseTransfer", teamId, params),
  // Custom shipments (*Kirim Paket*). Their own prefix: a sample's create and cancel move stock, so those refresh
  // `inventory` too (features/customShipment/queries.ts).
  customShipments: (teamId: bigint | undefined, params?: Params) => scope("customShipments", teamId, params),
  // The stock count's sessions, rows and racks. Its own prefix: a finalize moves stock, so it refreshes `inventory` too.
  opname: (teamId: bigint | undefined, params?: Params) => scope("opname", teamId, params),
  // The found requests waiting for the warehouse Owner or Admin (an-adjust-found-waits-for-the-owner-or-admin). Its own
  // prefix: an approval moves stock, so it refreshes `inventory` too.
  foundRequests: (teamId: bigint | undefined, params?: Params) => scope("foundRequests", teamId, params),
  suppliers: (teamId: bigint | undefined, params?: Params) => scope("suppliers", teamId, params),
  stockRacks: (teamId: bigint | undefined, params?: Params) => scope("stockRacks", teamId, params),
  stockRestocks: (teamId: bigint | undefined, params?: Params) => scope("stockRestocks", teamId, params),
  stockSkus: (teamId: bigint | undefined, params?: Params) => scope("stockSkus", teamId, params),
  users: (teamId: bigint | undefined, params?: Params) => scope("users", teamId, params),
  teams: (teamId: bigint | undefined, params?: Params) => scope("teams", teamId, params),
  liability: (teamId: bigint | undefined, params?: Params) => scope("liability", teamId, params),
  settlement: (teamId: bigint | undefined, params?: Params) => scope("settlement", teamId, params),
  // Its OWN prefix, not a filter on `settlement`: an import finishing refreshes the file list, and
  // must not refetch every ledger screen the team has open.
  settlementImports: (teamId: bigint | undefined, params?: Params) => scope("settlementImports", teamId, params),
  // The accounts, their logs, their balances AND their reports under ONE prefix: every write moves a
  // balance, and a balance is in all four — so one write refreshes the lot.
  financialAccounts: (teamId: bigint | undefined, params?: Params) => scope("financialAccounts", teamId, params),
  // The AI agents connected to read a team (docs/business/mcp) — a person's own (no team: `undefined`, they are the
  // caller's across every team) and a team's, for its owner, under ONE prefix: a revoke from either list is in both.
  agents: (teamId: bigint | undefined, params?: Params) => scope("agents", teamId, params),
  // The analytic report (pages/analytic): every chosen metric's service, asked as one table. Its own prefix — the report
  // is read, never written, so nothing invalidates it; a new question is a new key.
  analytic: (teamId: bigint | undefined, params?: Params) => scope("analytic", teamId, params),
  // A document's DOWNLOAD LINK — signed and short-lived, so cached only within the link's life
  // (features/documents/queries.ts `useDocumentLink`), never past it.
  documents: (teamId: bigint | undefined, params?: Params) => scope("documents", teamId, params),
  // The apps Root publishes and their versions (features/apps/queries.ts) — the list and each app's history under ONE
  // prefix, keyed by the SCOPED team (the server answers by that team's type): every app write refreshes both.
  apps: (teamId: bigint | undefined, params?: Params) => scope("apps", teamId, params),
  // The team's notification feed — the menu's unread count and the Notifikasi page's pages (features/notifications/queries.ts),
  // under ONE prefix: a tap or *Tandai semua dibaca* moves both. Its own prefix: no other write changes it — another
  // team's act reaches it through the domain events, and the count is read again every 60 s for that.
  notifications: (teamId: bigint | undefined, params?: Params) => scope("notifications", teamId, params),
  // A team's Laporan Keuangan (pages/financial-report/queries.ts) — a read of every money service at once, so no one
  // write owns it: it is read again on every mount, tab and period (always fresh), and invalidated by nothing.
  financialReport: (teamId: bigint | undefined, params?: Params) => scope("financialReport", teamId, params),

  // No team: global reference data (see `global` above).
  regions: (params?: Params) => global("regions", params),
  shipmentChannels: (params?: Params) => global("shipmentChannels", params),
  // A resi's courier tracking (features/shipment/tracking.ts) — keyed by channel + resi, never by team: the read stores
  // no team's data, and a parcel's trail is the same whoever opens its order. Its own prefix: no write here changes it.
  shipmentTracking: (params?: Params) => global("shipmentTracking", params),
  categories: (params?: Params) => global("categories", params),
} as const;

// ── Where query hooks live ──────────────────────────────────────────────────────────────────────
//
// Beside the screens that use them — `src/expenses/queries.ts`, `src/orders/queries.ts` — not in a
// central `src/api/queries/`. A central directory becomes a file every feature edits, and it
// separates a query from the component whose needs shape it. The convention lives here; the queries
// live with their screens.
