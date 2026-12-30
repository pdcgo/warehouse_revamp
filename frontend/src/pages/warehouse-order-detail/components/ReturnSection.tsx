import { SimpleGrid, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { BoxStatCards } from "../../../features/inventory/BoxStatCards";
import { acceptedLog, waitingSince } from "../../../features/orders/returnDates";
import { ActorName } from "../../../components/entity/ActorName";
import { Fact } from "../../../components/chrome/DetailSection";
import { InfoFact } from "../../../components/chrome/InfoFact";
import { useIsMobile } from "../../../layouts/shell";
import { formatUnixDate, formatUnixDateTime } from "../../../lib/datetime";

// RETUR — WHAT CAME BACK, ON THE ORDER'S OWN PAGE (the-warehouse-order-page-has-a-retur-section): the same five
// cards as Terima Retur and a restock's page (BoxStatCards), then its dates. The return's own page, which Retur's rows open,
// is pages/return-detail (a-return-has-its-own-address).
//
//   waiting    [Produk 3 · 4 pcs dipesan] [Datang —] [Baik —] [Rusak —] [Kurang —]   belum dihitung
//              Menunggu sejak 2 Des 2026                    ← Terima Retur is the header's button, never this section
//   accepted   the same cards, "—" · belum terbaca ⚠        ← what the accept recorded is not read back yet
//              Diterima 4 Des 2026 09.12 · Diterima oleh Budi
export function ReturnSection({
  order,
  personOf,
}: {
  order: Order;
  /** The person behind a timeline row's actor id, as the timeline names them; undefined while unknown. */
  personOf: (actorId: bigint) => string | undefined;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  // As the page's other facts: a phone's by InfoFact, a desktop's by Fact.
  const DateFact = isMobile ? InfoFact : Fact;
  const accepted = order.status === OrderStatus.RETURN_COMPLETED;
  const ordered = order.items.reduce((sum, item) => sum + BigInt(item.quantity), 0n);
  const log = accepted ? acceptedLog(order) : undefined;
  const since = waitingSince(order);
  const who = log ? personOf(log.actorId) : undefined;

  return (
    <Stack gap="card" data-testid="warehouse-order-return" data-state={accepted ? "accepted" : "waiting"}>
      <BoxStatCards
        prefix="warehouse-order-return"
        counted={false}
        products={order.items.length}
        ordered={ordered}
        received={0n}
        good={0n}
        broken={0n}
        missing={0n}
        small={isMobile}
        notCountedLine={accepted ? t("warehouseOrderDetail.return.notRead") : undefined}
      />

      <SimpleGrid columns={{ base: 1, sm: 2 }} gap="card">
        {accepted ? (
          <>
            <DateFact label={t("warehouseOrderDetail.return.acceptedAt")}>
              {log && log.createdAtUnix > 0n ? (
                <span data-testid="warehouse-order-return-accepted-at">{formatUnixDateTime(log.createdAtUnix)}</span>
              ) : undefined}
            </DateFact>
            <DateFact label={t("warehouseOrderDetail.return.acceptedBy")}>
              {who ? (
                <span data-testid="warehouse-order-return-accepted-by">
                  <ActorName name={who} isOverride={log?.isOverride ?? false} size="xs" />
                </span>
              ) : undefined}
            </DateFact>
          </>
        ) : (
          <DateFact label={t("warehouseOrderDetail.return.waitingSince")}>
            {since > 0n ? <span data-testid="warehouse-order-return-waiting">{formatUnixDate(since)}</span> : undefined}
          </DateFact>
        )}
      </SimpleGrid>
    </Stack>
  );
}
