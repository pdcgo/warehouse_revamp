import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, CloseButton, Dialog, Field, Flex, Icon, Portal, Spinner, Stack, Text } from "@chakra-ui/react";
import { ArrowRight, ClipboardList, PackageX, SearchX } from "lucide-react";

import { rpcError } from "../../../api/clients";
import { OrderConfirmList, confirmableOf } from "../../../features/orders/OrderConfirmList";
import { pickPath } from "../../../features/picking/bulkPick";
import { lookupLabel } from "../../../features/picking/labelLookup";
import { ScanHint } from "../../../features/picking/ScanHint";
import { ScanInput } from "../../../features/picking/ScanInput";
import { useScannerEvents } from "../../../features/picking/useScannerEvents";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";
import { useShopsByIds } from "../../../features/shops/queries";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { useIsMobile } from "../../../layouts/shell";
import { beep } from "../../../lib/beep";
import { fromHere } from "../../../lib/cameFrom";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";

// PINDAI UNTUK KEMAS — A LIST OF ORDERS FOR THE PICK PAGE (owner: *"pindai sesimpel scan atau isi manual, kasih gambaran
// list dan nanti listnya akan masuk ke daftar ambil"*, the-pick-scan-lists-orders-for-the-pick-page; a table that packed
// them itself until then, the-pick-station-packs-a-table-of-orders). The warehouse list's header opens it for a writer (a
// monitoring team keeps Scan Label); a row's status popup opens it with that order already listed (*Kemas dengan scan*,
// a-row-status-popup-offers-picked-two-ways).
//
//   Input manual  [ Ketik nomor resi lalu tekan Enter ]   ← on top (owner: *"input manual masih ada di atas"*)
//                 (((▣)))                                 ← only while the list is empty (the-scan-icon-shows-only-before-a-list)
//   Pesanan dipindai (3)
//   AWB · Order ID · Kurir · ✕                            ← newest on top
//                                   [Batal] [▤ Ambil Pesanan 3]  → the pick page with these orders — the goods are
//                                                                   scanned THERE, and marked Selesai dikemas there
//
//   a code ─▶ lookupLabel (the same server lookup as Scan Label), heard WITHOUT the field too (useScannerEvents)
//               ├ one live order, Dikemas          → INTO THE LIST, once (again is the same order)
//               ├ one live order, any other step   → shown with its status and *Buka*
//               ├ several                          → listed, none taken (two-orders-on-one-label-are-shown-not-chosen)
//               └ none / only cancelled            → the wrong sound and a sentence
//
// Nothing here moves an order — it only gathers them.

/** The order's name on the crew's screens: its marketplace ref, or `#id` when it has none. */
export function refOf(order: { id: bigint; orderExternalRefId?: string }): string {
  return order.orderExternalRefId ? order.orderExternalRefId : `#${order.id}`;
}

/** The station's opening: `order` when a row's *Kemas dengan scan* opened it with that order listed. */
export interface StationOpening {
  token: number;
  order: Order | null;
}

/** What the last scan answered, when it put nothing in the list. */
type Answer =
  | { at: "ready" }
  | { at: "searching"; code: string }
  | { at: "none"; code: string }
  | { at: "cancelled"; code: string; orders: Order[] }
  | { at: "several"; code: string; orders: Order[] }
  | { at: "elsewhere"; code: string; order: Order }
  | { at: "failed"; code: string; error: string };

