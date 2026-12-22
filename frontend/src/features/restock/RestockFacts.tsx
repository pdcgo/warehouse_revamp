import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box, Flex, HStack, SimpleGrid, Separator, Stack, StackSeparator, Text } from "@chakra-ui/react";
import {
  CalendarPlus,
  HandCoins,
  ImageIcon,
  PackageOpen,
  Store,
  Truck,
  type LucideIcon,
} from "lucide-react";

import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { committedValue, courierCharge, goodsTotal } from "./summary";
import { PhotoView } from "./PhotoView";
import { ReceiptPhoto } from "./ReceiptPhoto";
import { useFinancialAccount } from "../financialAccount/queries";
import { AccountCard } from "../financialAccount/AccountCard";
import { useShipmentChannelsByIds } from "../shipment/queries";
import { paymentTypeLabel } from "../../components/pickers/PaymentTypeSelect";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { Fact } from "../../components/chrome/DetailSection";
import { InfoFact } from "../../components/chrome/InfoFact";
import { formatUnixDateTime } from "../../lib/datetime";
import { formatRupiahNumber } from "../../lib/money";

// THE RECORD, SECTION BY SECTION — the content of a restock page's sections (the-restock-detail-is-the-product-pages-shape),
// for both sides of it: the selling team's page and the warehouse's
// (the-warehouse-restock-detail-follows-the-screen-rules). Each answers one question:
//
//   Kiriman     — where it is going (the selling side) or where it is coming from (the warehouse's), and how: the courier,
//                 the photo of the label, when it was raised and when it arrived (the-receipt-is-the-tracking-number).
//   Pembayaran  — goods plus shipping, the TOTAL, nothing else (the-couriers-charge-stays-out-of-total) — and, on the
//                 selling side only, which account paid (a-restock-names-its-paying-account): the warehouse cannot read the
//                 selling team's accounts, and they are its purchase terms.
//   Ongkir COD  — once accepted, what the WAREHOUSE paid the courier at the door, owed back by the selling team
//                 (the-warehouse-cost-is-the-couriers-charge-at-the-door) — and, before that, the one it noted at Tandai
//                 Tiba, said as noted: final at Terima (the-courier-charge-is-noted-at-tiba-and-final-at-terima). Its own
//                 section, never a line under the total.
//
// The order id and the tracking number are not facts here: they are the page's TITLE (RestockTitleRow).

/** The other party of a restock as a fact — the selling side's destination, the warehouse side's sender. */
export interface RestockParty {
  label: string;
  name: string;
  testId: string;
}

