import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  CloseButton,
  Dialog,
  Flex,
  HStack,
  Icon,
  IconButton,
  Input,
  Portal,
  Spinner,
  Stack,
  Text,
} from "@chakra-ui/react";
import { CircleSlash, PackageCheck, PackageSearch, Search, Undo2, Warehouse } from "lucide-react";

import { rpcError } from "../../api/clients";
import { useIsMobile } from "../../layouts/shell";
import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderStatusBadge, orderStatusLabelKey } from "../../components/badges/OrderStatusBadge";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { ScanHint } from "../picking/ScanHint";
import { useScannerEvents } from "../picking/useScannerEvents";
import { NO_ORDER_FILTERS, useOrders } from "./queries";
import { useOpenReturnAccept } from "./returnAccept";
import { canForceReturn, useForceReturn } from "./useForceReturn";
import { useTeamsByIds } from "../teams/queries";
import { useShopsByIds } from "../shops/queries";

export const description =
  "Receive a Return: a returned parcel is in the crew's hands. They scan its label or type the order ref or tracking number, and the order is found among this warehouse's orders. In return: Accept Return. Shipping, shipped, in a problem or completed: Force Return, confirmed, then straight on to Accept Return. Any other status says why it cannot be received.";

/** How many matches are shown — a ref or a tracking number names one order; a short typed fragment may match a few. */
const RESULT_LIMIT = 10;

