import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Button,
  Card,
  Flex,
  Heading,
  Icon,
  IconButton,
  SimpleGrid,
  Spacer,
  Spinner,
  Stack,
  Table,
  Text,
} from "@chakra-ui/react";
import { ArrowLeft, FileText, PackageCheck, PackageSearch, StickyNote, TriangleAlert, Undo2 } from "lucide-react";
import { useState } from "react";

import { rpcError } from "../../api/clients";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import type { StockPickLocation } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { OrderStatusBadge } from "../../components/badges/OrderStatusBadge";
import { OrderCourierBadge } from "../../features/orders/OrderCourierBadge";
import { useShippingCatalogue } from "../../features/shipping/catalogue";
import { AddressField, Field } from "../../features/orders/components/OrderFields";
import { toaster } from "../../components/feedback/Toaster";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { usePickOrder } from "../../features/picking/queries";
import { useOrderStatusChange } from "../../features/orders/queries";
import { orderNotes, timelineFromKey } from "../../features/orders/timelineLogs";
import { formatUnixDateTime } from "../../lib/datetime";
import { useOpenReturnAccept } from "../../features/orders/returnAccept";
import { canForceReturn, useForceReturn } from "../../features/orders/useForceReturn";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { ReportFoundFromOrderDialog } from "../../features/inventory/ReportFoundFromOrderDialog";
import { canReportFound } from "../../lib/roles";
import { ItemScan } from "../../features/picking/ItemScan";
import { PICK_ORDER_PENDING } from "../../features/picking/pending";
// CETAK ULANG LABEL (a-changed-label-asks-the-warehouse-to-reprint): the line under the title when the server marks the
// order — the badge, why, and Cetak Resi (the-reprint-label-prototype-is-accepted).
import { ReprintLabelPickLine } from "../../features/orders/ReprintLabel";
import { useOrderTags } from "../../features/orders/tags/tagQueries";
import { tagsOfOrder } from "../../features/orders/tags/orderTags";
import { OrderTagsBox } from "../../features/orders/tags/OrderTagsBox";
import { fromHere } from "../../lib/cameFrom";
import { printReceiptsPath } from "../print-receipts/path";
import { useIsMobile } from "../../layouts/shell";

function parseOrderId(raw: string | undefined): bigint {
  if (!raw) return 0n;

  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}


// The one action available from each state, and nothing else. The crew's screen offers the NEXT STEP
// rather than a set of buttons to choose between: at any moment there is exactly one thing that has
// happened next, and a screen offering three invites recording the wrong one.
//
// CONFIRM is the first of them (owner): the building has seen the order and takes the job on. It was
// the selling team's button until now (#91), which is why a warehouse opening a just-placed order used
// to find a screen with nothing on it to press.
//
// The warehouse's forward moves of the status diagram that are a plain button, each an OrderStatusChange: confirm, and
// the handover. A move back to pending is the list's (it asks for a reason).
//
// ⚠ SET PICKED IS NOT ONE OF THEM (the-item-scans-live-on-the-page): a processed order moves to picked only from the
// item scan below the racks, once every line is scanned exact. The plain "Mark Picked" this ladder used to offer moved an
// order with nothing scanned at all.
const NEXT_STEP: Partial<Record<OrderStatus, { labelKey: string; toastKey: string; to: OrderStatus }>> = {
  [OrderStatus.PENDING]: { labelKey: "picking.action.confirm", toastKey: "picking.toast.confirmed", to: OrderStatus.PROCESSED },
  [OrderStatus.PICKED]: { labelKey: "picking.action.markHandedOver", toastKey: "picking.toast.handedOver", to: OrderStatus.SHIPPING },
};

