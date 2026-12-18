import { useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Heading, Span, Stack, Text } from "@chakra-ui/react";
import { Truck } from "lucide-react";

import { rpcError } from "../../api/clients";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { toaster } from "../../components/feedback/Toaster";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { type PickSource, bulkPickAnswerOf, bulkPickIdsOf, groupByOrder } from "../../features/picking/bulkPick";
import { PickListView, type PickWords } from "../../features/picking/PickListView";
import { useBulkPick } from "../../features/picking/queries";
import { WarehouseStatusBadge } from "../../features/picking/WarehouseStatusBadge";
import { useOrderStatusChange } from "../../features/orders/queries";
import { useProductsByIds } from "../../features/products/queries";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { cameFrom, fromHere } from "../../lib/cameFrom";

/** The one order of `/warehouse-orders/:orderId`, or none when the segment is not a whole number. */
function idsOfParam(raw: string): bigint[] {
  if (!/^\d+$/.test(raw)) return [];
  const id = BigInt(raw);
  return id > 0n ? [id] : [];
}

// THE PICK PAGE — ONE PAGE FOR ANY NUMBER OF ORDERS (the-pick-page-takes-any-number-of-orders): it replaced both the bulk
// pick list and the one order's pick page.
//
//   /warehouse-orders/pick?ids=103,104   the list's and a row's Ambil Pesanan, the order's page
//   /warehouse-orders/103                one order — the address Scan Label opens (scan-label-opens-the-pick-page)
//
// The page itself — the progress, the summary, the cards, the count and the list — is PickListView (features/picking),
// which the transfers' pick list draws too. What is here is the orders: their reads, their words, and marking them
// packed. An order not Dikonfirmasi is listed and left out of the walk.
export function WarehouseOrderPickPage() {
  const { orderId } = useParams();
  const location = useLocation();
  const ids = useMemo(
    () => (orderId !== undefined ? idsOfParam(orderId) : bulkPickIdsOf(location.search)),
    [orderId, location.search],
  );

  // Keyed by its orders: another set of orders never inherits a count. `own` — the one order's own address, the only one
  // that names its record in the browser tab.
  return <PickPage key={ids.join(",")} ids={ids} own={orderId !== undefined} />;
}

