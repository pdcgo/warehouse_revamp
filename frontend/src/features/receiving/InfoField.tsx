import type { ReactNode } from "react";
import { Box, Stack, Text } from "@chakra-ui/react";

// THE SMALL FACTS OF AN ACCEPT PAGE'S RECORD CARDS — who sent the box, the parcel it came in — the same on a restock's and
// on a stock transfer's: a 12px label, muted, over or before its value.

export function InfoLabel({ children }: { children: ReactNode }) {
  return (
    <Text fontSize="xs" color="fg.muted">
      {children}
    </Text>
  );
}

export function InfoField({ label, value, testId }: { label: string; value: ReactNode; testId?: string }) {
  return (
    <Stack gap="0.5" minW="0">
      <InfoLabel>{label}</InfoLabel>
      <Box data-testid={testId} wordBreak="break-word">
        {value}
      </Box>
    </Stack>
  );
}
