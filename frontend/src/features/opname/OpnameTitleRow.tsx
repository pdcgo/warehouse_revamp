import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Flex, Heading, HStack, Icon, IconButton, Stack, Text } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

// A COUNT'S TITLE ROW — back as an icon, *Opname #15* with its badges, a quiet line under it, and the acts held to the right.
// ONE builder for the watch page, the counting page and the finalize page, and drawn twice on each: as the page's title, and
// as the sticky bar once that title has scrolled behind it (the-title-row-is-the-sticky-bar).
//
// Test ids from `prefix`: `<prefix>-back`, `<prefix>-heading` on the page's row, `<prefix>-sticky-back` on the bar's.
export function OpnameTitleRow({
  prefix,
  stuck,
  title,
  badges,
  under,
  onBack,
  actions,
}: {
  prefix: string;
  /** The bar's copy — smaller, cut to one line, with no badges but the caller's own. */
  stuck: boolean;
  title: ReactNode;
  badges?: ReactNode;
  under?: ReactNode;
  onBack: () => void;
  /** Held to the right on a desktop; a phone's are at its foot. */
  actions?: ReactNode;
}) {
  const { t } = useTranslation();
  const backLabel = t("opnameSession.back");

  return (
    <Flex align="center" gap={stuck ? "2" : { base: "2", md: "card" }} minW="0">
      <IconButton
        size="sm"
        variant="ghost"
        flexShrink={0}
        aria-label={backLabel}
        title={backLabel}
        data-testid={stuck ? `${prefix}-sticky-back` : `${prefix}-back`}
        onClick={onBack}
      >
        <Icon as={ArrowLeft} boxSize="4" />
      </IconButton>

      <Stack gap="0" minW="0" flex="1">
        <HStack gap="2" minW="0">
          <Heading size={stuck ? "md" : "lg"} truncate minW="0" data-testid={stuck ? undefined : `${prefix}-heading`}>
            {title}
          </Heading>
          {badges}
        </HStack>
        {under && (
          <Text as="div" fontSize="xs" color="fg.muted" truncate={stuck}>
            {under}
          </Text>
        )}
      </Stack>

      {actions}
    </Flex>
  );
}
