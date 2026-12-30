import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Heading, Span, Stack, Text } from "@chakra-ui/react";
import { PackageCheck, ReceiptText, ScanBarcode, ShoppingBasket, Truck } from "lucide-react";

import { rpcError } from "../../api/clients";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { toaster } from "../../components/feedback/Toaster";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { useOrderStatusChange } from "../orders/queries";
import { type SeenStatuses, refusalOf } from "../orders/seenStatus";
import { useProductsByIds } from "../products/queries";
import { canWrite, useTeam } from "../team/TeamContext";
import { type PickSource, bulkPickAnswerOf, groupByOrder } from "./bulkPick";
import { type PickEnd, PickListView, type PickWords } from "./PickListView";
import { isPickable } from "./pickable";
import { useBulkPick } from "./queries";
import { WarehouseStatusBadge, useWarehouseStatusLabel } from "./WarehouseStatusBadge";

/** What the pick was opened for: *Ambil* — Pengemasan — or *Ambil & Kemas*, Selesai dikemas in one go. */
export type PickGoal = "picked" | "packed";

/** The browser tab names the one order — the page only, never the dialog. */
function OwnOrderTitle({ record }: { record: string | undefined }) {
  usePageTitle({ record });
  return null;
}

// THE ORDERS PICK — what the pick page draws and what the pick dialog draws: the orders, their reads, their words, and
// marking them Pengemasan or Selesai dikemas (picked-stands-between-confirmed-and-packed), on PickListView. Both buttons are
// there, the one it was opened for (`goal`) first and solid: a crew member who packs at the rack need not reopen it. An
// order already Pengemasan is only packed from here, so *Sudah Diambil* leaves it out, and is gone when they all are.
// `modal`: inside the dialog — no title row, no tab title, the view kept in the dialog. `onBack` is the way out (the page:
// where it was opened; the dialog: close), `onOpen` an order of the list.
export function OrderPick({
  ids,
  own = false,
  modal = false,
  goal = "picked",
  onBack,
  onOpen,
}: {
  ids: bigint[];
  /** The one order's own address — the only one that names its record in the browser tab. */
  own?: boolean;
  modal?: boolean;
  goal?: PickGoal;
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
  // Which of the two buttons is running.
  const [marking, setMarking] = useState<PickGoal | null>(null);
  // The ones marked from here — done, so out of the walk whatever their status still allows.
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  // The status each was at when this pick was opened — what a mark tells the server it saw (seenStatus.ts).
  const seen = useRef<SeenStatuses>({});
  const statusLabel = useWarehouseStatusLabel();

  const orderPicks = useMemo(
    () => (query.data ? groupByOrder(bulkPickAnswerOf(query.data.orders, query.data.locations)) : undefined),
    [query.data],
  );
  const sources = useMemo<PickSource[] | undefined>(
    () =>
      orderPicks?.map((pick) => ({
        id: pick.order.id,
        pickable: isPickable(pick.order.status) && !marked.has(pick.order.id.toString()),
        marked: marked.has(pick.order.id.toString()),
        lines: pick.lines,
        units: pick.units,
      })),
    [orderPicks, marked],
  );
  // Taken once per order, from an answer given since the pick was opened — never a cached one, and never overwritten by a
  // later re-read, which would hide that somebody else has moved it.
  const fresh = query.isFetchedAfterMount;
  useEffect(() => {
    if (!fresh || !orderPicks) return;
    for (const { order } of orderPicks) seen.current[order.id.toString()] ??= order.status;
  }, [fresh, orderPicks]);
  const orderOf = (id: bigint) => orderPicks?.find((pick) => pick.order.id === id)?.order;
  /** The order as the marketplace numbers it; ours, `#id`, when it has none. */
  const refOf = (id: bigint) => orderOf(id)?.orderExternalRefId || `#${id}`;
  // THE PICTURES — the lines carry none, so the page looks every product up in ONE batched ProductByIds, as the order's
  // page and Accept Return do (a-product-line-shows-its-picture). Asked from `ahead` — the products of the orders
  // to pick, the cards' very set — so it goes out beside the racks, not after them (#328); the ids are sorted in the key,
  // so the committed answer asks nothing again.
  const coverIds = useMemo(
    () =>
      (ahead ?? [])
        .filter((order) => isPickable(order.status))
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

  // MARK THE TICKED ORDERS PICKED, OR PACKED — one OrderStatusChange (checked-orders-are-marked-picked). An order somebody
  // else moved since the pick was opened is refused and said, with where it is now; ticked and marked again, knowing that,
  // it goes through. The moved ones are counted.
  async function mark(orderIds: bigint[], as: PickGoal): Promise<boolean> {
    setMarking(as);
    try {
      const to = as === "picked" ? OrderStatus.PICKED : OrderStatus.PACKED;
      const seenStatuses = Object.fromEntries(
        orderIds.map((id) => id.toString()).flatMap((id) => (seen.current[id] === undefined ? [] : [[id, seen.current[id]]])),
      );
      const results = await moveMutation.mutateAsync({ teamId: warehouseId!, orderIds, to, seenStatuses });
      const moved = results.filter((result) => result.moved).length;
      const refused = results.filter((result) => !result.moved);

      setMarked((prev) => new Set([...prev, ...results.filter((result) => result.moved).map((result) => result.orderId.toString())]));
      for (const result of refused) if (result.status !== OrderStatus.UNSPECIFIED) seen.current[result.orderId.toString()] = result.status;

      if (moved > 0) toaster.create({ type: "success", title: t(`warehousePick.toast.${as}`, { count: moved }) });
      if (refused.length > 0) {
        toaster.create({
          type: "error",
          title: t("picking.toast.stepFailed"),
          description: refused.map((result) => `${refOf(result.orderId)}: ${refusalOf(result, seenStatuses, statusLabel, t)}`).join("\n"),
        });
      }
      return true;
    } catch (err) {
      toaster.create({ type: "error", title: t("picking.toast.stepFailed"), description: rpcError(err) });
      return false;
    } finally {
      setMarking(null);
    }
  }

  const asPicked: PickEnd = {
    label: t("picking.scan.setPicked"),
    icon: ShoppingBasket,
    testId: "pick-order-set-picked",
    loading: marking === "picked",
    onSet: (orderIds) => mark(orderIds, "picked"),
    takes: (id) => orderOf(id)?.status !== OrderStatus.PICKED,
  };
  const asPacked: PickEnd = {
    label: t("picking.scan.setPacked"),
    icon: PackageCheck,
    testId: "pick-order-set-packed",
    loading: marking === "packed",
    onSet: (orderIds) => mark(orderIds, "packed"),
  };
  const walked = (sources ?? []).filter((source) => source.pickable);
  const onlyToPack = walked.length > 0 && walked.every((source) => orderOf(source.id)?.status === OrderStatus.PICKED);
  const ends = onlyToPack ? [asPacked] : goal === "picked" ? [asPicked, asPacked] : [asPacked, asPicked];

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
      set: ends[0]!.label,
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
      onSet={ends[0]!.onSet}
      ends={ends}
      onOpen={onOpen}
      onBack={onBack}
    />
    </>
  );
}