/** The station's dialog — full screen on a phone. Closed while `opened` is null. */
export function PickStation({
  warehouseId,
  opened,
  onClose,
}: {
  warehouseId: bigint;
  opened: StationOpening | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  // The label field takes the focus from the dialog — so the dialog first records where it was opened from (#246).
  const labelRef = useRef<HTMLInputElement>(null);

  return (
    <Dialog.Root
      open={opened !== null}
      onOpenChange={(e) => !e.open && onClose()}
      initialFocusEl={() => labelRef.current}
      size={isMobile ? "full" : "lg"}
      placement={isMobile ? undefined : "center"}
      scrollBehavior="inside"
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="pick-station">
            <Dialog.Header>
              <Dialog.Title>{t("warehouseOrders.pickStation.title")}</Dialog.Title>
            </Dialog.Header>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>

            {opened && (
              <StationBody key={opened.token} warehouseId={warehouseId} preload={opened.order} onClose={onClose} labelRef={labelRef} />
            )}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

function StationBody({
  warehouseId,
  preload,
  onClose,
  labelRef,
}: {
  warehouseId: bigint;
  preload: Order | null;
  onClose: () => void;
  /** The label field — the dialog gives it the focus (`initialFocusEl`). */
  labelRef: RefObject<HTMLInputElement>;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  // THE LIST — newest on top, as the handover's.
  const [list, setList] = useState<Order[]>(preload ? [preload] : []);
  const [answer, setAnswer] = useState<Answer>({ at: "ready" });
  const box = useRef<HTMLDivElement>(null);
  // The newest scan wins: an answer to an earlier one that lands late is dropped (as Scan Label).
  const latest = useRef({ ask: 0 });

  // THE FIELD TAKES THE FOCUS as the station opens — a row's popup closing behind it (*Kemas dengan scan*) hands focus back
  // to the button that opened it, and the dialog's trap then picks its first button; the field takes it once that has
  // settled. The scanner is heard without it either way.
  // Only from INSIDE the dialog — once its trap holds the focus. Taken while the focus was still on the page, the trap
  // (armed a frame after it opens) recorded the FIELD as where it was opened from, and closing it dropped the focus on the
  // page instead of the button that opened it — on a loaded PC, where the frame comes after these timers (#382; the same
  // race as #246's autoFocus). The trap's `initialFocusEl` hands the field the focus itself once it has recorded that.
  useEffect(() => {
    const focus = () => {
      const field = box.current?.querySelector<HTMLInputElement>('[data-testid="pick-station-label"]');
      const dialog = box.current?.closest('[data-scope="dialog"][data-part="content"]');
      const at = document.activeElement;
      if (field && at !== field && dialog?.contains(at) && !box.current?.contains(at)) field.focus();
    };
    const timers = [0, 250, 600].map((ms) => window.setTimeout(focus, ms));

    return () => timers.forEach((id) => window.clearTimeout(id));
  }, []);

  // THE SCANNER IS HEARD WITHOUT THE FIELD (both-scans-listen-with-a-pulse-under-the-manual-field).
  useScannerEvents((code) => void scan(code), true);

  // BUKA — the order's page (another step, or one of several on a label); the station closes.
  function open(orderId: bigint) {
    onClose();
    navigate(`/warehouse-orders/${orderId}`);
  }

  // AMBIL PESANAN — the pick page with the listed orders, in the order they were scanned; Back returns to the list.
  function pickThem() {
    const ids = [...list].reverse().map((order) => order.id);
    onClose();
    navigate(pickPath(ids), { state: fromHere(location) });
  }

  async function scan(code: string) {
    const ask = ++latest.current.ask;
    setAnswer({ at: "searching", code });

    try {
      const found = await lookupLabel(warehouseId, code);
      if (ask !== latest.current.ask) return;

      if (found.live.length === 1) {
        const order = found.live[0]!;
        if (order.status === OrderStatus.PROCESSED) {
          beep("fulfilled");
          setAnswer({ at: "ready" });
          // Once in the list — its label again (or its other barcode) is the same order.
          setList((prev) => (prev.some((row) => row.id === order.id) ? prev : [order, ...prev]));
          return;
        }

        beep("wrong");
        setAnswer({ at: "elsewhere", code, order });
        return;
      }

      beep("wrong");
      if (found.live.length > 1) setAnswer({ at: "several", code, orders: found.live });
      else if (found.cancelled.length > 0) setAnswer({ at: "cancelled", code, orders: found.cancelled });
      else setAnswer({ at: "none", code });
    } catch (err) {
      if (ask !== latest.current.ask) return;

      beep("wrong");
      setAnswer({ at: "failed", code, error: rpcError(err) });
    }
  }

  return (
    <>
      <Dialog.Body ref={box}>
        <Stack gap="field">
          {/* INPUT MANUAL, ON TOP (owner: *"input manual masih ada di atas"*) — a label the scanner cannot read. */}
          <Field.Root>
            <Field.Label>{t("warehouseOrders.scan.manual")}</Field.Label>
            <ScanInput
              onScan={(code) => void scan(code)}
              testId="pick-station-label"
              label={t("warehouseOrders.scan.manual")}
              placeholder={t("warehouseOrders.scan.manualPlaceholder")}
              inputRef={labelRef}
            />
            <Field.HelperText>{t("warehouseOrders.pickStation.labelHelp")}</Field.HelperText>
          </Field.Root>

          {/* THE SCANNER LISTENING — big enough to see from the shelf, its words under it (owner: *"jangan alert kecil"*) —
              only while the list is empty (the-scan-icon-shows-only-before-a-list). */}
          {list.length === 0 && <ScanHint size="stage" text={t("warehouseOrders.pickStation.scanHint")} testId="pick-station-scan-hint" />}

          {answer.at !== "ready" && <StationResult answer={answer} onOpen={(order) => open(order.id)} />}

          {list.length > 0 && (
            <Stack gap="1" data-testid="pick-station-list">
              <Text fontSize="sm" fontWeight="bold" color="fg.label">
                {t("warehouseOrders.pickStation.list", { count: list.length })}
              </Text>
              <OrderConfirmList
                orders={list.map(confirmableOf)}
                testId="pick-station"
                remove={{
                  label: t("warehouseOrders.pickStation.remove"),
                  onRemove: (id) => setList((prev) => prev.filter((order) => order.id !== id)),
                }}
              />
            </Stack>
          )}
        </Stack>
      </Dialog.Body>

      <Dialog.Footer>
        <Button variant="outline" data-testid="pick-station-cancel" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button colorPalette="brand" disabled={list.length === 0} data-testid="pick-station-pick" onClick={pickThem}>
          <Icon as={ClipboardList} boxSize="4" />
          {t("warehouseOrders.pickStation.pick", { count: list.length })}
        </Button>
      </Dialog.Footer>
    </>
  );
}

/** What a scan that put nothing in the list answered — searching, nothing, cancelled only, several, another step, an error. */
function StationResult({ answer, onOpen }: { answer: Exclude<Answer, { at: "ready" }>; onOpen: (order: Order) => void }) {
  const { t } = useTranslation();
  const listed = answer.at === "several" ? answer.orders : answer.at === "elsewhere" ? [answer.order] : [];
  const shops = useShopsByIds({ shopIds: listed.map((order) => order.shopId) }).data;
  const shopOf = (order: Order) => shops?.get(order.shopId.toString())?.name ?? "—";

  return (
    <Box data-testid="pick-station-result" data-state={answer.at}>
      {answer.at === "searching" && (
        <Flex align="center" gap="2" color="fg.muted">
          <Spinner size="sm" />
          <Text fontSize="sm">{t("warehouseOrders.scanLabel.searching", { code: answer.code })}</Text>
        </Flex>
      )}

      {answer.at === "none" && (
        <Flex align="flex-start" gap="3">
          <Icon as={SearchX} boxSize="5" color="error.fg" flexShrink={0} />
          <Text fontWeight="bold" color="error.fg">
            {t("warehouseOrders.scanLabel.none", { code: answer.code })}
          </Text>
        </Flex>
      )}

      {answer.at === "cancelled" && (
        <Flex align="flex-start" gap="3">
          <Icon as={PackageX} boxSize="5" color="error.fg" flexShrink={0} />
          <Text fontWeight="bold" color="error.fg">
            {t("warehouseOrders.scanLabel.cancelledOnly", {
              code: answer.code,
              orders: answer.orders.map((order) => `#${order.id}`).join(", "),
            })}
          </Text>
        </Flex>
      )}

      {answer.at === "failed" && (
        <Text color="error.fg" fontSize="sm">
          {t("warehouseOrders.scanLabel.failed")} {answer.error}
        </Text>
      )}

      {answer.at === "several" && (
        <Stack gap="card">
          <Alert.Root status="warning" size="sm" data-testid="pick-station-several">
            <Alert.Indicator />
            <Alert.Title>{t("warehouseOrders.scanLabel.several", { code: answer.code })}</Alert.Title>
          </Alert.Root>
          {answer.orders.map((order) => (
            <Flex
              key={order.id.toString()}
              align="center"
              gap="3"
              borderWidth="1px"
              borderColor="border.muted"
              rounded="md"
              px="3"
              py="2"
              data-testid={`pick-station-match-${order.id}`}
            >
              <Stack gap="0.5" flex="1" minW="0">
                <Flex align="center" gap="2" wrap="wrap">
                  <Text fontWeight="bold">{refOf(order)}</Text>
                  <WarehouseStatusBadge status={order.status} />
                </Flex>
                <Text fontSize="sm" color="fg.muted" lineClamp={1} data-testid={`pick-station-match-when-${order.id}`} title={formatUnixDateTimeShortHover(order.createdAtUnix)}>
                  {[
                    shopOf(order),
                    formatUnixDateTimeShort(order.createdAtUnix),
                    t("warehouseOrders.scanLabel.units", { count: Number(order.itemQuantity) }),
                  ].join(" · ")}
                </Text>
              </Stack>
              <Button size="xs" variant="outline" data-testid={`pick-station-match-open-${order.id}`} onClick={() => onOpen(order)}>
                {t("warehouseOrders.scanLabel.open")}
                <Icon as={ArrowRight} boxSize="4" />
              </Button>
            </Flex>
          ))}
        </Stack>
      )}

      {answer.at === "elsewhere" && (
        <Flex
          align="center"
          gap="3"
          borderWidth="1px"
          borderColor="border.muted"
          rounded="md"
          px="3"
          py="2"
          data-testid="pick-station-elsewhere"
          data-status={answer.order.status}
        >
          <Stack gap="1" flex="1" minW="0">
            <Flex align="center" gap="2" wrap="wrap">
              <Text fontWeight="bold">{refOf(answer.order)}</Text>
              <Text fontSize="sm" color="fg.muted">
                {shopOf(answer.order)}
              </Text>
              <WarehouseStatusBadge status={answer.order.status} />
            </Flex>
            <Text fontSize="sm" color="fg.muted">
              {t("warehouseOrders.pickStation.notConfirmed")}
            </Text>
          </Stack>
          <Button size="xs" variant="outline" data-testid="pick-station-elsewhere-open" onClick={() => onOpen(answer.order)}>
            {t("warehouseOrders.scanLabel.open")}
            <Icon as={ArrowRight} boxSize="4" />
          </Button>
        </Flex>
      )}
    </Box>
  );
}
