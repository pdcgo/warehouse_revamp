import { Badge, Flex, Icon, Link, Skeleton, Stack, Text } from "@chakra-ui/react";
import type { MouseEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ExternalLink, TriangleAlert } from "lucide-react";

import { Rail } from "../orders/Rail";
import { formatUnixDateShort, formatUnixDateTime, formatUnixTime } from "../../lib/datetime";
import { trackingChipPalette, type TrackingRead } from "./tracking";

// THE TRACKING ON THE ORDER PAGES, AS ACCEPTED (the-biteship-tracking-design-is-accepted, the pictures in accepts/229):
//
//   the chip   the app's Badge, `<latest status> · <time>` — after the resi's ↗ in the same wrapping row, on the
//              seller's Info reference and the warehouse's RESI. It WRAPS under the resi on a narrow column, the time
//              kept (the owner's A; B — a status-only chip — was not taken). Never repeated in the seller's Pengiriman.
//   the trail  the leg's Rail, newest first, `time · note` under each status; then ONE muted line *Dibaca HH.MM dari
//              Biteship* — or, when the latest lookup failed and this is the kept copy, ⚠ *Gagal membaca data terbaru —
//              menampilkan data HH.MM*. No refresh button: a page open is the refresh.
//   messages   not trackable / not found / failed with nothing kept — one muted line in the trail's place, no chip.
//
// The courier's notes are drawn as the courier wrote them; the status word is Biteship's, in the app's language (the
// decision's ⚠ my-spec row — Biteship has no *arrived at the destination city*: such a row reads *in transit* with the
// courier's own note).

/** Biteship's status word in the app's language; a word this build does not know is shown as sent, spaced. */
export function trackingStatusLabel(t: TFunction, status: string): string {
  switch (status) {
    case "confirmed":
      return t("shipmentTracking.status.confirmed");
    case "allocated":
      return t("shipmentTracking.status.allocated");
    case "picking_up":
      return t("shipmentTracking.status.pickingUp");
    case "picked":
      return t("shipmentTracking.status.picked");
    case "in_transit":
      return t("shipmentTracking.status.inTransit");
    case "dropping_off":
      return t("shipmentTracking.status.droppingOff");
    case "return_in_transit":
      return t("shipmentTracking.status.returnInTransit");
    case "on_hold":
      return t("shipmentTracking.status.onHold");
    case "delivered":
      return t("shipmentTracking.status.delivered");
    case "rejected":
      return t("shipmentTracking.status.rejected");
    case "courier_not_found":
      return t("shipmentTracking.status.courierNotFound");
    case "returned":
      return t("shipmentTracking.status.returned");
    case "cancelled":
      return t("shipmentTracking.status.cancelled");
    case "disposed":
      return t("shipmentTracking.status.disposed");
    default:
      return status.replace(/_/g, " ");
  }
}

/** `2 Des 10.14` — the day (its year only past 6 months, `formatUnixDateShort`) and the app's clock. */
export function trackingMoment(unix: bigint): string {
  return `${formatUnixDateShort(unix)} ${formatUnixTime(unix)}`;
}

/** When the answer was read: the clock alone today, the day and the clock before today. */
export function trackingReadTime(unix: bigint, now: Date = new Date()): string {
  const today = formatUnixDateShort(BigInt(Math.floor(now.getTime() / 1000)));

  return formatUnixDateShort(unix) === today ? formatUnixTime(unix) : trackingMoment(unix);
}

/** Does the read draw anything in the trail's place? (Not for no resi, a refused read, or no Biteship key.) */
export function trackingDrawsTrail(read: TrackingRead): boolean {
  return (
    read.kind === "loading" ||
    read.kind === "notTrackable" ||
    read.kind === "notFound" ||
    read.kind === "failed" ||
    read.kind === "trail"
  );
}

/**
 * The status chip — `<latest status> · <time>`, the time of the courier's newest event. Nothing unless Biteship gave a
 * status (a kept copy shows its chip even when the latest lookup failed).
 */
