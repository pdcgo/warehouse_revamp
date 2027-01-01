import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { Heading, Stack, Tabs, Text } from "@chakra-ui/react";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { rpcError } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useSupplier, useSupplierChannels } from "../../features/suppliers/queries";
import { SupplierStoresPanel } from "../../features/suppliers/SupplierStores";
import { ProductBrowser } from "../../features/suppliers/ProductBrowser";
import { SupplierStatistics } from "../../features/suppliers/SupplierStatistics";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { SupplierMeta } from "../../features/suppliers/SupplierMeta";
import { SupplierBackButton, SupplierPageHeader } from "../../features/suppliers/SupplierPageHeader";
import { SupplierFormDialog } from "../../features/suppliers/SupplierFormDialog";
import { RelatedWarehouses } from "../../features/suppliers/RelatedWarehouses";
import { useSupplierWarehouses } from "../../features/suppliers/goods";
import { idCodec, useUrlState } from "../../lib/urlState";
import { canManageSuppliers } from "../../lib/roles";

// My Supplier and its archive (the-archive-is-a-page-of-its-own) — where Back and a delete land.
export const MY_SUPPLIERS_PATH = "/inventories/suppliers";
export const MY_SUPPLIERS_ARCHIVE_PATH = "/inventories/suppliers/archived";

