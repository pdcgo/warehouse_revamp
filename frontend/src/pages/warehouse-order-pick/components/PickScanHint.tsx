import { useTranslation } from "react-i18next";
import { Box, Flex, Icon, Text } from "@chakra-ui/react";
import { ScanLine } from "lucide-react";

// THE SCANNER IS LISTENING — how a product's count is filled, under the products' line, in a box of its own; the icon on
// a round ground whose ring pulses, so the page reads as waiting for a scan (owner: *"tulisan scan qr taruh di bawah
// produk submodul dengan backgrod, lalu iconnya ada bg dengan bg animasi pulse"*,
// the-scan-hint-pulses-under-the-products-line):
//
//   Produk                                                    (Produk | Per AWB)
//   Daftar produk yang harus diambil pada sesi kali ini
//   ┌──────────────────────────────────────────────────────────────────────────┐
//   │ ((▣)) Scan QR code pada produk untuk mengisi otomatis, atau silakan        │   the info tone's pale ground
//   │       penuhi secara manual di bawah.                                       │
//   └──────────────────────────────────────────────────────────────────────────┘
//
// Nothing to click: the scanner is heard without a field (useScannerEvents), and a scan is matched against the SKU
// (the-scan-matches-the-sku). The ring is the theme's `pulse-ring` — it loops, and stops where the device asks for less
// motion.
export function PickScanHint() {
  const { t } = useTranslation();

  return (
    <Flex
      align="center"
      gap="3"
      px="3"
      py="2.5"
      borderRadius="l3"
      borderWidth="1px"
      colorPalette="info"
      bg="colorPalette.subtle"
      borderColor="colorPalette.muted"
      data-testid="pick-scan-hint"
    >
      <Box position="relative" flexShrink={0} boxSize="8">
        <Box
          position="absolute"
          inset="0"
          borderRadius="full"
          bg="colorPalette.solid"
          animationStyle="pulse-ring"
          aria-hidden
          data-testid="pick-scan-hint-pulse"
        />
        <Flex
          position="relative"
          boxSize="8"
          borderRadius="full"
          bg="colorPalette.solid"
          color="colorPalette.contrast"
          align="center"
          justify="center"
        >
          <Icon as={ScanLine} boxSize="4" />
        </Flex>
      </Box>
      <Text fontSize="sm" color="colorPalette.fg">
        {t("warehousePick.products.scan")}
      </Text>
    </Flex>
  );
}
