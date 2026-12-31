import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Flex,
  Grid,
  HStack,
  Icon,
  IconButton,
  Input,
  Spinner,
  Stack,
  Text,
} from "@chakra-ui/react";
import { CircleAlert, CircleSlash, Keyboard, PackageCheck, PackageSearch, Search, Truck, Undo2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { rpcError } from "../../api/clients";
import { useIsMobile } from "../../layouts/shell";
import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import type { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import type { ShipmentChannel } from "../../gen/warehouse/shipment/v1/shipment_pb";
import { BrandLogo } from "../../components/badges/BrandLogo";
import { marketplaceLabel } from "../../components/badges/MarketplaceBadge";
import { OrderStatusBadge, orderStatusLabelKey } from "../../components/badges/OrderStatusBadge";
import { CopyText } from "../../components/chrome/CopyText";
import { Fact } from "../../components/chrome/DetailSection";
import { DialogSheet } from "../../components/chrome/DialogSheet";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { CourierPicture } from "../picking/CourierPicture";
import { ScanHint } from "../picking/ScanHint";
import { useScannerEvents } from "../picking/useScannerEvents";
import { NO_ORDER_FILTERS, useOrders } from "./queries";
import { useOpenReturnAccept } from "./returnAccept";
import { canForceReturn, useForceReturn } from "./useForceReturn";
import { useShippingCatalogue } from "../shipping/catalogue";
import { useShopsByIds } from "../shops/queries";
import { useTeamsByIds } from "../teams/queries";

export const description =
  "Receive a Return: a returned parcel is in the crew's hands. They scan its label — or press Manual Input and type the order ref or tracking number — and the order is found among this warehouse's orders. In return: Accept Return. Shipping, shipped, in a problem or completed: Force Return, confirmed, then straight on to Accept Return. Any other status says why it cannot be received.";

/** How many matches are shown — a ref or a tracking number names one order; a short typed fragment may match a few. */
const RESULT_LIMIT = 10;

// Opened from Inventaris › Retur's header (`pages/returns`) — returns are handled there, not on the warehouse order list
// (returns-are-handled-by-retur-not-the-order-list).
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
// ⚠ IT OPENS LISTENING, WITH NO FIELD, as the warehouse order list's scan dialogs: the scanner is heard whatever is focused
// (useScannerEvents). *Input Manual* is a button — under the scan icon, then beside the results — and the field is there only
// once it is pressed. Enter or the magnifier searches and folds the field back to its button, ready for the next scan; what
// was searched stays readable as "Results for …".
//
// ⚠ BEFORE THE FIRST SCAN IT IS NOT EMPTY (receive-a-return-says-what-a-scan-finds): the scan dialogs' pulsing icon
// (`ScanHint` stage) and, under it, what a scan can find — in return, shipped, never left — each with what follows. Both
// go once something was searched.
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
  const manualRef = useRef<HTMLButtonElement>(null);
  const isMobile = useIsMobile();

  // Input Manual — the field, opened by its button, never there from the start.
  const [typing, setTyping] = useState(false);
  const [value, setValue] = useState("");
  // What was searched — set on Enter or the search button, never per keystroke: a scanner types a whole code at once.
  const [term, setTerm] = useState("");
  const openReturnAccept = useOpenReturnAccept();

  // A fresh search every time it opens.
  useEffect(() => {
    if (!open) return;

    setTyping(false);
    setValue("");
    setTerm("");
  }, [open]);

  // The field takes the focus as it comes.
  useEffect(() => {
    if (typing) inputRef.current?.focus();
  }, [typing]);

  const query = useOrders({
    teamId: term === "" ? undefined : warehouseId,
    page: 1,
    pageSize: RESULT_LIMIT,
    status: OrderStatus.UNSPECIFIED,
    filters: { ...NO_ORDER_FILTERS, search: term },
  });
  const found = term === "" ? [] : (query.data?.orders ?? []);
  const shops = useShopsByIds({ shopIds: found.map((o) => o.shopId) }).data;
  const { couriers } = useShippingCatalogue();

  const force = useForceReturn({ teamId: warehouseId, onForced: (order) => openReturnAccept(order.id) });

  const searching = term !== "" && query.isFetching;
  const error = query.isError ? rpcError(query.error) : "";

  function search(code = value) {
    const next = code.trim();
    if (next === "") return;

    setTerm(next);
    // Ready for the next parcel: the field folds back to its button, and the scanner is heard again.
    setValue("");
    setTyping(false);
  }

  // Heard with no field, whatever is focused — a scan while the field is open is the field's (isEditable).
  useScannerEvents((code) => search(code), open);

  // The button, or — pressed — the field in its place.
  const manual = typing ? (
    <HStack gap="2" w="full" maxW={term === "" ? "sm" : undefined}>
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
        data-testid="receive-return-search"
        onClick={() => search()}
      >
        <Icon as={Search} boxSize="4" />
      </IconButton>
    </HStack>
  ) : (
    <Button ref={manualRef} size="sm" variant="outline" flexShrink={0} data-testid="receive-return-manual" onClick={() => setTyping(true)}>
      <Icon as={Keyboard} boxSize="4" />
      {t("warehouseOrders.scan.manualTitle")}
    </Button>
  );

  return (
    <>
      {/* A drawer from the bottom on a phone, always as tall — a found order never moves it. */}
      <DialogSheet
        sheet={isMobile}
        open={open}
        onOpenChange={onOpenChange}
        size="lg"
        sheetHeight="88dvh"
        title={t("picking.receive.title")}
        initialFocusEl={() => manualRef.current}
        contentTestId="receive-return-dialog"
        body={
          <Stack gap="section">
            {term === "" && <BeforeTheFirstScan manual={manual} />}

            {term !== "" && (
              <Flex
                direction={typing ? "column" : "row"}
                align={typing ? "stretch" : "center"}
                justify="space-between"
                gap="3"
                minW="0"
              >
                {typing && manual}
                {/* The scanner is still heard — the next parcel is scanned over these. */}
                <ScanHint size="small" text={t("picking.receive.resultsFor", { term })} busy={searching} testId="receive-return-term" />
                {!typing && manual}
              </Flex>
            )}

            {error && (
              <Text color="fg.error" fontSize="sm" data-testid="receive-return-error">
                {error}
              </Text>
            )}

            {term !== "" && !error && (
              <RefreshOverlay busy={searching && found.length > 0}>
                <Stack gap="card" data-testid="receive-return-results">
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
                        shop={shops?.get(order.shopId.toString())}
                        courier={couriers.find((c) => c.id === order.shipmentChannelId)}
                        forcing={force.busy}
                        onAccept={() => openReturnAccept(order.id)}
                        onForce={() => force.ask(order)}
                      />
                    ))
                  )}
                </Stack>
              </RefreshOverlay>
            )}
          </Stack>
        }
      />

      {force.dialog}
    </>
  );
}

