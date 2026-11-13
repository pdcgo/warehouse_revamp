import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box, Card, Grid, SimpleGrid, Stack, Text } from "@chakra-ui/react";

import { ShippingBadge } from "../../../components/badges/ShippingBadge";
import { TeamItem } from "../../../components/entity/TeamItem";
import { useShipmentChannelsByIds } from "../../../features/shipment/queries";
import { useTeamDetail } from "../../../features/teams/queries";
import type { Restock } from "../../../gen/warehouse/stock/v1/restock_pb";
import { formatUnixDate } from "../../../lib/datetime";
import { formatRupiah } from "../../../lib/money";

// THE RESTOCK'S RECORD beside the lines — the accept page's two cards: who it is from, then the parcel. Read-only.
export function RestockSummary({ restock, narrow }: { restock: Restock; narrow: boolean }) {
  const { t } = useTranslation();
  const p = "stock.placement.summary";
  const team = useTeamDetail({ teamId: restock.teamId });
  const channels = useShipmentChannelsByIds([restock.shippingId]);
  const courier = channels.data?.get(restock.shippingId.toString());

  return (
    <SimpleGrid columns={narrow ? 1 : { base: 1, lg: 2 }} gap={narrow ? "section" : "card"} maxW={narrow ? undefined : "5xl"}>
      <Card.Root>
        <Card.Body>
          <Grid templateColumns="auto minmax(0, 1fr)" columnGap="card" rowGap="2" alignItems="center">
            <Label>{t(`${p}.restock`)}</Label>
            <Text fontSize="sm" fontWeight="bold" data-testid="placement-restock-id">
              #{restock.id.toString()}
            </Text>
            <Label>{t(`${p}.team`)}</Label>
            <Box minW="0" data-testid="placement-team">
              <TeamItem size="xs" team={{ teamId: restock.teamId, teamName: team.data?.name, teamType: team.data?.type }} />
            </Box>
          </Grid>
        </Card.Body>
      </Card.Root>

      <Card.Root>
        <Card.Body>
          <Stack gap="card">
            <Text fontSize="xs" fontWeight="bold" color="fg.muted">
              {t(`${p}.parcel`)}
            </Text>
            <SimpleGrid columns={2} gap="card">
              <Field label={t(`${p}.receipt`)} value={restock.receipt} testId="placement-receipt" />
              <Field label={t(`${p}.courier`)} value={<ShippingBadge code={courier?.code ?? ""} />} />
              <Field label={t(`${p}.orderId`)} value={restock.orderId || "—"} />
              <Field label={t(`${p}.created`)} value={restock.createdAt ? formatUnixDate(restock.createdAt.seconds) : "—"} />
              {restock.arrivedAt && <Field label={t(`${p}.arrived`)} value={formatUnixDate(restock.arrivedAt.seconds)} />}
              <Field label={t(`${p}.shippingFee`)} value={formatRupiah(restock.shippingFee)} />
              <Field
                label={t(`${p}.additionalShippingFee`)}
                value={formatRupiah(restock.additionalShippingFee)}
                testId="placement-additional-fee"
              />
            </SimpleGrid>
            {restock.notes && (
              <Stack gap="0.5" borderTopWidth="1px" borderColor="border" pt="card">
                <Text fontSize="xs" color="fg.muted">
                  {t(`${p}.notes`)}
                </Text>
                <Text data-testid="placement-notes">{restock.notes}</Text>
              </Stack>
            )}
          </Stack>
        </Card.Body>
      </Card.Root>
    </SimpleGrid>
  );
}

function Label({ children }: { children: ReactNode }) {
  return (
    <Text fontSize="xs" color="fg.muted">
      {children}
    </Text>
  );
}

function Field({ label, value, testId }: { label: string; value: ReactNode; testId?: string }) {
  return (
    <Stack gap="0.5" minW="0">
      <Text fontSize="xs" color="fg.muted">
        {label}
      </Text>
      <Box data-testid={testId} wordBreak="break-word">
        {value}
      </Box>
    </Stack>
  );
}
