import type { ReactNode } from "react";
import { Box, Flex, Icon, Text } from "@chakra-ui/react";
import { Lock } from "lucide-react";
import { useTranslation } from "react-i18next";

// WHAT EVERY UBAH TAG POPUP DRAWS AROUND ITS CHIPS — the restock's (the-ubah-tag-popup-shows-the-restock), and the custom
// shipment's, the order's and the product's alike.

/** The chips' own card, never shorter than two rows of them, so the popup does not jump while tags come and go. */
export function RowTagsCard({ children, testId }: { children: ReactNode; testId: string }) {
  return (
    <Box borderWidth="1px" borderColor="border" borderRadius="l2" p="3" minH="6rem" data-testid={testId}>
      {children}
    </Box>
  );
}

/** Under the add box, to whoever is offered no *Buat tag sistem* there. */
export function SystemTagNote({ testId }: { testId: string }) {
  const { t } = useTranslation();

  return (
    <Flex align="center" gap="1.5" color="fg.muted" data-testid={testId}>
      <Icon as={Lock} boxSize="3.5" flexShrink={0} />
      <Text fontSize="xs">{t("restock.tags.systemNote")}</Text>
    </Flex>
  );
}
