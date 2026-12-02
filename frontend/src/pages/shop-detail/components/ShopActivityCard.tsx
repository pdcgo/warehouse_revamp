import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Button, Card, Flex, Icon, Stack, StackSeparator, Text } from "@chakra-ui/react";
import { ArrowRight } from "lucide-react";

import { shopSectionCard, shopSectionIcon, type ShopActivityRow } from "../sections";

// AKTIVITAS TOKO — shortcuts to the pages that already narrow to one shop, under Akun Penarikan (owner: *"A"*,
// the-shop-page-has-the-order-pages-section-nav):
//
//   ┌ ⚡ Aktivitas Toko ───────────────────────────────────┐
//   │ Halaman lain, dibuka langsung tersaring ke toko ini. │
//   │ Pesanan                                    [Buka ›]  │   → /orders?shop=<id>
//   │ Pesanan toko ini                                     │
//   │ ──────────────────────────────────────────────────── │
//   │ Entri Toko                                 [Buka ›]  │   → /settlement/shop-entries?shop=<id>
//   │ ──────────────────────────────────────────────────── │
//   │ Impor Laporan                              [Buka ›]  │   → /settlement/imports?shop=<id>
//   └──────────────────────────────────────────────────────┘
//
// LINKS ONLY, NO FIGURES — no read of its own (the 30-day figures were offered and not taken). The rows are the ones this
// person's menu offers (`shopActivityRows`); the page draws no card when there are none. A closed shop keeps it: its
// orders and statements still exist.
export function ShopActivityCard({ shopId, rows }: { shopId: bigint; rows: ShopActivityRow[] }) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <Card.Root {...shopSectionCard("activity")} data-testid="shop-activity-card">
      <Card.Header>
        <Card.Title display="flex" alignItems="center" gap="2">
          <Icon as={shopSectionIcon("activity")} boxSize="5" color="fg.muted" />
          {t("shops.activity.title")}
        </Card.Title>
        <Card.Description>{t("shops.activity.description")}</Card.Description>
      </Card.Header>
      <Card.Body>
        <Stack gap="3" separator={<StackSeparator />}>
          {rows.map((row) => {
            const name = t(row.nameKey);

            return (
              <Flex key={row.key} align="center" gap="card" data-testid={`shop-activity-row-${row.key}`}>
                <Stack gap="0.5" flex="1" minW="0">
                  <Text fontWeight="bold">{name}</Text>
                  <Text fontSize="sm" color="fg.muted">
                    {t(row.hintKey)}
                  </Text>
                </Stack>
                {/* As Akun Penarikan's open button: outline, its arrow after the word. Three say "Buka", so each is
                    named for its page to a screen reader. */}
                <Button
                  size="xs"
                  variant="outline"
                  flexShrink={0}
                  aria-label={t("shops.activity.openLabel", { name })}
                  data-testid={`shop-activity-${row.key}`}
                  onClick={() => navigate(`${row.to}?shop=${shopId}`)}
                >
                  {t("shops.activity.open")}
                  <Icon as={ArrowRight} boxSize="4" />
                </Button>
              </Flex>
            );
          })}
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