function parseSupplierId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// SupplierDetailPage is the dedicated detail route for a supplier — a PAGE, not a dialog. Its name and its own actions on
// top, who it is in a line under the name (`the-supplier-is-described-under-its-name`), then three horizontal tabs
// (supplier-detail-has-channels-and-products-tabs, the-figures-are-a-statistics-tab-and-a-supplier-report):
//
//   ← Kembali ke Pemasok
//   PT Sumber Makmur                                        [✎ Ubah] [🗑 Hapus]   ← ⋯ on a phone
//   ☎ 0812-1111-2222 ⧉    📍 Jl. Soekarno-Hatta 112, Bandung
//   Grosir kain dan benang, minimal order 1 rol.
//   Toko | Produk | Statistik
//
//   Channels   — every store the supplier sells through, one list, each with its marketplace badge. Its word is
//                Toko in an action, Toko pemasok in a table or a description (toko-in-an-action-toko-pemasok-in-a-table).
//   Products   — what was bought from the supplier: the product, whose it is, the store and when, first and last
//                (a-supplier-product-row-says-whose-where-and-when), with its Terjual and Siap — real since 2026-11-14
//                (SupplierChannelService.SupplierProductList over the links an accepted restock writes).
//
//   Statistics — what was restocked from it, lost and broken on the way, over time and by product — folded from the
//                restock's accept (the-figures-screens-are-accepted).
//
// Gudang terkait's chip (`?warehouse=`) scopes every tab to one warehouse — Toko and Produk to the goods received there,
// rows and figures; Statistik to the restocks received there and the sales taken from there
// (the-supplier-reports-carry-the-warehouse) — as it does the summary under it (a-supplier-page-is-scoped-by-its-warehouses).
//
// Reached by clicking a supplier row. ⚠ SupplierDetail answers for ANY team's live supplier (reads cross
// teams), so this page does not assume the supplier is ours: the store actions are offered only when the current team
// keeps it, and only to a role that writes suppliers (canManageSuppliers, #160) — another team's, reached by a typed
// URL, reads like the discover detail, and so does ours for the CS.
//
// ARCHIVED (a-supplier-and-its-store-can-be-archived; #568's accepted pictures 27 and 30): SupplierDetail reads an
// archived supplier too. Its page says so — a *Diarsipkan* badge by the name and a line under it — offers Keluarkan dari
// Arsip · Hapus (no Ubah, no Arsipkan), and its Back returns to the archive; its Toko tab is unchanged. A live one's
// header is Ubah · Arsipkan · Hapus. The header and the Toko tab are the shared parts (features/suppliers) the admin
// team's page draws too; here every write is scoped by the current team, which is the team that keeps it.
export function SupplierDetailPage() {
  const { supplierId } = useParams();
  const navigate = useNavigate();
  const { current } = useTeam();
  const { t } = useTranslation();

  const id = parseSupplierId(supplierId);
  const teamId = current?.teamId;
  // The warehouse the page is scoped to — 0n is every one (a-supplier-page-is-scoped-by-its-warehouses). In the URL
  // (a-lists-filters-live-in-the-url): a link to the page under a chip opens under it.
  const [warehouseId, setWarehouseId] = useUrlState("warehouse", 0n, idCodec);
  const showEveryWarehouse = () => setWarehouseId(0n);

  // Two queries, not one. They failed independently before — a channel-list error did not blank the
  // supplier — and folding them together would let one request's failure hide the other's result.
  const supplierQuery = useSupplier({ teamId, supplierId: id });
  const [editing, setEditing] = useState(false);
  const channelsQuery = useSupplierChannels({ teamId, supplierId: id });
  // Gudang terkait — where this supplier's goods were received, and what they did there (every team's).
  const warehouses = useSupplierWarehouses(current?.teamType === TeamType.WAREHOUSE ? undefined : teamId, id);

  const supplier = supplierQuery.data ?? null;
  const loading = supplierQuery.isPending && id !== 0n;

  // A malformed id never reaches the server (the queries are disabled for it), so its message is
  // produced here rather than by an error no request produced.
  const error =
    id === 0n
      ? t("supplierChannel.detail.invalidId")
      : supplierQuery.isError
        ? rpcError(supplierQuery.error)
        : "";
  // THE TAB NAMES THE SUPPLIER (the-browser-tab-names-the-page-and-its-record) — its name, as its title reads it, once
  // loaded; the section alone while it loads, fails or is not found.
  usePageTitle({ record: supplier && !error ? supplier.name : undefined });

  // The whole list — the Products tab's store filter offers it. The Channels tab reads its own searched, filtered page
  // from the server (ChannelBrowser), and the Products tab its own rows (ProductBrowser).
  const channels = channelsQuery.data ?? [];

  // Only the team that KEEPS the supplier writes to it — supplier_service answers NotFound to anyone else — and
  // only a selling team keeps suppliers (only-a-selling-team-has-suppliers). Inside that team only a role the supplier
  // writes take (canManageSuppliers — SupplierUpdate / Delete and SupplierChannelCreate / Update / Delete: the Owner and
  // Admin, Root and the Administrator): the CS reads the page, its stores and figures, and is offered no Edit, no Delete
  // and no store's Add / Edit / Delete (#160). The server is the real boundary either way; this keeps the page from
  // offering what it would refuse.
  const canManage =
    canWrite(current) &&
    current?.teamType === TeamType.SELLING &&
    canManageSuppliers(current.role) &&
    supplier !== null &&
    supplier.teamId === current.teamId;

  // Back to the list — or to the archive, for an archived supplier (the-archive-is-a-page-of-its-own).
  const back = (
    <SupplierBackButton
      archived={supplier?.archived ?? false}
      listPath={MY_SUPPLIERS_PATH}
      archivePath={MY_SUPPLIERS_ARCHIVE_PATH}
      testId="supplier-detail-back"
    />
  );

  if (!current || teamId === undefined) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("suppliers.title")}</Heading>
        <Text color="fg.muted" data-testid="supplier-detail-no-team">
          {t("supplierChannel.detail.selectTeam")}
        </Text>
      </Stack>
    );
  }

  // The page's shape while the supplier loads, not a spinner on an empty page (`motion-is-small-quick-and-shared`).
  if (loading) {
    return <ListSkeleton heading testId="supplier-detail-loading" />;
  }

  if (error || !supplier) {
    return (
      <Stack gap="section">
        {back}
        <Text color="error.fg" data-testid="supplier-detail-error">
          {error || t("supplierChannel.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  return (
    // The page arrives — a fade and a short rise (`motion-is-small-quick-and-shared`).
    <Stack gap="section" animationStyle="enter" data-testid="supplier-detail-page">
      {back}

      {/* THE NAME AND ITS ACTIONS — one row; on a phone it stays one row, the actions in ⋯ (`the-phone-header-is-one-row`).
          Who the supplier is sits right under it, in words (`the-supplier-is-described-under-its-name`). An archived one
          says so first. Hapus goes back to where the supplier was listed — the archive or the list. */}
      <SupplierPageHeader
        teamId={teamId}
        supplier={supplier}
        canManage={canManage}
        onEdit={() => setEditing(true)}
        onDeleted={(wasArchived) => navigate(wasArchived ? MY_SUPPLIERS_ARCHIVE_PATH : MY_SUPPLIERS_PATH)}
      >
        <SupplierMeta supplier={supplier} />
      </SupplierPageHeader>
      {editing && <SupplierFormDialog supplier={supplier} open onOpenChange={(open) => !open && setEditing(false)} />}

      {/* GUDANG TERKAIT — the warehouses its restocks were received at, and the page's scope: a chip picked narrows every
          tab (`a-supplier-page-is-scoped-by-its-warehouses`). Over the tabs, since a tab cannot narrow the tabs beside it.
          Each chip is a warehouse's name; under them, what this supplier's goods did in the chosen one or in all
          (`a-warehouse-chip-is-its-name-and-the-summary-follows-it`). Real warehouses and figures
          (InventoryService.SupplierGoods by warehouse). A pick switches that summary and narrows every tab and its
          Export, on the server (since 2026-11-14): Toko and Produk to the goods received there, Statistik to the
          restocks received there and the sales taken from there (`the-supplier-reports-carry-the-warehouse`). */}
      <RelatedWarehouses
        warehouses={warehouses.warehouses}
        value={warehouseId}
        onChange={setWarehouseId}
      />

      {/* The underline SLIDES to the picked tab, and the tab's content fades in where the last one was
          (`motion-is-small-quick-and-shared`). A fade, not a rise: on first paint the page itself is already rising. */}
      <Tabs.Root defaultValue="channels" lazyMount unmountOnExit data-testid="supplier-tabs">
        <Tabs.List>
          <Tabs.Trigger value="channels" data-testid="supplier-tab-channels">
            {t("supplierChannel.tab.channels")}
          </Tabs.Trigger>
          <Tabs.Trigger value="products" data-testid="supplier-tab-products">
            {t("supplierChannel.tab.products")}
          </Tabs.Trigger>
          <Tabs.Trigger value="statistics" data-testid="supplier-tab-statistics">
            {t("supplierChannel.tab.statistics")}
          </Tabs.Trigger>
          <Tabs.Indicator />
        </Tabs.List>

        <Tabs.Content value="channels" animationStyle="swap">
          <SupplierStoresPanel
            teamId={teamId}
            supplierId={supplier.id}
            supplierName={supplier.name}
            canManage={canManage}
            warehouseId={warehouseId}
            onClearWarehouse={showEveryWarehouse}
          />
        </Tabs.Content>

        <Tabs.Content value="products" animationStyle="swap">
          <ProductBrowser
            teamId={teamId}
            supplierId={supplier.id}
            channels={channels}
            warehouseId={warehouseId}
            onClearWarehouse={showEveryWarehouse}
          />
        </Tabs.Content>

        <Tabs.Content value="statistics" animationStyle="swap">
          <SupplierStatistics supplierId={supplier.id} warehouseId={warehouseId} />
        </Tabs.Content>
      </Tabs.Root>
    </Stack>
  );
}
