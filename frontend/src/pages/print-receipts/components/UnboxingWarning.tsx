import { Box, Flex, Icon } from "@chakra-ui/react";
import { WARNING_MM } from "../settings";
import { FragileGlassFilled, WarningFilled } from "./WarningIcons";

// THE UNBOXING WARNING, AS THE OWNER DREW IT (the-warning-box-prints-at-the-labels-foot) — a box across the paper's foot:
// the warning sign, three lines, a BROKEN glass (the trade's "fragile") — both solid (WarningIcons.tsx).
//
//   ┌──────────────────────────────────────────────────────┐
//   │  /!\            WARNING !!!                     🍷   │   black with white words — or, inverted, white with a
//   │       Rekam proses pembukaan paket dari awal …        │   black rule and black words
//   │   TANPA VIDEO UNBOXING, KOMPLAIN … TIDAK DITERIMA     │
//   └──────────────────────────────────────────────────────┘
//
// THE WORDS ARE INDONESIAN IN EVERY LANGUAGE — they are printed for the buyer who opens the parcel, not read by whoever
// set the app's language. Sized in mm and pt, as everything on a paper is: a sticker's size is a physical fact.

export const WARNING_TITLE = "WARNING !!!";
export const WARNING_LINE = "Rekam proses pembukaan paket dari awal sampai semua isi paket terlihat dengan jelas.";
export const WARNING_RULE = "TANPA VIDEO UNBOXING, KOMPLAIN KERUSAKAN / KEKURANGAN TIDAK DITERIMA";

export function UnboxingWarning({ inverted, testId = "resi-warning" }: { inverted: boolean; testId?: string }) {
  const ink = inverted ? "#000" : "#fff";

  return (
    <Flex
      boxSizing="border-box"
      w="100%"
      h={`${WARNING_MM.height}mm`}
      align="center"
      gap="2mm"
      px="2.5mm"
      py="1.5mm"
      bg={inverted ? "#fff" : "#000"}
      color={ink}
      borderTopWidth="0.5mm"
      borderStyle="solid"
      borderColor="#000"
      fontFamily="Arial, Helvetica, sans-serif"
      lineHeight="1.2"
      textAlign="center"
      data-testid={testId}
      data-inverted={inverted ? "true" : "false"}
    >
      <Icon as={WarningFilled} boxSize="11mm" flexShrink={0} data-testid="resi-warning-sign" />
      <Flex direction="column" flex="1" minW="0" gap="0.8mm">
        <Box as="span" fontSize="11pt" fontWeight="700" letterSpacing="0.3pt">
          {WARNING_TITLE}
        </Box>
        <Box as="span" fontSize="6.5pt">
          {WARNING_LINE}
        </Box>
        <Box as="span" fontSize="6pt" fontWeight="700">
          {WARNING_RULE}
        </Box>
      </Flex>
      <Icon as={FragileGlassFilled} boxSize="11mm" flexShrink={0} data-testid="resi-warning-glass" />
    </Flex>
  );
}
