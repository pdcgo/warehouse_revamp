import type { ReactNode } from "react";
import { useCallback, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, Flex, Heading, Icon, IconButton, Stack, Text } from "@chakra-ui/react";
import { ArrowLeft, ArrowUpRight } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { Order, OrderReturnLabel } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { OrderStatusBadge, orderStatusLabelKey } from "../../components/badges/OrderStatusBadge";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { ParcelStatusChange } from "../../features/customShipment/ParcelStatusChange";
import { OrderIdentityCard } from "../../features/orders/OrderIdentityCard";
import { useAcceptReturn, useReturnAcceptOrder, useReturnTakenFrom } from "../../features/orders/queries";
import type { ReturnAcceptEntryState } from "../../features/orders/returnAccept";
import { ReturnStateBadge } from "../../features/orders/ReturnBadges";
import type { BoxItem, BoxTotals } from "../../features/receiving/draft";
import type { CountedBox } from "../../features/receiving/ReceiveBoxView";
import { ReceiveBoxView, useInfoBeside } from "../../features/receiving/ReceiveBoxView";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { ReturnAcceptInfo, ReturnSummary } from "./components/memoCards";
import { RelabelPrintStep } from "./components/RelabelPrintStep";
import { ReturnConfirmMore } from "./components/ReturnConfirmMore";