export function DeliveryFacts({
  request,
  teamId,
  opensAs,
  party,
  narrow = false,
  asList = false,
  withCourierCharge = false,
  courierChargeFirst = false,
  courierCharge,
}: {
  request: RestockRequest;
  /** The reading team — the scope of the call that mints the label photo's link. */
  teamId: bigint;
  /**
   * How this side opens the label photo, the selling team's document: `owner` (the selling team) or `warehouse` (the
   * warehouse it is going to, through RestockReceiptPhoto) — ReceiptPhoto.
   */
  opensAs: "owner" | "warehouse";
  party: RestockParty;
  /** In a side column — one fact a row, whatever the screen. */
  narrow?: boolean;
  /**
   * A LIST, FOR A PHONE (the-phones-delivery-facts-are-a-list) — one fact a row under a thin line: its icon in a grey
   * square, its name, its value under it in bold. Off, the facts are the desktop's grid.
   */
  asList?: boolean;
  /**
   * THE WAREHOUSE'S OWN ONGKIR, after the courier (the-warehouse-sees-the-ongkir-it-paid) — the charge it paid at the
   * door, as the fact `courierCharge`, which its page gives; none given reads as not yet. The selling team's page keeps
   * it a section of its own, so it leaves this off.
   */
  withCourierCharge?: boolean;
  courierCharge?: ReactNode;
  /**
   * The charge as the FIRST fact rather than after the courier — the selling team's phone, where it is read before
   * anything else about the box (owner, 2026-12-21, the-phones-ongkir-cod-leads-the-delivery-tab).
   */
  courierChargeFirst?: boolean;
}) {
  const { t } = useTranslation();
  const channels = useShipmentChannelsByIds([request.shipmentId]);

  const charge = { key: "charge", label: t("restock.detail.section.courier"), icon: HandCoins, value: courierCharge };
  const facts: { key: string; label: string; icon: LucideIcon; value: ReactNode }[] = [
    ...(withCourierCharge && courierChargeFirst ? [charge] : []),
    {
      key: "party",
      label: party.label,
      icon: Store,
      value: (
        <Text as="span" data-testid={party.testId}>
          {party.name}
        </Text>
      ),
    },
    {
      key: "courier",
      label: t("restock.detail.courier"),
      icon: Truck,
      value: (
        <HStack gap="1.5" data-testid="restock-detail-courier">
          <ShipmentChannelBadge channelId={request.shipmentId} channel={channels.data?.get(request.shipmentId.toString())} />
        </HStack>
      ),
    },
    ...(withCourierCharge && !courierChargeFirst ? [charge] : []),
    {
      key: "photo",
      label: t("restock.detail.receiptPhotoLabel"),
      icon: ImageIcon,
      value: (
        <ReceiptPhoto
          documentId={request.receiptFile}
          teamId={teamId}
          requestId={request.id}
          opensAs={opensAs}
          boxed={asList}
        />
      ),
    },
    {
      key: "created",
      label: t("restock.detail.created"),
      icon: CalendarPlus,
      value: formatUnixDateTime(request.createdAtUnix),
    },
    {
      key: "arrived",
      label: t("restock.detail.arrivedAt"),
      icon: PackageOpen,
      value:
        request.arrivedAtUnix > 0n ? (
          <Text as="span" data-testid="restock-detail-arrived-at">
            {formatUnixDateTime(request.arrivedAtUnix)}
          </Text>
        ) : undefined,
    },
  ];

  if (asList) {
    return (
      <Stack gap="3" separator={<StackSeparator />} data-testid="restock-detail-facts-list">
        {facts.map((fact) => (
          <InfoFact key={fact.key} label={fact.label} icon={fact.icon}>
            {fact.value}
          </InfoFact>
        ))}
      </Stack>
    );
  }

  return (
    <SimpleGrid columns={narrow ? 1 : { base: 1, sm: 2 }} gap="card">
      {facts.map((fact) => (
        <Fact key={fact.key} label={fact.label}>
          {fact.value}
        </Fact>
      ))}
    </SimpleGrid>
  );
}

/**
 * WHICH ACCOUNT PAID, AS ITS IDENTITY (owner, 2026-12-21, the-paying-account-is-an-identity) — the selling side's line,
 * read from its own accounts: a card as the restock's identity card is drawn — its kind's icon in a tile, the account's
 * name, and under it its provider and the number's last four.
 *
 *   ┌──────────────────────────────────────────┐
 *   │ [🏦]  BCA Operasional                     │
 *   │       [BCA] •••7890                       │
 *   └──────────────────────────────────────────┘
 *
 * A restock raised before paying accounts names a payment TYPE instead — read-only history, said as it was.
 */
function PaidFrom({ request, teamId }: { request: RestockRequest; teamId: bigint }) {
  const { t } = useTranslation();
  const account = useFinancialAccount(teamId, request.financeAccountId);
  const found = account.data ?? undefined;

  return (
    <>
      <Fact label={t("restock.detail.paidFrom")}>
        {request.financeAccountId > 0n ? (
          <Box mt="1">
            <AccountCard
              account={found}
              name={found?.name ?? t("restock.detail.accountRef", { id: request.financeAccountId.toString() })}
              testId="restock-detail-paid-from-card"
              nameTestId="restock-detail-paid-from"
              numberTestId="restock-detail-paid-from-number"
            />
          </Box>
        ) : (
          <Text as="span" data-testid="restock-detail-paid-from">
            {paymentTypeLabel(t, request.paymentType) || "—"}
          </Text>
        )}
      </Fact>

      <Separator />
    </>
  );
}