/** One toned line of what a scan found, or can find: a round icon, and the words. */
function Finding({ icon, palette, children, testId }: { icon: LucideIcon; palette: string; children: ReactNode; testId?: string }) {
  return (
    <Flex gap="3" align="center" minW="0" data-testid={testId}>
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
      <Text fontSize="sm">{children}</Text>
    </Flex>
  );
}

// ONE MATCH — the parcel in the crew's hands, as its label names it, then what follows:
//
//   ┌──────────────────────────────────────────────────────────┐
//   │ [JNE]  SPX0945608681 ⧉                          [Retur]  │   the courier and the resi, as a dialog's identity card
//   │        JNE · #109                                        │
//   │ Order ID      Toko               Pelanggan     Isi       │   what is checked against the parcel
//   │ LZ-4471955 ⧉  [L] Melati Grosir  Bu Indah      4 pcs     │
//   ├──────────────────────────────────────────────────────────┤
//   │ (✓) Hitung barangnya, lalu taruh di rak.  [Terima Retur] │   the one thing to do with it, or why there is none —
//   └──────────────────────────────────────────────────────────┘   the icons and tones of "Yang bisa ditemukan"
function FoundOrder({
  order,
  warehouseId,
  shop,
  courier,
  forcing,
  onAccept,
  onForce,
}: {
  order: Order;
  /** This warehouse — the one searching. */
  warehouseId: bigint;
  shop?: { name: string; marketplace: Marketplace };
  courier: ShipmentChannel | undefined;
  forcing: boolean;
  onAccept: () => void;
  onForce: () => void;
}) {
  const { t } = useTranslation();
  const id = order.id.toString();
  const ref = order.orderExternalRefId.trim();
  const resi = order.receiptCode.trim();
  const courierName = courier?.name ?? (order.shipmentChannelId > 0n ? `#${order.shipmentChannelId}` : "");

  return (
    <Stack
      gap="0"
      borderWidth="1px"
      rounded="l2"
      minW="0"
      data-testid={`receive-return-row-${id}`}
      data-status={order.status}
    >
      <Stack gap="4" p="4" minW="0">
        <Flex align="center" gap="3" minW="0">
          <CourierPicture courier={courier} />
          <Box flex="1" minW="0">
            <Flex fontWeight="bold" minW="0">
              {resi === "" ? (
                <Text color="fg.muted">{t("restock.actions.sign.noReceipt")}</Text>
              ) : (
                <CopyText value={resi} mono fontSize="md" maxW="full" testId={`receive-return-receipt-${id}`} />
              )}
            </Flex>
            <Text fontSize="xs" color="fg.muted" truncate>
              {courierName && `${courierName} · `}#{id}
            </Text>
          </Box>
          <Box flexShrink={0}>
            <OrderStatusBadge status={order.status} />
          </Box>
        </Flex>

        <Grid templateColumns={{ base: "repeat(2, minmax(0, 1fr))", md: "minmax(0, 1.1fr) minmax(0, 1.2fr) minmax(0, 1fr) auto" }} gap="3">
          <Fact label={t("picking.receive.ref")}>
            {ref && <CopyText value={ref} fontSize="sm" maxW="full" testId={`receive-return-ref-${id}`} />}
          </Fact>
          <Fact label={t("picking.receive.shop")}>
            {shop && (
              <Flex align="center" gap="1.5" minW="0">
                <Box as="span" display="inline-flex" flexShrink={0} title={marketplaceLabel(shop.marketplace)}>
                  <BrandLogo marketplace={shop.marketplace} />
                </Box>
                <Text truncate data-testid={`receive-return-shop-${id}`}>
                  {shop.name}
                </Text>
              </Flex>
            )}
          </Fact>
          <Fact label={t("picking.receive.customer")}>{order.customerName}</Fact>
          <Fact label={t("picking.receive.goods")}>{t("restock.inbound.unitsBadge", { units: order.itemQuantity.toString() })}</Fact>
        </Grid>
      </Stack>

      <Flex
        direction={{ base: "column", md: "row" }}
        align={{ base: "stretch", md: "center" }}
        justify="space-between"
        gap="3"
        px="4"
        py="3"
        borderTopWidth="1px"
      >
        <WhatFollows order={order} warehouseId={warehouseId} forcing={forcing} onAccept={onAccept} onForce={onForce} />
      </Flex>
    </Stack>
  );
}

