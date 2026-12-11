import { Suspense, lazy } from "react";
import type { ReactElement } from "react";
import { Center, Spinner } from "@chakra-ui/react";
import { Navigate, createBrowserRouter, redirect, useLocation } from "react-router-dom";
import type { LoaderFunctionArgs } from "react-router-dom";
import { AuthGate, ProtectedRoute } from "./features/auth/AuthGate";
import { LoginPage } from "./pages/login/index";
import { Layout } from "./layouts/Layout";
import { PageTitleFrame } from "./layouts/PageTitleProvider";
import { TeamProvider, useTeam } from "./features/team/TeamContext";
import { WriteRoute } from "./features/team/WriteRoute";
import { ByTeamType } from "./features/team/ByTeamType";
import { RootTeamScope } from "./features/team/RootTeamScope";
import { ROOT_PRODUCTS_SCOPE } from "./features/products/rootTeamProducts";
import { ROOT_MONEY_SCOPE } from "./features/financialAccount/rootTeamMoney";
import { TeamType } from "./gen/warehouse/team/v1/team_pb";
import { labelsPath } from "./features/restock/labelsPath";

// The app SHELL (auth gate, protected route, team provider, layout) and the LOGIN page load eagerly —
// they are on the critical path to the first paint. Every PAGE behind the layout is code-split with
// React.lazy so a route only pulls its own chunk; the Suspense boundary lives around the <Outlet/> in
// Layout. The pages are named exports, so each import maps `.X` onto the default lazy expects.
const HomePage = lazy(() => import("./pages/home").then((m) => ({ default: m.HomePage })));
const TeamsPage = lazy(() => import("./pages/teams").then((m) => ({ default: m.TeamsPage })));
const TeamDetailPage = lazy(() =>
  import("./pages/team-detail").then((m) => ({ default: m.TeamDetailPage })),
);
const WarehouseEditPage = lazy(() =>
  import("./pages/warehouse-edit").then((m) => ({ default: m.WarehouseEditPage })),
);
const CategoriesPage = lazy(() =>
  import("./pages/categories").then((m) => ({ default: m.CategoriesPage })),
);
const ShipmentChannelsPage = lazy(() =>
  import("./pages/shipment-channels").then((m) => ({ default: m.ShipmentChannelsPage })),
);
const ProductsPage = lazy(() =>
  import("./pages/products").then((m) => ({ default: m.ProductsPage })),
);
const ProductEditPage = lazy(() =>
  import("./pages/product-edit").then((m) => ({ default: m.ProductEditPage })),
);
const ProductDetailPage = lazy(() =>
  import("./pages/product-detail").then((m) => ({ default: m.ProductDetailPage })),
);
const DiscoverProductsPage = lazy(() =>
  import("./pages/product-discover").then((m) => ({ default: m.DiscoverProductsPage })),
);
const DiscoverProductDetailPage = lazy(() =>
  import("./pages/product-discover-detail").then((m) => ({ default: m.DiscoverProductDetailPage })),
);
const BundlesPage = lazy(() => import("./pages/bundles").then((m) => ({ default: m.BundlesPage })));
const BundleEditPage = lazy(() => import("./pages/bundle-edit").then((m) => ({ default: m.BundleEditPage })));
const BundleDetailPage = lazy(() => import("./pages/bundle-detail").then((m) => ({ default: m.BundleDetailPage })));
const ShopsPage = lazy(() => import("./pages/shops").then((m) => ({ default: m.ShopsPage })));
const ShopDetailPage = lazy(() =>
  import("./pages/shop-detail").then((m) => ({ default: m.ShopDetailPage })),
);
const OrdersPage = lazy(() => import("./pages/orders").then((m) => ({ default: m.OrdersPage })));
const OrderCreatePage = lazy(() =>
  import("./pages/order-create").then((m) => ({ default: m.OrderCreatePage })),
);
const OrderDetailPage = lazy(() =>
  import("./pages/order-detail").then((m) => ({ default: m.OrderDetailPage })),
);
const OrderDraftsPage = lazy(() =>
  import("./pages/order-drafts").then((m) => ({ default: m.OrderDraftsPage })),
);
const LiabilityListPage = lazy(() =>
  import("./pages/liability-list").then((m) => ({ default: m.LiabilityListPage })),
);
// The MARKETPLACE payout ledger — not liability above, which is what teams owe each other.
const SettlementListRoute = lazy(() =>
  import("./pages/order-settlement/SettlementListRoute").then((m) => ({
    default: m.SettlementListRoute,
  })),
);
// The reports folded from that ledger — sales against what arrived, over time and by shop or person.
const SettlementReportPage = lazy(() =>
  import("./pages/settlement-report").then((m) => ({ default: m.SettlementReportPage })),
);
// The platform statements that feed that ledger — the file list, and one file's page.
// A shop's own settlement rows — the-shop-entries-page-is-accepted.
const SettlementShopEntriesPage = lazy(() =>
  import("./pages/settlement-shop-entries").then((m) => ({ default: m.SettlementShopEntriesPage })),
);
const SettlementImportsPage = lazy(() =>
  import("./pages/settlement-imports").then((m) => ({ default: m.SettlementImportsPage })),
);
const SettlementImportDetailPage = lazy(() =>
  import("./pages/settlement-import-detail").then((m) => ({ default: m.SettlementImportDetailPage })),
);
// The money a team actually HOLDS — its accounts, one account's statement, and the reports
// (docs/business/financial_account).
const FinancialAccountsPage = lazy(() =>
  import("./pages/financial-accounts").then((m) => ({ default: m.FinancialAccountsPage })),
);
const FinancialAccountDetailPage = lazy(() =>
  import("./pages/financial-account-detail").then((m) => ({ default: m.FinancialAccountDetailPage })),
);
const FinancialAccountReportPage = lazy(() =>
  import("./pages/financial-account-report").then((m) => ({ default: m.FinancialAccountReportPage })),
);
const LiabilityDetailPage = lazy(() =>
  import("./pages/liability-detail").then((m) => ({ default: m.LiabilityDetailPage })),
);
const InventoryPage = lazy(() =>
  import("./pages/inventory").then((m) => ({ default: m.InventoryPage })),
);
const StockForward = lazy(() =>
  import("./pages/inventory/StockForward").then((m) => ({ default: m.StockForward })),
);
// Inventaris › Retur — the warehouse's real list of returns (the-retur-list-prototype-is-accepted).
const ReturnsPage = lazy(() =>
  import("./pages/returns").then((m) => ({ default: m.ReturnsPage })),
);
// The stock count's sessions (docs/business/inventory/opname.md) — they replaced the one-rack count page.
const OpnameSessionsPage = lazy(() =>
  import("./pages/opname-sessions").then((m) => ({ default: m.OpnameSessionsPage })),
);
const OpnameSessionDetailPage = lazy(() =>
  import("./pages/opname-session-detail").then((m) => ({ default: m.OpnameSessionDetailPage })),
);
const OpnameCountPage = lazy(() =>
  import("./pages/opname-count").then((m) => ({ default: m.OpnameCountPage })),
);
const OpnameFinalizePage = lazy(() =>
  import("./pages/opname-finalize").then((m) => ({ default: m.OpnameFinalizePage })),
);
// Found stock waiting for the warehouse Owner or Admin (an-adjust-found-waits-for-the-owner-or-admin) — in the menu as
// Inventories ▸ Found Stock (found-stock-sits-after-stock-opname-with-its-count).
const FoundRequestsPage = lazy(() =>
  import("./pages/found-requests").then((m) => ({ default: m.FoundRequestsPage })),
);
const SuppliersPage = lazy(() =>
  import("./pages/suppliers").then((m) => ({ default: m.SuppliersPage })),
);
const SupplierDetailPage = lazy(() =>
  import("./pages/supplier-detail").then((m) => ({ default: m.SupplierDetailPage })),
);
const DiscoverSuppliersPage = lazy(() =>
  import("./pages/supplier-discover").then((m) => ({ default: m.DiscoverSuppliersPage })),
);
const DiscoverSupplierDetailPage = lazy(() =>
  import("./pages/supplier-discover-detail").then((m) => ({ default: m.DiscoverSupplierDetailPage })),
);
const AnalyticPage = lazy(() => import("./pages/analytic").then((m) => ({ default: m.AnalyticPage })));
const SupplierReportPage = lazy(() =>
  import("./pages/supplier-report").then((m) => ({ default: m.SupplierReportPage })),
);
const RacksPage = lazy(() => import("./pages/racks").then((m) => ({ default: m.RacksPage })));
const BatchesPage = lazy(() => import("./pages/batches").then((m) => ({ default: m.BatchesPage })));
const BatchDetailPage = lazy(() =>
  import("./pages/batch-detail").then((m) => ({ default: m.BatchDetailPage })),
);
const WarehouseProductPage = lazy(() =>
  import("./pages/warehouse-product").then((m) => ({ default: m.WarehouseProductPage })),
);
const RestockAcceptPage = lazy(() =>
  import("./pages/restock-accept").then((m) => ({ default: m.RestockAcceptPage })),
);
const RestockLabelsPage = lazy(() =>
  import("./pages/restock-labels").then((m) => ({ default: m.RestockLabelsPage })),
);
// Cetak Ulang Kode — a warehouse's reprint of the products whose code changed (backlog #151), opened from its Products.
const ProductReprintLabelsPage = lazy(() =>
  import("./pages/product-reprint-labels").then((m) => ({ default: m.ProductReprintLabelsPage })),
);
const ExpensesPage = lazy(() =>
  import("./pages/expenses").then((m) => ({ default: m.ExpensesPage })),
);
const DailyStatementPage = lazy(() =>
  import("./pages/daily-statement").then((m) => ({ default: m.DailyStatementPage })),
);
const PickQueuePage = lazy(() =>
  import("./pages/pick-queue").then((m) => ({ default: m.PickQueuePage })),
);
const WarehouseOrderPickPage = lazy(() =>
  import("./pages/warehouse-order-pick").then((m) => ({ default: m.WarehouseOrderPickPage })),
);
const WarehouseOrderDetailPage = lazy(() =>
  import("./pages/warehouse-order-detail").then((m) => ({ default: m.WarehouseOrderDetailPage })),
);
const PrintReceiptsPage = lazy(() =>
  import("./pages/print-receipts").then((m) => ({ default: m.PrintReceiptsPage })),
);
const OrderReturnAcceptPage = lazy(() =>
  import("./pages/order-return-accept").then((m) => ({ default: m.OrderReturnAcceptPage })),
);
const RackDetailPage = lazy(() =>
  import("./pages/rack-detail").then((m) => ({ default: m.RackDetailPage })),
);
const RestockSellingPage = lazy(() =>
  import("./pages/restock-selling").then((m) => ({ default: m.RestockSellingPage })),
);
const RestockWarehousePage = lazy(() =>
  import("./pages/restock-warehouse").then((m) => ({ default: m.RestockWarehousePage })),
);
const RestockFormPage = lazy(() =>
  import("./pages/restock-form").then((m) => ({ default: m.RestockFormPage })),
);
const RestockSellingDetailPage = lazy(() =>
  import("./pages/restock-selling-detail").then((m) => ({ default: m.RestockSellingDetailPage })),
);
const RestockWarehouseDetailPage = lazy(() =>
  import("./pages/restock-warehouse-detail").then((m) => ({
    default: m.RestockWarehouseDetailPage,
  })),
);
// The warehouse transfer (docs/business/inventory/warehouse_transfer.md) — served by inventory_service on the decided
// ledgers.
const WarehouseTransferSellingPage = lazy(() =>
  import("./pages/warehouse-transfer-selling").then((m) => ({ default: m.WarehouseTransferSellingPage })),
);
const WarehouseTransferWarehousePage = lazy(() =>
  import("./pages/warehouse-transfer-warehouse").then((m) => ({ default: m.WarehouseTransferWarehousePage })),
);
const WarehouseTransferFormPage = lazy(() =>
  import("./pages/warehouse-transfer-form").then((m) => ({ default: m.WarehouseTransferFormPage })),
);
const WarehouseTransferSellingDetailPage = lazy(() =>
  import("./pages/warehouse-transfer-selling-detail").then((m) => ({ default: m.WarehouseTransferSellingDetailPage })),
);
const WarehouseTransferWarehouseDetailPage = lazy(() =>
  import("./pages/warehouse-transfer-warehouse-detail").then((m) => ({
    default: m.WarehouseTransferWarehouseDetailPage,
  })),
);
const WarehouseTransferAcceptPage = lazy(() =>
  import("./pages/warehouse-transfer-accept").then((m) => ({ default: m.WarehouseTransferAcceptPage })),
);
// Custom shipments — *Kirim Paket* (docs/business/custom_shipments, backlog #88): a parcel that is not an order, served by
// inventory_service's CustomShipmentService.
const CustomShipmentSellingPage = lazy(() =>
  import("./pages/custom-shipments").then((m) => ({ default: m.CustomShipmentSellingPage })),
);
const CustomShipmentWarehousePage = lazy(() =>
  import("./pages/custom-shipments").then((m) => ({ default: m.CustomShipmentWarehousePage })),
);
const CustomShipmentFormPage = lazy(() =>
  import("./pages/custom-shipment-form").then((m) => ({ default: m.CustomShipmentFormPage })),
);
const CustomShipmentDetailPage = lazy(() =>
  import("./pages/custom-shipment-detail").then((m) => ({ default: m.CustomShipmentDetailPage })),
);
const CustomShipmentPickPage = lazy(() =>
  import("./pages/custom-shipment-pick").then((m) => ({ default: m.CustomShipmentPickPage })),
);
// Restock resolutions (backlog #101, the-restock-resolutions-prototype-is-accepted): the supplier's reshipping — recorded
// from the restock's *Catat Resolusi → Kirim Ulang* — and its inbound parcel, read by either side.
const RestockReshippingFormPage = lazy(() =>
  import("./pages/restock-reshipping-form").then((m) => ({ default: m.RestockReshippingFormPage })),
);
const CustomShipmentInboundPage = lazy(() =>
  import("./pages/custom-shipment-inbound").then((m) => ({ default: m.CustomShipmentInboundPage })),
);
const UsersPage = lazy(() => import("./pages/users").then((m) => ({ default: m.UsersPage })));
const UserDetailPage = lazy(() =>
  import("./pages/user-detail").then((m) => ({ default: m.UserDetailPage })),
);
const SettingsPage = lazy(() =>
  import("./pages/settings").then((m) => ({ default: m.SettingsPage })),
);
const ProfilePage = lazy(() =>
  import("./pages/profile").then((m) => ({ default: m.ProfilePage })),
);
// Where a push's tap lands (the-notifications-are-pushed-through-fcm): the push's team, the item read, its record.
const NotificationOpenPage = lazy(() =>
  import("./pages/notification-open").then((m) => ({ default: m.NotificationOpenPage })),
);
// Notifikasi — the team's notifications, from the menu's item (notifications-open-from-a-menu-item-and-their-page).
const NotificationsPage = lazy(() =>
  import("./pages/notifications").then((m) => ({ default: m.NotificationsPage })),
);
// Aplikasi — the apps Root publishes and the teams download (root-publishes-apps-and-the-teams-download-them).
const AppsPage = lazy(() => import("./pages/apps").then((m) => ({ default: m.AppsPage })));
// An app's page (apps-get-a-detail-page-an-icon-and-a-markdown-guide) — its guide, newest version and history.
const AppPage = lazy(() => import("./pages/apps/detail").then((m) => ({ default: m.AppPage })));
// Where an AI agent's OAuth login lands (our-server-hosts-the-mcp). Code-split like every page: almost nobody opens it,
// and never twice a day.
const ConnectAgentPage = lazy(() =>
  import("./pages/connect-agent").then((m) => ({ default: m.ConnectAgentPage })),
);

