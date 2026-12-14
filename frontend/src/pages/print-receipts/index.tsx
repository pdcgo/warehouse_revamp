import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { flushSync } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Box, Card, Flex, Grid, Heading, Icon, IconButton, Portal, Separator, Spacer, Stack, Text } from "@chakra-ui/react";
import { ArrowLeft, PackageSearch } from "lucide-react";

import { orderClient, rpcError } from "../../api/clients";
import { key, listQuery } from "../../api/queryClient";
import type { OrderPrint } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderLabelReason, OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { PaperPrintStyles } from "../../features/labels/PrintStyles";
import { useInvalidateOrders, useOrderStatusChange } from "../../features/orders/queries";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useIsMobile } from "../../layouts/shell";
import { cameFrom } from "../../lib/cameFrom";
import { useElementWidth } from "../../lib/useElementWidth";
import { useFitToWindow } from "../../lib/useFitToWindow";
import { useScrollSpy } from "../../lib/useScrollSpy";
import type { NavItem } from "./components/AwbNav";
import { AwbNav } from "./components/AwbNav";
import type { ConfirmableOrder } from "./components/ConfirmOrdersDialog";
import { ConfirmOrdersDialog } from "./components/ConfirmOrdersDialog";
import type { PrintGroup } from "./components/OrderMarks";
import { printGroupOf } from "./components/OrderMarks";
import { PrintSummary } from "./components/PrintSummary";
import { ResiCard, resiDomId } from "./components/ResiCard";
import type { ResiLine } from "./components/ResiPaper";
import { ResiPaper } from "./components/ResiPaper";
import { ResiSettingsCard } from "./components/ResiSettingsCard";
import type { Zoom } from "./components/ZoomControl";
import { ZoomControl } from "./components/ZoomControl";
import { LabelError, holdLabelWorker, labelPagesQuery } from "./labelFile";
import { printIdsOf } from "./path";
import { PRINT_RECEIPTS_PENDING } from "./pending";
import type { PrintedMap } from "./printedStore";
import { loadPrinted, savePrinted } from "./printedStore";
import type { ResiSettings } from "./settings";
import { DEFAULT_RESI_SETTINGS, PX_PER_MM, loadResiSettings, normaliseResi, saveResiSettings } from "./settings";
import type { Chosen, LabelState } from "./types";
import type { Validity } from "./validity";
import { printableOf, validityOf } from "./validity";

// PRINT RECEIPTS — CETAK RESI — the warehouse's daily confirm step on ONE page (acceptance inventory/order.md:133–142),
// routed at `/warehouse-orders/print`. The list's bulk bar opens it with the ticked orders, a row's ⋯ Print Label with
// that one order (a-rows-print-label-opens-the-print-page).
//
// A PREVIEW OF EVERY LABEL, NOT A LIST OF ORDERS (the-print-page-previews-each-label) — each order's label drawn as it
// will print: the seller's file on a paper of the set size (100 × 150 mm by default), with the SKU list and the unboxing
// warning the page adds. The summary across the top; under it THREE COLUMNS where there is room
// (the-print-page-is-nav-preview-settings):
//
//   ┌ Total ┐ ┌ Akan dicetak ┐ ┌ Belum dicetak ┐ ┌ Sudah dicetak ┐ ┌ Tidak valid ┐
//   ┌ AWB ───────────────┐ ┌ Pratinjau ─── − 100% + ⤢ ┐ ┌ Pengaturan Cetak ┐
//   │ ☑ Pilih semua      │ │ ☑   (1) AJ0954… #110     │ │ Kertas, SKU,      │
//   │ ☑ (1) AJ09… [Belum]│ │        ┌───────┐         │ │ peringatan, …     │
//   │       #110 · Label │ │        │ label │         │ │ [🖨 Cetak 3 Resi] │
//   └────────────────────┘ └──────────────────────────┘ └──────────────────┘
//
// Narrower, the AWB list joins the settings' column; on a phone, one column. The room decides, not the screen.
//
// A TICK CHOOSES WHAT PRINTS (a-tick-chooses-what-prints) — every valid label ticked as the page opens, except one this
// device printed in the last day (a-printed-label-is-remembered-for-a-day) unless its label changed since; an INVALID
// label — none attached, not a PDF or a picture, a resi outside the pattern — cannot be ticked
// (a-label-is-invalid-by-three-simple-checks). *Pilih semua* ticks every valid one.
//
// PRINT IS THE BROWSER'S PRINT OF THE TICKED LABELS (the-labels-print-through-the-browser) — OrderLabels records the print
// of them first. With Konfirmasi setelah dicetak on and a To confirm order among them, KONFIRMASI PESANAN asks BEFORE
// anything prints — Batal, Hanya Cetak, Ubah Status — and Ubah Status moves them to Packing (Dikemas) with the print, the one step
// it moves (the-confirm-is-asked-before-printing). What happened is said in toasts, not an alert over the page
// (the-print-is-answered-in-toasts). A monitoring team prints and moves nothing.
//
// ON THE SCREEN RULES, as Cetak Label: back is its icon in the title's row and returns where the page was opened
// (a-form-returns-where-it-was-opened); a first load is a skeleton; Ctrl+P is the page's Print (ctrl-p-prints-the-labels).