// The one thing to do with the parcel, or why there is nothing. Only the return warehouse accepts a return
// (only-the-return-warehouse-accepts-a-return): one addressed to another building — or to none — says where it goes.
function WhatFollows({
  order,
  warehouseId,
  forcing,
  onAccept,
  onForce,
}: {
  order: Order;
  warehouseId: bigint;
  forcing: boolean;
  onAccept: () => void;
  onForce: () => void;
}) {
  const { t } = useTranslation();
  const id = order.id.toString();

  if (order.status === OrderStatus.RETURN && order.returnWarehouseId !== warehouseId) {
    return <GoesElsewhere orderId={order.id} sellingTeamId={order.teamId} returnWarehouseId={order.returnWarehouseId} />;
  }

  if (order.status === OrderStatus.RETURN) {
    return (
      <>
        <Finding icon={PackageCheck} palette="success">
          {t("picking.receive.next.return")}
        </Finding>
        <Button colorPalette="brand" flexShrink={0} data-testid={`receive-return-accept-${id}`} onClick={onAccept}>
          <Icon as={PackageCheck} boxSize="4" />
          {t("picking.action.acceptReturn")}
        </Button>
      </>
    );
  }

  if (canForceReturn(order.status)) {
    return (
      <>
        <Finding icon={Undo2} palette="warning">
          {t("picking.receive.next.force")}
        </Finding>
        <Button colorPalette="brand" flexShrink={0} loading={forcing} data-testid={`receive-return-force-${id}`} onClick={onForce}>
          <Icon as={Undo2} boxSize="4" />
          {t("picking.action.forceReturn")}
        </Button>
      </>
    );
  }

  return (
    <Finding icon={CircleSlash} palette="gray" testId={`receive-return-reason-${id}`}>
      {t(whyNot(order.status), { id, status: t(orderStatusLabelKey(order.status)) })}
    </Finding>
  );
}

// Where the parcel goes instead, or that its team has no return warehouse and nobody can accept it
// (create-refuses-a-team-with-no-return-warehouse keeps that from happening once on).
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
  const none = returnWarehouseId === 0n;

  return (
    <Finding icon={none ? CircleAlert : Truck} palette="warning" testId={`receive-return-elsewhere-${orderId}`}>
      {none
        ? t("picking.returnAccept.noReturnWarehouse.title", { team })
        : t("picking.returnAccept.elsewhere.short", { warehouse })}
    </Finding>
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
//                                 [⌨ Input Manual]
//   ───────────────────────────────────────────────────────────────────────────
//   Yang bisa ditemukan
//   (✓) Status Retur — Terima Retur: hitung barangnya, lalu taruh di rak
//   (↶) Sudah dikirim, selesai atau bermasalah — Paksa Retur dulu, lalu Terima Retur
//   (⊘) Belum keluar gudang, batal atau lost — tidak bisa diterima, alasannya ditampilkan
function BeforeTheFirstScan({ manual }: { /** Input Manual's button, or its field. */ manual: ReactNode }) {
  const { t } = useTranslation();

  return (
    <Stack gap="4" data-testid="receive-return-start">
      <ScanHint size="stage" text={t("picking.receive.scanHint")} action={manual} testId="receive-return-scan-hint" />
      <Stack gap="2.5" borderTopWidth="1px" borderColor="border.muted" pt="4" data-testid="receive-return-legend">
        <Text fontSize="xs" fontWeight="bold" color="fg.muted">
          {t("picking.receive.finds.title")}
        </Text>
        {WHAT_A_SCAN_FINDS.map(({ id, icon, palette }) => (
          <Finding key={id} icon={icon} palette={palette} testId={`receive-return-finds-${id}`}>
            <Text as="span" fontWeight="bold">
              {t(`picking.receive.finds.${id}.when`)}
            </Text>{" "}
            — {t(`picking.receive.finds.${id}.then`)}
          </Finding>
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
    <EmptyHint
      icon={PackageSearch}
      title={t("picking.receive.notFound", { term })}
      description={t("picking.receive.notFoundHint")}
      testId="receive-return-empty"
    />
  );
}
