import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Box,
  Button,
  Flex,
  Grid,
  Heading,
  Icon,
  IconButton,
  Spacer,
  Stack,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ArrowLeft, ArrowUpRight, PackageCheck } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { OrderItem, OrderReturnLabel } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { OrderStatusBadge, orderStatusLabelKey } from "../../components/badges/OrderStatusBadge";
import { PcsMark } from "../../components/badges/PcsMark";
import { CompactActions } from "../../components/chrome/CompactActions";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { ReadyLine } from "../../components/feedback/ReadyLine";
import type { ReadyLineItem } from "../../components/feedback/ReadyLine";
import { toaster } from "../../components/feedback/Toaster";
import { lineLayout } from "../../features/inventory/countedLineLayout";
import { useAcceptReturn, useReturnAcceptOrder } from "../../features/orders/queries";
import type { ReturnAcceptEntryState } from "../../features/orders/returnAccept";
import { useProductsByIds } from "../../features/products/queries";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { useElementSize, useElementWidth } from "../../lib/useElementWidth";
import { jumpTo } from "../../lib/useScrollSpy";
import { RelabelPrintStep } from "./components/RelabelPrintStep";
import { ReturnConfirmSummary } from "./components/ReturnConfirmSummary";
import { ReturnAcceptInfo, ReturnCourierCard, ReturnLineCard, ReturnSummary } from "./components/memoCards";
import type { ReturnTotals } from "./components/ReturnSummary";
import type { ReturnLineDraft, ReturnLineState } from "./draft";
import { acceptLine, emptyReturnLine, returnLineState } from "./draft";

