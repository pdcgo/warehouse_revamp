import { useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button, Heading, Icon, Spinner, Stack, Text } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

import { rpcError } from "../../api/clients";
import { MovementKind } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { RestockRequestStatus } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { cameFrom } from "../../lib/cameFrom";
import { PLACEMENT_KINDS } from "../../features/inventory/movementKind";
import {
  useCostLayers,
  usePlacementList,
  useProductBatches,
  useProductStockSummary,
  useWarehouseProduct,
  useWarehouseProductActivity,
} from "../../features/inventory/queries";
import { AdjustStockDialog } from "../../features/inventory/AdjustStockDialog";
import { MoveStockDialog } from "../../features/inventory/MoveStockDialog";
import { useProductTagsOf } from "../../features/products/tags/tagQueries";
import { WarehouseProductView } from "./components/WarehouseProductView";
import { warehouseProductViewData } from "./viewData";

function parseId(raw: string | undefined): bigint {
  if (!raw) return 0n;

  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// WarehouseProductPage is what a WAREHOUSE sees when it opens a product (#144/#158).
//
// It is deliberately NOT the selling team's product page. That one is about the catalogue entry — the
// name, the images, the category — which a warehouse does not own and cannot edit (#142). What a
// warehouse cares about is the STOCK: how much is here, what it is worth, where it sits, and what has
// happened to it.
//
// ONE PAGE OF SECTIONS (#446, the-warehouse-product-pages-take-the-selling-shape — the owner accepted the prototype on
// 2026-12-14): the title row with Pindahkan and Sesuaikan, the subject card, the four figures, then Rak · Batch · Harga
// Modal · Riwayat Stok · Riwayat Penempatan · Info, in place of the six tabs — WarehouseProductView, fed by the reads
// below through warehouseProductViewData (./viewData.ts). No read was added for it.
export function WarehouseProductPage() {
  const { current } = useTeam();
  const { productId: rawId } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened) — a rack, from its goods; by a link,
  // the list.
  const backTo = cameFrom(useLocation()) ?? "/products";

  const productId = parseId(rawId);

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;

  // TWO queries (#176): the stock half renders whether or not the activity half succeeds. The old
  // loader intended this — its comment said a failure below "should not cost the stock figures at the
  // top" — but both blocks shared one try/catch, so an order-history failure blanked the very figures
  // it meant to protect.
  const stockQuery = useWarehouseProduct({
    warehouseId,
    productId,
    adjustKind: MovementKind.ADJUST,
    placementKinds: PLACEMENT_KINDS,
  });
  const activityQuery = useWarehouseProductActivity({
    warehouseId,
    productId,
    fulfilledStatus: RestockRequestStatus.ACCEPTED,
    // "Incoming" reads the ONGOING restocks only — an ARRIVED box is incoming too, but the activity read takes one
    // status, and widening it is features/inventory's change to make.
    pendingStatus: RestockRequestStatus.ONGOING,
  });

  const product = stockQuery.data?.product ?? null;
  // Both dialogs get the page's own ProductPlaces answer (`places`) — mounted closed, their read of their own was the
  // same one again on every load (#133).
  const places = stockQuery.data?.places ?? [];

  // The per-(shelf × batch) reads (#209): the cost LAYERS for Harga Modal, the batches themselves (with Used / Ready /
  // expiry) for Batch, each shelf's last in/out/count for Rak, and the summary's stock value and last count for the
  // figures.
  const costLayers = useCostLayers({ warehouseId, productId }).data;
  const batches = useProductBatches({ warehouseId, productId }).data ?? [];
  const placementDates = usePlacementList({ warehouseId, productId }).data ?? [];
  const summary = useProductStockSummary({ warehouseId, productId }).data;

  // THE PRODUCT'S TAGS, read-only (products-have-their-own-tag-list, 🔄 who sees: every warehouse holding its stock) —
  // ONE read beside the others, from the address alone: the product is read by id (ProductByIds), which carries no tags,
  // so ProductTagsByIds answers them (a product this warehouse never held is absent: no chip). Best-effort — a failure
  // costs the chips, never the page.
  const tags = useProductTagsOf(warehouseId, productId).data ?? [];

  const loading = stockQuery.isPending && warehouseId !== undefined && productId !== 0n;
  const error = stockQuery.isError ? rpcError(stockQuery.error) : "";
  // THE TAB NAMES THE PRODUCT (the-browser-tab-names-the-page-and-its-record) — its name, as its title reads it, once
  // loaded; the section alone while it loads, fails, is not found or the team is not a warehouse.
  usePageTitle({ record: isWarehouse && product && !error ? product.name : undefined });

  // How much is here, summed across its places — the dialogs' *on hand* (#135: a warehouse total is a SUM across a
  // product's shelves, never one shelf's figure). The page's own figure is the view's, from the same places.
  const onHand = places.reduce((sum, p) => sum + p.onHand, 0n);

  const [moving, setMoving] = useState(false);
  const [adjusting, setAdjusting] = useState(false);

  const back = (
    <Button
      size="xs"
      variant="ghost"
      alignSelf="flex-start"
      onClick={() => navigate(backTo)}
      data-testid="warehouse-product-back"
    >
      <Icon as={ArrowLeft} boxSize="4" />
      {t("warehouseProduct.back")}
    </Button>
  );

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("warehouseProduct.title")}</Heading>
        <Text color="fg.muted" data-testid="warehouse-product-no-team">
          {t("products.noTeam")}
        </Text>
      </Stack>
    );
  }

  if (!isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("warehouseProduct.title")}</Heading>
        <Text color="fg.muted" data-testid="warehouse-product-not-warehouse">
          {t("warehouseProduct.warehouseOnly")}
        </Text>
      </Stack>
    );
  }

  if (loading) {
    return (
      <Stack gap="section">
        {back}
        <Spinner colorPalette="brand" />
      </Stack>
    );
  }

  if (error || !product || !stockQuery.data) {
    return (
      <Stack gap="section">
        {back}
        <Text color="error.fg" data-testid="warehouse-product-error">
          {error || t("warehouseProduct.notFound")}
        </Text>
      </Stack>
    );
  }

  const stock = stockQuery.data;
  const data = warehouseProductViewData({
    product,
    ownerName: stock.ownerName,
    places,
    placementDates,
    rackCodes: stock.rackCodes,
    rackNames: stock.rackNames,
    layers: costLayers?.layers ?? [],
    layersTotal: costLayers?.totalValue,
    batches,
    summary,
    lastOpnameAt: stock.lastOpname?.createdAt ?? null,
    incoming: activityQuery.data?.incoming ?? [],
    lastOrders: activityQuery.data?.lastOrders ?? [],
    restocks: activityQuery.data?.restocks ?? [],
    history: stock.history,
    placementHistory: stock.placementHistory,
    actorNames: stock.actorNames,
    tags,
  });

  return (
    <>
      <WarehouseProductView
        data={data}
        // THE ACTION GROUP — Move and Adjust only (#209), and only for a team that writes (a monitor reads only,
        // the-admin-team-monitors-read-only). There is deliberately NO Receive here: stock enters through restock
        // ACCEPTANCE, which freezes a cost layer (#155/#208).
        writes={canWrite(current)}
        onBack={() => navigate(backTo)}
        onAdjust={() => setAdjusting(true)}
        onMove={() => setMoving(true)}
      />

      {/* The dialogs the stock list already uses — a second set scoped to one product would be a second place for
          "adjust to a counted figure" to mean something slightly different. */}
      {warehouseId !== undefined && (
        <>
          <MoveStockDialog
            warehouseId={warehouseId}
            product={product}
            currentOnHand={onHand}
            open={moving}
            onOpenChange={setMoving}
            places={places}
          />
          <AdjustStockDialog
            warehouseId={warehouseId}
            product={product}
            currentOnHand={onHand}
            open={adjusting}
            onOpenChange={setAdjusting}
            places={places}
          />
        </>
      )}
    </>
  );
}
