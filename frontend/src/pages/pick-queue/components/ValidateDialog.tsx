import { useEffect, useMemo, useRef, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Alert, Box, Button, CloseButton, Dialog, Heading, Portal, Stack, Text } from "@chakra-ui/react";
import { ClipboardList } from "lucide-react";

import { rpcError } from "../../../api/clients";
import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../../components/feedback/ListSkeleton";
import { toaster } from "../../../components/feedback/Toaster";
import { OrderIdentityCard } from "../../../features/orders/OrderIdentityCard";
import { PickProductCard, pickCardTestIds } from "../../../features/picking/PickProductCard";
import { PickProgress } from "../../../features/picking/PickProgress";
import { ScanHint } from "../../../features/picking/ScanHint";
import { WarehouseStatusBadge, useWarehouseStatusLabel } from "../../../features/picking/WarehouseStatusBadge";
import { bulkPickAnswerOf, groupByOrder, productsOf } from "../../../features/picking/bulkPick";
import { carriesLabel } from "../../../features/picking/labelMatch";
import { useBulkPick } from "../../../features/picking/queries";
import { usePickCovers } from "../../../features/picking/usePickCovers";
import { type PickPair, usePickCounts } from "../../../features/picking/usePickCounts";
import { useScannerEvents } from "../../../features/picking/useScannerEvents";
import { useProductsByIds } from "../../../features/products/queries";
import { useRacks } from "../../../features/racks/queries";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { useIsMobile } from "../../../layouts/shell";
import { beep } from "../../../lib/beep";
import { VALIDATE_STATUSES, canValidate } from "../steps";
import { useStepMove } from "../useStepMove";
import { refOf } from "./PickStation";