function parseOrderId(raw: string | undefined): bigint {
  if (!raw) return 0n;

  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

const NO_LABELS: OrderReturnLabel[] = [];

export const description =
  "Accept Return: the return warehouse's crew has the parcel in its hands. It opens whole — every unit back and good — so a whole parcel asks only for its racks, the rack each product was taken from offered first; what is broken or missing is typed, with one note a line. A borrowed line says the code to print, and once accepted its labels are printed there and then, one per good unit. The courier's charge at the door is added only if it asked one. Accept waits until every good unit has a rack. Another warehouse holding the parcel is told where it goes, and has no Accept.";

// ACCEPT RETURN, ON THE BODY EVERY BOX IS COUNTED IN ON (features/receiving/ReceiveBoxView, `source="return"`) — at
// `/inventories/returns/:orderId/accept` (the-return-accept-page-is-accepted). Retur's rows and its Terima Retur open it, and
// the return's own page (features/orders/returnAccept.ts). This page keeps what is the return's own: its read, who may be
// here, its cards, its labels and its request.
//
// THE RETURN ACCEPT WITH ITS STOCK HALF, in one act (return_decision.md):
//
//   only the return warehouse   anyone else is told where the parcel goes, and has no Accept
//                                (only-the-return-warehouse-accepts-a-return)
//   per line                    whole until typed otherwise; good = ordered − broken − missing, onto this warehouse's racks
//   the batches                 the server's: one per batch the order took, price, expiry and supplier kept; the units
//                                that do not come back come off the newest layer (a-return-mints-one-batch-per-batch-the-order-took)
//   broken / missing            door rows, borne by the selling team, named on the order's note for customer service,
//                                with the crew's one optional note (a-return-door-row-carries-an-optional-note)
//   borrowed                    the own product's code to print, per good unit (a-returned-borrowed-unit-is-relabelled-at-the-accept);
//                                the accept answers the labels and the page stays to print them (RelabelPrintStep)
//   the courier's charge        an optional amount and its note (a-return-may-carry-the-couriers-ask)
export function OrderReturnAcceptPage() {
  const { current } = useTeam();
  const { orderId: rawId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const beside = useInfoBeside();

  const orderId = parseOrderId(rawId);
  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const teamId = isWarehouse ? current?.teamId : undefined;

  const query = useReturnAcceptOrder({ teamId, orderId });
  const order = query.data?.order ?? null;
  const relabels = query.data?.returnLabels ?? NO_LABELS;
  const takenFrom = useReturnTakenFrom({ warehouseId: teamId, order }).data;
  const accept = useAcceptReturn();
  // The labels the accept answered for its borrowed lines — set, the page is the print step (RelabelPrintStep).
  const [toPrint, setToPrint] = useState<OrderReturnLabel[] | null>(null);

  // THE TAB NAMES THE ORDER (the-browser-tab-names-the-page-and-its-record) — a sub-page: its title's own words, *Terima
  // Retur*, then the order's number as the title reads it, once loaded; the words alone while it loads or fails. Never
  // the buyer: a tab title lands in the history.
  usePageTitle({
    heading: t("picking.action.acceptReturn"),
    record: order && !query.isError ? `#${order.id.toString()}` : undefined,
  });

  // The order's lines as a box's — made again only with the order, so an untouched line's card is never handed a new one.
  const items = useMemo<BoxItem[]>(
    () =>
      (order?.items ?? []).map((item) => {
        const relabel = relabels.find((r) => r.orderItemId === item.id);

        return {
          id: item.id,
          productId: item.productId,
          productCode: item.productCode,
          name: item.name,
          count: BigInt(item.quantity),
          relabel: relabel && {
            productId: relabel.ownProductId,
            productCode: relabel.ownProductCode,
            name: relabel.ownProductName,
          },
        };
      }),
    [order, relabels],
  );

  // Where the return goes — the selling team's return warehouse as configured now, on the order read
  // (the-return-warehouse-is-read-when-the-return-happens).
  const returnWarehouseId = order?.returnWarehouseId ?? 0n;
  const names = useTeamsByIds({ ids: order ? [order.teamId, returnWarehouseId] : [] }).data;
  const seller = order ? names?.[order.teamId.toString()] : undefined;
  const sellerName = order ? (seller?.name ?? `#${order.teamId}`) : "";
  const sellerImage = seller?.imageUrl;
  const shownSeller = useMemo(() => ({ name: sellerName, imageUrl: sellerImage }), [sellerName, sellerImage]);
  const returnWarehouseName =
    returnWarehouseId > 0n ? (names?.[returnWarehouseId.toString()]?.name ?? `#${returnWarehouseId}`) : "";

  const cards = useCallback(
    (box: BoxTotals) => (teamId === undefined ? null : <ReturnSummary totals={box} warehouseId={teamId} />),
    [teamId],
  );

  // Back to the screen that opened the page (Retur, or the return's own page) — else the return's own page, which sends an
  // order that is no return on to its order page.
  const from = (location.state as ReturnAcceptEntryState | null)?.from;
  const returnPage = `/inventories/returns/${rawId ?? ""}`;
  const goBack = () => navigate(from ?? returnPage);

  // Back is its icon alone, on every width — Accept Delivery's; its words are its name and its hover.
  const back = (
    <IconButton
      size="sm"
      variant="ghost"
      flexShrink={0}
      aria-label={t("picking.returnAccept.back")}
      title={t("picking.returnAccept.back")}
      onClick={goBack}
      data-testid="return-accept-back"
    >
      <Icon as={ArrowLeft} boxSize="4" />
    </IconButton>
  );

  const title = t("picking.acceptReturn.title", { id: orderId.toString() });

  if (!current || !isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{title}</Heading>
        <Text color="fg.muted" data-testid="return-accept-not-warehouse">
          {t("picking.warehouseOnly")}
        </Text>
      </Stack>
    );
  }

  // ACCEPTED, WITH BORROWED UNITS TO RELABEL (a-returned-borrowed-unit-is-relabelled-at-the-accept) — the accept's own
  // answer, so it holds whatever the refetched order now reads (return_completed).
  if (toPrint) {
    return <RelabelPrintStep orderId={orderId} title={title} back={back} labels={toPrint} onDone={goBack} />;
  }

  // The first load shows the page's shape (motion-is-small-quick-and-shared).
  if (query.isPending && orderId !== 0n) {
    return <ListSkeleton heading rows={3} testId="return-accept-loading" />;
  }

  if (query.isError || !order) {
    return (
      <Stack gap="section">
        <Box>{back}</Box>
        <Text color="error.fg" data-testid="return-accept-error">
          {query.isError ? rpcError(query.error) : t("orders.invalidOrderId")}
        </Text>
      </Stack>
    );
  }

  const refusal = (notice: ReactNode) => (
    <Stack gap="section" animationStyle="enter" data-testid="return-accept-page">
      <Flex align="center" gap="2">
        {back}
        <Heading size="md" truncate data-testid="return-accept-title">
          {title}
        </Heading>
        <StateBadge order={order} />
      </Flex>
      {notice}
      <Button
        variant="outline"
        alignSelf="flex-start"
        data-testid="return-accept-open-order"
        onClick={() => navigate(returnPage)}
      >
        <Icon as={ArrowUpRight} boxSize="4" />
        {t(isReturn(order.status) ? "picking.returnAccept.openReturn" : "picking.returnAccept.openOrder")}
      </Button>
    </Stack>
  );

  // NOT IN RETURN — already accepted, or not claimed back yet (Force Return first, on the order).
  if (order.status !== OrderStatus.RETURN) {
    return refusal(
      <Alert.Root status="info" maxW="3xl" data-testid="return-accept-not-acceptable">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>
            {order.status === OrderStatus.RETURN_COMPLETED
              ? t("picking.returnAccept.alreadyAccepted", { id: order.id.toString() })
              : t("picking.returnAccept.notInReturn", {
                  id: order.id.toString(),
                  status: t(orderStatusLabelKey(order.status)),
                })}
          </Alert.Title>
        </Alert.Content>
      </Alert.Root>,
    );
  }

  // NOT THIS WAREHOUSE'S TO ACCEPT (only-the-return-warehouse-accepts-a-return) — said plainly, with where it goes, and no
  // Accept: the parcel waits here until it is carried to the return warehouse. A team with none cannot have it accepted.
  if (returnWarehouseId !== current.teamId) {
    const none = returnWarehouseId === 0n;
    const words = none ? "picking.returnAccept.noReturnWarehouse" : "picking.returnAccept.elsewhere";

    return refusal(
      <Alert.Root status="warning" maxW="3xl" data-testid="return-accept-refused">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title data-testid="return-accept-refused-title">
            {t(`${words}.title`, { team: sellerName, warehouse: returnWarehouseName })}
          </Alert.Title>
          <Alert.Description>{t(`${words}.description`, { team: sellerName, warehouse: returnWarehouseName })}</Alert.Description>
        </Alert.Content>
      </Alert.Root>,
    );
  }

  const warehouseId = current.teamId;

  async function send(box: CountedBox) {
    const res = await accept.mutateAsync({
      teamId: warehouseId,
      orderId: order!.id,
      lines: box.lines.map((l) => ({
        orderItemId: l.itemId,
        broken: Number(l.broken),
        missing: Number(items.find((item) => item.id === l.itemId)!.count - l.received),
        // One note a line, on whichever of the two there is (source.ts `oneNote`).
        note: l.brokenNote || l.missingNote,
        placements: l.placements.map((p) => ({ rackId: p.placementId, quantity: Number(p.quantity) })),
      })),
      courierCharge: box.charge,
      courierChargeNote: box.chargeNote,
    });

    toaster.create({ type: "success", title: t("picking.acceptReturn.accepted") });
    // A borrowed line's labels print NOW, while the units are in hand — the page stays for them; a return of own products
    // only has none, and goes back.
    const labels = res.labels.filter((label) => label.quantity > 0);
    if (labels.length > 0) setToPrint(labels);
    else goBack();
  }

  return (
    <ReceiveBoxView
      key={order.id.toString()}
      source="return"
      testId="return-accept-page"
      title={title}
      action={t("picking.action.acceptReturn")}
      confirmTitle={t("picking.action.acceptReturn")}
      failedTitle={t("picking.returnAccept.failed")}
      back={back}
      badge={<StateBadge order={order} />}
      warehouseId={warehouseId}
      items={items}
      team={sellerName}
      busy={accept.isPending}
      mayAccept={canWrite(current)}
      takenFrom={takenFrom}
      cards={cards}
      confirmTop={
        <>
          <OrderIdentityCard order={order} status={<StateBadge order={order} />} testId="return-accept-confirm-order" />
          <ParcelStatusChange
            from={<StateBadge order={order} />}
            to={<ReturnStateBadge order={{ id: order.id, status: OrderStatus.RETURN_COMPLETED }} />}
            testId="return-accept-confirm-status"
          />
        </>
      }
      confirmMore={(box) => <ReturnConfirmMore totals={box} warehouseId={warehouseId} sellingTeamName={sellerName} />}
      confirmMessage={t("picking.returnAccept.confirm.message")}
      onAccept={send}
      info={<ReturnAcceptInfo order={order} warehouseId={warehouseId} seller={shownSeller} narrow={beside} />}
    />
  );
}

const isReturn = (status: OrderStatus) => status === OrderStatus.RETURN || status === OrderStatus.RETURN_COMPLETED;

/** Retur's own words for a return — Menunggu, Diterima; an order that is none keeps its status. */
function StateBadge({ order }: { order: Order }) {
  return isReturn(order.status) ? <ReturnStateBadge order={order} /> : <OrderStatusBadge status={order.status} />;
}
