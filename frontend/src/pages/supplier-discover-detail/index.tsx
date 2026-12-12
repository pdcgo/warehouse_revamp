import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Button, Flex, Heading, Icon, Stack, Tabs, Text } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { rpcError } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { useDiscoverSupplier } from "../../features/suppliers/discover";
import { useSupplierChannels } from "../../features/suppliers/queries";
import { ChannelBrowser } from "../../features/suppliers/ChannelBrowser";
import { ProductBrowser } from "../../features/suppliers/ProductBrowser";
import { SupplierStatistics } from "../../features/suppliers/SupplierStatistics";
import { SupplierMeta } from "../../features/suppliers/SupplierMeta";
import { TeamItem } from "../../components/entity/TeamItem";
import { RelatedWarehouses } from "../../features/suppliers/RelatedWarehouses";
import { useSupplierWarehouses } from "../../features/suppliers/goods";
import { idCodec, useUrlState } from "../../lib/urlState";

function parseSupplierId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// DiscoverSupplierDetailPage is ANOTHER team's supplier, read in full (another-team-sees-everything-of-a-supplier)
// — reached from Discover Suppliers, independent of the manage detail, which answers the owning team only and
// carries its edit actions. Here nothing is editable: the supplier, the team that keeps it, and the same three
// horizontal tabs as the manage detail (supplier-detail-has-channels-and-products-tabs,
// the-figures-are-a-statistics-tab-and-a-supplier-report) — Channels, searched, filtered by type and paged, Products,
// and Statistics, every team's restocks from it included (every-selling-team-sees-every-teams-figures).
//
// The supplier, its stores, its products and its figures are real — supplier_service reads any team's live supplier,
// and the Products tab every team's products bought from it, each with its Terjual and Siap (since 2026-11-14).
//
// IT READS AS THE SUPPLIER'S OWN PAGE (owner: *"discover detailnya sesuaikan dengan detail biasa"* — *"masih ada teamnya
// ya untuk di discover"*, `the-discover-detail-reads-as-the-supplier-page`): the name, then — Discover's own line — the
// team that keeps it, then the same identity line as the supplier's page (SupplierMeta), no actions:
//
//   ← Kembali ke Temukan Pemasok
//   PT Tekstil Nusantara
//   [TA] Toko Anggrek  Selling    ☎ 021-555-0101 ⧉   📍 Kawasan Industri …   ← whose on the left, who beside it
//                                 Kain tekstil grosir untuk konveksi.         ← muted
//   Toko | Produk | Statistik
export function DiscoverSupplierDetailPage() {
  const { supplierId } = useParams();
  const navigate = useNavigate();
  const { current } = useTeam();
  const { t } = useTranslation();

  const id = parseSupplierId(supplierId);
  // The warehouse the page is scoped to — 0n is every one (a-supplier-page-is-scoped-by-its-warehouses). In the URL
  // (a-lists-filters-live-in-the-url), as on the manage detail.
  const [warehouseId, setWarehouseId] = useUrlState("warehouse", 0n, idCodec);
  const showEveryWarehouse = () => setWarehouseId(0n);
  const query = useDiscoverSupplier({ teamId: current?.teamId, supplierId: id });
  const supplier = query.data ?? null;
  // The WHOLE store list — the Products tab's store filter offers it. The Channels tab reads its own searched, filtered
  // page from the server (ChannelBrowser).
  const channelsQuery = useSupplierChannels({ teamId: current?.teamId, supplierId: id });
  // Gudang terkait — where this supplier's goods were received, and what they did there (every team's).
  const warehouses = useSupplierWarehouses(current?.teamType === TeamType.WAREHOUSE ? undefined : current?.teamId, id);

  const error =
    id === 0n ? t("supplierChannel.detail.invalidId") : query.isError ? rpcError(query.error) : "";
  // THE TAB NAMES THE SUPPLIER (the-browser-tab-names-the-page-and-its-record) — its name, as its title reads it, once
  // loaded; the section alone while it loads, fails or is not found.
  usePageTitle({ record: supplier && !error ? supplier.name : undefined });

  const back = (
    <Button
      size="xs"
      variant="ghost"
      alignSelf="flex-start"
      data-testid="discover-detail-back"
      onClick={() => navigate("/inventories/suppliers/discover")}
    >
      <Icon as={ArrowLeft} boxSize="4" />
      {t("suppliers.discover.back")}
    </Button>
  );

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("suppliers.discover.title")}</Heading>
        <Text color="fg.muted" data-testid="discover-detail-no-team">
          {t("suppliers.selectTeam")}
        </Text>
      </Stack>
    );
  }

  // The page's shape while the supplier loads, not a spinner on an empty page (`motion-is-small-quick-and-shared`).
  if (query.isPending && id !== 0n) {
    return <ListSkeleton heading testId="discover-detail-loading" />;
  }

  if (error || !supplier) {
    return (
      <Stack gap="section">
        {back}
        <Text color="error.fg" data-testid="discover-detail-error">
          {error || t("suppliers.discover.notFound")}
        </Text>
      </Stack>
    );
  }

  return (
    // The page arrives — a fade and a short rise (`motion-is-small-quick-and-shared`).
    <Stack gap="section" animationStyle="enter" data-testid="discover-detail-page">
      {back}

      <Stack gap="2">
        <Heading size="md" data-testid="discover-detail-name">
          {supplier.name}
        </Heading>
        {/* Whose supplier this is — the thing worth knowing on a cross-team page, and who to ask about it. */}
        {/* WHOSE ON THE LEFT, WHO IT IS BESIDE IT (owner: *"untuk discover … team di kiri, tengah ke kanan detail kontak
            dll"*, then *"space terlalu jauh ternyata"*, `discover-detail-puts-the-team-left-and-the-contact-right`) — the
            team, then the identity line right after it at a moderate gap, top-aligned; halves left too wide a hole
            beside a short team name. Stacked on a phone. The identity line is the supplier page's
            (the-supplier-is-described-under-its-name), not a card of uppercase labels. */}
        <Flex direction={{ base: "column", md: "row" }} gap={{ base: "card", md: "8" }} align="start">
          <Box flexShrink={0} maxW="20rem" data-testid="discover-detail-team">
            <TeamItem team={{ teamId: supplier.teamId, teamName: supplier.teamName, teamType: TeamType.SELLING }} />
          </Box>
          <Box flex="1" minW="0">
            <SupplierMeta supplier={supplier} testIdPrefix="discover-detail" />
          </Box>
        </Flex>
      </Stack>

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

        {/* Read-only: no Add Store, no row actions — this is another team's supplier. */}
        <Tabs.Content value="channels" animationStyle="swap">
          <ChannelBrowser
            teamId={current.teamId}
            supplierId={supplier.id}
            warehouseId={warehouseId}
            onClearWarehouse={showEveryWarehouse}
          />
        </Tabs.Content>

        <Tabs.Content value="products" animationStyle="swap">
          <ProductBrowser
            teamId={current.teamId}
            supplierId={supplier.id}
            channels={channelsQuery.data ?? []}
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