// THE CONNECT PAGE'S FRAME: signed in, OUTSIDE the shell. It needs an identity — the agent's credential is minted for a
// person — but no sidebar and no current team: the page loads the person's teams itself, and the team it connects is
// picked on it. Its own Suspense boundary, since the shell's (around Layout's <Outlet/>) is not above it — and its own
// frame for the tab's title, the shell's being not above it either (the-browser-tab-names-the-page-and-its-record).
function ConnectAgentRoute() {
  return (
    <ProtectedRoute>
      <PageTitleFrame>
        <Suspense
          fallback={
            <Center minH="100dvh">
              <Spinner size="lg" colorPalette="brand" />
            </Center>
          }
        >
          <ConnectAgentPage />
        </Suspense>
      </PageTitleFrame>
    </ProtectedRoute>
  );
}

// A route that exists only to CHANGE something — a create or edit form, an accept, a count, a finalize. While the admin
// team monitors the team it says read-only instead (WriteRoute, the-admin-team-monitors-read-only). A route that reads
// is never wrapped.
function write(page: ReactElement) {
  return <WriteRoute>{page}</WriteRoute>;
}

// TeamProvider sits INSIDE the protected route: memberships are only loadable once there is an
// identity, and TeamAccessList requires a token.
function AppShell() {
  return (
    <ProtectedRoute>
      <TeamProvider>
        <Layout />
      </TeamProvider>
    </ProtectedRoute>
  );
}