function PickPage({ ids, own }: { ids: bigint[]; own: boolean }) {
  const { current } = useTeam();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened) — the list with its tab and filters,
  // or the order's page; by a scan or a link, the list. Read once: the view's own writes replace the address.
  const [backTo] = useState(() => cameFrom(location) ?? "/warehouse-orders");

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;
  // The lines and their racks (`query`, committed together) — and the lines alone the moment they answer (`ahead`, #328),
  // for what needs only their ids: the products' pictures below.
  const { query, ahead } = useBulkPick({ warehouseId, ids });
  const moveMutation = useOrderStatusChange();

  const orderPicks = useMemo(
    () => (query.data ? groupByOrder(bulkPickAnswerOf(query.data.orders, query.data.locations)) : undefined),
    [query.data],
  );
  const sources = useMemo<PickSource[] | undefined>(
    () =>
      orderPicks?.map((pick) => ({
        id: pick.order.id,
        pickable: pick.order.status === OrderStatus.PROCESSED,
        lines: pick.lines,
        units: pick.units,
      })),
    [orderPicks],
  );
  const orderOf = (id: bigint) => orderPicks?.find((pick) => pick.order.id === id)?.order;
  // THE PICTURES — the lines carry none, so the page looks every product up in ONE batched ProductByIds, as the order's
  // page and Accept Return do (a-product-line-shows-its-picture). Asked from `ahead` — the products of the Dikonfirmasi
  // orders, the cards' very set — so it goes out beside the racks, not after them (#328); the ids are sorted in the key,
  // so the committed answer asks nothing again.
  const coverIds = useMemo(
    () =>
      (ahead ?? [])
        .filter((order) => order.status === OrderStatus.PROCESSED)
        .flatMap((order) => order.lines.map((line) => line.productId)),
    [ahead],
  );
  const covers = useProductsByIds({ teamId: warehouseId, productIds: coverIds }).data;
  // THE TAB NAMES THE ORDER (the-browser-tab-names-the-page-and-its-record) — on its own address only, by its number as
  // the order list reads it, once loaded; the section alone while it loads, fails or is not this building's. The
  // many-orders pick list (/pick) names no record.
  const ownOrder = own && isWarehouse && !query.isError ? orderPicks?.[0]?.order : undefined;
  usePageTitle({ record: ownOrder ? `#${ownOrder.id.toString()}` : undefined });

  if (!current || warehouseId === undefined) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("bulkPick.title")}</Heading>
        <Text color="fg.muted" data-testid={current ? "pick-order-not-warehouse" : "pick-order-no-team"}>
          {t(current ? "picking.warehouseOnly" : "picking.selectTeam")}
        </Text>
      </Stack>
    );
  }

  // MARK THE TICKED ORDERS PACKED — one OrderStatusChange (checked-orders-are-marked-picked; the status reads Dikemas,
  // the-picked-step-reads-dikemas, and is `packed` inside, the-picked-status-is-renamed-packed-inside-too). A second person's move on the
  // same order is refused by the server and said; the moved ones are counted.
  async function setPacked(orderIds: bigint[]): Promise<boolean> {
    try {
      const results = await moveMutation.mutateAsync({ teamId: warehouseId!, orderIds, to: OrderStatus.PACKED });
      const moved = results.filter((result) => result.moved).length;
      const refused = results.filter((result) => !result.moved);

      if (moved > 0) toaster.create({ type: "success", title: t("warehousePick.toast.packed", { count: moved }) });
      if (refused.length > 0) {
        toaster.create({
          type: "error",
          title: t("picking.toast.stepFailed"),
          description: refused.map((result) => result.refusedReason).filter(Boolean).join(" · "),
        });
      }
      return true;
    } catch (err) {
      toaster.create({ type: "error", title: t("picking.toast.stepFailed"), description: rpcError(err) });
      return false;
    }
  }

  const words: PickWords = {
    back: t("picking.detail.back"),
    forSources: (count) => t("bulkPick.forOrders", { count }),
    group: t("warehousePick.view.awb"),
    groupIcon: Truck,
    groupLine: t("warehousePick.products.lineAwb"),
    list: {
      title: t("warehousePick.orders.title"),
      line: t("warehousePick.orders.line"),
      checkAll: t("warehousePick.orders.checkAll"),
      check: (id) => t("warehousePick.orders.check", { id }),
      open: (id) => t("warehousePick.orders.open", { id }),
      leftOut: t("warehousePick.orders.leftOut"),
      set: (count) => (count > 0 ? t("warehousePick.orders.setPacked", { count }) : t("picking.scan.setPacked")),
    },
    empty: { title: t("bulkPick.empty.title"), hint: t("bulkPick.empty.hint") },
    notFound: { title: t("warehousePick.notFound.title"), hint: t("warehousePick.notFound.hint") },
    nothing: { title: t("warehousePick.nothing.title"), hint: t("warehousePick.nothing.hint") },
  };

  return (
    <PickListView
      asked={ids.length > 0}
      loading={query.isPending}
      error={query.isError ? rpcError(query.error) : ""}
      sources={sources}
      codes={query.data?.codes}
      covers={covers}
      warehouseId={warehouseId}
      writer={canWrite(current)}
      words={words}
      headOf={(id) => {
        const awb = orderOf(id)?.receiptCode;

        return {
          icon: Truck,
          mono: true,
          title: awb ? t("warehousePick.awb.title", { awb }) : t("warehousePick.awb.none"),
          sub: t("orders.orderTitle", { id: id.toString() }),
        };
      }}
      rowOf={(id) => {
        const order = orderOf(id);

        return {
          title: t("orders.orderTitle", { id: id.toString() }),
          sub: (
            <Span fontFamily="mono">
              {t("warehousePick.orders.awb")} {order?.receiptCode || "—"}
            </Span>
          ),
          status: order ? <WarehouseStatusBadge status={order.status} /> : null,
        };
      }}
      setting={moveMutation.isPending}
      onSet={setPacked}
      onOpen={(id) => navigate(`/warehouse-orders/${id}/detail`, { state: fromHere(location) })}
      onBack={() => navigate(backTo)}
    />
  );
}
