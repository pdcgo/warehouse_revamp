import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Flex, Stack, Tabs, Text } from "@chakra-ui/react";

import { rpcError } from "../../api/clients";
import { TeamItem } from "../../components/entity/TeamItem";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { supplierActingTeam } from "../../features/suppliers/actingTeam";
import { useDiscoverSupplier } from "../../features/suppliers/discover";
import { useSupplierWarehouses } from "../../features/suppliers/goods";
import { ProductBrowser } from "../../features/suppliers/ProductBrowser";
import { useSupplierChannels } from "../../features/suppliers/queries";
import { RelatedWarehouses } from "../../features/suppliers/RelatedWarehouses";
import { SupplierMeta } from "../../features/suppliers/SupplierMeta";
import { SupplierBackButton, SupplierPageHeader } from "../../features/suppliers/SupplierPageHeader";
import { SupplierStatistics } from "../../features/suppliers/SupplierStatistics";
import { SupplierStoresPanel } from "../../features/suppliers/SupplierStores";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { managesEveryTeamsSuppliers } from "../../lib/roles";
import { idCodec, useUrlState } from "../../lib/urlState";
import { AdminSupplierFormDialog } from "./AdminSupplierFormDialog";
import { ADMIN_SUPPLIERS_ARCHIVE_PATH, ADMIN_SUPPLIERS_PATH, adminSuppliersBackPath, supplierTeamOf } from "./paths";

function parseSupplierId(raw: string | undefined): bigint {
  if (!raw || !/^\d+$/.test(raw)) return 0n;
  return BigInt(raw);
}

