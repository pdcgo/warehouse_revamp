import type { ReactNode } from "react";
import { Box, Flex, Icon, Stack } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";

export const description =
  "WHICH RECORD a dialog is about, in one muted card: a 40px tile (an icon, or a product's picture) at the left, what names the record over a quieter line, its status at the right; the record's own figures under a line, where a dialog works from them.";

/** The frame of the identity cards — the record's own card (an order's, a product's) fills it. */
export function IdentityCard({
  icon,
  picture,
  title,
  under,
  status,
  foot,
  testId,
}: {
  /** The tile's icon — the record's own menu icon. */
  icon?: LucideIcon;
  /** Instead of the icon's tile: a picture, 40px. */
  picture?: ReactNode;
  title: ReactNode;
  under?: ReactNode;
  status?: ReactNode;
  /** The record's own figures, under a line across the card. */
  foot?: ReactNode;
  testId: string;
}) {
  const identity = (
    <Flex align="center" gap="3" px="4" py="3">
      {picture ??
        (icon && (
          <Flex boxSize="10" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.emphasized" color="fg.muted">
            <Icon as={icon} boxSize="5" aria-hidden />
          </Flex>
        ))}

      <Stack gap="1" flex="1" minW="0">
        <Flex align="center" minW="0" fontWeight="bold" data-testid={`${testId}-title`}>
          {title}
        </Flex>
        {under && (
          <Flex align="center" gap="2" wrap="wrap" minW="0">
            {under}
          </Flex>
        )}
      </Stack>

      {status && (
        <Flex flexShrink={0} align="center" data-testid={`${testId}-status`}>
          {status}
        </Flex>
      )}
    </Flex>
  );

  return (
    <Box bg="bg.muted" borderWidth="1px" borderColor="border" borderRadius="l2" data-testid={testId}>
      {identity}
      {foot && (
        <Box px="4" py="3" borderTopWidth="1px" borderColor="border" data-testid={`${testId}-foot`}>
          {foot}
        </Box>
      )}
    </Box>
  );
}