// /inbound/restock is TWO screens, chosen by the current team's type.
//
// A restock has two sides doing two different jobs — a selling team BUYS goods and wants to know
// what it has committed money to, a warehouse RECEIVES them and wants a work queue — and one table
// could not be honest about both, so they are separate pages (#105 / #133).
//
// They share ONE PATH deliberately, rather than getting a route each. The team switcher changes the
// current team WITHOUT navigating, so a per-type path would strand a person on the other side's
// screen the moment they switched teams — the URL would still say the page they were on while the
// data underneath had become somebody else's. One path means switching re-renders the right screen.
//
// Anything that is not a warehouse — selling, and root/admin looking on — gets the buying view: it
// is the side that ORIGINATES a restock, and root creates them (the e2e does exactly this).
//
// Chosen only once the team is settled (ByTeamType, #351): before it the buying view mounted for a beat under a
// warehouse and asked its warehouse lens's TeamList. Its stories mount the same two pages through ByTeamType
// (pages/restock-warehouse/stories/TeamKnownLate.stories.tsx).
function RestockRoute() {
  return <ByTeamType warehouse={<RestockWarehousePage />} other={<RestockSellingPage />} />;
}

// …and so is /inbound/restock/:requestId, on the same rule and for the same reason — the team settled first too: before
// it both detail pages said "pick a team" for a beat (pages/restock-warehouse-detail/stories/TeamKnownLate.stories.tsx).
//
// The list and the detail split together on purpose. Splitting only the list would have left every
// row opening back into the one page that tries to serve both sides — which is where the awkward
// gating lived: `showPlaces` (fulfilled AND the warehouse), a supplier field the warehouse could
// never resolve, a Cancel button hidden from half its readers. Choosing the page by team type
// deletes all of it, because each page is only ever read by one side.
function RestockDetailRoute() {
  return <ByTeamType warehouse={<RestockWarehouseDetailPage />} other={<RestockSellingDetailPage />} />;
}

