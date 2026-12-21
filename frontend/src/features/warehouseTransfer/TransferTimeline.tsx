import { useState } from "react";
import { useTranslation } from "react-i18next";
import { create } from "@bufbuild/protobuf";
import { Card, Flex, HStack, Icon, Stack, Text, Timeline } from "@chakra-ui/react";
import {
  ArrowRight,
  Ban,
  ClipboardCheck,
  ClipboardPen,
  Clock,
  FilePlus2,
  PackageCheck,
  PackageOpen,
  PackageX,
  Pencil,
  Truck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type {
  WarehouseTransfer,
  WarehouseTransferLog,
} from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import {
  WarehouseTransferLogSchema,
  WarehouseTransferStatus as S,
} from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import type { ReceivedCountCorrection } from "../../gen/warehouse/inventory/v1/received_count_pb";
import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { useTransferActors } from "./queries";
import { WarehouseTransferStatusBadge } from "../../components/badges/WarehouseTransferStatusBadge";
import { TimelineHead, useWideTimeline } from "../../components/chrome/TimelineHead";
import { trailOf } from "../receivedCount/corrections";
import { AwaitingStep, CENTRED, CorrectionStep, LAST_GAP, StepLines, TrailSteps } from "../restock/RestockTimeline";
import type { TrailEntry } from "../restock/RestockTimeline";
import { type DateOrder, DateSortToggle } from "../../components/chrome/DateSortToggle";
import { useIsMobile } from "../../layouts/shell";

// THE TRAIL — `transfer.logs`, oldest first (every-transfer-status-change-is-logged). People from three teams move one
// transfer — the selling team, Warehouse A, Warehouse B — and this is where "who declared it lost" and "when did A ship"
// are read. Who did it is resolved by id at read time, never a snapshot. KOREKSI JUMLAH TERIMA's rows sit in the same
// trail, by time (`transfer.count_corrections`) — their own kind, never a status row.
//
// DRAWN AS THE RESTOCK'S (a-timeline-step-is-headed-by-its-date-and-person): when and who first, then what was done, then why,
// small; the icon at the middle of its step, the line running icon to icon. `bare` — inside a section that is already a card.

type Kind = "created" | "edit" | "status";

function kindOf(log: WarehouseTransferLog): Kind {
  if (log.fromStatus === S.UNSPECIFIED) return "created";
  if (log.fromStatus === log.toStatus) return "edit";

  return "status";
}

const STATUS_LOOK: Partial<Record<S, { icon: LucideIcon; titleKey: string; palette: string }>> = {
  [S.PROCESS]: { icon: ClipboardCheck, titleKey: "warehouseTransfer.timeline.process", palette: "purple" },
  [S.SHIPPED]: { icon: Truck, titleKey: "warehouseTransfer.timeline.shipped", palette: "cyan" },
  [S.ARRIVED]: { icon: PackageOpen, titleKey: "warehouseTransfer.timeline.arrived", palette: "orange" },
  [S.ACCEPTED]: { icon: PackageCheck, titleKey: "warehouseTransfer.timeline.accepted", palette: "green" },
  [S.LOST]: { icon: PackageX, titleKey: "warehouseTransfer.timeline.lost", palette: "red" },
  [S.CANCELLED]: { icon: Ban, titleKey: "warehouseTransfer.timeline.cancelled", palette: "gray" },
};

function lookOf(log: WarehouseTransferLog): { icon: LucideIcon; titleKey: string; palette?: string } {
  switch (kindOf(log)) {
    case "created":
      return { icon: FilePlus2, titleKey: "warehouseTransfer.timeline.created" };
    case "edit":
      return { icon: Pencil, titleKey: "warehouseTransfer.timeline.edited" };
    default:
      return STATUS_LOOK[log.toStatus] ?? { icon: Clock, titleKey: "warehouseTransfer.timeline.changed" };
  }
}

// The step that has NOT happened yet, while it still can — the honest end of the sequence rather than a dead stop.
const AWAITING: Partial<Record<S, string>> = {
  [S.CREATED]: "warehouseTransfer.timeline.awaitingProcess",
  [S.PROCESS]: "warehouseTransfer.timeline.awaitingShip",
  [S.SHIPPED]: "warehouseTransfer.timeline.awaitingArrival",
  [S.ARRIVED]: "warehouseTransfer.timeline.awaitingCount",
};

export function TransferTimeline({
  transfer,
  bare = false,
  order: given,
}: {
  transfer: WarehouseTransfer;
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
  const [measure, wide] = useWideTimeline<HTMLDivElement>();
  const actors = useTransferActors([
    ...transfer.logs.map((log) => log.actorUserId),
    ...transfer.countCorrections.map((c) => c.actorUserId),
  ]);
  const awaitingKey = AWAITING[transfer.status] ?? "";
  const trail = trailOf(transfer.logs, transfer.countCorrections);
  const nameOf = (c: ReceivedCountCorrection) => transfer.items.find((item) => item.id === c.itemId)?.name ?? "";

  // Oldest first, the awaited step after the last — then in the order picked.
  const entries: TrailEntry[] = [
    ...trail.map((step, i): TrailEntry =>
      step.kind === "log"
        ? {
            key: step.log.id > 0n ? step.log.id.toString() : `i${i}`,
            draw: (first, last) => (
              <LogStep log={step.log} actor={actors.data?.get(step.log.actorUserId.toString())} first={first} last={last} wide={wide} />
            ),
          }
        : {
            key: `c${step.correction.id}`,
            draw: (first, last) => (
              <LogStep
                log={correctionLog(step.correction)}
                actor={actors.data?.get(step.correction.actorUserId.toString())}
                first={first}
                last={last}
                wide={wide}
                correction={step.correction}
                productName={nameOf(step.correction)}
              />
            ),
          },
    ),
    ...(awaitingKey
      ? [
          {
            key: "awaiting",
            draw: (first: boolean, last: boolean) => (
              <AwaitingStep first={first} last={last} title={t(awaitingKey)} testId="transfer-timeline-awaiting" />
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
          data-testid={bare ? "transfer-detail-timeline" : undefined}
          data-order={order}
        >
          <TrailSteps entries={entries} order={order} />
        </Timeline.Root>
  );

  if (bare) return steps;

  // ITS OWN CARD (the selling team's page): titled, the date order at the title's right end.
  return (
    <Card.Root maxW="full" overflow="hidden" data-testid="transfer-detail-timeline">
      <Card.Header>
        {/* A phone's segmented order goes under the title, across the card. */}
        <Flex align="center" gap="2" direction={isMobile ? "column" : "row"} alignItems={isMobile ? "stretch" : "center"}>
          <Card.Title flex="1">{t("warehouseTransfer.timeline.title")}</Card.Title>
          {given === undefined && <DateSortToggle order={order} onChange={setOwn} testId="transfer-timeline-sort" />}
        </Flex>
      </Card.Header>
      <Card.Body>{steps}</Card.Body>
    </Card.Root>
  );
}

// A correction's row drawn by the trail's own step: its person, Root stamp and time — on an accepted transfer.
function correctionLog(c: ReceivedCountCorrection): WarehouseTransferLog {
  return create(WarehouseTransferLogSchema, {
    id: c.id,
    fromStatus: S.ACCEPTED,
    toStatus: S.ACCEPTED,
    actorUserId: c.actorUserId,
    atUnix: c.atUnix,
    isOverride: c.isOverride,
  });
}

function LogStep({
  log,
  actor,
  first,
  last,
  wide,
  correction,
  productName = "",
}: {
  log: WarehouseTransferLog;
  actor?: PublicUser;
  first: boolean;
  last: boolean;
  /** The timeline's width — the long date or the short one (TimelineHead). */
  wide: boolean;
  /** The received-count correction this row stands for — its own kind, never a status row. */
  correction?: ReceivedCountCorrection;
  productName?: string;
}) {
  const { t } = useTranslation();
  const kind = correction ? "correction" : kindOf(log);
  const look = correction ? { icon: ClipboardPen, titleKey: "", palette: "orange" } : lookOf(log);
  const fallback = log.actorUserId > 0n ? t("warehouseTransfer.table.userRef", { id: log.actorUserId.toString() }) : "";
  // A correction's row id is its own table's — kept apart from the trail's ids.
  const testId = correction ? `transfer-timeline-c${correction.id}` : `transfer-timeline-${log.id}`;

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
            noDate={t("warehouseTransfer.timeline.noDate")}
            user={actor}
            name={actor ? undefined : fallback || undefined}
            isOverride={log.isOverride}
            wide={wide}
            testId={testId}
          />
          {correction ? (
            <CorrectionStep correction={correction} productName={productName} testId={testId} />
          ) : (
            <HStack gap="2" wrap="wrap">
              <Timeline.Title>{t(look.titleKey)}</Timeline.Title>
              {kind === "status" ? (
                <HStack gap="1" wrap="wrap" data-testid={`${testId}-move`}>
                  <WarehouseTransferStatusBadge status={log.fromStatus} />
                  <Icon as={ArrowRight} boxSize="3" color="fg.muted" />
                  <WarehouseTransferStatusBadge status={log.toStatus} />
                </HStack>
              ) : (
                <WarehouseTransferStatusBadge status={log.toStatus} />
              )}
            </HStack>
          )}
          {!correction && kind !== "created" && log.description && (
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
        </Stack>
      </Timeline.Content>
    </Timeline.Item>
  );
}
