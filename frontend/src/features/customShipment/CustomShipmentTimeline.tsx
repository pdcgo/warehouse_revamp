import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card, Flex, HStack, Icon, Stack, Text, Timeline } from "@chakra-ui/react";
import { ArrowRight, Ban, Clock, FilePlus2, PackageCheck, Pencil, Truck } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { TimelineHead, useWideTimeline } from "../../components/chrome/TimelineHead";
import { formatRupiahNumber } from "../../lib/money";
import { AwaitingStep, CENTRED, LAST_GAP, StepLines, TrailSteps } from "../restock/RestockTimeline";
import type { TrailEntry } from "../restock/RestockTimeline";
import { type DateOrder, DateSortToggle } from "../../components/chrome/DateSortToggle";
import { useIsMobile } from "../../layouts/shell";
import { useActors } from "../users/queries";
import type { CustomShipment, CustomShipmentLog, CustomShipmentStatus } from "./customShipments";
import { noteOfLog } from "./customShipments";
import { CustomShipmentStatusBadge } from "./CustomShipmentBadges";
import { GoodsMissingStep } from "./GoodsMissing";

// THE TRAIL — `shipment.logs`, oldest first, as the transfer's (TransferTimeline): who moved it, when, and from which
// status. People from two teams move one parcel — the selling team creates it, edits its ongkir, cancels it; the
// warehouse picks it and hands it over — and this is where "who handed it over, and what did the courier cost" is read.
// The steps are requested → picked → handed over (its end), or cancelled; the step not taken yet ends the trail, muted,
// while it still can be. The warehouse's *Barang tidak ketemu* note (backlog #88 P6) is a row of its own kind — from = to
// as a cost edit, so its `kind` (never its statuses) says what it is — drawn by GoodsMissingStep.
//
// DRAWN AS THE RESTOCK'S (every-history-is-drawn-as-the-restocks): when and who first, then what was done, then why,
// small; the icon at the middle of its step, the line running icon to icon.

type Kind = "created" | "edit" | "status";

const kindOf = (log: CustomShipmentLog): Kind =>
  log.fromStatus === "NONE" ? "created" : log.kind === "COST_EDIT" || log.fromStatus === log.toStatus ? "edit" : "status";

const STATUS_LOOK: Partial<Record<CustomShipmentStatus, { icon: LucideIcon; titleKey: string; palette: string }>> = {
  PICKED: { icon: PackageCheck, titleKey: "customShipment.timeline.picked", palette: "purple" },
  HANDED_OVER: { icon: Truck, titleKey: "customShipment.timeline.handedOver", palette: "green" },
  CANCELLED: { icon: Ban, titleKey: "customShipment.timeline.cancelled", palette: "gray" },
};

const AWAITING: Partial<Record<CustomShipmentStatus, string>> = {
  REQUESTED: "customShipment.timeline.awaitingPick",
  PICKED: "customShipment.timeline.awaitingHandover",
};

export function CustomShipmentTimeline({
  shipment,
  side,
  bare = false,
  order: given,
}: {
  shipment: CustomShipment;
  side: "selling" | "warehouse";
  /** Inside a section that is already a card — the steps alone, no card and no title (never a card inside a card). */
  bare?: boolean;
  /**
   * The steps' date order, from the page's section (owner, 2026-12-21). Left out, the timeline's own card holds it — the
   * newest first, the toggle at the right of the card's title.
   */
  order?: DateOrder;
}) {
  const { t } = useTranslation();
  const [own, setOwn] = useState<DateOrder>("newest");
  const isMobile = useIsMobile();
  const order = given ?? own;
  const actors = useActors(shipment.logs.map((log) => log.actorUserId));
  const [measure, wide] = useWideTimeline<HTMLDivElement>();
  const awaitingKey = AWAITING[shipment.status] ?? "";

  // Oldest first, the awaited step after the last — then in the order picked.
  const entries: TrailEntry[] = [
    ...shipment.logs.map(
      (log): TrailEntry =>
        log.kind === "GOODS_MISSING"
          ? {
              key: `missing-${log.id}`,
              draw: (first, last) => <GoodsMissingStep note={noteOfLog(log)} shipment={shipment} first={first} last={last} wide={wide} />,
            }
          : {
              key: log.id.toString(),
              draw: (first, last) => (
                <Step
                  log={log}
                  shipment={shipment}
                  side={side}
                  actor={actors.data?.get(log.actorUserId.toString())}
                  first={first}
                  last={last}
                  wide={wide}
                />
              ),
            },
    ),
    ...(awaitingKey
      ? [
          {
            key: "awaiting",
            draw: (first: boolean, last: boolean) => (
              <AwaitingStep first={first} last={last} title={t(awaitingKey)} testId="custom-shipment-timeline-awaiting" />
            ),
          },
        ]
      : []),
  ];

  const steps = (
    <Timeline.Root
      ref={measure}
      size="lg"
      variant="subtle"
      css={LAST_GAP}
      data-testid={bare ? "custom-shipment-timeline" : undefined}
      data-order={order}
    >
      <TrailSteps entries={entries} order={order} />
    </Timeline.Root>
  );

  if (bare) return steps;

  return (
    <Card.Root maxW="full" overflow="hidden" data-testid="custom-shipment-timeline">
      <Card.Header>
        {/* The date order at the title's right end (owner, 2026-12-21). */}
        {/* A phone's segmented order goes under the title, across the card. */}
        <Flex align="center" gap="2" direction={isMobile ? "column" : "row"} alignItems={isMobile ? "stretch" : "center"}>
          <Card.Title flex="1">{t("customShipment.timeline.title")}</Card.Title>
          {given === undefined && <DateSortToggle order={order} onChange={setOwn} testId="custom-shipment-timeline-sort" />}
        </Flex>
      </Card.Header>
      <Card.Body>{steps}</Card.Body>
    </Card.Root>
  );
}