export function TrackingChip({ read, testId = "tracking-chip" }: { read: TrackingRead; testId?: string }) {
  const { t } = useTranslation();

  if (read.kind !== "trail" || read.status === "") {
    return null;
  }

  const at = read.history[0]?.at ?? 0n;
  const label = trackingStatusLabel(t, read.status);

  return (
    <Badge
      colorPalette={trackingChipPalette(read.status)}
      flexShrink={0}
      whiteSpace="nowrap"
      data-testid={testId}
      data-status={read.status}
    >
      {at > 0n ? `${label} · ${trackingMoment(at)}` : label}
    </Badge>
  );
}

/**
 * The courier's trail, or the one line that stands in its place. Draws nothing for a read with no trail area
 * (`trackingDrawsTrail` false) — the caller keeps its own empty state there.
 *
 * `trackingHref` is the courier's own page (the #103 ↗), offered in the *not trackable* line when the courier has one.
 */
export function TrackingTrail({
  read,
  trackingHref,
  testId,
}: {
  read: TrackingRead;
  trackingHref?: string | null;
  testId: string;
}) {
  const { t } = useTranslation();

  switch (read.kind) {
    case "loading":
      return (
        <Stack gap="2" data-testid={`${testId}-loading`} aria-label={t("shipmentTracking.loading")}>
          <Skeleton height="4" width="40%" />
          <Skeleton height="3" width="70%" />
        </Stack>
      );

    case "notTrackable":
      return (
        <Message testId={testId} state="notTrackable">
          {t("shipmentTracking.notTrackable")}
          {trackingHref ? (
            <>
              {` — ${t("shipmentTracking.notTrackableOpen")} `}
              <Link
                href={trackingHref}
                target="_blank"
                rel="noopener noreferrer"
                colorPalette="brand"
                gap="1"
                whiteSpace="nowrap"
                data-testid={`${testId}-courier-link`}
                onClick={(event: MouseEvent) => event.stopPropagation()}
              >
                <Icon as={ExternalLink} boxSize="3.5" flexShrink={0} />
                {t("shipmentTracking.notTrackableLink")}
              </Link>
            </>
          ) : null}
        </Message>
      );

    case "notFound":
      return (
        <Message testId={testId} state="notFound">
          {t("shipmentTracking.notFound")}
        </Message>
      );

    case "failed":
      return (
        <Message testId={testId} state="failed">
          {t("shipmentTracking.failed")}
        </Message>
      );

    case "trail":
      return (
        <Stack gap="1" data-testid={`${testId}-area`}>
          {read.history.length > 0 && (
            // NEWEST FIRST, as Biteship's answer is kept — the question is "where is it now", and the answer is the top line.
            <Rail
              testId={testId}
              items={read.history.map((event, i) => ({
                key: `${event.at.toString()}-${i}`,
                testId: `${testId}-event-${i}`,
                title: trackingStatusLabel(t, event.status),
                meta: [event.at > 0n ? formatUnixDateTime(event.at) : "", event.note].filter((part) => part !== "").join(" · "),
              }))}
            />
          )}
          {read.stale ? (
            <Flex gap="1.5" align="center" fontSize="xs" color="fg.muted" data-testid={`${testId}-stale`}>
              <Icon as={TriangleAlert} boxSize="3" color="warning.fg" flexShrink={0} />
              <Text as="span">{t("shipmentTracking.stale", { time: trackingReadTime(read.readAt) })}</Text>
            </Flex>
          ) : (
            <Text fontSize="xs" color="fg.muted" data-testid={`${testId}-read`}>
              {t("shipmentTracking.read", { time: trackingReadTime(read.readAt) })}
            </Text>
          )}
        </Stack>
      );

    default:
      return null;
  }
}

/** The line standing in the trail's place — the leg's empty-note look (`SectionEmpty`), its own test id and state. */
function Message({ testId, state, children }: { testId: string; state: string; children: ReactNode }) {
  return (
    <Text color="fg.muted" fontSize="sm" data-testid={`${testId}-message`} data-state={state}>
      {children}
    </Text>
  );
}
