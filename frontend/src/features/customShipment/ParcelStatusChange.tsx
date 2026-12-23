import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { ArrowRight } from "lucide-react";

/**
 * WHAT THE ACT DOES TO THE STATUS — *Status berubah*, the parcel's badge now → the badge it will have, under its identity
 * card (a-status-move-says-from-what-to-what). The badges are the caller's: an outbound parcel's steps and an inbound
 * one's are two sets.
 */
export function ParcelStatusChange({ from, to, testId }: { from: ReactNode; to: ReactNode; testId: string }) {
  const { t } = useTranslation();

  return (
    <Stack gap="1.5" fontSize="sm" data-testid={testId}>
      <Text fontWeight="bold">{t("customShipment.statusChange")}</Text>
      <Flex align="center" gap="2" wrap="wrap">
        <Box display="inline-flex" data-testid={`${testId}-from`}>
          {from}
        </Box>
        <Icon as={ArrowRight} boxSize="4" color="fg.muted" />
        <Box display="inline-flex" data-testid={`${testId}-to`}>
          {to}
        </Box>
      </Flex>
    </Stack>
  );
}