/** What a toast says of an order the server would not print — the same sentences the list's toast says. */
const REFUSAL: Record<OrderLabelReason, string> = {
  [OrderLabelReason.UNSPECIFIED]: "orders.label.refused",
  [OrderLabelReason.NOT_SHIPPED_HERE]: "orders.label.notShippedHere",
  [OrderLabelReason.NO_LABEL]: "orders.label.noLabel",
  [OrderLabelReason.UNREADABLE]: "orders.label.unreadable",
};

const NO_LINES: ResiLine[] = [];
const NO_LINES_BY_ORDER = new Map<string, ResiLine[]>();

// THE COLUMNS' WIDTHS, and what the preview needs beside them — a 100 mm paper at nine-tenths, its card and its ground.
const NAV_REM = 20;
const SIDE_REM = 20;
const GAP_REM = 1;
const PREVIEW_FLOOR_PX = 380;

/** Three columns, two, or one — by the room the page has, never the screen's width (the app's sidebar comes out first). */
function layoutOf(room: number, mobile: boolean): "three" | "two" | "one" {
  if (mobile || room === 0) return "one";
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  if (room >= PREVIEW_FLOOR_PX + (NAV_REM + SIDE_REM + 2 * GAP_REM) * rem) return "three";
  if (room >= PREVIEW_FLOOR_PX + (SIDE_REM + GAP_REM) * rem) return "two";
  return "one";
}

/**
 * Every chosen order, in the page's order — read in ONE call (OrderPrintByIds). It sits under the orders' key, so a
 * status change re-reads it.
 */
function useChosenOrders(teamId: bigint | undefined, ids: bigint[]): Chosen[] {
  const read = useQuery({
    ...listQuery,
    queryKey: key.orders(teamId, { print: ids.join(",") }),
    enabled: teamId !== undefined && ids.length > 0,
    queryFn: async () => {
      const res = await orderClient.orderPrintByIds({ teamId: teamId!, orderIds: ids });
      return new Map(res.orders.map((order) => [order.orderId.toString(), order]));
    },
  });

  return useMemo(
    () =>
      ids.map((id) => ({
        id,
        order: read.data?.get(id.toString()) ?? null,
        loading: read.isPending && teamId !== undefined,
        error: read.error,
      })),
    [ids, read.data, read.isPending, read.error, teamId],
  );
}

/**
 * THE ORDERS' LINES, for the SKU list (the-sku-list-prints-under-the-label) — OrderPickLines, the pick page's read of
 * many orders at once: each line's SKU, name and count. Read only while the list is on.
 */
