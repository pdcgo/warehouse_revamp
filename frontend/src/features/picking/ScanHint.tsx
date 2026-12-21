import type { ReactNode } from "react";
import { Box, Flex, Icon, Spinner, Stack, Text } from "@chakra-ui/react";
import { ScanLine } from "lucide-react";

export const description =
  "The scanner is listening — a scan icon on a round ground whose ring pulses, and one line saying what a scan does. `line`: a pale box beside the text (the pick page); `stage`: a big icon centred, its words under it (a scan dialog), and an action under them if there is one; `small`: the icon and a short line, no box (a toolbar). `busy` turns the icon while a scan is looked up. Nothing to click: the page hears the scanner without a field (useScannerEvents).";

// THE SCANNER IS LISTENING — the icon on a round ground whose ring pulses, so the screen reads as waiting for a scan. Three
// sizes of it, one look:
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
//   small — a list's toolbar, Pindai Paket's: the icon and a short line, no box
//   ((▣)) Tambah dengan scan resi
//
// The ring is the theme's `pulse-ring`: it loops, and stops where the device asks for less motion.
//
// Test ids from `testId`: the hint `<testId>` (its size in `data-size`), the ring `<testId>-pulse`.
export function ScanHint({
  text,
  testId,
  size = "line",
  action,
  busy = false,
}: {
  text: string;
  testId: string;
  size?: "line" | "stage" | "small";
  /** Under the `stage`'s words. */
  action?: ReactNode;
  /** A scan is being looked up: the icon turns. */
  busy?: boolean;
}) {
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
        {busy ? <Spinner size={stage ? "lg" : "sm"} /> : <Icon as={ScanLine} boxSize={stage ? "10" : "4"} />}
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
        {action}
      </Stack>
    );
  }

  if (size === "small") {
    return (
      <Flex align="center" gap="3" minW="0" colorPalette="info" data-testid={testId} data-size="small">
        {mark}
        <Text fontSize="sm" color="fg.muted">
          {text}
        </Text>
      </Flex>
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