function parseOrderId(raw: string | undefined): bigint {
  if (!raw) return 0n;

  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// A LINE NOBODY HAS TYPED INTO — ONE draft for every such line (#431, as Terima's #421), so an untouched line hands its
// memoised card the same draft on every key and the card is skipped (components/memoCards.ts). Never changed in place:
// every update makes a new draft (the page's `update`, ReturnPlacementPanel's), and returnLineState builds its rows anew.
const UNTOUCHED: ReturnLineDraft = emptyReturnLine();

interface WorkedLine {
  item: OrderItem;
  draft: ReturnLineDraft;
  st: ReturnLineState;
}

// THE LINE'S WORKED-OUT STATE, MADE AGAIN ONLY WHEN ITS ITEM OR ITS DRAFT CHANGED (#431) — so a key in one line leaves
// every other line's `st` the very object it was, and their memoised cards are skipped. A cache of a pure function
// (returnLineState) by the line: whatever a render left in it is right for any later render with the same two.
function workedOut(cache: Map<string, WorkedLine>, item: OrderItem, draft: ReturnLineDraft): ReturnLineState {
  const id = item.id.toString();
  const hit = cache.get(id);
  if (hit && hit.item === item && hit.draft === draft) return hit.st;

  const st = returnLineState(item, draft);
  cache.set(id, { item, draft, st });

  return st;
}

// The same figures and the same racks in the same order — a key that moves none of them (a note, the courier's ask)
// keeps the totals the summary and the confirm were handed, so they are skipped (#431).
function sameTotals(a: ReturnTotals, b: ReturnTotals): boolean {
  if (
    a.products !== b.products ||
    a.ordered !== b.ordered ||
    a.sound !== b.sound ||
    a.broken !== b.broken ||
    a.missing !== b.missing ||
    a.labels !== b.labels ||
    a.byRack.size !== b.byRack.size
  ) {
    return false;
  }

  const left = [...a.byRack];
  const right = [...b.byRack];

  return left.every(([rack, n], i) => right[i]![0] === rack && right[i]![1] === n);
}

// What still holds a line up — the FIRST of it, in the card's order: the count, then the racks. The line itself says the
// detail (its error, its balance badge); the ready line only names what to go and finish.
function lineBlocker(st: ReturnLineState): string {
  if (st.over > 0) return "picking.returnAccept.blocker.count";
  return "picking.returnAccept.blocker.rack";
}

export const description =
  "Accept Return: the return warehouse's crew has the parcel in its hands. Per line it types what is missing and what is broken, with a note if it wants one; the sound units are worked out and go onto its racks, split if they need to; a borrowed line says the code to print, and once accepted its labels are printed there and then, one per sound unit. The courier's ask at the door is entered only if it asked one. Accept waits until every sound unit has a rack. Another warehouse holding the parcel is told where it goes, and has no Accept.";

// A PAGE, DRAWN AS ACCEPT DELIVERY IS (owner: *"buat mirip dengan restock accept"*, the-return-accept-is-accept-deliverys):
// the lines on the left, the order's info and the courier's ask on the right from `xl`; Back its icon alone; how far the
// crew has got as Accept Delivery's pcs and ready line; the confirm says the count. At
// `/inventories/returns/:orderId/accept` (the-return-accept-page-is-accepted) — Retur's, since the returns are handled there
// (returns-are-handled-by-retur-not-the-order-list). Retur's rows and its Terima Retur open it, and the warehouse order's
// own page (features/orders/returnAccept.ts).
//
// THE RETURN ACCEPT WITH ITS STOCK HALF, in one act (return_decision.md):
//
//   only the return warehouse   anyone else is told where the parcel goes, and has no Accept
//                                (only-the-return-warehouse-accepts-a-return)
//   per line                    missing + broken typed; sound = ordered − broken − missing, onto this warehouse's racks
//   the batches                 the server's: one per batch the order took, price, expiry and supplier kept; the units
//                                that do not come back come off the newest layer (a-return-mints-one-batch-per-batch-the-order-took)
//   broken / missing            door rows, borne by the selling team, named on the order's note for customer service,
//                                with the crew's optional note (a-return-door-row-carries-an-optional-note)
//   borrowed                    the own product's code to print, per sound unit (a-returned-borrowed-unit-is-relabelled-at-the-accept);
//                                the accept answers the labels and the page stays to print them (RelabelPrintStep)
//   the courier's ask           an optional amount and its note, as today (a-return-may-carry-the-couriers-ask)
export function OrderReturnAcceptPage() {
  const { current } = useTeam();
  const { orderId: rawId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const mobile = useIsMobile();
  // THE PARCEL ON THE LEFT, THE INFO ON THE RIGHT where there is room — Accept Delivery's breakpoint
  // (the-accept-page-puts-the-box-left-and-the-info-right), so the two pages split at the same width.
  const wide = useBreakpointValue({ base: false, xl: true }, { ssr: false }) ?? false;
  // The lines' column, measured: a line card arranges its three parts by the room IT has (lineLayout).
  const [linesRef, linesWidth] = useElementWidth<HTMLDivElement>();
  // The sticky header's height, published as `--accept-header-h` — a jump lands clear of it.
  const [headerRef, headerSize] = useElementSize<HTMLDivElement>();
  const pageRef = useRef<HTMLDivElement>(null);
  const layout = lineLayout(linesWidth);

  // THE READY LINE TAKES YOU TO WHAT IT NAMES (the-ready-line-jumps-to-what-it-names) — the line, clear of the header,
  // and the card blinks (a-nav-jump-blinks-where-it-lands).
  function jumpToMissing(id: string) {
    const el = pageRef.current?.querySelector<HTMLElement>(`[data-jump="${id}"]`);
    if (el) jumpTo(el);
  }

  const orderId = parseOrderId(rawId);
  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const teamId = isWarehouse ? current?.teamId : undefined;

  const query = useReturnAcceptOrder({ teamId, orderId });
  const order = query.data?.order ?? null;
  // THE TAB NAMES THE ORDER (the-browser-tab-names-the-page-and-its-record) — a sub-page: its title's own words, *Terima
  // Retur*, then the order's number as the title reads it, once loaded; the words alone while it loads or fails. Never
  // the buyer: a tab title lands in the history.
  usePageTitle({
    heading: t("picking.action.acceptReturn"),
    record: order && !query.isError ? `#${order.id.toString()}` : undefined,
  });

  // Only what the crew TYPES is state — the order comes from a query.
  const [drafts, setDrafts] = useState<Record<string, ReturnLineDraft>>({});
  const [charge, setCharge] = useState("");
  const [note, setNote] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitError, setSubmitError] = useState("");
  // The labels the accept answered for its borrowed lines — set, the page is the print step (RelabelPrintStep).
  const [toPrint, setToPrint] = useState<OrderReturnLabel[] | null>(null);
  // WHAT KEEPS AN UNTOUCHED LINE'S CARD STILL (#431, components/memoCards.ts) — one `update` per line, made once; each
  // line's worked-out state by its item and draft; the totals and the seller as last handed while their values stay.
  // Refs, here above the page's early returns: what reads them runs after those returns.
  const updaters = useRef(new Map<string, (fn: (d: ReturnLineDraft) => ReturnLineDraft) => void>());
  const worked = useRef(new Map<string, WorkedLine>());
  const keptTotals = useRef<ReturnTotals | null>(null);
  const keptSeller = useRef<{ name: string; imageUrl?: string } | null>(null);

  const accept = useAcceptReturn();

  // Where the return goes — the selling team's return warehouse as configured now, on the order read
  // (the-return-warehouse-is-read-when-the-return-happens) — and the borrowed lines' codes to print.
  const returnWarehouseId = order?.returnWarehouseId ?? 0n;
  const relabels = query.data?.returnLabels ?? [];
  const names = useTeamsByIds({ ids: order ? [order.teamId, returnWarehouseId] : [] }).data;
  const seller = order ? names?.[order.teamId.toString()] : undefined;
  const sellingTeamName = order ? (seller?.name ?? `#${order.teamId}`) : "";
  const returnWarehouseName =
    returnWarehouseId > 0n ? (names?.[returnWarehouseId.toString()]?.name ?? `#${returnWarehouseId}`) : "";
  // The cover pictures, in one batch — someone at a box recognises the picture before the SKU.
  const products = useProductsByIds({ teamId, productIds: order?.items.map((i) => i.productId) ?? [] }).data;

  // Back to the screen that opened the page (Retur — its rows and its Receive a Return —, the order's page) — else the order's page,
  // which is its detail now that the pick page is a walk of products (the-pick-page-takes-any-number-of-orders).
  const from = (location.state as ReturnAcceptEntryState | null)?.from;
  const orderPage = `/warehouse-orders/${rawId ?? ""}/detail`;
  const goBack = () => navigate(from ?? orderPage);
  const openOrder = () => navigate(orderPage);

  // Back is its icon alone, on every width — Accept Delivery's (*"kembali ke restok di accept icon saja"*); its words are
  // its name and its hover.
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
    return (
      <RelabelPrintStep orderId={orderId} title={title} back={back} mobile={mobile} labels={toPrint} onDone={goBack} />
    );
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

  const header = (actions: ReactNode) => (
    <Flex align="center" gap={mobile ? "2" : "card"} wrap={mobile ? "nowrap" : "wrap"}>
      {back}
      <Heading size="md" truncate data-testid="return-accept-title">
        {title}
      </Heading>
      <OrderStatusBadge status={order.status} />
      <Spacer />
      {actions}
    </Flex>
  );

  // NOT THIS WAREHOUSE'S TO ACCEPT (only-the-return-warehouse-accepts-a-return) — said plainly, with where it goes, and no
  // Accept: the parcel waits here until it is carried to the return warehouse. A team with none cannot have it accepted.
  const refused = order.status === OrderStatus.RETURN && returnWarehouseId !== current.teamId;
  if (refused) {
    return (
      <Stack gap="section" animationStyle="enter" data-testid="return-accept-page">
        {header(null)}
        <Alert.Root status="warning" maxW="3xl" data-testid="return-accept-refused">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title data-testid="return-accept-refused-title">
              {returnWarehouseId === 0n
                ? t("picking.returnAccept.noReturnWarehouse.title", { team: sellingTeamName })
                : t("picking.returnAccept.elsewhere.title", { warehouse: returnWarehouseName })}
            </Alert.Title>
            <Alert.Description>
              {returnWarehouseId === 0n
                ? t("picking.returnAccept.noReturnWarehouse.description", { team: sellingTeamName })
                : t("picking.returnAccept.elsewhere.description", {
                    team: sellingTeamName,
                    warehouse: returnWarehouseName,
                  })}
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
        <Button variant="outline" alignSelf="flex-start" data-testid="return-accept-open-order" onClick={openOrder}>
          <Icon as={ArrowUpRight} boxSize="4" />
          {t("picking.returnAccept.openOrder")}
        </Button>
      </Stack>
    );
  }

  // NOT IN RETURN — already accepted, or not claimed back yet (Force Return first, on the order).
  if (order.status !== OrderStatus.RETURN) {
    return (
      <Stack gap="section" animationStyle="enter" data-testid="return-accept-page">
        {header(null)}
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
        </Alert.Root>
        <Button variant="outline" alignSelf="flex-start" data-testid="return-accept-open-order" onClick={openOrder}>
          <Icon as={ArrowUpRight} boxSize="4" />
          {t("picking.returnAccept.openOrder")}
        </Button>
      </Stack>
    );
  }

  const draftOf = (itemId: bigint) => drafts[itemId.toString()] ?? UNTOUCHED;
  // ONE `update` PER LINE, MADE ONCE (#431) — it only names its line and hands the change to `setDrafts`, which never
  // changes, so the same function serves every render and a memoised card is never handed a new one.
  const updater = (itemId: bigint) => {
    const id = itemId.toString();
    let update = updaters.current.get(id);
    if (!update) {
      update = (fn) => setDrafts((prev) => ({ ...prev, [id]: fn(prev[id] ?? emptyReturnLine()) }));
      updaters.current.set(id, update);
    }

    return update;
  };

  const lines = order.items.map((item) => {
    const draft = draftOf(item.id);
    return {
      item,
      draft,
      st: workedOut(worked.current, item, draft),
      relabel: relabels.find((r) => r.orderItemId === item.id),
    };
  });

  const amount = charge === "" ? 0 : Number(charge);
  const charged = amount > 0;

  // WHAT ACCEPT WAITS FOR, in the page's order — each unfinished line by its product (a-save-button-says-what-it-waits-for):
  // one line by the button, the rest on asking. The courier's ask never holds Accept back — its note is optional
  // (the-couriers-charge-note-is-optional).
  const missing: ReadyLineItem[] = lines
    .filter((l) => !l.st.ready)
    .map((l) => ({ id: `line-${l.item.id}`, label: t(lineBlocker(l.st), { name: l.item.name }) }));
  const writable = canWrite(current);
  const ready = lines.length > 0 && missing.length === 0 && writable;
  const busy = accept.isPending;

  const fresh: ReturnTotals = {
    products: lines.length,
    ordered: 0,
    sound: 0,
    broken: 0,
    missing: 0,
    labels: 0,
    byRack: new Map(),
  };
  for (const { st, relabel } of lines) {
    fresh.ordered += st.ordered;
    if (st.over > 0) continue;
    fresh.sound += st.sound;
    fresh.broken += st.broken;
    fresh.missing += st.missing;
    if (relabel) fresh.labels += st.sound;
    for (const row of st.rows) {
      if (st.sound === 0 || row.rack === "" || row.effective === 0) continue;
      fresh.byRack.set(row.rack, (fresh.byRack.get(row.rack) ?? 0) + row.effective);
    }
  }
  // The totals as last handed while their figures stay (#431) — the memoised summary is skipped.
  let totals = keptTotals.current;
  if (!totals || !sameTotals(totals, fresh)) {
    totals = fresh;
    keptTotals.current = fresh;
  }

  async function submit() {
    if (!order || !current) return;
    setSubmitError("");

    try {
      const res = await accept.mutateAsync({
        teamId: current.teamId,
        orderId: order.id,
        lines: lines.map((l) => acceptLine(l.item.id, l.st)),
        courierCharge: amount,
        courierChargeNote: charged ? note.trim() : "",
      });

      toaster.create({ type: "success", title: t("picking.acceptReturn.accepted") });
      // A borrowed line's labels print NOW, while the units are in hand — the page stays for them; a return of own
      // products only has none, and goes back as before.
      const labels = res.labels.filter((label) => label.quantity > 0);
      if (labels.length > 0) {
        setToPrint(labels);
        return;
      }
      goBack();
    } catch (err) {
      setSubmitError(rpcError(err));
      toaster.create({ type: "error", title: t("picking.returnAccept.failed"), description: rpcError(err) });
    }
  }

  // HOW THE PARCEL STANDS, IN ITS COLOUR — Accept Delivery's box count (the-box-count-says-its-state-in-colour), read
  // for a return: the sound units on their racks. Still placing → info; every line done and every unit sound → success;
  // done with something broken or missing → warning; broken and missing above a line → error.
  const placed = [...totals.byRack.values()].reduce((sum, n) => sum + n, 0);
  const over = lines.some((l) => l.st.over > 0);
  const allDone = lines.length > 0 && missing.length === 0;
  const tone = over ? "error" : !allDone ? "info" : totals.broken + totals.missing > 0 ? "warning" : "success";

  // How far the crew has got, and what Accept still waits for — ONE line (a-save-button-says-what-it-waits-for). Beside
  // Accept on a desktop, under the sticky row on a phone. The ready line's box says which it is — `return-accept-ready`
  // or `return-accept-progress` — as the line under the count always has.
  const progress = (
    <Stack gap="1" align={mobile ? "flex-start" : "flex-end"} minW="0">
      {/* Only the pcs is highlighted, in the parcel's tone; the rest is plain (the-pcs-alone-is-highlighted). */}
      <Flex align="center" gap="1.5" fontSize="sm" data-tone={tone} data-testid="return-accept-count">
        <PcsMark tone={tone} testId="return-accept-count-pcs">
          {t("picking.returnAccept.countPcs", { placed, sound: totals.sound })}
        </PcsMark>
        <Text>{t("picking.returnAccept.countOnRacks")}</Text>
      </Flex>
      <Box minW="0" data-testid={allDone ? "return-accept-ready" : "return-accept-progress"}>
        <ReadyLine
          missing={missing}
          readyLabel={t("picking.returnAccept.ready")}
          testId="return-accept-ready-line"
          onSelect={jumpToMissing}
        />
      </Box>
    </Stack>
  );

  // EVERY LINE OF THE PARCEL — measured, so each card arranges its three parts by this column's width.
  const linesColumn = (
    <Stack ref={linesRef} gap="section" minW="0" data-testid="return-accept-lines">
      {lines.map(({ item, draft, st, relabel }) => {
        const product = products?.get(item.productId.toString());

        return (
          <ReturnLineCard
            key={item.id.toString()}
            item={item}
            draft={draft}
            st={st}
            relabel={relabel}
            warehouseId={current.teamId}
            imageUrl={product?.defaultImageUrl}
            thumbnailUrl={product?.defaultImageThumbnailUrl}
            layout={layout}
            update={updater(item.id)}
          />
        );
      })}
    </Stack>
  );

  // THE INFO — the order's record, then the courier's ask, Accept Delivery's info column. The ask lives in its own card
  // (components/ReturnCourierCard.tsx): everything above it is on the order, and this is what the crew may type. Rarely
  // asked, so empty by default; what it was for is optional (the-couriers-charge-note-is-optional). The seller as last
  // handed while its name and picture stay (#431) — the memoised info is skipped on every key.
  let shownSeller = keptSeller.current;
  if (!shownSeller || shownSeller.name !== sellingTeamName || shownSeller.imageUrl !== seller?.imageUrl) {
    shownSeller = { name: sellingTeamName, imageUrl: seller?.imageUrl };
    keptSeller.current = shownSeller;
  }
  const infoColumn = (
    <Stack gap="section" minW="0" data-testid="return-accept-info-column">
      <ReturnAcceptInfo order={order} seller={shownSeller} narrow={wide} />
      <ReturnCourierCard charge={charge} note={note} onCharge={setCharge} onNote={setNote} />
    </Stack>
  );

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared). The sticky header's height is
    // published for a jump to land clear of it.
    <Stack
      ref={pageRef}
      gap="section"
      animationStyle="enter"
      data-testid="return-accept-page"
      style={{ ["--accept-header-h" as string]: `${headerSize.height}px` }}
    >
      {/* The action header rides at the top of the scroll, as Accept Delivery's does: on a long parcel Accept and what
          it waits for stay in reach. On a phone it is ONE row — back, the title, the status, Accept as its icon
          (a-phone-header-action-is-an-icon) — and the progress comes down under it. */}
      <Box ref={headerRef} position="sticky" top="0" zIndex="1" bg="bg" borderBottomWidth="1px" borderColor="border" py="card">
        {header(
          mobile ? (
            writable && (
              <CompactActions
                menuLabel={t("picking.returnAccept.actions")}
                actions={[
                  {
                    id: "accept",
                    label: t("picking.action.acceptReturn"),
                    icon: PackageCheck,
                    primary: true,
                    disabled: !ready || busy,
                    testId: "return-accept-submit",
                    onClick: () => setConfirmOpen(true),
                  },
                ]}
              />
            )
          ) : (
            <>
              {progress}
              {writable && (
                <Button
                  colorPalette="brand"
                  disabled={!ready}
                  loading={busy}
                  data-testid="return-accept-submit"
                  onClick={() => setConfirmOpen(true)}
                >
                  <Icon as={PackageCheck} boxSize="4" />
                  {t("picking.action.acceptReturn")}
                </Button>
              )}
            </>
          ),
        )}
      </Box>

      {mobile && progress}

      {submitError && (
        <Text color="error.fg" data-testid="return-accept-submit-error">
          {submitError}
        </Text>
      )}

      {/* WHAT THIS ACCEPT DOES, ON TOP (owner: *"aku ingin symmary di atas"*, the-return-accept-keeps-its-summary-on-top) —
          full width under the header, over the lines and the info: Accept Delivery's five cards (owner: *"samakan seperti
          restock"*, the-return-summary-is-the-restocks-five-cards) — Produk, Datang, Baik by rack, Rusak thrown away,
          Kurang — and labels to print. It moves as the crew types; the confirm says it once more, and whose the loss
          is, before Terima. */}
      <ReturnSummary totals={totals} warehouseId={current.teamId} />

      {/* THE PARCEL ON THE LEFT, THE INFO ON THE RIGHT (the-accept-page-puts-the-box-left-and-the-info-right) — every line
          in the main column; the order's record and the courier's ask in a 20rem column beside it from `xl`. Narrower,
          one column: the lines first, then the info. A JS branch, so no card exists twice. */}
      {wide ? (
        <Grid templateColumns="minmax(0, 1fr) 20rem" gap="section" alignItems="start">
          {linesColumn}
          {infoColumn}
        </Grid>
      ) : (
        <>
          {linesColumn}
          {infoColumn}
        </>
      )}

      {/* Accepting moves stock and cannot be undone, so it confirms first. One dialog for both shells. It SAYS THE COUNT,
          as Accept Delivery's does (the-confirm-says-the-count): the figures first, then what happens to them. */}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        destructive={false}
        title={t("picking.returnAccept.confirm.title", { id: order.id.toString() })}
        confirmLabel={t("picking.action.acceptReturn")}
        dismissLabel={t("picking.returnAccept.confirm.keepCounting")}
        onConfirm={submit}
      >
        <ReturnConfirmSummary
          totals={totals}
          charge={amount}
          warehouseId={current.teamId}
          sellingTeamName={sellingTeamName}
        />
        <Text fontSize="sm" color="fg.muted">
          {t("picking.returnAccept.confirm.message")}
        </Text>
      </ConfirmDialog>
    </Stack>
  );
}