// SHARED BY TWO PAGES — the warehouse order list's header (`pages/pick-queue`) and Inventaris › Retur (`pages/returns`,
// the-retur-list-prototype-is-accepted) — so it lives in features/orders, not in either page's components/.
//
// RECEIVE A RETURN (a-return-is-received-by-search-then-forced, B) — §Who Change The Returns' "Warehouse Person Receive
// Packet First" branch: SEARCH, FORCE IF NEEDED, ACCEPT.
//
//   scan / type ──▶ OrderList q, as this warehouse ──▶ one row per match
//                                                       ├ return                          → Accept Return
//                                                       ├ shipping·shipped·problem·completed → Force Return ▶ confirm ▶ Accept Return
//                                                       └ anything else                   → a sentence: why not
//
// ⚠ THE SEARCH IS OrderList's OWN `q` (it matches the marketplace ref and the tracking number), asked AS THIS WAREHOUSE —
// so the server's own scope decides what is found: the orders shipping from here, and the returns coming back to it as a
// configured return warehouse. A parcel whose order is neither is "not found" (the decision's row), never another
// building's order.
//
// ⚠ THE INPUT IS A SCANNER'S (features/picking/ScanInput's precedent): a handheld scanner types the code and presses
// Enter. Enter searches and EMPTIES the field for the next parcel — what was searched stays readable as "Results for …" —
// and focus stays in the field.
//
// ⚠ BEFORE THE FIRST SCAN IT IS NOT EMPTY (owner: *"terima return kasih sedikit keterangan atau ornamen saat belum ada
// ordernya biar tidak terlalu sepi"*, receive-a-return-says-what-a-scan-finds): the scan dialogs' pulsing icon
// (`ScanHint` stage) and, under it, what a scan can find — in return, shipped, never left — each with what follows. Both
// go once something was searched. The scanner is heard without the field too, as in the other two scan dialogs.
//
// ⚠ ACCEPT OPENS THE ACCEPT PAGE (the-return-accept-page-is-accepted) — per line missing, broken and racks need its room;
// a force that succeeded opens it too. Its Back comes back to the list that opened it. ONLY THE RETURN WAREHOUSE ACCEPTS A RETURN
// (only-the-return-warehouse-accepts-a-return): a return addressed to another building is shown with where it goes, and
// no Accept — read off the row's `return_warehouse_id`, the selling team's return warehouse as configured now.
export function ReceiveReturnDialog({
  open,
  onOpenChange,
  warehouseId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** This warehouse — the team searching, forcing and accepting. */
  warehouseId: bigint;
}) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  // FULL SCREEN ONLY ON A PHONE — by the JS breakpoint, never a responsive `size`: Chakra merges a responsive variant, so
  // `{ base: "full", md: "lg" }` kept full's min-height on desktop and stretched the dialog to the window's height.
  const isMobile = useIsMobile();

  const [value, setValue] = useState("");
  // What was searched — set on Enter or the search button, never per keystroke: a scanner types a whole code at once.
  const [term, setTerm] = useState("");
  const openReturnAccept = useOpenReturnAccept();

  // A fresh search every time it opens.
  useEffect(() => {
    if (!open) return;

    setValue("");
    setTerm("");
  }, [open]);

  const query = useOrders({
    teamId: term === "" ? undefined : warehouseId,
    page: 1,
    pageSize: RESULT_LIMIT,
    status: OrderStatus.UNSPECIFIED,
    filters: { ...NO_ORDER_FILTERS, search: term },
  });
  const found = term === "" ? [] : (query.data?.orders ?? []);
  const shops = useShopsByIds({ shopIds: found.map((o) => o.shopId) }).data;

  const force = useForceReturn({ teamId: warehouseId, onForced: (order) => openReturnAccept(order.id) });

  const searching = term !== "" && query.isFetching;
  const error = query.isError ? rpcError(query.error) : "";

  function search(code = value) {
    const next = code.trim();
    if (next === "") return;

    setTerm(next);
    // Ready for the next parcel.
    setValue("");
    inputRef.current?.focus();
  }

  // A scan with the field not focused is heard all the same — a scan in the field is the field's (isEditable).
  useScannerEvents((code) => search(code), open);

  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={(e) => onOpenChange(e.open)}
        placement="center"
        size={isMobile ? "full" : "lg"}
        initialFocusEl={() => inputRef.current}
      >
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content data-testid="receive-return-dialog">
              <Dialog.Header>
                <Dialog.Title>{t("picking.receive.title")}</Dialog.Title>
              </Dialog.Header>

              <Dialog.Body>
                <Stack gap="section">
                  <Text fontSize="sm" color="fg.muted">
                    {t("picking.receive.intro")}
                  </Text>

                  <HStack gap="2">
                    <Input
                      ref={inputRef}
                      value={value}
                      placeholder={t("picking.receive.placeholder")}
                      aria-label={t("picking.receive.placeholder")}
                      fontFamily="mono"
                      data-testid="receive-return-input"
                      onChange={(e) => setValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        e.preventDefault();
                        search();
                      }}
                    />
                    <IconButton
                      variant="outline"
                      aria-label={t("picking.receive.search")}
                      title={t("picking.receive.search")}
                      loading={searching}
                      data-testid="receive-return-search"
                      onClick={() => search()}
                    >
                      <Icon as={Search} boxSize="4" />
                    </IconButton>
                  </HStack>

                  {error && (
                    <Text color="fg.error" fontSize="sm" data-testid="receive-return-error">
                      {error}
                    </Text>
                  )}

                  {term === "" && <BeforeTheFirstScan />}

                  {term !== "" && !error && (
                    <RefreshOverlay busy={searching && found.length > 0}>
                      <Stack gap="card" data-testid="receive-return-results">
                        <Text fontSize="xs" color="fg.muted">
                          {t("picking.receive.resultsFor", { term })}
                        </Text>

                        {query.isPending ? (
                          <Spinner colorPalette="brand" />
                        ) : found.length === 0 ? (
                          <NotFound term={term} />
                        ) : (
                          found.map((order) => (
                            <FoundOrder
                              key={order.id.toString()}
                              order={order}
                              warehouseId={warehouseId}
                              shopName={shops?.get(order.shopId.toString())?.name ?? ""}
                              forcing={force.busy}
                              onAccept={() => openReturnAccept(order.id)}
                              onForce={() => force.ask({ id: order.id, status: order.status })}
                            />
                          ))
                        )}
                      </Stack>
                    </RefreshOverlay>
                  )}
                </Stack>
              </Dialog.Body>

              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Dialog.CloseTrigger>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>

      {force.dialog}
    </>
  );
}