// PickOrderPage — one order, its lines, and WHICH SHELF to walk to for each (#151).
//
// The shelf column is the entire point of the screen: without it a picker is hunting. It comes from
// StockPickLocations, which reads the ledger rather than current stock levels — these are the shelves
// this order's goods were actually committed from when it was placed, not a guess at where they might
// be now.
export function PickOrderPage() {
  const { current } = useTeam();
  const { orderId: rawOrderId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();

  const orderId = parseOrderId(rawOrderId);
  const mobile = useIsMobile();


  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;

  // Both reads land together — see usePickOrder. A partial screen would be worse than a slower one.
  const query = usePickOrder({ warehouseId, orderId });
  // THE COURIER'S NAME is read beside the order, not after it (#134, the-speed-audits-old-findings-are-fixed-smallest-
  // first): the catalogue needs nothing from the order, but OrderCourierBadge mounts only once the order is drawn, so its
  // read waited for the order AND its shelves — the speed audit's OrderDetail → StockPickLocations → ShipmentChannelList.
  // The same cache entry the badge reads (a `referenceQuery`), so the badge finds it answered and asks nothing again.
  useShippingCatalogue();
  // The move invalidates the orders and the stock screens together.
  const moveMutation = useOrderStatusChange();
  // THE RETURN ACCEPT's page (the-return-accept-page-is-accepted).
  const openReturnAccept = useOpenReturnAccept();
  // THE FORCED RETURN (a-return-is-received-by-search-then-forced, A): the parcel is in hand before customer service
  // claimed it. Once moved, the order re-reads in `return` and Accept Return takes the button's place.
  const forceReturn = useForceReturn({ teamId: warehouseId });
  // A LOST ORDER'S PARCEL, FOUND (a-found-lost-parcel-is-a-found-stock-in): Report Found, prefilled with the order.
  const [reportingFound, setReportingFound] = useState(false);
  const order = query.data?.order ?? null;
  // THE ORDER'S TAGS (backlog #100): the Tag card — the crew sees and tags the same set the selling team does.
  const tagsApi = useOrderTags(order ?? undefined);
  const locations = query.data?.locations ?? [];
  const loading = query.isPending && warehouseId !== undefined && orderId !== 0n;
  const error = query.isError ? rpcError(query.error) : "";

  async function advance() {
    if (warehouseId === undefined || !order) return;

    const step = NEXT_STEP[order.status];
    if (!step) return;

    await moveTo(step.to, step.toastKey);
  }

  // SET PICKED — the item scan's one write, once every line is exact (the-item-scans-live-on-the-page). A second person's
  // Set Picked on the same order is refused by the server and says so; the order stays picked.
  async function setPicked() {
    await moveTo(OrderStatus.PICKED, "picking.toast.picked");
  }

  async function moveTo(to: OrderStatus, toastKey: string) {
    if (warehouseId === undefined) return;

    try {
      // The move is read off NEXT_STEP rather than re-derived from the status here. The two used to be
      // separate ladders — a label table and a chain of ternaries — and adding a state to one and not
      // the other is how a button ends up making the previous step's move.
      const [result] = await moveMutation.mutateAsync({ teamId: warehouseId, orderIds: [orderId], to });

      if (!result?.moved) {
        toaster.create({ type: "error", title: t("picking.toast.stepFailed"), description: result?.refusedReason });
        return;
      }

      toaster.create({ type: "success", title: t(toastKey) });
    } catch (err) {
      toaster.create({
        type: "error",
        title: t("picking.toast.stepFailed"),
        description: rpcError(err),
      });
    }
  }

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("picking.detail.title", { id: String(orderId) })}</Heading>
        <Text color="fg.muted" data-testid="pick-order-no-team">
          {t("picking.selectTeam")}
        </Text>
      </Stack>
    );
  }

  if (!isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("picking.detail.title", { id: String(orderId) })}</Heading>
        <Text color="fg.muted" data-testid="pick-order-not-warehouse">
          {t("picking.warehouseOnly")}
        </Text>
      </Stack>
    );
  }

  const back = (
    <Button
      size="xs"
      variant="ghost"
      alignSelf="flex-start"
      onClick={() => navigate("/warehouse-orders")}
      data-testid="pick-order-back"
    >
      <Icon as={ArrowLeft} boxSize="4" />
      {t("picking.detail.back")}
    </Button>
  );

  if (loading) {
    return (
      <Stack gap="section">
        {back}
        <Spinner colorPalette="brand" />
      </Stack>
    );
  }

  if (error || !order) {
    return (
      <Stack gap="section">
        {back}
        <Text color="error.fg" data-testid="pick-order-error">
          {error || t("picking.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  // The shelves for one product, in the order the system drained them (#149).
  function shelvesFor(productId: bigint): StockPickLocation[] {
    return locations.filter((loc) => loc.productId === productId);
  }

  const step = NEXT_STEP[order.status];
  // The order's own page, with the way back here.
  const openDetail = () => navigate(`/warehouse-orders/${order.id}/detail`, { state: fromHere(location) });
  // The order's notes, newest first — timeline rows with no status (a-note-is-a-timeline-row).
  const notes = orderNotes(order.timelineLogs);
  // THE ITEM SCAN — a processed order, being picked, by someone who may write (a monitor reads the page only).
  const scanning = order.status === OrderStatus.PROCESSED && canWrite(current);

  return (
    <Stack gap="section">
      {back}

      {scanning && <NotImplementedSummary list={PICK_ORDER_PENDING} />}

      <Flex align="center" gap="card">
        <Heading size="md">{t("picking.detail.title", { id: String(order.id) })}</Heading>
        <OrderStatusBadge status={order.status} />
        <Spacer />
        {/* THE ORDER'S OWN PAGE (the-warehouse-order-has-its-own-page) — to read it whole: its timeline, shipping and
            record. A read, so a monitor has it too; opened with the way back here. On a phone its icon alone
            (a-phone-header-action-is-an-icon), or the row runs past the screen's edge. */}
        {mobile ? (
          <IconButton
            variant="outline"
            flexShrink={0}
            aria-label={t("warehouseOrders.row.detail")}
            title={t("warehouseOrders.row.detail")}
            onClick={openDetail}
            data-testid="pick-order-detail"
          >
            <Icon as={FileText} boxSize="4" />
          </IconButton>
        ) : (
          <Button variant="outline" onClick={openDetail} data-testid="pick-order-detail">
            <Icon as={FileText} boxSize="4" />
            {t("warehouseOrders.row.detail")}
          </Button>
        )}
        {step && canWrite(current) && (
          <Button
            colorPalette="brand"
            loading={moveMutation.isPending}
            onClick={() => void advance()}
            data-testid="pick-order-advance"
          >
            {t(step.labelKey)}
          </Button>
        )}
        {/* A RETURN'S ONE STEP IS THE ACCEPT (the-accept-is-the-status-return-completed): the parcel is in the crew's
            hands. It is not one of NEXT_STEP's plain moves — per line it asks what is missing and broken and where the sound
            units go — so it opens its own page (the-return-accept-page-is-accepted). */}
        {order.status === OrderStatus.RETURN && canWrite(current) && (
          <Button colorPalette="brand" onClick={() => openReturnAccept(order.id)} data-testid="pick-order-accept-return">
            <Icon as={PackageCheck} boxSize="4" />
            {t("picking.action.acceptReturn")}
          </Button>
        )}
        {/* A LOST ORDER'S PARCEL TURNED UP HERE (a-found-lost-parcel-is-a-found-stock-in): it goes back in stock as a found
            naming the order — the order stays lost (lost-is-final). Whoever stands at the shelf reports
            (staff-may-report-a-found); another Owner or Admin approves. */}
        {order.status === OrderStatus.LOST && order.warehouseId === warehouseId && canWrite(current) &&
          canReportFound(current.role) && (
          <Button variant="outline" onClick={() => setReportingFound(true)} data-testid="pick-order-report-found">
            <Icon as={PackageSearch} boxSize="4" />
            {t("picking.action.reportFound")}
          </Button>
        )}
        {/* …and an order that left the building but is not a return yet: Force Return, confirmed, then the accept above. */}
        {canForceReturn(order.status) && canWrite(current) && (
          <Button
            variant="outline"
            colorPalette="error"
            loading={forceReturn.busy}
            onClick={() => forceReturn.ask({ id: order.id, status: order.status })}
            data-testid="pick-order-force-return"
          >
            <Icon as={Undo2} boxSize="4" />
            {t("picking.action.forceReturn")}
          </Button>
        )}
      </Flex>
      {/* The print page with this one order, opened with the way back here (a-rows-print-label-opens-the-print-page). */}
      <ReprintLabelPickLine
        order={order}
        onPrint={() => navigate(printReceiptsPath([order.id]), { state: fromHere(location) })}
      />
      {forceReturn.dialog}
      {order.status === OrderStatus.LOST && warehouseId !== undefined && order.warehouseId === warehouseId && (
        <ReportFoundFromOrderDialog
          key={order.id.toString()}
          warehouseId={warehouseId}
          orderId={order.id}
          lines={order.items.map((i) => ({
            productId: i.productId,
            productCode: i.productCode,
            name: i.name,
            quantity: i.quantity,
          }))}
          open={reportingFound}
          onOpenChange={setReportingFound}
        />
      )}

      {/* WHERE IT IS GOING — the block this screen was missing entirely (owner).
          It used to show the customer's NAME and nothing else, while the order carried a phone, a frozen
          address and a courier. Those are not the seller's private business: the crew writes them on the
          parcel and hands it over, so a screen without them sends somebody back to ask the seller for
          what the order already knows.

          Money is deliberately still absent. A picker does not price the goods, and the margin on the
          lines is a manager's number (#78) — the pick list needs what to fetch and where to send it. */}
      <Card.Root>
        <Card.Body>
          <Stack gap="card">
            <Text fontSize="sm" fontWeight="medium" color="fg.muted">
              {t("orders.customerAndShipping")}
            </Text>
            <SimpleGrid columns={{ base: 1, sm: 2 }} gap="card">
              <Field label={t("orders.customer")} value={order.customerName} />
              <Field label={t("orders.phone")} value={order.customerPhone} />
              <AddressField label={t("orders.address")} address={order.address} />
              <Field
                label={t("orders.shipping")}
                value={<OrderCourierBadge channelId={order.shipmentChannelId} />}
              />
            </SimpleGrid>
          </Stack>
        </Card.Body>
      </Card.Root>

      {/* THE ORDER'S TAGS (the-order-tags-prototype-is-accepted), on the page the warehouse's list and Scan Label open:
          the crew sees and tags the same tags the selling team does (orders-have-their-own-tag-list), before the notes as
          a restock's Tag box sits before its note. */}
      <Card.Root data-testid="pick-order-tags">
        <Card.Body>
          <Stack gap="card">
            <Text fontSize="sm" fontWeight="medium" color="fg.muted">
              {t("orders.tags.title")}
            </Text>
            <OrderTagsBox orderId={order.id} tags={tagsOfOrder(order)} api={tagsApi} />
          </Stack>
        </Card.Body>
      </Card.Root>

      {/* THE NOTES, and only when there are any. Their whole purpose is an instruction to the person who
          handles the order — "wrap the glass one", "second attempt, first parcel came back" — and that
          person is standing on THIS screen. It was readable only from the seller's detail page, which is
          the one seat that never packs anything.

          Every note row, newest first (a-note-is-a-timeline-row), each with its side and time: the latest
          one governs. READ-ONLY here — a note is added from the order's detail, and never edited anywhere.

          Above the pick list on purpose: an instruction about how to pack has to be read before the
          walking starts, not found underneath it. `pre-wrap` because it was typed as lines. */}
      {notes.length > 0 && (
        <Card.Root borderColor="warning.emphasized" borderWidth="1px">
          <Card.Body>
            <Stack gap="card">
              <Flex align="center" gap="2">
                <Icon as={StickyNote} boxSize="4" color="warning.fg" />
                <Text fontSize="sm" fontWeight="medium" color="fg.muted">
                  {t("orderDetail.notes.title")}
                </Text>
              </Flex>
              <Stack gap="3" data-testid="pick-order-notes">
                {notes.map((log, i) => {
                  const fromKey = timelineFromKey(log.from);

                  return (
                    <Stack key={log.id > 0n ? log.id.toString() : `i${i}`} gap="0.5" data-testid="pick-order-note">
                      <Text fontSize="sm" whiteSpace="pre-wrap" data-testid="pick-order-note-text">
                        {log.note}
                      </Text>
                      <Text fontSize="xs" color="fg.muted">
                        {[fromKey ? t(fromKey) : "", formatUnixDateTime(log.createdAtUnix)].filter(Boolean).join(" · ")}
                      </Text>
                    </Stack>
                  );
                })}
              </Stack>
            </Stack>
          </Card.Body>
        </Card.Root>
      )}

      <Card.Root>
        <Card.Body>
          <Stack gap="card">
            <Text fontSize="sm" color="fg.muted" textTransform="uppercase">
              {t("picking.detail.pickList")}
            </Text>

            <Table.Root size="sm" data-testid="pick-list-table">
              <Table.Header>
                <Table.Row>
                  <Table.ColumnHeader>{t("picking.table.product")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("picking.table.qty")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("picking.table.shelf")}</Table.ColumnHeader>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {order.items.map((item) => {
                  const shelves = shelvesFor(item.productId);

                  return (
                    <Table.Row key={String(item.id)} data-testid={`pick-line-${item.productId}`}>
                      <Table.Cell>
                        <Stack gap="0">
                          <Text>{item.name}</Text>
                          <Text fontSize="xs" color="fg.muted">
                            {item.productCode}
                          </Text>
                        </Stack>
                      </Table.Cell>
                      <Table.Cell>{item.quantity}</Table.Cell>
                      <Table.Cell>
                        {shelves.length === 0 ? (
                          // No recorded draw. An order placed before stock integration (#149) never took
                          // stock, so there is no shelf to name — and saying so plainly beats a blank
                          // cell, which reads as "we forgot" rather than "there is nothing to know".
                          <Flex align="center" gap="1" color="fg.muted">
                            <Icon as={TriangleAlert} boxSize="4" />
                            <Text fontSize="sm" data-testid={`pick-line-noshelf-${item.productId}`}>
                              {t("picking.table.noRecordedShelf")}
                            </Text>
                          </Flex>
                        ) : (
                          // EVERY shelf the goods came from, each with its own quantity — never one
                          // shelf chosen on the picker's behalf (#135/#151). Two shelves means two
                          // walks, and the screen has to say so.
                          <Stack gap="1">
                            {shelves.map((loc) => (
                              <Flex
                                key={`${loc.rackId}-${loc.rackCode}`}
                                align="center"
                                gap="2"
                                data-testid={`pick-shelf-${item.productId}-${loc.rackId}`}
                              >
                                <Badge colorPalette={loc.rackId === 0n ? "gray" : "brand"}>
                                  {loc.rackId === 0n ? t("picking.table.unplaced") : loc.rackCode}
                                </Badge>
                                <Text fontSize="sm">×{String(loc.quantity)}</Text>
                              </Flex>
                            ))}
                          </Stack>
                        )}
                      </Table.Cell>
                    </Table.Row>
                  );
                })}
              </Table.Body>
            </Table.Root>
          </Stack>
        </Card.Body>
      </Card.Root>

      {/* ONE PAGE, THE RACKS FIRST (the-pick-page-opens-first-by-the-label): the walk reads the shelves above, and back at
          the table the same page takes the item scans, then Set Picked. Keyed by the order, so another order's page never
          inherits a count. */}
      {scanning && (
        <ItemScan
          key={order.id.toString()}
          items={order.items}
          codes={query.data?.codes}
          setting={moveMutation.isPending}
          onSetPicked={() => void setPicked()}
        />
      )}
    </Stack>
  );
}
