import { useTranslation } from "react-i18next";
import { HStack, Icon, Stack, Text, Timeline } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, FilePlus2, PackageCheck, PackageOpen, PackageX, Pencil } from "lucide-react";

import type { DateOrder } from "../../../components/chrome/DateSortToggle";
import { TimelineHead, useWideTimeline } from "../../../components/chrome/TimelineHead";
import { AwaitingStep, CENTRED, LAST_GAP, StepLines, TrailSteps } from "../../../features/restock/RestockTimeline";
import type { TrailEntry } from "../../../features/restock/RestockTimeline";
import { InboundStatusBadge } from "../../../features/restockResolution/ResolutionSection";
import type { InboundParcel, InboundStatus, ReshippingLog } from "../../../features/restockResolution/resolutions";
import { useActors } from "../../../features/users/queries";
import type { PublicUser } from "../../../gen/warehouse/user/v1/user_pb";

const STATUS_LOOK: Record<InboundStatus, { icon: LucideIcon; titleKey: string; palette: string }> = {
  ON_THE_WAY: { icon: FilePlus2, titleKey: "restockResolution.inbound.trail.created", palette: "blue" },
  ARRIVED: { icon: PackageOpen, titleKey: "restock.timeline.arrived", palette: "orange" },
  RECEIVED: { icon: PackageCheck, titleKey: "restock.timeline.accepted", palette: "green" },
  LOST: { icon: PackageX, titleKey: "restock.timeline.lost", palette: "red" },
};

const AWAITING: Partial<Record<InboundStatus, string>> = {
  ON_THE_WAY: "restock.timeline.awaitingSign",
  ARRIVED: "restock.timeline.awaitingCount",
};

function lookOf(log: ReshippingLog): { icon: LucideIcon; titleKey: string; palette?: string } {
  if (log.kind === "RESI_EDIT") return { icon: Pencil, titleKey: "restockResolution.inbound.trail.resiEdited" };
  if (log.kind === "PRICE_EDIT") return { icon: Pencil, titleKey: "restockResolution.inbound.trail.pricesEdited" };

  return STATUS_LOOK[log.to];
}

// THE RESHIPPING'S TRAIL, drawn as every history is (every-history-is-drawn-as-the-restocks) and in the restock's words —
// Tiba, Terima and Hilang are the same steps. The seller's *Ubah Resi* and *Ubah Harga* are rows of it too; a warehouse
// reads that the price was edited, never the figures.
export function ReshippingTimeline({ parcel, order }: { parcel: InboundParcel; order: DateOrder }) {
  const { t } = useTranslation();
  const actors = useActors(parcel.logs.map((log) => log.actorUserId));
  const [measure, wide] = useWideTimeline<HTMLDivElement>();
  const awaiting = AWAITING[parcel.status];

  const entries: TrailEntry[] = [
    ...parcel.logs.map(
      (log): TrailEntry => ({
        key: log.id.toString(),
        draw: (first, last) => <Step log={log} actor={actors.data?.get(log.actorUserId.toString())} first={first} last={last} wide={wide} />,
      }),
    ),
    ...(awaiting
      ? [
          {
            key: "awaiting",
            draw: (first: boolean, last: boolean) => (
              <AwaitingStep first={first} last={last} title={t(awaiting)} testId="inbound-trail-awaiting" />
            ),
          },
        ]
      : []),
  ];

  return (
    <Timeline.Root ref={measure} size="lg" variant="subtle" css={LAST_GAP} data-testid="inbound-trail" data-order={order}>
      <TrailSteps entries={entries} order={order} />
    </Timeline.Root>
  );
}

function Step({ log, actor, first, last, wide }: { log: ReshippingLog; actor?: PublicUser; first: boolean; last: boolean; wide: boolean }) {
  const { t } = useTranslation();
  const look = lookOf(log);
  const testId = `inbound-trail-${log.kind === "STATUS" ? log.to.toLowerCase() : log.kind.toLowerCase()}`;
  const fallback = log.actorUserId > 0n ? t("customShipment.userRef", { id: log.actorUserId.toString() }) : undefined;
  // Tiba's and Terima's description is the server's own summary of what the page already shows; an edit's *old → new* and
  // Hilang's reason are nowhere else.
  const says = log.kind === "RESI_EDIT" || log.kind === "PRICE_EDIT" || log.to === "LOST" ? log.description : "";

  return (
    <Timeline.Item data-testid={testId} data-kind={log.kind}>
      <Timeline.Connector {...CENTRED}>
        <StepLines first={first} last={last} />
        <Timeline.Indicator colorPalette={look.palette} color={look.palette ? "colorPalette.fg" : "fg.muted"}>
          <Icon as={look.icon} boxSize="4" />
        </Timeline.Indicator>
      </Timeline.Connector>
      {/* minW="0" down the chain, so a narrow phone wraps a step instead of pushing it past the screen's edge. */}
      <Timeline.Content flex="1" minW="0">
        <Stack gap="1" minW="0">
          <TimelineHead at={log.atUnix} user={actor} name={actor ? undefined : fallback} isOverride={log.isOverride} wide={wide} testId={testId} />
          <HStack gap="2" wrap="wrap">
            <Timeline.Title>{t(look.titleKey)}</Timeline.Title>
            <HStack gap="1" wrap="wrap">
              {log.kind === "STATUS" && log.from && (
                <>
                  <InboundStatusBadge status={log.from} plain />
                  <Icon as={ArrowRight} boxSize="3" color="fg.muted" />
                </>
              )}
              <InboundStatusBadge status={log.to} plain />
            </HStack>
          </HStack>
          {says && (
            <Text fontSize="xs" color="fg.muted" whiteSpace="pre-wrap" wordBreak="break-word" data-testid={`${testId}-description`}>
              {says}
            </Text>
          )}
        </Stack>
      </Timeline.Content>
    </Timeline.Item>
  );
}