// ONE MATCH — what the crew checks against the parcel in their hands (the ref, the shop, the customer), its status, and
// the one thing they can do with it, or why there is nothing.
function FoundOrder({
  order,
  warehouseId,
  shopName,
  forcing,
  onAccept,
  onForce,
}: {
  order: Order;
  /** This warehouse — the one searching. */
  warehouseId: bigint;
  shopName: string;
  forcing: boolean;
  onAccept: () => void;
  onForce: () => void;
}) {
  const { t } = useTranslation();
  const id = order.id.toString();
  const reason = whyNot(order.status);
  // Only the return warehouse accepts a return (only-the-return-warehouse-accepts-a-return): one addressed to another
  // building — or to none — says where it goes, with no Accept.
  const goesTo = order.returnWarehouseId;
  const elsewhere = order.status === OrderStatus.RETURN && goesTo !== warehouseId;

  return (
    <Stack
      gap="2"
      borderWidth="1px"
      borderColor="border.muted"
      rounded="md"
      px="3"
      py="2"
      data-testid={`receive-return-row-${id}`}
      data-status={order.status}
    >
      <Flex gap="2" align="center" wrap="wrap">
        <Text fontWeight="bold">#{id}</Text>
        {order.orderExternalRefId && (
          <Text fontFamily="mono" fontSize="sm" truncate minW="0">
            {order.orderExternalRefId}
          </Text>
        )}
        <OrderStatusBadge status={order.status} />
      </Flex>

      <Stack gap="0.5" fontSize="sm">
        <Text truncate>
          <Text as="span" color="fg.muted">
            {t("picking.receive.shop")}:{" "}
          </Text>
          <Text as="span" data-testid={`receive-return-shop-${id}`}>
            {shopName || "—"}
          </Text>
        </Text>
        <Text truncate>
          <Text as="span" color="fg.muted">
            {t("picking.receive.customer")}:{" "}
          </Text>
          {order.customerName}
        </Text>
        {order.receiptCode && (
          <Text truncate>
            <Text as="span" color="fg.muted">
              {t("picking.receive.tracking")}:{" "}
            </Text>
            <Text as="span" fontFamily="mono">
              {order.receiptCode}
            </Text>
          </Text>
        )}
      </Stack>

      {elsewhere ? (
        <GoesElsewhere orderId={order.id} sellingTeamId={order.teamId} returnWarehouseId={goesTo} />
      ) : order.status === OrderStatus.RETURN ? (
        <Button
          colorPalette="brand"
          alignSelf={{ base: "stretch", md: "flex-end" }}
          data-testid={`receive-return-accept-${id}`}
          onClick={onAccept}
        >
          <Icon as={PackageCheck} boxSize="4" />
          {t("picking.action.acceptReturn")}
        </Button>
      ) : canForceReturn(order.status) ? (
        <Button
          colorPalette="brand"
          alignSelf={{ base: "stretch", md: "flex-end" }}
          loading={forcing}
          data-testid={`receive-return-force-${id}`}
          onClick={onForce}
        >
          <Icon as={Undo2} boxSize="4" />
          {t("picking.action.forceReturn")}
        </Button>
      ) : (
        <Flex gap="2" align="flex-start" color="fg.muted" fontSize="sm" data-testid={`receive-return-reason-${id}`}>
          <Icon as={CircleSlash} boxSize="4" mt="0.5" flexShrink={0} />
          <Text>{t(reason, { id, status: t(orderStatusLabelKey(order.status)) })}</Text>
        </Flex>
      )}
    </Stack>
  );
}

