import { Box, Grid, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { ClipboardList, NotebookText, Package } from "lucide-react";

import type { RestockRequest } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { ShippingBadge } from "../../../components/badges/ShippingBadge";
import { Section } from "../../../components/chrome/DetailSection";
import { TeamItem } from "../../../components/entity/TeamItem";
import { UserItem } from "../../../components/entity/UserItem";
import { InfoField, InfoLabel } from "../../../features/receiving/InfoField";
import { useRestockActors } from "../../../features/restock/queries";
import { RestockNoteTimeline } from "../../../features/restock/RestockNoteTimeline";
import { useShipmentChannelsByIds } from "../../../features/shipment/queries";
import { useTeamDetail } from "../../../features/teams/queries";
// In the app's language and Jakarta time, never the browser's (a-date-speaks-the-apps-language,
// a-table-date-is-short-and-every-time-is-wib) — "—" for a date that never happened.
import { formatUnixDate } from "../../../lib/datetime";

// THE RESTOCK BEING COUNTED, read-only, as three cards: WHO sent it · THE PARCEL it came in · WHAT BOTH TEAMS NOTED.
// Everything here is already on the record; the person at the door reads it and types nothing.
//
// EACH TITLED AS THE ORDER DETAIL'S SECTIONS ARE (owner, 2026-12-16,
// the-accept-info-cards-are-titled-as-the-order-details) — the shared Section: its icon, then the title bold. Restok
// takes the menu's icon for restocks, Paket the parcel's.
//
// NO VALUE CARD (owner, the-accept-info-is-who-the-parcel-and-the-ongkir-it-paid) — the goods, the shipping and the
// total are the selling team's purchase. The ongkir the warehouse paid is said in the courier's charge section, not
// here (owner, the-cod-paid-is-said-in-its-own-section).
export function AcceptSummary({
  request,
  teamId,
  narrow = false,
}: {
  request: RestockRequest;
  /** The receiving warehouse counting it in — the team the restock's notes are read as. */
  teamId: bigint | undefined;
  /** In the info column beside the lines — the cards one under another. */
  narrow?: boolean;
}) {
  const { t } = useTranslation();

  const requester = useTeamDetail({ teamId: request.requestingTeamId, enabled: request.requestingTeamId > 0n });
  const actors = useRestockActors([request.createdByUserId]);
  const creator = actors.data?.get(request.createdByUserId.toString());
  const channels = useShipmentChannelsByIds([request.shipmentId]);
  const courier = channels.data?.get(request.shipmentId.toString());

  return (
    // The 7xl cap is HERE and nowhere else (owner): read-only blocks of short values strung across a wide monitor
    // read as nothing; the counting keeps the full width. In the info column the column is the cap.
    <SimpleGrid
      columns={narrow ? 1 : { base: 1, lg: 2 }}
      gap={narrow ? "section" : "card"}
      maxW={narrow ? undefined : "5xl"}
      alignItems="stretch"
    >
      {/* 1 — WHO, SIMPLY (owner): one line each — the restock's number, the team that raised it, the person who did —
          small avatars, names alone. "Who do I ask about this?" is the first question a short count produces. */}
      <Section
        icon={ClipboardList}
        title={
          <>
            {t("restock.accept.summary.restock")}{" "}
            <Text as="span" data-testid="accept-restock-id">
              #{request.id.toString()}
            </Text>
          </>
        }
        testId="accept-restock"
      >
        <Grid templateColumns="auto minmax(0, 1fr)" columnGap="card" rowGap="2" alignItems="center">
          <InfoLabel>{t("restock.accept.summary.team")}</InfoLabel>
          <Box minW="0" data-testid="accept-team">
            <TeamItem
              size="xs"
              team={{ teamId: request.requestingTeamId, teamName: requester.data?.name, teamType: requester.data?.type }}
            />
          </Box>

          <InfoLabel>{t("restock.accept.summary.raisedBy")}</InfoLabel>
          <Box minW="0" data-testid="accept-created-by">
            {creator ? (
              <UserItem size="xs" user={creator} />
            ) : (
              <Text fontSize="sm" color="fg.muted">
                {request.createdByUserId === 0n
                  ? "—"
                  : t("restock.table.userRef", { id: request.createdByUserId.toString() })}
              </Text>
            )}
          </Box>
        </Grid>
      </Section>

      {/* 2 — THE PARCEL. What finds the box (the-receipt-is-the-tracking-number) and what proves what was paid
          (a-restock-has-one-invoice). */}
      <Section icon={Package} title={t("restock.accept.summary.parcel")} testId="accept-parcel">
        <Stack gap="card">
          <SimpleGrid columns={2} gap="card">
            <InfoField
              label={t("restock.accept.summary.tracking")}
              value={request.receipt || "—"}
              testId="accept-receipt"
            />
            <InfoField
              label={t("restock.accept.summary.courier")}
              value={<ShippingBadge code={courier?.code ?? ""} />}
              testId="accept-courier-name"
            />
            <InfoField
              // The store's reference, by the word the selling pages use (the-store-reference-is-the-order-id) — kept on
              // Terima (terima-keeps-the-order-id).
              label={t("restock.accept.summary.orderId")}
              value={request.invoiceRefId || "—"}
              testId="accept-invoice"
            />
            <InfoField label={t("restock.accept.summary.raised")} value={formatUnixDate(request.createdAtUnix)} />
            {request.arrivedAtUnix > 0n && (
              <InfoField
                label={t("restock.accept.summary.signedFor")}
                value={formatUnixDate(request.arrivedAtUnix)}
                testId="accept-signed-for"
              />
            )}
          </SimpleGrid>
        </Stack>
      </Section>

      {/* 3 — THE RESTOCK'S NOTES, READ (a-restocks-notes-are-a-timeline-added-to-never-edited), A CARD OF THEIR OWN
          (owner, 2026-12-16, the-accept-notes-are-a-card-of-their-own) — both teams' notes as one timeline, the last
          added on top, under the detail pages' notes icon: the person at the door reads what the selling team and the
          warehouse said about this box, and adds none here — Terima reads the timeline with no add box. Beside the
          lines it is the third card down; on its own row it takes the row. */}
      <Box gridColumn={narrow ? undefined : { lg: "1 / -1" }} minW="0">
        <Section icon={NotebookText} title={t("restock.accept.summary.notes")} testId="accept-notes">
          <RestockNoteTimeline teamId={teamId} requestId={request.id} readOnly />
        </Section>
      </Box>
    </SimpleGrid>
  );
}