// THE SUPPLIER'S PAGE, OPENED FROM THE ADMIN TEAM'S LIST (#568's accepted pictures 11, 18, 27 and 30;
// the-admin-team-suppliers-prototype-is-accepted, *the supplier page* row): My Supplier's page with every write on — the
// shared header (Ubah · Arsipkan · Hapus; an archived one's Keluarkan dari Arsip · Hapus), the Toko tab's Tambah Toko and
// each store's Ubah · Arsipkan · Hapus with the archived fold — and the team that keeps it named under the name:
//
//   ← Kembali ke Pemasok                                    (← Kembali ke Arsip, for an archived one)
//   PT Sumber Makmur                           [✎ Ubah] [🗃 Arsipkan] [🗑 Hapus]   ← ⋯ on a phone
//   Pemasok milik ▣ Toko Melati
//   ☎ 0812-1111-2222 ⧉    📍 Jl. Soekarno-Hatta 112, Bandung
//   Gudang terkait …
//   Toko | Produk | Statistik
//
// NO history line (Q2 B): suppliers record nobody who changed them.
//
// THE KEEPING TEAM IS IN THE ADDRESS — `/admin-suppliers/:supplierId?team=<id>` (paths.ts): the admin team's own id is
// refused on one supplier's reads (#569), so SupplierDetail is sent as that team, and once the record is here every read
// (its stores, products, statistics, SupplierGoods by warehouse) and every write goes as the team that KEEPS it
// (supplierActingTeam, the record's own team). Opened with no `?team=` (a typed address), the page says to open it from
// the list, with the way back — ⚠ my spec: no team picker on a one-record page.
//
// THE THREE TAB EXPORTS ARE HIDDEN for the admin team (#569's ⚠ row, *the three tab exports*): SupplierChannelExport,
// SupplierProductExport and SupplierFigureExport store a file, so the server refuses them to it. Root and the
// Administrator keep them (their bypass).
export function AdminSupplierPage() {
  const { t } = useTranslation();
  const { supplierId } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const { current } = useTeam();
  const [editing, setEditing] = useState(false);
  // The warehouse the page is scoped to — 0n is every one (a-supplier-page-is-scoped-by-its-warehouses), in the URL.
  const [warehouseId, setWarehouseId] = useUrlState("warehouse", 0n, idCodec);
  const showEveryWarehouse = () => setWarehouseId(0n);

  const id = parseSupplierId(supplierId);
  const keptBy = supplierTeamOf(search);
  // SupplierDetail's scope — the team the address names (the record's own, once it is here).
  const readAs = keptBy === 0n ? undefined : supplierActingTeam(current, { teamId: keptBy });
  const query = useDiscoverSupplier({ teamId: readAs, supplierId: id });
  const supplier = query.data ?? null;
  // Every other read and every write — the team that KEEPS it, from the record.
  const scope = supplier ? (supplierActingTeam(current, supplier) ?? supplier.teamId) : undefined;
  const channels = useSupplierChannels({ teamId: scope, supplierId: id });
  const warehouses = useSupplierWarehouses(scope, id);

  usePageTitle({ record: supplier ? supplier.name : undefined });

  const canManage = canWrite(current) && managesEveryTeamsSuppliers(current?.teamType, current?.role);
  // The admin team gets no tab export — the server refuses it the three; Root and the Administrator keep theirs.
  const exportable = current?.teamType !== TeamType.ADMIN;

  const back = (
    <SupplierBackButton
      archived={supplier?.archived ?? false}
      listPath={ADMIN_SUPPLIERS_PATH}
      archivePath={ADMIN_SUPPLIERS_ARCHIVE_PATH}
      testId="admin-supplier-page-back"
    />
  );

  // A typed address with no keeping team, or a malformed id: nothing is read — say how to get here.
  if (keptBy === 0n || id === 0n) {
    return (
      <Stack gap="section" data-testid="admin-supplier-page">
        {back}
        <Text color="error.fg" data-testid="admin-supplier-page-no-team">
          {id === 0n ? t("supplierChannel.detail.invalidId") : t("suppliers.admin.openFromList")}
        </Text>
      </Stack>
    );
  }

  if (query.isPending) {
    return <ListSkeleton heading testId="admin-supplier-page-loading" />;
  }

  if (query.isError || !supplier || scope === undefined) {
    return (
      <Stack gap="section" data-testid="admin-supplier-page">
        {back}
        <Text color="error.fg" data-testid="admin-supplier-page-error">
          {query.isError ? rpcError(query.error) : t("supplierChannel.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  return (
    <Stack gap="section" animationStyle="enter" data-testid="admin-supplier-page">
      {back}

      {/* THE NAME AND ITS ACTIONS — the shared header; Arsipkan and Hapus name the team that keeps it. Hapus goes back to
          where the supplier was listed — the archive or the list. */}
      <SupplierPageHeader
        teamId={scope}
        supplier={supplier}
        canManage={canManage}
        onEdit={() => setEditing(true)}
        onDeleted={(wasArchived) => navigate(adminSuppliersBackPath(wasArchived))}
        teamName={supplier.teamName}
        deleteMessage={t("suppliers.admin.deleteConfirm", { name: supplier.name, team: supplier.teamName })}
        testIdPrefix="admin-supplier-page"
      >
        {/* WHOSE IT IS — the admin team reaches every team's, so the page says which team keeps this one. */}
        <Flex align="center" gap="2" fontSize="sm" color="fg.muted" data-testid="admin-supplier-page-team">
          <Text>{t("suppliers.admin.teamLine")}</Text>
          <TeamItem size="xs" team={{ teamId: supplier.teamId, teamName: supplier.teamName, teamType: TeamType.SELLING }} />
        </Flex>
        <SupplierMeta testIdPrefix="admin-supplier-page" supplier={supplier} />
      </SupplierPageHeader>
      {editing && (
        <AdminSupplierFormDialog
          open
          supplier={supplier}
          onOpenChange={(o) => {
            if (!o) setEditing(false);
          }}
        />
      )}

      <RelatedWarehouses warehouses={warehouses.warehouses} value={warehouseId} onChange={setWarehouseId} />

      <Tabs.Root defaultValue="channels" lazyMount unmountOnExit data-testid="admin-supplier-tabs">
        <Tabs.List>
          <Tabs.Trigger value="channels" data-testid="admin-supplier-tab-channels">
            {t("supplierChannel.tab.channels")}
          </Tabs.Trigger>
          <Tabs.Trigger value="products" data-testid="admin-supplier-tab-products">
            {t("supplierChannel.tab.products")}
          </Tabs.Trigger>
          <Tabs.Trigger value="statistics" data-testid="admin-supplier-tab-statistics">
            {t("supplierChannel.tab.statistics")}
          </Tabs.Trigger>
          <Tabs.Indicator />
        </Tabs.List>
        <Tabs.Content value="channels" animationStyle="swap">
          <SupplierStoresPanel
            teamId={scope}
            supplierId={supplier.id}
            supplierName={supplier.name}
            canManage={canManage}
            warehouseId={warehouseId}
            onClearWarehouse={showEveryWarehouse}
            exportable={exportable}
          />
        </Tabs.Content>
        <Tabs.Content value="products" animationStyle="swap">
          <ProductBrowser
            teamId={scope}
            supplierId={supplier.id}
            channels={channels.data ?? []}
            warehouseId={warehouseId}
            onClearWarehouse={showEveryWarehouse}
            exportable={exportable}
          />
        </Tabs.Content>
        <Tabs.Content value="statistics" animationStyle="swap">
          <SupplierStatistics teamId={scope} supplierId={supplier.id} warehouseId={warehouseId} exportable={exportable} />
        </Tabs.Content>
      </Tabs.Root>
    </Stack>
  );
}
