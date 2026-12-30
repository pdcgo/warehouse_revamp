import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { Check, ScanLine, Store, Truck } from "lucide-react";

import { BrandLogo, courierLogo, marketplaceLogo } from "../../components/badges/BrandLogo";
import { CopyText } from "../../components/chrome/CopyText";
import { DialogSheet } from "../../components/chrome/DialogSheet";
import { IdentityCard } from "../../components/chrome/IdentityCard";
import { ScanMark } from "./ScanHint";
import { useScannerEvents } from "./useScannerEvents";
import { NO_SHOPS } from "../shops/queries";
import type { ShopNames } from "../shops/queries";
import { useShippingCatalogue } from "../shipping/catalogue";
import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { useIsMobile } from "../../layouts/shell";
import { beep } from "../../lib/beep";

// FINDING ONE PARCEL IN A SACK (owner — `scanning-is-the-crews-hands`).
//
// Packed parcels go straight into sacks and piles. When one has to come out again — to cancel it, check
// it, or move it to another courier's pile — the operator opens this for THAT order and scans labels in
// the pile until one sounds a match, instead of reading resi after resi. Opened from the list's ⋯ (Cari Paket) and from the
// order's own page — a phone's way in, whose list has no ⋯.
//
//        looking             not this one            found
//       ((( ▣ )))             ((( ▣ )))                ( ✓ )
//     Mencari paket ini     Bukan paket ini         Paket ketemu
//     Scan resi di …        Teks yang dipindai …    Cocok dengan …
//        (info)              (red, and wrong.wav)    (green)
//
//   ┌ [JNE]  JP0962959299 ⧉ ─────────────────────┐   what to look for on the label: the courier, then the storefront
//   │        JNE                                 │
//   └────────────────────────────────────────────┘
//   ┌ [ S ]  SP-2409-8877 ⧉ ─────────────────────┐
//   │        Melati Official                     │
//   └────────────────────────────────────────────┘
//
// THE SCANNER ALONE IS HEARD — no field (useScannerEvents). To try it without one: copy a number and PASTE (Ctrl + V) with
// the dialog open; what is pasted is taken as one scan.
//
// ⚠ A SCAN ASKS THE SERVER NOTHING, ON PURPOSE (owner): the order is already on screen, so its resi and its order id are
// already known — every scan is compared here, instantly, with nothing to wait for.
export function FindParcelDialog({
  order,
  shops = NO_SHOPS,
  onClose,
}: {
  order: Order | null;
  /** The list's shops by id — the order's storefront is named from them. */
  shops?: ShopNames;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const { couriers } = useShippingCatalogue();
  const [last, setLast] = useState<{ code: string; match: boolean } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const open = order !== null;

  // The order it was last opened for — kept while it closes, so it never empties as it leaves.
  const [shown, setShown] = useState(order);
  if (order && order !== shown) setShown(order);

  // The tracking number typed at create (`receipt_code`). "" when nobody recorded one: the ref and the id still match.
  const resi = shown?.receiptCode.trim() ?? "";
  const ref = shown?.orderExternalRefId.trim() ?? "";
  const id = String(shown?.id ?? "");
  const courier = couriers.find((c) => c.id === shown?.shipmentChannelId);
  const shop = shown ? shops.get(shown.shopId.toString()) : undefined;

  function scan(raw: string) {
    const code = raw.trim();
    if (code === "") return;
    const match = [resi, ref, id].some((value) => value !== "" && value.toUpperCase() === code.toUpperCase());
    beep(match ? "correct" : "wrong");
    setLast({ code, match });
  }

  useScannerEvents(scan, open);

  // A paste is a scan (above).
  const scanned = useRef(scan);
  scanned.current = scan;
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => scanned.current(e.clipboardData?.getData("text") ?? "");
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open]);

  function close() {
    setLast(null);
    onClose();
  }

  const state = last === null ? "looking" : last.match ? "found" : "wrong";
  const palette = { looking: "info", wrong: "error", found: "success" }[state];

  return (
    <DialogSheet
      sheet={phone}
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t("warehouseOrders.find.title")}
      // The words take the focus, not a card's copy button — the scanner's Enter presses nothing.
      initialFocusEl={() => stage.current}
      contentTestId="find-parcel-dialog"
      bodyProps={{ pb: "calc(env(safe-area-inset-bottom) + var(--chakra-spacing-6))" }}
      body={
        <Stack gap="5">
          <Stack ref={stage} tabIndex={-1} outline="none" align="center" gap="5" pt="6" colorPalette={palette} data-testid="find-parcel-stage" data-state={state}>
            {/* Still looking after a wrong one: the scan's icon stays, its ring still pulsing. */}
            <ScanMark stage icon={state === "found" ? Check : ScanLine} pulse={state !== "found"} testId="find-parcel-mark" />
            <Stack
              gap="1"
              align="center"
              textAlign="center"
              maxW="full"
              aria-live="assertive"
              color={last ? "colorPalette.fg" : undefined}
              data-testid={last ? "find-parcel-result" : undefined}
              data-match={last ? String(last.match) : undefined}
            >
              <Text fontSize="lg" fontWeight="bold">
                {t(`warehouseOrders.find.${state === "found" ? "match" : state === "wrong" ? "noMatch" : "looking"}`)}
              </Text>
              <Text fontSize="sm" color={last ? undefined : "fg.muted"}>
                {t(`warehouseOrders.find.${state === "found" ? "matchHint" : state === "wrong" ? "noMatchHint" : "help"}`)}
              </Text>
              {/* Its line is there from the start, so the first scan moves nothing. */}
              <Text fontFamily="mono" fontSize="sm" minH="5" maxW="full" truncate title={last?.code} data-testid="find-parcel-code">
                {last?.code}
              </Text>
            </Stack>
          </Stack>

          {/* WHAT IS BEING LOOKED FOR — the numbers printed on the label, big enough to read from the pile. */}
          <Stack gap="3">
            <IdentityCard
              testId="find-parcel-courier"
              picture={<Picture>{courier && courierLogo(courier.code) ? <BrandLogo courier={courier.code} size="lg" /> : <Icon as={Truck} boxSize="6" />}</Picture>}
              title={resi ? <CopyText value={resi} mono fontSize="lg" maxW="full" testId="find-parcel-resi" /> : <Text fontSize="lg" data-testid="find-parcel-resi">—</Text>}
              under={
                <Text color="fg.muted" truncate>
                  {courier?.name ?? (shown && shown.shipmentChannelId > 0n ? `#${shown.shipmentChannelId}` : "—")}
                </Text>
              }
            />
            <IdentityCard
              testId="find-parcel-shop"
              picture={<Picture>{shop && marketplaceLogo(shop.marketplace) ? <BrandLogo marketplace={shop.marketplace} size="lg" /> : <Icon as={Store} boxSize="6" />}</Picture>}
              // An order with no marketplace number is known by ours.
              title={<CopyText value={ref || id} display={ref ? undefined : `#${id}`} mono fontSize="lg" maxW="full" testId="find-parcel-ref" />}
              under={
                <Text color="fg.muted" truncate>
                  {shop?.name ?? "—"}
                </Text>
              }
            />
          </Stack>
        </Stack>
      }
    />
  );
}

/** The card's picture — a logo on its own ground, one size on both cards. */
function Picture({ children }: { children: ReactNode }) {
  return (
    <Flex boxSize="14" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg" borderWidth="1px" color="fg.muted">
      {children}
    </Flex>
  );
}
