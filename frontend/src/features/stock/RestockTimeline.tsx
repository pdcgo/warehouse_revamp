import { useTranslation } from "react-i18next";
import { Box, Flex, Icon, Separator, Stack, Text, Timeline } from "@chakra-ui/react";
import { Ban, Clock, FilePlus2, PackageCheck, PackageOpen } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { RestockStatus, type RestockStatusLog } from "../../gen/warehouse/stock/v1/restock_pb";
import { useActors } from "../users/queries";
import { UserItem } from "../../components/entity/UserItem";
import { formatUnixDateTime } from "../../lib/datetime";
import { RestockStatusBadge } from "./RestockStatusBadge";

// RIWAYAT — the restock's status log, oldest first (TRANSACTION_STATUS_LOGS): who moved it, to what, when. The restock
// pages' timeline look (tampilan-ikut-layar-yang-ada); nothing here is ever an edit — the flow has none.
const LOOK: Record<RestockStatus, { icon: LucideIcon; key: string; palette?: string }> = {
  [RestockStatus.UNSPECIFIED]: { icon: Clock, key: "created" },
  [RestockStatus.ONGOING]: { icon: FilePlus2, key: "created" },
  [RestockStatus.ARRIVED]: { icon: PackageOpen, key: "arrived", palette: "orange" },
  [RestockStatus.APPROVED]: { icon: PackageCheck, key: "approved", palette: "green" },
  [RestockStatus.CANCELLED]: { icon: Ban, key: "cancelled", palette: "gray" },
};

// The icon sits at the middle of its step and the line runs icon to icon — the restock timeline's own trick.
const CENTRED = { display: "flex", flexDirection: "column", justifyContent: "center", pb: "var(--timeline-content-gap)" } as const;
const LAST_GAP = { "& > :last-child": { "--timeline-content-gap": "0px" } } as const;

function StepLines({ first, last }: { first: boolean; last: boolean }) {
  return (
    <>
      {!first && (
        <Timeline.Separator css={{ display: "block", insetBlockStart: "0", insetBlockEnd: "calc(50% + var(--timeline-content-gap) / 2)" }} />
      )}
      {!last && (
        <Timeline.Separator css={{ display: "block", insetBlockStart: "calc(50% - var(--timeline-content-gap) / 2)", insetBlockEnd: "0" }} />
      )}
    </>
  );
}

export function RestockTimeline({ logs, status }: { logs: RestockStatusLog[]; status: RestockStatus }) {
  const { t } = useTranslation();
  const actors = useActors(logs.map((l) => l.createdBy));

  // The step still to come, while it can — the honest end of the sequence.
  const awaiting =
    status === RestockStatus.ONGOING ? "awaitingArrival" : status === RestockStatus.ARRIVED ? "awaitingPlacement" : "";

  return (
    <Timeline.Root size="lg" variant="subtle" css={LAST_GAP} data-testid="restock-detail-timeline">
      {logs.map((log, i) => {
        const look = LOOK[log.status];
        const actor = actors.data?.get(log.createdBy.toString());

        return (
          <Timeline.Item key={i} data-testid={`restock-timeline-${i}`}>
            <Timeline.Connector {...CENTRED}>
              <StepLines first={i === 0} last={i === logs.length - 1 && !awaiting} />
              <Timeline.Indicator colorPalette={look.palette} color={look.palette ? "colorPalette.fg" : "fg.muted"}>
                <Icon as={look.icon} boxSize="4" />
              </Timeline.Indicator>
            </Timeline.Connector>
            <Timeline.Content flex="1" minW="0">
              <Flex align="center" gap="card" wrap="wrap" minW="0">
                <Box w={{ base: "full", sm: "40" }} flexShrink={0} minW="0" data-testid={`restock-timeline-${i}-by`}>
                  {actor ? (
                    <UserItem user={actor} size="xs" />
                  ) : (
                    <Text fontSize="sm" fontWeight="medium" lineClamp={1}>
                      {t("stock.restockDetail.userRef", { id: log.createdBy.toString() })}
                    </Text>
                  )}
                </Box>
                <Separator orientation="vertical" height="auto" alignSelf="stretch" hideBelow="sm" />
                <Stack gap="1" minW="0" flex="1">
                  <Flex gap="2" align="center" wrap="wrap">
                    <Timeline.Title>{t(`stock.restockDetail.timeline.${look.key}`)}</Timeline.Title>
                    <RestockStatusBadge status={log.status} />
                  </Flex>
                  <Timeline.Description>{formatUnixDateTime(log.createdAt?.seconds ?? 0n)}</Timeline.Description>
                </Stack>
              </Flex>
            </Timeline.Content>
          </Timeline.Item>
        );
      })}

      {awaiting && (
        <Timeline.Item data-testid="restock-timeline-awaiting">
          <Timeline.Connector {...CENTRED}>
            <StepLines first={logs.length === 0} last />
            <Timeline.Indicator color="fg.muted" opacity={0.6}>
              <Icon as={Clock} boxSize="4" />
            </Timeline.Indicator>
          </Timeline.Connector>
          <Timeline.Content>
            <Timeline.Title color="fg.muted">{t(`stock.restockDetail.timeline.${awaiting}`)}</Timeline.Title>
          </Timeline.Content>
        </Timeline.Item>
      )}
    </Timeline.Root>
  );
}
