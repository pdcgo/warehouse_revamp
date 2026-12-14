import type { ReactNode } from "react";
import { Flex, Heading, Icon, IconButton, Stack, Text } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

// A WAREHOUSE ORDER PAGE'S TITLE ROW — back as an icon, the order's number as the heading with its status beside it, the
// acts held to the right. ONE builder, drawn twice, as the batch page's (BatchTitleRow): the page's title, and the bar
// that sticks once that title has scrolled behind it (the-title-row-is-the-sticky-bar) — so nothing can be done from one
// that the other lacks. Shared by the order's page and the pick page (the-pick-page-takes-any-number-of-orders), so the
// two read alike.
//
// The bar carries a LINE UNDER THE NUMBER, the page's to choose: the order's page puts its step and its deadline there
// (owner: *"di heading sticky, di bawah pesanan ganti status dan deadline jika ada"*,
// the-sticky-bar-says-the-step-and-the-deadline); the pick page its progress.
//
// Test ids, from `prefix`: `<prefix>-back`, `<prefix>-title` on the page's row; `<prefix>-sticky-back` on the bar's. The
// badges and the actions are the caller's, built per row with their own ids.
export function OrderTitleRow({
  prefix,
  stuck,
  title,
  badges,
  subtitle,
  backLabel,
  onBack,
  actions,
}: {
  /** The page's test-id prefix — `warehouse-order` on the order's page, `pick-order` on the pick page. */
  prefix: string;
  /** The bar's copy — smaller, cut to one line, the shop under the number. */
  stuck: boolean;
  title: ReactNode;
  /** Beside the heading — the status, the deadline. The page's row only. */
  badges?: ReactNode;
  /** Under the number on the bar's copy — words (cut to one line), or badges. */
  subtitle?: ReactNode;
  backLabel: string;
  onBack: () => void;
  /** Held to the right. On a phone, `CompactActions` (a-phone-header-action-is-an-icon). */
  actions?: ReactNode;
}) {
  return (
    // On a phone the row is as tight as the bar's (every-phone-title-is-20px).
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

      {stuck ? (
        <Stack gap="0" minW="0" flex="1">
          <Heading size="md" truncate minW="0">
            {title}
          </Heading>
          {typeof subtitle === "string" ? (
            subtitle && (
              <Text fontSize="sm" color="fg.muted" truncate>
                {subtitle}
              </Text>
            )
          ) : (
            subtitle && (
              <Flex align="center" gap="2" mt="0.5" minW="0" wrap="wrap">
                {subtitle}
              </Flex>
            )
          )}
        </Stack>
      ) : (
        <Flex align="center" gap="2" wrap="wrap" flex="1" minW="0">
          <Heading size="lg" data-testid={`${prefix}-title`}>
            {title}
          </Heading>
          {badges}
        </Flex>
      )}

      {actions}
    </Flex>
  );
}