function Step({
  log,
  shipment,
  side,
  actor,
  first,
  last,
  wide,
}: {
  log: CustomShipmentLog;
  shipment: CustomShipment;
  side: "selling" | "warehouse";
  actor?: PublicUser;
  first: boolean;
  last: boolean;
  /** The timeline's width — the long date or the short one (TimelineHead). */
  wide: boolean;
}) {
  const { t } = useTranslation();
  const kind = kindOf(log);
  const look =
    kind === "created"
      ? { icon: FilePlus2, titleKey: "customShipment.timeline.created", palette: "blue" }
      : kind === "edit"
        ? { icon: Pencil, titleKey: "customShipment.timeline.costEdited", palette: undefined }
        : (STATUS_LOOK[log.toStatus] ?? { icon: Clock, titleKey: "customShipment.timeline.changed", palette: undefined });
  const testId = `custom-shipment-timeline-${log.id}`;
  const fallback = log.actorUserId > 0n ? t("customShipment.userRef", { id: log.actorUserId.toString() }) : "";

  // What the handover settled about the courier, said on its own row: the warehouse's cost when it paid (both sides
  // read it — it is the warehouse's own money and the team's debt), else that the team paid; and the resi when typed.
  const handoverFacts =
    kind === "status" && log.toStatus === "HANDED_OVER"
      ? [
          shipment.payer === "NONE"
            ? t("customShipment.payer.none")
            : shipment.payer === "WAREHOUSE"
              ? t("customShipment.timeline.warehousePaid", { amount: formatRupiahNumber(shipment.shippingCost ?? 0) })
              : t(side === "selling" ? "customShipment.timeline.teamPaid" : "customShipment.timeline.teamPaidForWarehouse"),
          shipment.resi ? t("customShipment.timeline.resi", { resi: shipment.resi }) : "",
        ].filter(Boolean)
      : [];

  return (
    <Timeline.Item data-testid={testId} data-kind={kind}>
      <Timeline.Connector {...CENTRED}>
        <StepLines first={first} last={last} />
        <Timeline.Indicator colorPalette={look.palette} color={look.palette ? "colorPalette.fg" : "fg.muted"}>
          <Icon as={look.icon} boxSize="4" />
        </Timeline.Indicator>
      </Timeline.Connector>
      {/* minW="0" down the chain, so a narrow phone wraps a step instead of pushing it past the screen's edge. */}
      <Timeline.Content flex="1" minW="0">
        <Stack gap="1" minW="0">
          <TimelineHead
            at={log.atUnix}
            user={actor}
            name={actor ? undefined : fallback || undefined}
            isOverride={log.isOverride}
            wide={wide}
            testId={testId}
          />
          <HStack gap="2" wrap="wrap">
            <Timeline.Title>{t(look.titleKey)}</Timeline.Title>
            {kind === "status" ? (
              <HStack gap="1" wrap="wrap" data-testid={`${testId}-move`}>
                <CustomShipmentStatusBadge status={log.fromStatus as CustomShipmentStatus} />
                <Icon as={ArrowRight} boxSize="3" color="fg.muted" />
                <CustomShipmentStatusBadge status={log.toStatus} />
              </HStack>
            ) : (
              <CustomShipmentStatusBadge status={log.toStatus} />
            )}
          </HStack>
          {log.description && (
            <Text
              fontSize="xs"
              color="fg.muted"
              whiteSpace="pre-wrap"
              wordBreak="break-word"
              data-testid={`${testId}-description`}
            >
              {log.description}
            </Text>
          )}
          {handoverFacts.map((fact) => (
            <Text key={fact} fontSize="xs" color="fg.muted" wordBreak="break-word" data-testid={`${testId}-fact`}>
              {fact}
            </Text>
          ))}
        </Stack>
      </Timeline.Content>
    </Timeline.Item>
  );
}