// VALIDASI — one order of Pengambilan or Pengemasan, its products scanned one by one. Once every one is counted the order is
// Selesai dikemas by itself: there is no button to press. Opened from the row's status popup, its ⋯, or by a resi scanned on
// the page (usePageScan).
//
//   Validasi #103                                                    ✕
//   ┌ ⓘ Setelah semua produk tervalidasi, status … dari [Pengambilan] ke [Selesai dikemas] ┐
//   ┌ SPX0893556827 · SPX Standard                        [Pengambilan] ┐
//   Proses validasi                                2 / 3 item [Sebagian]
//   (▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░)
//   Produk
//   ┌ ((▣)) Scan QR code pada setiap produk sampai jumlahnya sesuai. ┐
//   ┌ [img] Kaos Polos Hitam — M      [Diminta 2][Dipindai 1] [Sebagian] ┐
//
// It is the pick (OrderPick) of one order without what several need — no summary, no session, no order list, one view — and
// counted by the scanner alone: no − + and no Penuhi. What was counted lives here only, so nothing but its ✕ closes it.
export function ValidateDialog({
  order,
  open,
  warehouseId,
  onClose,
}: {
  /** The order, kept while the dialog leaves. */
  order: Order | undefined;
  open: boolean;
  warehouseId: bigint;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  // The dialog itself takes the focus, not its ✕: a scanner's Enter, or a stray one, must not close it.
  const content = useRef<HTMLDivElement>(null);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(e) => {
        if (!e.open) onClose();
      }}
      size={isMobile ? "full" : "xl"}
      placement="center"
      scrollBehavior="inside"
      closeOnInteractOutside={false}
      closeOnEscape={false}
      initialFocusEl={() => content.current}
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner {...(isMobile ? undefined : { py: "0" })}>
          <Dialog.Content ref={content} data-testid="order-validate-dialog" {...(isMobile ? undefined : { maxH: "96dvh" })}>
            <Dialog.Header>
              <Dialog.Title>{t("warehousePick.validate.title", { ref: `#${order?.id ?? ""}` })}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              {order && <Validate key={order.id.toString()} order={order} warehouseId={warehouseId} onClose={onClose} />}
            </Dialog.Body>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" data-testid="order-validate-close" />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

function Validate({ order, warehouseId, onClose }: { order: Order; warehouseId: bigint; onClose: () => void }) {
  const { t } = useTranslation();
  const statusLabel = useWarehouseStatusLabel();
  const { move } = useStepMove(warehouseId);

  // The pick's own read, of this one order: its lines, their racks and the codes they are scanned by. Only an answer given
  // since this was opened — an old one would count goods the order may no longer hold.
  const { query, ahead } = useBulkPick({ warehouseId, ids: [order.id] });
  const read = query.isFetchedAfterMount ? query.data : undefined;
  const now = read?.orders[0]?.status ?? order.status;

  const products = useMemo(
    () => (read ? productsOf(groupByOrder(bulkPickAnswerOf(read.orders, read.locations))) : []),
    [read],
  );
  const pairs = useMemo<PickPair[]>(
    () => products.map(({ productId, productCode, name, total }) => ({ orderId: order.id, productId, productCode, name, need: total })),
    [products, order.id],
  );
  const counts = usePickCounts(pairs, read?.codes);

  const covers = useProductsByIds({
    teamId: warehouseId,
    productIds: (ahead ?? []).flatMap((one) => one.lines.map((line) => line.productId)),
  }).data;
  const { coverOf, preview } = usePickCovers(covers);
  const racks = useRacks({ warehouseId });
  const rackNames = useMemo(() => new Map((racks.data ?? []).map((rack) => [rack.id.toString(), rack.name])), [racks.data]);

  // ── THE MOVE, by itself — sent once as the last product is counted; refused, it waits on *Coba Lagi*. ──
  // The status it was opened at — the first read's, a later one never overwrites it — which the move tells the server it saw
  // (seenStatus.ts); after a refusal, the one it was told.
  const seen = useRef<OrderStatus>(undefined);
  if (read) seen.current ??= now;
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState("");
  // Moved: what it now reads is the status it was just given, not a reason it cannot be validated.
  const [moved, setMoved] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function finish() {
    setRefused("");
    setSaving(true);
    const [result] = await move([{ ...order, status: seen.current ?? order.status }], "packed", { quiet: true });
    const reason = result?.refusedReason || t("warehouseOrders.pickStation.moveFailed");

    if (result?.moved) {
      setMoved(true);
      toaster.create({
        type: "success",
        title: t("warehousePick.validate.done", { ref: refOf(order), status: statusLabel(OrderStatus.PACKED) }),
      });
      // Closed by hand meanwhile: the dialog may be another order's by now.
      if (alive.current) onClose();
      return;
    }

    beep("checkError");
    if (result && result.status !== OrderStatus.UNSPECIFIED) seen.current = result.status;
    if (!alive.current) toaster.create({ type: "error", title: t("warehousePick.validate.refused", { ref: refOf(order) }), description: reason });
    setSaving(false);
    setRefused(reason);
  }

  const latestFinish = useRef(finish);
  latestFinish.current = finish;
  useEffect(() => {
    if (counts.complete) void latestFinish.current();
  }, [counts.complete]);

  const open = canValidate(now) || moved || saving;
  useScannerEvents((code) => {
    // The gun read the resi twice: this order is open already.
    if (carriesLabel(order, code)) beep("fulfilled");
    else counts.scan(code);
  }, products.length > 0 && open && !counts.complete);

  // The reason is above the products; the last one scanned may be far below it.
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (refused) alert.current?.scrollIntoView({ block: "center" });
  }, [refused]);

  if (query.isError) {
    return (
      <Text color="error.fg" data-testid="order-validate-error">
        {rpcError(query.error)}
      </Text>
    );
  }
  if (!read) return <ListSkeleton heading={false} rows={3} testId="order-validate-loading" />;
  if (products.length === 0) {
    return (
      <EmptyHint
        icon={ClipboardList}
        title={t("warehousePick.notFound.title")}
        description={t("warehousePick.notFound.hint")}
        testId="order-validate-none"
      />
    );
  }
  // Somebody else moved it on, or it was cancelled, since the list was read.
  if (!open) {
    return (
      <EmptyHint
        icon={ClipboardList}
        title={t("warehousePick.validate.notNow.title", { ref: `#${order.id}` })}
        description={t("warehousePick.validate.notNow.hint", {
          status: statusLabel(now),
          from: VALIDATE_STATUSES.map(statusLabel).join(" / "),
        })}
        testId="order-validate-not-now"
      />
    );
  }

  const from = moved ? (seen.current ?? now) : now;

  return (
    <Stack gap="section">
      <Alert.Root status="neutral" bg="bg.muted" color="fg" data-testid="order-validate-note">
        <Alert.Indicator color="fg.muted" />
        <Alert.Content>
          <Alert.Description color="fg">
            <Trans
              i18nKey="warehousePick.validate.note"
              components={{ from: <WarehouseStatusBadge status={from} />, to: <WarehouseStatusBadge status={OrderStatus.PACKED} /> }}
            />
          </Alert.Description>
        </Alert.Content>
      </Alert.Root>

      <OrderIdentityCard order={order} status={<WarehouseStatusBadge status={from} />} testId="order-validate-identity" />

      <PickProgress
        label={t("warehousePick.validate.progress")}
        pickedLabel={t("warehousePick.validate.counted")}
        done={counts.picked}
        total={counts.total}
        problem={counts.problem}
      />

      <Stack gap="card">
        <Heading size="sm">{t("warehousePick.products.title")}</Heading>

        {refused ? (
          <Alert.Root ref={alert} status="error" data-testid="order-validate-refused">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t("warehousePick.validate.refused", { ref: refOf(order) })}</Alert.Title>
              {/* A reason starts small: elsewhere it follows the order's number. */}
              <Alert.Description _firstLetter={{ textTransform: "uppercase" }}>{refused}</Alert.Description>
            </Alert.Content>
            <Button size="xs" variant="outline" alignSelf="center" data-testid="order-validate-again" onClick={() => void finish()}>
              {t("warehousePick.validate.again")}
            </Button>
          </Alert.Root>
        ) : (
          <ScanHint
            busy={saving || moved}
            text={t(counts.complete ? "warehousePick.validate.saving" : "warehousePick.validate.scan")}
            testId="order-validate-scan-hint"
          />
        )}

        {products.map((product) => {
          const cover = coverOf(product.productId, product.name, product.productCode);

          return (
            <PickProductCard
              key={product.productId.toString()}
              product={cover.product}
              onImageClick={cover.onImageClick}
              need={product.total}
              have={counts.productHave(product.productId)}
              racks={product.racks}
              unrecorded={product.unrecorded}
              rackNames={rackNames}
              pickedLabel={t("warehousePick.validate.counted")}
              testIds={pickCardTestIds(product.productId)}
            />
          );
        })}
      </Stack>

      <Box>{preview}</Box>
    </Stack>
  );
}