// /inbound/transfer is TWO screens behind ONE path, on restock's rule and for the same reason (RestockRoute above): the
// selling team that owns the goods reads its own transfers there — *Transfer Stok*, a line of its Barang Masuk — and a
// warehouse its INCOMING ones — *Transfer Masuk*. A warehouse's OUTGOING queue — *Transfer Keluar* — is
// /outbound/transfer: two different jobs (the-team-opens-the-sender-ships-the-receiver-accepts), two menu lines
// (a-warehouses-incoming-transfers-are-their-own-line), each under its group's path (a-route-follows-its-menu-group).
//
// Chosen only once the team is settled (ByTeamType, #352), as restock's: before it the selling list mounted for a beat
// under a warehouse and said "pick a team" (pages/warehouse-transfer-warehouse/stories/TeamKnownLate.stories.tsx).
function InboundTransferRoute() {
  return (
    <ByTeamType warehouse={<WarehouseTransferWarehousePage direction="incoming" />} other={<WarehouseTransferSellingPage />} />
  );
}

// A warehouse's outgoing transfers — *Transfer Keluar*. A selling team has no such line: it lands on its own list, its
// filters kept (the team switcher changes the team without navigating).
function OutboundTransferRoute() {
  const { current, ready } = useTeam();
  const { search } = useLocation();

  if (!ready) {
    return null;
  }

  return current?.teamType === TeamType.WAREHOUSE ? (
    <WarehouseTransferWarehousePage direction="outgoing" />
  ) : (
    <Navigate to={`/inbound/transfer${search}`} replace />
  );
}

// One transfer, under either side's path. A warehouse's page moves itself to its side's path once it knows the side
// (WarehouseTransferWarehouseDetailPage); a selling team's transfers are all under /inbound.
function WarehouseTransferDetailRoute() {
  const { current, ready } = useTeam();
  const { pathname, search } = useLocation();

  if (!ready) {
    return null;
  }
  if (current?.teamType === TeamType.WAREHOUSE) {
    return <WarehouseTransferWarehouseDetailPage />;
  }
  if (pathname.startsWith("/outbound/")) {
    return <Navigate to={`${pathname.replace(/^\/outbound\//, "/inbound/")}${search}`} replace />;
  }

  return <WarehouseTransferSellingDetailPage />;
}

// Where a moved screen lived (a-route-follows-its-menu-group): the old prefix and everything under it land on the same
// screen at the new prefix, the search kept — a loader redirect, so nothing of the old address ever renders.
function movedTo(from: string, to: string) {
  return ({ request }: LoaderFunctionArgs) => {
    const url = new URL(request.url);

    return redirect(`${to}${url.pathname.slice(from.length)}${url.search}`);
  };
}

// Where the transfers lived before a-route-follows-its-menu-group — /inventories/transfer and everything under it. Its new
// path depends on the team, which only TeamProvider knows, so it is an element rather than a loader:
//
//   /inventories/transfer                       a selling team → /inbound/transfer      a warehouse → /outbound/transfer
//   /inventories/transfer?direction=incoming    → /inbound/transfer (the switch the page had)
//   /inventories/transfer/incoming              → /inbound/transfer
//   /inventories/transfer/new                   → /inbound/transfer/new
//   /inventories/transfer/608                   a selling team → /inbound/transfer/608  a warehouse → /outbound/transfer/608,
//                                               which moves itself to /inbound if 608 is coming here
//   /inventories/transfer/608/accept            → /inbound/transfer/608/accept
function LegacyTransferForward() {
  const { current, ready } = useTeam();
  const { pathname, search } = useLocation();

  if (!ready) {
    return null;
  }

  const params = new URLSearchParams(search);
  const incoming = params.get("direction") === "incoming";
  params.delete("direction");
  const rest = params.toString() ? `?${params.toString()}` : "";
  const tail = pathname.replace(/^\/inventories\/transfer/, "");
  const outgoing = current?.teamType === TeamType.WAREHOUSE && !incoming && tail !== "/new" && !tail.endsWith("/accept");

  let to = `${outgoing ? "/outbound" : "/inbound"}/transfer${tail}`;
  if (tail === "/incoming" || tail === "/incoming/") {
    to = "/inbound/transfer";
  }

  return <Navigate to={`${to}${rest}`} replace />;
}

