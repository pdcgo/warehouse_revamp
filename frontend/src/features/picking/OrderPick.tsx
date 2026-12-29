import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Heading, Span, Stack, Text } from "@chakra-ui/react";
import { ReceiptText, ScanBarcode, Truck } from "lucide-react";

import { rpcError } from "../../api/clients";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { toaster } from "../../components/feedback/Toaster";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { useOrderStatusChange } from "../orders/queries";
import { useProductsByIds } from "../products/queries";
import { canWrite, useTeam } from "../team/TeamContext";
import { type PickSource, bulkPickAnswerOf, groupByOrder } from "./bulkPick";
import { PickListView, type PickWords } from "./PickListView";
import { useBulkPick } from "./queries";
import { WarehouseStatusBadge } from "./WarehouseStatusBadge";

/** The browser tab names the one order — the page only, never the dialog. */
function OwnOrderTitle({ record }: { record: string | undefined }) {
  usePageTitle({ record });
  return null;
}

// THE ORDERS PICK — what the pick page draws and what the pick dialog draws: the orders, their reads, their words, and
// marking them packed, on PickListView. `modal`: inside the dialog — no title row, no tab title, the view kept in the
// dialog. `onBack` is the way out (the page: where it was opened; the dialog: close), `onOpen` an order of the list.
export function OrderPick({
  ids,
  own = false,
  modal = false,
  onBack,
  onOpen,
}: {
  ids: bigint[];
  /** The one order's own address — the only one that names its record in the browser tab. */
  own?: boolean;
  modal?: boolean;
  onBack: () => void;
  onOpen: (id: bigint) => void;
}) {
  const { current } = useTeam();
  const { t } = useTranslation();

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
  /** The order as the marketplace numbers it; ours, `#id`, when it has none. */
  const refOf = (id: bigint) => orderOf(id)?.orderExternalRefId || `#${id}`;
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
  const tabTitle = modal ? null : <OwnOrderTitle record={ownOrder ? `#${ownOrder.id.toString()}` : undefined} />;

  if (!current || warehouseId === undefined) {
    return (
      <Stack gap="section">
        {tabTitle}
        {!modal && <Heading size="md">{t("bulkPick.title")}</Heading>}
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
      set: t("picking.scan.setPacked"),
    },
    empty: { title: t("bulkPick.empty.title"), hint: t("bulkPick.empty.hint") },
    notFound: { title: t("warehousePick.notFound.title"), hint: t("warehousePick.notFound.hint") },
    nothing: { title: t("warehousePick.nothing.title"), hint: t("warehousePick.nothing.hint") },
  };

  return (
    <>
    {tabTitle}
    <PickListView
      modal={modal}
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
        const order = orderOf(id);
        const resi = order?.receiptCode;
        const orderRef = order?.orderExternalRefId;

        // The two references' icons are the app's own (ReferencePills): the resi's barcode, the order ID's receipt.
        return {
          refs: [
            {
              icon: ScanBarcode,
              label: t("warehousePick.orders.awb"),
              value: resi || t("warehousePick.awb.none"),
              mono: true,
              lead: true,
              plain: !resi,
              testId: `pick-awb-resi-${id}`,
            },
            {
              icon: ReceiptText,
              label: t("warehousePick.awb.orderId"),
              value: orderRef || `#${id}`,
              plain: !orderRef,
              testId: `pick-awb-order-${id}`,
            },
          ],
        };
      }}
      rowOf={(id) => {
        const order = orderOf(id);

        return {
          title: refOf(id),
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
      onOpen={onOpen}
      onBack={onBack}
    />
    </>
  );
}