// Where the parcel goes instead, or that its team has no return warehouse and nobody can accept it (create-refuses-a-team-with-no-return-warehouse keeps that from happening once on).
function GoesElsewhere({
  orderId,
  sellingTeamId,
  returnWarehouseId,
}: {
  orderId: bigint;
  sellingTeamId: bigint;
  returnWarehouseId: bigint;
}) {
  const { t } = useTranslation();
  const names = useTeamsByIds({ ids: [sellingTeamId, returnWarehouseId] }).data;
  const team = names?.[sellingTeamId.toString()]?.name ?? `#${sellingTeamId}`;
  const warehouse = names?.[returnWarehouseId.toString()]?.name ?? `#${returnWarehouseId}`;

  return (
    <Flex gap="2" align="flex-start" color="warning.fg" fontSize="sm" data-testid={`receive-return-elsewhere-${orderId}`}>
      <Icon as={Warehouse} boxSize="4" mt="0.5" flexShrink={0} />
      <Text>
        {returnWarehouseId === 0n
          ? t("picking.returnAccept.noReturnWarehouse.title", { team })
          : t("picking.returnAccept.elsewhere.short", { warehouse })}
      </Text>
    </Flex>
  );
}

/** What a scan can find, in the order the crew meets them — each status's tone, its icon, and what follows. */
const WHAT_A_SCAN_FINDS = [
  { id: "return", icon: PackageCheck, palette: "success" },
  { id: "force", icon: Undo2, palette: "warning" },
  { id: "never", icon: CircleSlash, palette: "gray" },
] as const;

// BEFORE THE FIRST SCAN (receive-a-return-says-what-a-scan-finds) — the scanner listening, then what a scan can find:
//
//                                   (((  ▣  )))
//              Scan resi paket yang kembali — pesanannya dicari di gudang ini, …
//   ───────────────────────────────────────────────────────────────────────────
//   Yang bisa ditemukan
//   (✓) Status Retur — Terima Retur: hitung barangnya, lalu taruh di rak
//   (↶) Sudah dikirim, selesai atau bermasalah — Paksa Retur dulu, lalu Terima Retur
//   (⊘) Belum keluar gudang, batal atau lost — tidak bisa diterima, alasannya ditampilkan
function BeforeTheFirstScan() {
  const { t } = useTranslation();

  return (
    <Stack gap="4" data-testid="receive-return-start">
      <ScanHint size="stage" text={t("picking.receive.scanHint")} testId="receive-return-scan-hint" />
      <Stack gap="2.5" borderTopWidth="1px" borderColor="border.muted" pt="4" data-testid="receive-return-legend">
        <Text fontSize="xs" fontWeight="bold" color="fg.muted">
          {t("picking.receive.finds.title")}
        </Text>
        {WHAT_A_SCAN_FINDS.map(({ id, icon, palette }) => (
          <Flex key={id} gap="3" align="center" data-testid={`receive-return-finds-${id}`}>
            <Flex
              colorPalette={palette}
              boxSize="7"
              borderRadius="full"
              bg="colorPalette.subtle"
              color="colorPalette.fg"
              align="center"
              justify="center"
              flexShrink={0}
            >
              <Icon as={icon} boxSize="4" />
            </Flex>
            <Text fontSize="sm">
              <Text as="span" fontWeight="bold">
                {t(`picking.receive.finds.${id}.when`)}
              </Text>{" "}
              — {t(`picking.receive.finds.${id}.then`)}
            </Text>
          </Flex>
        ))}
      </Stack>
    </Stack>
  );
}

/** The sentence for a status the warehouse cannot receive a parcel in (a-forced-return-follows-the-status-move). */
function whyNot(status: OrderStatus): string {
  switch (status) {
    case OrderStatus.RETURN_COMPLETED:
      return "picking.receive.alreadyAccepted";
    case OrderStatus.CANCEL:
      return "picking.receive.cancelled";
    case OrderStatus.LOST:
      return "picking.receive.lost";
    default:
      // pending, processed, packed — the goods never left.
      return "picking.receive.notLeft";
  }
}

function NotFound({ term }: { term: string }) {
  const { t } = useTranslation();

  return (
    <Flex gap="3" align="flex-start" py="4" data-testid="receive-return-empty">
      <Icon as={PackageSearch} boxSize="6" color="fg.muted" flexShrink={0} />
      <Box>
        <Text fontWeight="bold">{t("picking.receive.notFound", { term })}</Text>
        <Text fontSize="sm" color="fg.muted">
          {t("picking.receive.notFoundHint")}
        </Text>
      </Box>
    </Flex>
  );
}