// /outbound/custom-shipments is TWO screens behind ONE path, as the transfer's (above): the selling team reads and
// asks for its own parcels (the-selling-team-asks-the-warehouse-ships); a warehouse reads the queue it picks, packs and
// hands over from. One parcel: the team's detail, or the warehouse's pick page — by team type.
//
// Both chosen only once the team is settled (ByTeamType, #352), as restock's: before it the selling side mounted for a
// beat under a warehouse and said its "created by a selling team" line
// (pages/custom-shipments/stories/TeamKnownLate.stories.tsx, pages/custom-shipment-pick/stories/TeamKnownLate.stories.tsx).
function CustomShipmentRoute() {
  return <ByTeamType warehouse={<CustomShipmentWarehousePage />} other={<CustomShipmentSellingPage />} />;
}

function CustomShipmentDetailRoute() {
  return <ByTeamType warehouse={<CustomShipmentPickPage />} other={<CustomShipmentDetailPage />} />;
}

// A TEAM'S PRODUK, by the group it is a line of (an-order-and-a-warehouses-product-follow-their-group-too): a selling
// team's catalogue is /products — its own Produk group — and a warehouse's held list is /inventories/products, a line of
// its Inventaris. One page draws both (ProductsPage, by team type); each path lands the other team type on its own, its
// search kept, because the team switcher changes the team without navigating.
function ProductsRoute({ archived = false }: { archived?: boolean }) {
  const { current, ready } = useTeam();
  const { search } = useLocation();

  if (!ready) {
    return null;
  }
  if (current?.teamType === TeamType.WAREHOUSE) {
    return <Navigate to={{ pathname: "/inventories/products", search }} replace />;
  }

  return <ProductsPage archived={archived} />;
}

function WarehouseProductsRoute() {
  const { current, ready } = useTeam();
  const { search } = useLocation();

  if (!ready) {
    return null;
  }
  if (current?.teamType !== TeamType.WAREHOUSE) {
    return <Navigate to={{ pathname: "/products", search }} replace />;
  }

  return <ProductsPage />;
}

