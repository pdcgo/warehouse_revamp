import { useTranslation } from "react-i18next";
import { HStack, Icon, Stack, Text, Timeline } from "@chakra-ui/react";
import {
  ArrowRight,
  BadgeCheck,
  Ban,
  ClipboardCheck,
  Clock,
  FilePlus2,
  Package,
  PackageCheck,
  PackageX,
  RotateCcw,
  ShoppingBasket,
  TriangleAlert,
  Truck,
  Undo2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { Order, OrderTimelineLog } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import type { PublicUser } from "../../../gen/warehouse/user/v1/user_pb";
import { orderStatusMeta } from "../../../components/badges/OrderStatusBadge";
import type { DateOrder } from "../../../components/chrome/DateSortToggle";
import { SectionEmpty } from "../../../components/chrome/DetailSection";
import { TimelineHead, useWideTimeline } from "../../../components/chrome/TimelineHead";
import { OrderSideBadge } from "../../../features/orders/OrderSideBadge";
import { statusLogs, timelineSlug, timelineTitleKey } from "../../../features/orders/timelineLogs";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";
import { AwaitingStep, CENTRED, LAST_GAP, StepLines, type TrailEntry, TrailSteps } from "../../../features/restock/RestockTimeline";
import { useActors } from "../../../features/users/queries";

// THE TRAIL — every status the order went through, the return's own steps the last of them, drawn as the restock's
// (every-history-is-drawn-as-the-restocks): when, who and for which side, then what was done and the move itself, then
// why, small. While the parcel is still coming the step not taken yet ends the trail, muted.

const ICON: Partial<Record<OrderStatus, LucideIcon>> = {
  [OrderStatus.PENDING]: FilePlus2,
  [OrderStatus.PROCESSED]: ClipboardCheck,
  [OrderStatus.PICKED]: ShoppingBasket,
  [OrderStatus.PACKED]: Package,
  [OrderStatus.SHIPPING]: Truck,
  [OrderStatus.SHIPPED]: Truck,
  [OrderStatus.COMPLETED]: BadgeCheck,
  [OrderStatus.PROBLEM]: TriangleAlert,
  [OrderStatus.LOST]: PackageX,
  [OrderStatus.RETURN]: Undo2,
  [OrderStatus.RETURN_COMPLETED]: PackageCheck,
  [OrderStatus.CANCEL]: Ban,
};

export function ReturnTimeline({ order, dateOrder }: { order: Order; dateOrder: DateOrder }) {
  const { t } = useTranslation();
  const steps = statusLogs(order.timelineLogs);
  const actors = useActors(steps.map((log) => log.actorId));
  const [measure, wide] = useWideTimeline<HTMLDivElement>();
  const awaiting = order.status === OrderStatus.RETURN;

  if (steps.length === 0) {
    return <SectionEmpty>{t("orderDetail.timeline.empty")}</SectionEmpty>;
  }

  // Oldest first, the awaited step after the last — then in the order picked.
  const entries: TrailEntry[] = [
    ...steps.map(
      (log, i): TrailEntry => ({
        key: log.id > 0n ? log.id.toString() : `i${i}`,
        draw: (first, last) => (
          <Step
            log={log}
            index={i}
            before={steps[i - 1]?.status}
            actor={actors.data?.get(log.actorId.toString())}
            first={first}
            last={last}
            wide={wide}
          />
        ),
      }),
    ),
    ...(awaiting
      ? [
          {
            key: "awaiting",
            draw: (first: boolean, last: boolean) => (
              <AwaitingStep
                first={first}
                last={last}
                title={t("orders.timeline.awaitingReturn")}
                testId="warehouse-order-timeline-awaiting"
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <Timeline.Root
      ref={measure}
      size="lg"
      variant="subtle"
      css={LAST_GAP}
      data-testid="warehouse-order-timeline"
      data-order={dateOrder}
    >
      <TrailSteps entries={entries} order={dateOrder} />
    </Timeline.Root>
  );
}

function Step({
  log,
  index,
  before,
  actor,
  first,
  last,
  wide,
}: {
  log: OrderTimelineLog;
  /** Its place among the status rows — a `pending` past the first is a hand-back (timelineTitleKey). */
  index: number;
  /** The status it moved from; undefined on the first. */
  before?: OrderStatus;
  actor?: PublicUser;
  first: boolean;
  last: boolean;
  /** The timeline's width — the long date or the short one (TimelineHead). */
  wide: boolean;
}) {
  const { t } = useTranslation();
  const testId = `order-timeline-${timelineSlug(log)}`;
  const handedBack = log.status === OrderStatus.PENDING && index > 0;
  const fallback = log.actorId > 0n ? t("orders.timeline.userRef", { id: log.actorId.toString() }) : undefined;

  return (
    <Timeline.Item data-testid={testId}>
      <Timeline.Connector {...CENTRED}>
        <StepLines first={first} last={last} />
        <Timeline.Indicator colorPalette={orderStatusMeta(log.status)?.color} color="colorPalette.fg">
          <Icon as={handedBack ? RotateCcw : (ICON[log.status] ?? Clock)} boxSize="4" />
        </Timeline.Indicator>
      </Timeline.Connector>
      {/* minW="0" down the chain, so a narrow phone wraps a step instead of pushing it past the screen's edge. */}
      <Timeline.Content flex="1" minW="0">
        <Stack gap="1" minW="0">
          <TimelineHead
            at={log.createdAtUnix}
            user={actor}
            name={actor ? undefined : fallback}
            isOverride={log.isOverride}
            side={<OrderSideBadge from={log.from} />}
            wide={wide}
            testId={testId}
          />
          <HStack gap="2" wrap="wrap">
            <Timeline.Title>{t(timelineTitleKey(log, index))}</Timeline.Title>
            <HStack gap="1" wrap="wrap" data-testid={`${testId}-move`}>
              {before !== undefined && before !== log.status && (
                <>
                  <WarehouseStatusBadge status={before} />
                  <Icon as={ArrowRight} boxSize="3" color="fg.muted" />
                </>
              )}
              <WarehouseStatusBadge status={log.status} />
            </HStack>
          </HStack>
          {log.forced && (
            <Text fontSize="xs" color="fg.muted" data-testid={`${testId}-forced`}>
              {t("orders.timeline.forcedNoActor")}
            </Text>
          )}
          {log.note && (
            <Text
              fontSize="xs"
              color="fg.muted"
              whiteSpace="pre-wrap"
              wordBreak="break-word"
              data-testid={`${testId}-note`}
            >
              {log.note}
            </Text>
          )}
        </Stack>
      </Timeline.Content>
    </Timeline.Item>
  );
}
