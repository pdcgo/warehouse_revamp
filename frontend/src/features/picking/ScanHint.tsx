import { Box, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { ScanLine } from "lucide-react";

export const description =
  "The scanner is listening — a scan icon on a round ground whose ring pulses, and one line saying what a scan does. `line`: a pale box beside the text (the pick page); `stage`: a big icon centred, its words under it (a scan dialog). Nothing to click: the page hears the scanner without a field (useScannerEvents).";

// THE SCANNER IS LISTENING — the icon on a round ground whose ring pulses, so the screen reads as waiting for a scan. Two
// sizes, one look:
//
//   line — the pick page, under its products' line (owner: *"iconnya ada bg dengan bg animasi pulse"*,
//   the-scan-hint-pulses-under-the-products-line): a box of its own in the info tone's pale ground
//   ┌──────────────────────────────────────────────────────────────────────────┐
//   │ ((▣)) Scan QR code pada produk untuk mengisi otomatis, …                  │
//   └──────────────────────────────────────────────────────────────────────────┘
//
//   stage — a scan dialog, Pindai untuk Kemas and Pindai untuk Diserahkan (owner: *"scan di sana jangan alert kecil, icon
//   yang cukup besar bisa kelihatan, lalu deskripsinya di bawahnya"*, both-scans-listen-with-a-pulse-under-the-manual-field):
//   no box — the icon big enough to see from the shelf, centred, its words under it
//
//                                   (((  ▣  )))
//                  Scan resi — pesanannya terdeteksi otomatis,
//                          tanpa perlu klik apa pun.
//
// The ring is the theme's `pulse-ring`: it loops, and stops where the device asks for less motion.
//
// Test ids from `testId`: the hint `<testId>` (its size in `data-size`), the ring `<testId>-pulse`.
export function ScanHint({ text, testId, size = "line" }: { text: string; testId: string; size?: "line" | "stage" }) {
  const stage = size === "stage";

  const mark = (
    <Box position="relative" flexShrink={0} boxSize={stage ? "20" : "8"}>
      <Box
        position="absolute"
        inset="0"
        borderRadius="full"
        bg="colorPalette.solid"
        animationStyle="pulse-ring"
        aria-hidden
        data-testid={`${testId}-pulse`}
      />
      <Flex
        position="relative"
        boxSize={stage ? "20" : "8"}
        borderRadius="full"
        bg="colorPalette.solid"
        color="colorPalette.contrast"
        align="center"
        justify="center"
      >
        <Icon as={ScanLine} boxSize={stage ? "10" : "4"} />
      </Flex>
    </Box>
  );

  if (stage) {
    return (
      <Stack align="center" gap="5" py="8" colorPalette="info" data-testid={testId} data-size="stage">
        {mark}
        <Text fontSize="sm" color="fg.muted" textAlign="center" maxW="sm">
          {text}
        </Text>
      </Stack>
    );
  }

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
      data-testid={testId}
      data-size="line"
    >
      {mark}
      <Text fontSize="sm" color="colorPalette.fg">
        {text}
      </Text>
    </Flex>
  );
}
