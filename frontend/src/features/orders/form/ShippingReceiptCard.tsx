import { Card, Field, Input, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { ReceiptDropField, hasReceipt } from "../../../components/orders/ReceiptUpload";
import type { ReceiptValue } from "../../../components/orders/ReceiptUpload";
import { ShipmentChannelSelect } from "../../../components/pickers/ShipmentChannelSelect";
import type { LabelResult } from "../../shipment/receiptCheck";

// THE RECEIPT FILE COMES FIRST, AND THE TWO NUMBERS IT CARRIES SIT BESIDE IT (owner).
//
// The receipt file — the slip the marketplace prints, or a photo of the courier's — is ONE document
// carrying BOTH the storefront's order id and the courier's tracking number. Until now this screen had
// them three cards apart — the id near the top, the courier and the resi at the bottom inside
// Customer Information — and the file itself was nowhere at all, because a receipt is a private
// document only the order's detail page ever reads back. So
// the person typing had the receipt file open in another window and copied one number into the top
// of the form and the other into the bottom.
//
// ⚠ LEFT IS THE SOURCE, RIGHT IS WHAT IS READ OFF IT. The reading order carries the relationship on
// its own; an arrow or a sentence explaining that these three belong together would be chrome doing
// what the layout already does.
//
// It composes `ReceiptDropField` and `ShipmentChannelSelect` rather than `ShippingReceipt`, whose one
// contribution is the vertical stack this card exists to replace.

interface ShippingReceiptCardProps {
  teamId: bigint;
  receipt: ReceiptValue;
  onReceiptChange: (value: ReceiptValue) => void;
  /** The picked file, as its upload starts (`null` if it fails) — what the label check reads. */
  onReceiptFile?: (file: File | null) => void;
  /** The storefront's own id for the order — printed on the same receipt file. */
  orderRefId: string;
  onOrderRefIdChange: (value: string) => void;
  /** The courier's tracking number, raw: what is typed is what is stored. */
  trackingCode: string;
  onTrackingCodeChange: (value: string) => void;
  /** The courier — a shipment channel's ID (shipment-channel-is-an-id-into-shipment-service), never a code or a name.
   * 0n = none picked. */
  shipmentChannelId: bigint;
  onShipmentChannelChange: (channelId: bigint) => void;
  /**
   * Mark the courier REQUIRED — the red `*` and the hint under the field (no-order-without-a-courier,
   * the-courier-required-look-is-accepted). The order form passes it; the server refuses an order with no courier either
   * way.
   */
  courierRequired?: boolean;
  /** True once the file has been read and something was filled in from it. */
  filledFromFile?: boolean;
  /** What the label check made of the file — `undefined` while unread, or when it was not checked. */
  scanResult?: LabelResult;
}

// WHAT THE CHECK SAYS ABOUT A FILE IT COULD NOT READ NUMBERS FROM — only where the person can act on
// it. An UNKNOWN label says nothing (a-label-outcome-is-a-result-not-an-error): it is a real label the
// reader has not learned, and the person types the numbers exactly as before the check existed.
const SCAN_NOTICES: ReadonlySet<LabelResult> = new Set<LabelResult>([
  "multipleLabels",
  "notShippingLabel",
  "unreadable",
]);

export function ShippingReceiptCard({
  teamId,
  receipt,
  onReceiptChange,
  orderRefId,
  onOrderRefIdChange,
  trackingCode,
  onTrackingCodeChange,
  shipmentChannelId,
  onShipmentChannelChange,
  courierRequired = false,
  filledFromFile,
  scanResult,
  onReceiptFile,
}: ShippingReceiptCardProps) {
  const { t } = useTranslation();

  const attached = hasReceipt(receipt);
  // THE PAIR, CHECKED GENTLY. A receipt file on screen with one of its two numbers still blank is
  // usually something forgotten — but never an error: a phone order has numbers and no file, and a
  // file often arrives before anybody has typed anything.
  const missingHalf = attached && (orderRefId.trim() === "" || trackingCode.trim() === "");

  // ⚠ NO FORMAT CHECK on either number (the-form-does-not-check-number-formats): a table written from what we had
  // seen warned on real J&T numbers. When the label is attached, the receipt file check reads both numbers off it.

  return (
    // `data-scan-result` says the check has ANSWERED, even when its answer shows nothing — what a
    // story waits on before asserting that nothing appeared.
    <Card.Root data-testid="order-create-receipt-card" data-scan-result={scanResult ?? "none"}>
      <Card.Header>
        <Card.Title>{t("orderForm.resi.title")}</Card.Title>
        <Card.Description>{t("orderForm.resi.help")}</Card.Description>
      </Card.Header>

      <Card.Body>
        <SimpleGrid columns={{ base: 1, md: 2 }} gap="card" alignItems="start">
          {/* ── THE RECEIPT FILE ───────────────────────────────────────────────────────────────── */}
          <Field.Root>
            <Field.Label>{t("orders.editReceipt.file")}</Field.Label>
            {/* THE RESI AS A FIELD, the restock form's a size up — dropped on or picked into; one height whatever the file, so
                a portrait label and a wide slip leave the card as tall as it was. Its preview and its name open the file. */}
            <ReceiptDropField
              teamId={teamId}
              value={receipt}
              onChange={onReceiptChange}
              onFile={onReceiptFile}
              size="lg"
              testId="order-create-receipt"
            />
            <Field.HelperText>{t("orders.receiptHelp")}</Field.HelperText>
          </Field.Root>

          {/* ── WHAT IS PRINTED ON IT ──────────────────────────────────────────────────────────── */}
          <Stack gap="card">
            {/* REQUIRED (an-order-ref-is-required-by-the-rpc): the request is refused without it. */}
            <Field.Root required data-jump="ref">
              <Field.Label>
                {t("orders.orderExternalRefId")}
                <Field.RequiredIndicator />
              </Field.Label>
              <Input
                value={orderRefId}
                maxLength={128}
                placeholder={t("orders.orderExternalRefIdPlaceholder")}
                data-testid="order-external-ref-id"
                onChange={(e) => onOrderRefIdChange(e.target.value)}
              />
            </Field.Root>

            <Field.Root>
              <Field.Label>{t("orderForm.resi.trackingNumber")}</Field.Label>
              {/* RAW. What is typed is what is stored: it is pasted into the courier's tracking box,
                  and one we have "tidied" is one that comes back not found. */}
              <Input
                value={trackingCode}
                placeholder={t("orders.receiptCodePlaceholder")}
                data-testid="order-receipt-code"
                onChange={(e) => onTrackingCodeChange(e.target.value)}
              />
            </Field.Root>

            {/* THE COURIER (no-order-without-a-courier): seeded from the draft when the app converted one. Marked
                required on the order form (the-courier-required-look-is-accepted). */}
            <Field.Root
              required={courierRequired}
              invalid={courierRequired && shipmentChannelId === 0n}
              data-testid="order-create-courier-field"
              data-jump="courier"
            >
              <Field.Label>
                {t("orders.shipping")}
                {courierRequired && <Field.RequiredIndicator />}
              </Field.Label>
              <ShipmentChannelSelect value={shipmentChannelId} onChange={onShipmentChannelChange} />
              {courierRequired && shipmentChannelId === 0n && (
                <Field.ErrorText data-testid="order-create-courier-required">{t("orderForm.courierRequired")}</Field.ErrorText>
              )}
            </Field.Root>

            <Text fontSize="xs" color={missingHalf ? "warning.fg" : "fg.muted"} data-testid="order-create-resi-hint">
              {missingHalf ? t("orderForm.resi.halfMissing") : t("orderForm.resi.bothPrinted")}
            </Text>

            {/* WHAT THE FILE FILLED IN — said out loud, because a box that filled itself looks
                exactly like a box somebody typed, and only one of the two should be trusted without
                a second look. */}
            {filledFromFile && (
              <Text fontSize="xs" color="fg.muted" data-testid="order-create-scan-filled">
                {t("orderForm.resi.filledFromFile")}
              </Text>
            )}

            {/* WHAT THE FILE IS NOT — a warning, never a refusal: the file stays attached, and the
                person decides whether it is the one they meant. */}
            {scanResult && SCAN_NOTICES.has(scanResult) && (
              <Text fontSize="xs" color="warning.fg" data-testid="order-create-scan-notice" data-result={scanResult}>
                {t(`orderForm.resi.scan.${scanResult}`)}
              </Text>
            )}
          </Stack>
        </SimpleGrid>
      </Card.Body>
    </Card.Root>
  );
}