export const router = createBrowserRouter([
  {
    path: "/login",
    element: (
      <AuthGate>
        {/* Outside the shell, so its own frame for the tab's title (the-browser-tab-names-the-page-and-its-record). */}
        <PageTitleFrame>
          <LoginPage />
        </PageTitleFrame>
      </AuthGate>
    ),
  },
  // Top-level, beside /login — not a child of the shell. The authorize endpoint sends the browser here with the agent's
  // client_id, redirect_uri, state and PKCE challenge; a signed-out visitor is sent to /login and comes back with them
  // (ProtectedRoute carries the search, the login page returns to it).
  {
    path: "/connect-agent",
    element: (
      <AuthGate>
        <ConnectAgentRoute />
      </AuthGate>
    ),
  },
  {
    path: "/",
    element: (
      <AuthGate>
        <AppShell />
      </AuthGate>
    ),
    children: [
      { index: true, element: <HomePage /> },
      { path: "teams", element: <TeamsPage /> },
      { path: "teams/:teamId", element: <TeamDetailPage backTo="/teams" /> },
      // The warehouse edit surface is a dedicated page (it carries the weekly hours); every team
      // type reaches it under /teams. Non-warehouse teams edit in a dialog instead (#59).
      { path: "teams/:teamId/edit", element: write(<WarehouseEditPage />) },
      { path: "categories", element: <CategoriesPage /> },
      // The courier catalogue — shipment_service (docs/business/shipment). Root only, from the nav.
      { path: "shipping", element: <ShipmentChannelsPage /> },
      // A TEAM'S PRODUCTS — its list, its archive, a product's page, the form. Under the ROOT team they are the scope of
      // a picked selling team (RootTeamScope, the-root-team-picks-a-selling-team-to-manage-its-products): the picker over
      // the picked team's own screens, the pick in the address (`?team=12`); in every other team, the screens alone.
      {
        element: <RootTeamScope spec={ROOT_PRODUCTS_SCOPE} />,
        children: [
          { path: "products", element: <ProductsRoute /> },
          // The archive, a page of its own (the-archive-is-a-page-of-its-own) — reached from the list's Arsip button.
          { path: "products/archived", element: <ProductsRoute archived /> },
          { path: "products/new", element: write(<ProductEditPage />) },
          // `products/:productId` ranks below every static `products/…` segment beside it (discover, bundles,
          // reprint-labels) — the router ranks the routes flattened, so this layout changes no match.
          { path: "products/:productId", element: <ProductDetailPage /> },
          { path: "products/:productId/edit", element: write(<ProductEditPage />) },
        ],
      },
      { path: "products/discover", element: <DiscoverProductsPage /> },
      { path: "products/discover/:productId", element: <DiscoverProductDetailPage /> },
      // A selling team's bundles (docs/business/product/product_bundle.md). The
      // static segment outranks `products/:productId`, so "bundles" is never read as a product id.
      { path: "products/bundles", element: <BundlesPage /> },
      { path: "products/bundles/new", element: write(<BundleEditPage />) },
      { path: "products/bundles/:bundleId", element: <BundleDetailPage /> },
      { path: "products/bundles/:bundleId/edit", element: write(<BundleEditPage />) },
      // Where a warehouse's reprint lived — it is under its list's path now, /inventories/products/reprint-labels.
      { path: "products/reprint-labels", loader: movedTo("/products/reprint-labels", "/inventories/products/reprint-labels") },
      { path: "shops", element: <ShopsPage /> },
      { path: "shops/:shopId", element: <ShopDetailPage /> },
      // What the team spent that no order caused (#170) — `/expenses`, in the money scope below beside the accounts.
      // ⚠ /revenue and /profit are GONE with `revenue_service`, and there is deliberately no redirect:
      // both were made entirely of its expected margin, so there is nowhere truthful to send a reader.
      { path: "statement", element: <DailyStatementPage /> },
      // ── THE ORDERS — Barang Keluar, /outbound (an-order-and-a-warehouses-product-follow-their-group-too) ──
      // The selling team's orders: its list, the form, one order's page.
      { path: "outbound/orders", element: <OrdersPage /> },
      { path: "outbound/orders/new", element: write(<OrderCreatePage />) },
      { path: "outbound/orders/:orderId", element: <OrderDetailPage /> },
      // The WAREHOUSE's orders (#151) — the ones shipping FROM this building, and the screen where the
      // crew records what it has done to each. An order is the work, not a kind of stock.
      //
      // Its OWN path rather than a team-type branch on /outbound/orders, because the two are different screens —
      // the selling team's has shops, money and a New Order button that a warehouse team has none of. The detail
      // route /outbound/orders/:orderId above is shared: the crew that shipped an order can open and read it.
      { path: "outbound/warehouse-orders", element: <PickQueuePage /> },
      // THE PICK PAGE, ONE FOR ANY NUMBER OF ORDERS (the-pick-page-takes-any-number-of-orders): their products in one walk,
      // the progress of the scan, what has to be taken, and the orders it is for; Set Picked moves them all at once. Opened
      // by the list's and a row's Ambil Pesanan and the order's page with `?ids=…` — every warehouse role
      // reaches it, and only a writer scans. A static segment, so it ranks above `:orderId`.
      { path: "outbound/warehouse-orders/pick", element: <WarehouseOrderPickPage /> },
      // CETAK RESI (the-print-page-and-the-courier-count-prototype-is-accepted): the chosen orders' labels as one PDF, then
      // the Perlu konfirmasi ones confirmed — opened by the bar's Cetak Resi and a row's Print Label with `?ids=…`. Every
      // warehouse role reaches it: printing is a read, and a monitor's page moves nothing. A static segment, above `:orderId`.
      { path: "outbound/warehouse-orders/print", element: <PrintReceiptsPage /> },
      // ONE ORDER'S PICK — the same pick page, for the order in the address: what Scan Label opens
      // (scan-label-opens-the-pick-page), and where every older link to an order's pick page still lands.
      { path: "outbound/warehouse-orders/:orderId", element: <WarehouseOrderPickPage /> },
      // THE ORDER'S PAGE, as the building reads it (the-warehouse-order-has-its-own-page): its lines and racks, notes,
      // timeline, shipping and record — no money. A read, so every warehouse role reaches it; a row of the list opens it.
      { path: "outbound/warehouse-orders/:orderId/detail", element: <WarehouseOrderDetailPage /> },
      // Where Accept Return lived while the order list handled returns — it is Retur's page now
      // (returns-are-handled-by-retur-not-the-order-list), the search kept.
      {
        path: "outbound/warehouse-orders/:orderId/accept-return",
        loader: ({ params, request }) =>
          redirect(`/inbound/returns/${params.orderId ?? ""}/accept${new URL(request.url).search}`),
      },
      // Drafts get their OWN route, not a tab on the order list (#195). A draft is not an order, and a tab
      // would put not-orders inside the orders screen — the same concern that gave them their own
      // table rather than an ORDER_STATUS_DRAFT.
      { path: "outbound/order-drafts", element: <OrderDraftsPage /> },
      // ── WHERE THE ORDERS LIVED (an-order-and-a-warehouses-product-follow-their-group-too) ──
      // A crew member with an old URL open — or bookmarked, or in history — gets the screen rather than React Router's
      // "Unexpected Application Error!", which is what a removed route renders and reads as the app being broken.
      //
      // A LOADER redirect, not a <Navigate> element: this is a data router, so the redirect happens
      // before anything mounts and never flashes a frame of the wrong page. A more specific old address outranks its
      // prefix's splat.
      { path: "orders/*", loader: movedTo("/orders", "/outbound/orders") },
      { path: "warehouse-orders/*", loader: movedTo("/warehouse-orders", "/outbound/warehouse-orders") },
      // Where the bulk pick list lived, before it and the one order's pick page became one page — the same orders land.
      {
        path: "warehouse-orders/bulk-pick",
        loader: ({ request }) => redirect(`/outbound/warehouse-orders/pick${new URL(request.url).search}`),
      },
      // Where the warehouse's orders lived before they were orders (Inventories ▸ Picking).
      { path: "inventories/picking", loader: () => redirect("/outbound/warehouse-orders") },
      {
        path: "inventories/picking/:orderId",
        loader: ({ params }) => redirect(`/outbound/warehouse-orders/${params.orderId}`),
      },
      { path: "order-drafts", loader: movedTo("/order-drafts", "/outbound/order-drafts") },
      // A DRAFT OPENS IN THE ORDER FORM (the-draft-opens-in-the-order-form) — its own page was folded into
      // /outbound/orders/new?draft=, which it seeds. The old address still lands.
      {
        path: "order-drafts/:draftId",
        loader: ({ params }) => redirect(`/outbound/orders/new?draft=${params.draftId ?? ""}`),
      },
      // The ledger of what teams owe each other (#185). Its own top-level section — a warehouse team
      // has no money screens at all today, and this gives it one.
      //
      // ⚠ THERE IS NO `/settlement` ROUTE ANY MORE, and its absence is the point. The word now means
      // the MARKETPLACE PAYOUT, whose screens are being built and want exactly these paths. The two
      // superseded pages that lived here (#221/#222 replaced them) are deleted rather than left
      // reachable — a route nobody links to, serving an older version of a screen that still works,
      // is how two designs of one thing stay alive.
      { path: "liability", element: <LiabilityListPage /> },
      // `/settlement`, not `/order-settlement`: the directory is named for the GRAIN (one account
      // per order), the route for what the screen is to the person opening it.
      { path: "settlement", element: <SettlementListRoute /> },
      { path: "settlement/report", element: <SettlementReportPage /> },
      { path: "settlement/shop-entries", element: <SettlementShopEntriesPage /> },
      { path: "settlement/imports", element: <SettlementImportsPage /> },
      { path: "settlement/imports/:fileId", element: <SettlementImportDetailPage /> },
      // A TEAM'S MONEY — its accounts, the account report, an account's page, and Biaya. Under the ROOT team they are its
      // own by default, or the scope of a picked selling team or warehouse (RootTeamScope, #177,
      // the-root-team-manages-its-own-and-every-teams-money): the picker over the screens, the pick in the address
      // (`?team=12`); in every other team, the screens alone. One layout over all four, so moving between them keeps the
      // picked team's context.
      {
        element: <RootTeamScope spec={ROOT_MONEY_SCOPE} />,
        children: [
          // ⚠ "report" is a static segment, so it outranks :accountId — an account is never read as "report".
          { path: "financial-accounts", element: <FinancialAccountsPage /> },
          { path: "financial-accounts/report", element: <FinancialAccountReportPage /> },
          { path: "financial-accounts/:accountId", element: <FinancialAccountDetailPage /> },
          { path: "expenses", element: <ExpensesPage /> },
        ],
      },
      // ⚠ BEFORE the :counterpartyId route. React Router ranks a static segment above a dynamic
      // one so the order is not load-bearing today — but reading it in this order is, because
      // "terms" would otherwise look like a counterparty id to anyone scanning the file.
      // A detail view is a PAGE, not a dialog (CLAUDE.md), reached by clicking a row (#222).
      { path: "liability/:counterpartyId", element: <LiabilityDetailPage /> },
      // Root and the admin team's Inventory: what a picked warehouse holds. A warehouse reads the same list as its own
      // Products (a-warehouses-products-is-what-it-holds).
      { path: "inventory", element: <InventoryPage /> },
      // THE PATH FOLLOWS THE MENU GROUP (owner, a-route-follows-its-menu-group): what comes in is under /inbound, what goes
      // out under /outbound, the count and what it finds under /adjustment, a selling team's suppliers under /suppliers —
      // the first segment says which group a screen is in. Inventaris keeps /inventories (its batches, its racks, a
      // warehouse's product). An order and a product keep their own paths: they are opened from every group.
      //
      // ── BARANG MASUK ──
      // Restock IS the request flow (#105/#122), and it is TWO screens behind ONE path — see RestockRoute.
      { path: "inbound/restock", element: <RestockRoute /> },
      // `new` is static and `:requestId` is dynamic, so React Router ranks `new` first regardless of
      // the order here — /inbound/restock/new stays the create form, not a detail of id "new".
      //
      // One page serves create and edit (#131): it reads the mode off :requestId. The two routes carry
      // distinct `key`s so that switching between them REMOUNTS rather than reconciles — same component
      // type at the same position otherwise keeps its state, which would carry a loaded request's
      // fields into a blank create form.
      { path: "inbound/restock/new", element: write(<RestockFormPage key="create" />) },
      { path: "inbound/restock/:requestId", element: <RestockDetailRoute /> },
      { path: "inbound/restock/:requestId/edit", element: write(<RestockFormPage key="edit" />) },
      // #101 — the selling team's *Kirim Ulang* (the page itself answers another team type with one line).
      { path: "inbound/restock/:requestId/reshipping", element: write(<RestockReshippingFormPage />) },
      // The warehouse ACCEPTS a delivery here (#157) — a page, not a dialog.
      { path: "inbound/restock/:requestId/accept", element: write(<RestockAcceptPage />) },
      // THE LABELS HAVE ONE ADDRESS (owner: *"pakai 1 alamat saja"*, the-labels-have-one-address) — one restock or
      // several, `?ids=503` or `?ids=503,502` (labels-print-several-restocks). `labels` is static, so it ranks above
      // :requestId whatever the order here.
      { path: "inbound/restock/labels", element: <RestockLabelsPage /> },
      // A selling team's transfers and a warehouse's incoming ones — one path, two screens (InboundTransferRoute).
      // `new` is static, so it ranks above :transferId whatever the order here. Create only: lines are never edited.
      { path: "inbound/transfer", element: <InboundTransferRoute /> },
      { path: "inbound/transfer/new", element: write(<WarehouseTransferFormPage />) },
      { path: "inbound/transfer/:transferId", element: <WarehouseTransferDetailRoute /> },
      // Warehouse B counts the box in — a page, not a dialog. Always an arrival, so always under /inbound.
      { path: "inbound/transfer/:transferId/accept", element: write(<WarehouseTransferAcceptPage />) },
      // RETUR — every return of the warehouse is handled here, not on the order list
      // (returns-are-handled-by-retur-not-the-order-list): the list, Terima Retur, and the accept page.
      { path: "inbound/returns", element: <ReturnsPage /> },
      // ACCEPT RETURN (the-return-accept-page-is-accepted): the return warehouse's crew counts the parcel and racks its
      // sound units — a write, so a read-only role is turned away at the door.
      { path: "inbound/returns/:orderId/accept", element: write(<OrderReturnAcceptPage />) },
      // A RETURN'S OWN ADDRESS (owner: *"buat routenya sendiri di /inbound/returns/:id"*, a-return-has-its-own-address) —
      // the warehouse's order page as the return's, Retur leading; what a Retur row opens. Not a return → its order page.
      { path: "inbound/returns/:orderId", element: <WarehouseOrderDetailPage as="return" /> },
      // ── BARANG KELUAR ──
      // A warehouse's outgoing transfers (OutboundTransferRoute), and one of them on its own page — the same detail route
      // as an incoming one's: a warehouse's page moves itself to its side's path once it knows the side.
      { path: "outbound/transfer", element: <OutboundTransferRoute /> },
      { path: "outbound/transfer/:transferId", element: <WarehouseTransferDetailRoute /> },
      // Custom shipments — one path, two screens (CustomShipmentRoute). `new` is static, so it ranks above :shipmentId.
      { path: "outbound/custom-shipments", element: <CustomShipmentRoute /> },
      { path: "outbound/custom-shipments/new", element: write(<CustomShipmentFormPage />) },
      { path: "outbound/custom-shipments/:shipmentId", element: <CustomShipmentDetailRoute /> },
      // #101 — an inbound reshipping parcel, one page for both sides (its acts by the reader's side). Under Kirim Paket,
      // whose line it lights.
      { path: "outbound/custom-shipments/in/:parcelId", element: <CustomShipmentInboundPage /> },
      // ── PENYESUAIAN & AUDIT ──
      // Under /adjustment/opname/sessions — where the menu's Opname points — so it stays lit on every count screen
      // (nav.ts matches the longest prefix).
      { path: "adjustment/opname/sessions", element: <OpnameSessionsPage /> },
      { path: "adjustment/opname/sessions/:sessionId", element: <OpnameSessionDetailPage /> },
      { path: "adjustment/opname/sessions/:sessionId/count", element: write(<OpnameCountPage />) },
      { path: "adjustment/opname/sessions/:sessionId/finalize", element: write(<OpnameFinalizePage />) },
      { path: "adjustment/found-stock", element: <FoundRequestsPage /> },
      // ── PEMASOK ──
      { path: "suppliers", element: <SuppliersPage /> },
      { path: "suppliers/:supplierId", element: <SupplierDetailPage /> },
      // Every team's suppliers, searched across teams — independent of the team's own list above
      // (manage-and-discover-are-two-pages). "discover" is a static segment, so it outranks :supplierId.
      { path: "suppliers/discover", element: <DiscoverSuppliersPage /> },
      { path: "suppliers/discover/:supplierId", element: <DiscoverSupplierDetailPage /> },
      // Suppliers ranked by what was restocked from them (the-figures-are-a-statistics-tab-and-a-supplier-report).
      // "report" is static too, so it outranks :supplierId the same way.
      { path: "suppliers/report", element: <SupplierReportPage /> },
      // ── INVENTARIS — keeps /inventories ──
      // A WAREHOUSE'S PRODUK — what it holds (a-warehouses-products-is-what-it-holds), a line of its Inventaris, so under
      // that group's path (an-order-and-a-warehouses-product-follow-their-group-too). Any other team lands on /products.
      { path: "inventories/products", element: <WarehouseProductsRoute /> },
      // A warehouse's reprint of changed codes (backlog #151) — read by a monitor too, so no write() gate: Cetak is the
      // page's own, for the warehouse's people. The static segment outranks `inventories/products/:productId`.
      { path: "inventories/products/reprint-labels", element: <ProductReprintLabelsPage /> },
      // The old Stock address FORWARDS — a warehouse to its Products, anyone else to /inventory (StockForward). Not a
      // loader redirect: where it goes depends on the current team, which only TeamProvider knows.
      { path: "inventories/stock", element: <StockForward /> },
      // What a WAREHOUSE sees when it opens a product it handles (#158) — the stock, not the
      // catalogue entry it does not own.
      { path: "inventories/products/:productId", element: <WarehouseProductPage /> },
      // ── WHERE THE MOVED SCREENS LIVED (a-route-follows-its-menu-group) ──
      // Every old address — a bookmark, a link in a message, the history — lands on the same screen at its new one, its
      // search kept: a loader redirect per moved prefix (movedTo), as the picking and draft addresses above, and an element
      // for the transfers (LegacyTransferForward), whose new path depends on the team. A more specific old address below
      // outranks its prefix's splat.
      { path: "inventories/restock/*", loader: movedTo("/inventories/restock", "/inbound/restock") },
      // Where one restock's labels used to live (#207) — on the one address.
      {
        path: "inventories/restock/:requestId/labels",
        loader: ({ params }) => redirect(labelsPath([params.requestId ?? ""])),
      },
      // THERE IS NO STRUK (owner: *"struk tidak dibutuhkan ternyata"*, there-is-no-struk) — the goods-received receipt
      // (#219) was built without a decision and is gone. Where it lived lands on the restock itself.
      {
        path: "inventories/restock/:requestId/receipt",
        loader: ({ params }) => redirect(`/inbound/restock/${params.requestId ?? ""}`),
      },
      { path: "inventories/transfer/*", element: <LegacyTransferForward /> },
      { path: "inventories/returns/*", loader: movedTo("/inventories/returns", "/inbound/returns") },
      // The invented return-detail page (RTN codes, refund values) is gone with the sample list
      // (the-retur-list-prototype-is-accepted); a return is read at `/inbound/returns/:orderId` now (a-return-has-its-own-address).
      // Its old ids were invented codes, not orders — an old link or bookmark lands on the list.
      { path: "inventories/returns/:returnId", loader: () => redirect("/inbound/returns") },
      { path: "inventories/custom-shipments/*", loader: movedTo("/inventories/custom-shipments", "/outbound/custom-shipments") },
      // Where the retired one-rack count lived lands on the counts.
      { path: "inventories/opname", loader: () => redirect("/adjustment/opname/sessions") },
      { path: "inventories/opname/*", loader: movedTo("/inventories/opname", "/adjustment/opname") },
      { path: "inventories/found-stock", loader: movedTo("/inventories/found-stock", "/adjustment/found-stock") },
      { path: "inventories/suppliers/*", loader: movedTo("/inventories/suppliers", "/suppliers") },
      // The analytic composer — its first served metrics are the order metrics (the-analytic-screen-is-accepted).
      { path: "analytic", element: <AnalyticPage /> },
      // Racks are the warehouse's own shelves (#129), and this IS the placement list
      // (the-racks-page-is-the-placement-list) — the menu offers them to warehouse teams only, but
      // the route is open and the server's policy is what actually decides.
      { path: "inventories/racks", element: <RacksPage /> },
      // Every stock batch in the warehouse (#209) — cost layers, browsable by receipt and expiry.
      { path: "inventories/batches", element: <BatchesPage /> },
      // One batch's living detail (#209) — reached by clicking a row; a PAGE, not a dialog (CLAUDE.md).
      { path: "inventories/batches/:batchId", element: <BatchDetailPage /> },
      // What is on one shelf, and how much (#138) — reached by clicking a rack in the list.
      { path: "inventories/racks/:rackId", element: <RackDetailPage /> },
      { path: "users", element: <UsersPage /> },
      { path: "users/:userId", element: <UserDetailPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "profile", element: <ProfilePage /> },
      { path: "notifications", element: <NotificationsPage /> },
      { path: "notifications/open", element: <NotificationOpenPage /> },
      { path: "apps", element: <AppsPage /> },
      { path: "apps/:appId", element: <AppPage /> },
    ],
  },
]);