function useOrderLines(teamId: bigint | undefined, ids: bigint[], enabled: boolean) {
  const read = useQuery({
    ...listQuery,
    queryKey: key.orders(teamId, { printLines: ids.join(",") }),
    enabled: enabled && teamId !== undefined && ids.length > 0,
    queryFn: async () => {
      const { orders } = await orderClient.orderPickLines({ teamId: teamId!, orderIds: ids });
      return new Map(
        orders.map((order) => [
          order.orderId.toString(),
          order.lines.map((line) => ({ productCode: line.productCode, name: line.name, quantity: line.quantity })),
        ]),
      );
    },
  });

  return { byOrder: read.data ?? NO_LINES_BY_ORDER, waiting: enabled && read.isPending && teamId !== undefined };
}

export function PrintReceiptsPage() {
  const { current } = useTeam();
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const mobile = useIsMobile();

  const [ids] = useState<bigint[]>(() => printIdsOf(location.search));
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED — the list with its tab and filters.
  const [openedFrom] = useState(() => cameFrom(location));
  const backTo = openedFrom ?? "/warehouse-orders";

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const teamId = isWarehouse ? current?.teamId : undefined;
  // A monitoring team prints (a read) and moves nothing (the-admin-team-monitors-read-only).
  const mayWrite = canWrite(current);

  const chosen = useChosenOrders(teamId, ids);

  // THE SETTINGS — remembered on this device (settings.ts); Confirm after printing is not, it is ON whenever the page
  // opens: a switch left off on Monday must not leave Tuesday's orders unconfirmed without anyone seeing it.
  const [settings, setSettings] = useState<ResiSettings>(loadResiSettings);
  useEffect(() => saveResiSettings(settings), [settings]);
  const change = (patch: Partial<ResiSettings>) => setSettings((prev) => normaliseResi({ ...prev, ...patch }));
  const [statusChange, setStatusChange] = useState(true);
  const moving = statusChange && mayWrite;

  const lines = useOrderLines(teamId, ids, settings.sku);

  // WHAT THIS DEVICE PRINTED IN THE LAST DAY (printedStore.ts) — `entry` as the page opened, which decides the ticks it
  // opens with; `printed`, kept current, which says *Sudah dicetak*. A change of warehouse reads them again.
  const [entry, setEntry] = useState(() => ({ teamId, printed: loadPrinted(teamId) }));
  if (entry.teamId !== teamId) setEntry({ teamId, printed: loadPrinted(teamId) });
  const [printed, setPrinted] = useState<PrintedMap>(() => entry.printed);
  const [printedFor, setPrintedFor] = useState(teamId);
  if (printedFor !== teamId) {
    setPrintedFor(teamId);
    setPrinted(loadPrinted(teamId));
  }

  // EACH LABEL, DRAWN (labelFile.ts) — every order with a file, a resi outside the pattern too: it can be ticked and printed.
  // Their PDFs share ONE pdf.js worker, held while the page is open (`holdLabelWorker`) — not a worker per label.
  useEffect(() => holdLabelWorker(), []);
  const labelReads = useQueries({
    queries: chosen.map((c) => labelPagesQuery(teamId, c.id, Boolean(c.order?.hasLabel))),
  });
  const labelOf = (index: number): LabelState => {
    const order = chosen[index]?.order;
    const read = labelReads[index];
    if (!order?.hasLabel) return { kind: "noLabel" };
    if (read?.data) return { kind: "ready", pages: read.data };
    if (read?.error) return { kind: "trouble", trouble: read.error instanceof LabelError ? read.error.trouble : "unreadable" };
    return { kind: "loading" };
  };
  const labels = chosen.map((_, i) => labelOf(i));
  const validities: Validity[] = chosen.map((c, i) => validityOf(c, labels[i]!));
  const toDraw = chosen.filter((c) => c.order?.hasLabel).length;
  const drawn = labels.filter((l) => l.kind === "ready" || l.kind === "trouble").length;
  const drawing = labels.some((l, i) => l.kind === "loading" && Boolean(chosen[i]?.order?.hasLabel)) || lines.waiting;

  // EACH ORDER'S GROUP (the-awb-list-ticks-by-group) — not printed, printed on this device in the last day, or invalid;
  // what it opened with decides its tick, what it is now decides its mark.
  const groupAt = (i: number, map: PrintedMap): PrintGroup => {
    const c = chosen[i]!;
    return printGroupOf(validities[i]!, map.get(c.id.toString()), Boolean(c.order?.reprintLabel));
  };
  const groups: PrintGroup[] = chosen.map((_, i) => groupAt(i, printed));

  // THE TICKS — an order's own tick once somebody set it; until then, ticked when it is one not printed yet as the page
  // opened — so printed and invalid ones open unticked (a-tick-chooses-what-prints).
  const [ticks, setTicks] = useState<Map<string, boolean>>(() => new Map());
  const isChecked = (c: Chosen, i: number) => ticks.get(c.id.toString()) ?? groupAt(i, entry.printed) === "notPrinted";
  const setChecked = (id: bigint, on: boolean) => setTicks((prev) => new Map(prev).set(id.toString(), on));
  const checkWhere = (match: (c: Chosen, i: number) => boolean, on: boolean) =>
    setTicks((prev) => {
      const next = new Map(chosen.map((c, i) => [c.id.toString(), prev.get(c.id.toString()) ?? isChecked(c, i)]));
      chosen.forEach((c, i) => {
        if (match(c, i)) next.set(c.id.toString(), on);
      });
      return next;
    });
  const checkGroup = (group: PrintGroup, on: boolean) => checkWhere((_, i) => groups[i] === group, on);
  // Cetak ulang — every order whose label changed after its print (owner: *"di atas checkbox tidak valid ada checkbox
  // cetak ulang"*); not a group of its own: they are among *Belum dicetak*.
  const checkReprint = (on: boolean) => checkWhere((c) => Boolean(c.order?.reprintLabel), on);
  const checkAll = (on: boolean) => setTicks(() => new Map(chosen.map((c) => [c.id.toString(), on])));

  const statusMutation = useOrderStatusChange();
  const invalidateOrders = useInvalidateOrders();
  const [busy, setBusy] = useState(false);
  // KONFIRMASI PESANAN'S QUESTION — the To confirm orders a print would confirm, while the dialog asks; `null` otherwise.
  const [asking, setAsking] = useState<ConfirmableOrder[] | null>(null);
  // The step each order was moved to by a print on this page — until the read says so itself.
  const [movedTo, setMovedTo] = useState<Record<string, OrderStatus>>({});
  // What the browser prints — the orders of the last press of Print, rendered into the print root before its dialog.
  const [sent, setSent] = useState<string[]>([]);

  const stepOf = (order: OrderPrint): OrderStatus => {
    const moved = movedTo[order.orderId.toString()];
    return moved !== undefined && order.status === OrderStatus.PENDING ? moved : order.status;
  };

  // THE ROOM — three columns, two, or one (layoutOf).
  const [roomRef, room] = useElementWidth<HTMLDivElement>();
  const layout = layoutOf(room, mobile);
  const navColumn = useFitToWindow<HTMLDivElement>(layout === "three");
  const sideColumn = useFitToWindow<HTMLDivElement>(layout !== "one");

  // THE PREVIEW'S ZOOM — fitted to the preview at first (never past the paper's true size); − and + step from there.
  const [zoom, setZoom] = useState<Zoom>("fit");
  const [previewRef, previewWidth] = useElementWidth<HTMLDivElement>();
  const paperPx = settings.paperWidth * PX_PER_MM;
  const fit = previewWidth > 0 ? Math.min(1, Math.max(0.25, (previewWidth - 64) / paperPx)) : 1;
  const scale = zoom === "fit" ? fit : zoom;

  // THE LABEL IN VIEW — the one under the screen's reading line, 40% down: its row's ring and its own follow it (owner:
  // *"yang fokus dilihat pada monitor"*); a row's click jumps there and blinks (useScrollSpy).
  const keys = useMemo(() => ids.map((id) => id.toString()), [ids]);
  const readingLine = useRef<HTMLDivElement | null>(null);
  const spy = useScrollSpy(keys.length > 0 && chosen.some((c) => c.order), readingLine, keys, resiDomId);

  const ticked = chosen.filter((c, i) => isChecked(c, i));
  // What Print sends: ticked, with something to print — a drawn file, or one still being drawn.
  const toSend = chosen.filter((c, i) => isChecked(c, i) && (printableOf(labels[i]!) || labels[i]!.kind === "loading") && Boolean(c.order?.hasLabel));
  const count = (group: PrintGroup) => groups.filter((g) => g === group).length;

  // PRINT, ASKED FIRST (the-confirm-is-asked-before-printing) — with the switch on and a To confirm order among what
  // prints, Konfirmasi Pesanan asks before anything prints (owner: *"Pindahkan ke Dikonfirmasi muncul sebelum melakukan
  // print, jangan bebarengan, print baru dijalankan saat dikonfirmasi"*); with none, it prints straight away.
  function requestPrint() {
    if (teamId === undefined || toSend.length === 0 || drawing || busy || asking) return;

    const confirmable: ConfirmableOrder[] = moving
      ? toSend.flatMap((c) =>
          c.order && stepOf(c.order) === OrderStatus.PENDING
            ? [{ id: c.id, resi: c.order.receiptCode, orderRef: c.order.orderExternalRefId, channelId: c.order.shipmentChannelId }]
            : [],
        )
      : [];
    if (confirmable.length > 0) setAsking(confirmable);
    else void print([]);
  }

  // PRINT — the TICKED labels the page DREW go to OrderLabels, which records the print and says which of them may go;
  // those go to the browser's dialog and are remembered on the device for a day. A ticked one with nothing to print — no
  // file, or one that cannot be drawn — is named in the toast. `confirm`: the orders Ubah Status agreed to move — those of
  // them that printed move once the print is sent.
  async function print(confirm: bigint[]) {
    if (teamId === undefined || toSend.length === 0 || drawing || busy) return;

    setBusy(true);
    try {
      const drawnIds = ticked.filter((c) => printableOf(labels[chosen.indexOf(c)]!)).map((c) => c.id);

      // `recordPrint`: THIS is a print — the server stamps every order it includes, which clears its Cetak ulang label
      // (a-changed-label-asks-the-warehouse-to-reprint). Never an order the page could not draw.
      const refused: { id: string; reason: OrderLabelReason }[] = [];
      const included = new Set<string>();
      if (drawnIds.length > 0) {
        const res = await orderClient.orderLabels({ teamId, orderIds: drawnIds, recordPrint: true });
        for (const result of res.results) {
          if (result.included) included.add(result.orderId.toString());
          else refused.push({ id: result.orderId.toString(), reason: result.reason });
        }
        // The printed labels clear their badge everywhere — this page, the list, the pick page (all under the orders' key).
        if (included.size > 0) void invalidateOrders();
      }
      const printing = ticked.filter((c) => included.has(c.id.toString())).map((c) => c.id.toString());

      // The ticks stay as they are now — a print never re-ticks the page under the person's eyes.
      setTicks(new Map(chosen.map((c, i) => [c.id.toString(), isChecked(c, i)])));

      if (printing.length > 0) {
        flushSync(() => setSent(printing));
        // Every picture in the print root decoded before the dialog lays the papers out — never a blank paper.
        const pictures = [...document.querySelectorAll<HTMLImageElement>(".resi-print-root img")];
        await Promise.all(pictures.map((img) => img.decode().catch(() => undefined)));
        window.print();
        setPrinted(savePrinted(teamId, printing));
      }

      // WHAT HAPPENED, IN A TOAST — how many went to the printer, and every order that did not, with why: one with nothing
      // to print — ticked or not, so an order without a label is always named — and one the server refused.
      const notPrinted = [
        ...chosen.flatMap((c, i) => {
          const v = validities[i]!;
          return v.kind === "invalid" && !printableOf(labels[i]!)
            ? [`#${c.id} ${t(`printReceipts.invalid.${v.reason}`).toLowerCase()}`]
            : [];
        }),
        ...refused.map((r) => t(REFUSAL[r.reason], { id: r.id })),
      ];
      if (printing.length > 0) {
        toaster.create({
          type: notPrinted.length > 0 ? "warning" : "success",
          title: t("printReceipts.toast.printed", { count: printing.length }),
          description: notPrinted.length > 0 ? t("printReceipts.toast.notPrinted", { list: notPrinted.join(" · ") }) : undefined,
        });
      } else {
        toaster.create({
          type: "error",
          title: t("orders.label.noneToPrint"),
          description: notPrinted.join(" · ") || undefined,
        });
      }

      // UBAH STATUS — the agreed orders the server let print move, in one call; one it refused stays where it is.
      const toMove = confirm.filter((id) => included.has(id.toString()));
      if (toMove.length > 0) await move(teamId, toMove);
    } catch (err) {
      toaster.create({ type: "error", title: rpcError(err) });
    } finally {
      setBusy(false);
    }
  }

  // THE MOVE, AGREED BEFORE THE PRINT (the-confirm-is-asked-before-printing) — ONE OrderStatusChange for the To confirm
  // orders that printed; a toast says how many moved, and why any did not.
  async function move(team: bigint, ids: bigint[]) {
    try {
      const results = await statusMutation.mutateAsync({ teamId: team, orderIds: ids, to: OrderStatus.PROCESSED, note: "" });
      const moved: Record<string, OrderStatus> = {};
      for (const result of results) if (result.moved) moved[result.orderId.toString()] = OrderStatus.PROCESSED;
      setMovedTo((prev) => ({ ...prev, ...moved }));
      const refused = results.filter((result) => !result.moved);

      if (Object.keys(moved).length > 0) {
        toaster.create({ type: "success", title: t("printReceipts.toast.moved", { count: Object.keys(moved).length }) });
      }
      if (refused.length > 0) {
        toaster.create({
          type: "error",
          title: t("printReceipts.toast.notMoved", { count: refused.length }),
          description: refused.map((result) => `#${result.orderId} ${result.refusedReason}`).join(" · "),
        });
      }
    } catch (err) {
      toaster.create({ type: "error", title: t("printReceipts.toast.notMoved", { count: ids.length }), description: rpcError(err) });
    }
  }

  // CTRL+P IS THIS PAGE'S PRINT (ctrl-p-prints-the-labels) — and ⌘P on a Mac: never the page as it looks. Read through a
  // ref, so the one listener always prints with the latest state.
  const printRef = useRef(requestPrint);
  printRef.current = requestPrint;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        printRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const back = (
    <IconButton
      size="sm"
      variant="ghost"
      flexShrink={0}
      aria-label={t("printReceipts.back")}
      title={t("printReceipts.back")}
      onClick={() => navigate(backTo)}
      data-testid="print-receipts-back"
    >
      <Icon as={ArrowLeft} boxSize="4" />
    </IconButton>
  );

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("printReceipts.title")}</Heading>
        <Text color="fg.muted">{t("picking.selectTeam")}</Text>
      </Stack>
    );
  }

  if (!isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("printReceipts.title")}</Heading>
        <Text color="fg.muted" data-testid="print-receipts-not-warehouse">
          {t("printReceipts.warehouseOnly")}
        </Text>
      </Stack>
    );
  }

  // NOTHING CHOSEN — an address with no order in it says so, with the way back to tick some.
  if (ids.length === 0) {
    return (
      <Stack gap="section" data-testid="print-receipts-page">
        <Flex align="center" gap="2">
          {back}
          <Heading size="md">{t("printReceipts.title")}</Heading>
        </Flex>
        <EmptyHint
          icon={PackageSearch}
          title={t("printReceipts.none")}
          description={t("printReceipts.noneHint")}
          testId="print-receipts-empty"
        />
      </Stack>
    );
  }

  // The first load shows the page's shape (motion-is-small-quick-and-shared).
  if (chosen.every((c) => c.loading)) {
    return <ListSkeleton heading rows={4} testId="print-receipts-loading" />;
  }

  const linesOf = (id: bigint) => lines.byOrder.get(id.toString()) ?? NO_LINES;

  const navItems: NavItem[] = chosen.map((c, i) => ({
    chosen: c,
    step: c.order ? stepOf(c.order) : undefined,
    label: labels[i]!,
    validity: validities[i]!,
    group: groups[i]!,
    printedAt: printed.get(c.id.toString()),
    checked: isChecked(c, i),
  }));

  const settingsCard = (
    <ResiSettingsCard
      settings={settings}
      onChange={change}
      onReset={() => setSettings(DEFAULT_RESI_SETTINGS)}
      statusChange={moving}
      onStatusChange={setStatusChange}
      mayWrite={mayWrite}
      print={{ count: toSend.length, disabled: drawing || toSend.length === 0, busy, onPrint: requestPrint }}
    />
  );
  const nav = (fill: boolean) => (
    <AwbNav
      items={navItems}
      active={spy.active}
      onJump={(id) => spy.scrollTo(id.toString())}
      onCheck={setChecked}
      onCheckGroup={checkGroup}
      onCheckReprint={checkReprint}
      onCheckAll={checkAll}
      toPrint={toSend.length}
      fill={fill}
    />
  );

  const preview = (
    <Card.Root minW="0" data-testid="print-receipts-preview">
      <Card.Body gap="card">
        <Flex align="center" gap="2" wrap="wrap">
          <Text fontWeight="bold">{t("printReceipts.preview.title")}</Text>
          <NotImplemented list={PRINT_RECEIPTS_PENDING} id="labelRead" />
          <Spacer />
          <ZoomControl zoom={zoom} fit={fit} onZoom={setZoom} />
        </Flex>

        {/* WHAT IT IS, UNDER ITS TITLE (owner: *"sub judul pratinjau 'gambaran AWB yang akan dicetak nantinya'"*), and the
            paper it is drawn on. */}
        <Text fontSize="xs" color="fg.muted" mt="-2" data-testid="print-receipts-paper-line">
          {t("printReceipts.preview.subtitle")} · {t("printReceipts.preview.paper", { width: settings.paperWidth, height: settings.paperHeight })}
          {drawing && ` · ${t("printReceipts.preview.preparing", { done: drawn, total: toDraw })}`}
        </Text>

        {/* EVERY ORDER'S LABEL on a grey ground, centred, a visible rule between two; a paper wider than the card scrolls
            in it (nothing-runs-past-a-phones-edge). */}
        <Box ref={previewRef} bg="bg.muted" borderRadius="md" p="card" overflowX="auto" minW="0">
          <Stack gap="card" separator={<Separator borderColor="border.emphasized" />} data-testid="print-receipts-orders">
            {chosen.map((c, i) => (
              <ResiCard
                key={c.id.toString()}
                chosen={c}
                n={i + 1}
                step={c.order ? stepOf(c.order) : undefined}
                label={labels[i]!}
                validity={validities[i]!}
                group={groups[i]!}
                settings={settings}
                lines={linesOf(c.id)}
                scale={scale}
                checked={isChecked(c, i)}
                onCheck={(on) => setChecked(c.id, on)}
                printedAt={printed.get(c.id.toString())}
                active={spy.active === c.id.toString()}
              />
            ))}
          </Stack>
        </Box>
      </Card.Body>
    </Card.Root>
  );

  // A sticky column, ending a gutter above the window's foot; what is past it scrolls inside (useFitToWindow).
  const sticky = (ref: (el: HTMLDivElement | null) => void, children: ReactNode, testId: string) => (
    <Box
      ref={ref}
      position="sticky"
      top="page"
      display="flex"
      flexDirection="column"
      gap="section"
      minW="0"
      overflowY="auto"
      data-testid={testId}
    >
      {children}
    </Box>
  );

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack gap="section" animationStyle="enter" data-testid="print-receipts-page">
      <PaperPrintStyles width={settings.paperWidth} height={settings.paperHeight} root="resi-print-root" paper="resi-paper" />
      {/* The reading line the label in view is chosen by — 40% down the screen. */}
      <Box ref={readingLine} position="fixed" top="40vh" h="0" w="0" pointerEvents="none" aria-hidden />

      {/* THE TITLE'S ROW — back and the title alone (owner: *"jangan lupa hilangkan n order di header"*): the summary counts
          the orders. Print is at the foot of the settings. */}
      <Flex align="center" gap="2" data-testid="print-receipts-header">
        {back}
        <Heading size="md" truncate data-testid="print-receipts-heading">
          {t("printReceipts.title")}
        </Heading>
      </Flex>

      <NotImplementedSummary list={PRINT_RECEIPTS_PENDING} />

      {/* THE SUMMARY, ACROSS THE TOP. */}
      <PrintSummary
        total={ids.length}
        notPrinted={count("notPrinted")}
        printed={count("printed")}
        reprint={chosen.filter((c) => c.order?.reprintLabel).length}
        invalid={count("invalid")}
      />

      <Box ref={roomRef} minW="0" data-layout={layout} data-testid="print-receipts-columns">
        {layout === "three" ? (
          <Grid templateColumns={`${NAV_REM}rem minmax(0, 1fr) ${SIDE_REM}rem`} gap="section" alignItems="start">
            {sticky(navColumn, nav(true), "print-receipts-nav-column")}
            {preview}
            {sticky(sideColumn, settingsCard, "print-receipts-side-column")}
          </Grid>
        ) : layout === "two" ? (
          <Grid templateColumns={`minmax(0, 1fr) ${SIDE_REM}rem`} gap="section" alignItems="start">
            {preview}
            {sticky(sideColumn, <>{settingsCard}{nav(false)}</>, "print-receipts-side-column")}
          </Grid>
        ) : (
          <Stack gap="section">
            {settingsCard}
            {nav(false)}
            {preview}
          </Stack>
        )}
      </Box>

      {/* KONFIRMASI PESANAN, BEFORE ANYTHING PRINTS (the-confirm-is-asked-before-printing) — the dialog closes first, so the
          browser's print opens over the page, not over it. */}
      <ConfirmOrdersDialog
        orders={asking}
        onCancel={() => setAsking(null)}
        onPrintOnly={async () => {
          setAsking(null);
          await print([]);
        }}
        onConfirm={async () => {
          const agreed = (asking ?? []).map((order) => order.id);
          setAsking(null);
          await print(agreed);
        }}
      />

      {/* WHAT PRINTS — the last Print's labels, every page a paper at its true size. Hidden on screen; outside the app's
          root, so the print can drop everything else whole. */}
      <Portal>
        <Box className="resi-print-root" data-testid="print-receipts-print-root">
          {chosen.map((c, i) => {
            const label = labels[i]!;
            if (!sent.includes(c.id.toString()) || label.kind !== "ready") return null;

            return label.pages.map((page, n) => (
              <ResiPaper
                key={`${c.id.toString()}-${n}`}
                page={page}
                settings={settings}
                lines={linesOf(c.id)}
                first={n === 0}
                testId={`print-receipts-print-paper-${c.id.toString()}-${n + 1}`}
              />
            ));
          })}
        </Box>
      </Portal>
    </Stack>
  );
}
