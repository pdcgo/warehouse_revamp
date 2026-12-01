import { useTranslation } from "react-i18next";
import { Flex, Stack, StackSeparator, Text } from "@chakra-ui/react";
import { Info } from "lucide-react";

import { Section } from "../../../components/chrome/DetailSection";

// THE PICK'S OTHER FACTS, SMALL (owner: *"di kanan ada card kecil untuk detail lain, misal jumlah order, jumlah produk dan
// jumlah rak"*) — how many orders, products and racks the walk covers, a label and its number per line, over the orders.
// Under a title of its own, headed as the orders under it are (owner: *"untuk count pesanan, produk, rak kasih judul"*).
export function PickDetails({ orders, products, racks }: { orders: number; products: number; racks: number }) {
  const { t } = useTranslation();

  const row = (label: string, value: number, testId: string) => (
    <Flex align="baseline" justify="space-between" gap="3">
      <Text fontSize="sm" color="fg.muted">
        {label}
      </Text>
      <Text fontWeight="bold" data-testid={testId}>
        {value}
      </Text>
    </Flex>
  );

  return (
    <Section icon={Info} title={t("warehousePick.details.title")} testId="pick-details">
      <Stack gap="2" separator={<StackSeparator />}>
        {row(t("warehousePick.details.orders"), orders, "pick-details-orders")}
        {row(t("warehousePick.details.products"), products, "pick-details-products")}
        {row(t("warehousePick.details.racks"), racks, "pick-details-racks")}
      </Stack>
    </Section>
  );
}