/**
 * SMALL, A RECEIPT (owner,
 * payment-is-a-receipt-on-the-right): which account — `teamId` given, the selling side — then the lines with their
 * figures held right, the total last.
 */
export function PaymentFacts({
  request,
  teamId,
  large = false,
}: {
  request: RestockRequest;
  teamId?: bigint;
  /** A phone's Pembayaran tab: the figures a size up, the total two (owner, 2026-12-21). */
  large?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <Stack gap={large ? "3" : "2"} fontSize="sm">
      {teamId !== undefined && <PaidFrom request={request} teamId={teamId} />}

      {/* Goods + shipping = the total, and the total is what the paying account was charged. */}
      <MoneyLine label={t("restock.detail.subtotal")} value={goodsTotal(request.items)} large={large} testId="restock-detail-subtotal" />
      <MoneyLine label={t("restock.detail.shipping")} value={request.shipmentCost} large={large} testId="restock-detail-shipping" />
      <Separator />
      <Flex justify="space-between" align="center" gap="3" fontWeight="bold">
        <Text>{t("restock.detail.total")}</Text>
        <Text whiteSpace="nowrap" fontSize={large ? "lg" : undefined} data-testid="restock-detail-total">
          {formatRupiahNumber(committedValue(request))}
        </Text>
      </Flex>
    </Stack>
  );
}

// The slip's photo sits under the charge's note (the-detail-pages-show-the-slip-and-the-broken-rack) — the one the
// warehouse kept at Terima, a thumbnail that opens it whole (a-door-photo-is-a-thumbnail-that-opens-whole); none kept,
// none drawn. `slipUrl` is its signed link from the page's RestockDoorPhotos read. `owed` is the page's own line: who owes
// it to whom, from where it is read.
export function CourierChargeFacts({
  request,
  owed,
  slipUrl,
}: {
  request: RestockRequest;
  /** Who owes it to whom, small under it — left out on the selling team's phone (owner, 2026-12-21). */
  owed?: string;
  /** The slip's link — "" when the restock kept no photo of it (or it has not been read yet). */
  slipUrl: string;
}) {
  const { t } = useTranslation();
  const charge = courierCharge(request);

  if (charge <= 0) {
    return (
      <Text fontSize="sm" fontWeight="normal" color="fg.muted" data-testid="restock-detail-courier-charge-none">
        {t("restock.detail.courierChargeNone")}
      </Text>
    );
  }

  return (
    // Only the figure is bold — in a phone's list every value is, and these lines are not the value.
    <Stack gap="1" fontWeight="normal">
      <Text fontSize="md" fontWeight="bold" data-testid="restock-detail-courier-charge">
        {formatRupiahNumber(charge)}
      </Text>
      <Text fontSize="sm" wordBreak="break-word" data-testid="restock-detail-courier-charge-note">
        {request.warehouseAdditionalCostNote}
      </Text>
      {slipUrl && (
        <PhotoView
          url={slipUrl}
          title={t("restock.detail.slipPhoto.title")}
          alt={t("restock.detail.slipPhoto.alt")}
          subject={`#${request.id.toString()}`}
          testId="restock-detail-courier-photo"
        />
      )}
      {owed && (
        <Text fontSize="xs" color="fg.muted" data-testid="restock-detail-courier-charge-owed">
          {owed}
        </Text>
      )}
    </Stack>
  );
}

// A receipt line: the label on the left, the figure held right.
function MoneyLine({ label, value, large = false, testId }: { label: string; value: number; large?: boolean; testId: string }) {
  return (
    <Flex justify="space-between" align="center" gap="3">
      <Text color="fg.muted">{label}</Text>
      <Text whiteSpace="nowrap" fontSize={large ? "md" : undefined} data-testid={testId}>
        {formatRupiahNumber(value)}
      </Text>
    </Flex>
  );
}
