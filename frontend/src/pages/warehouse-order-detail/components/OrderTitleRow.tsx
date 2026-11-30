import type { ReactNode } from "react";
import { Flex, Heading, Icon, IconButton, Stack, Text } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

// THE WAREHOUSE ORDER PAGE'S TITLE ROW — back as an icon, the order's number as the heading with its status beside it,
// the acts held to the right. ONE builder, drawn twice, as the batch page's (BatchTitleRow): the page's title, and the
// bar that sticks once that title has scrolled behind it (the-title-row-is-the-sticky-bar) — so nothing can be done from
// one that the other lacks.
//
// The bar names the SHOP under the number: on the page the shop sits in the card under the title row, but once that has
// scrolled away *Pesanan #1234* alone says nothing about whose parcel is being read.
//
// Test ids: `warehouse-order-back`, `warehouse-order-title` on the page's row; `warehouse-order-sticky-back` on the bar's.
// The badges and the actions are the caller's, built per row with their own ids.
export function OrderTitleRow({
  stuck,
  title,
  badges,
  subtitle,
  backLabel,
  onBack,
  actions,
}: {
  /** The bar's copy — smaller, cut to one line, the shop under the number. */
  stuck: boolean;
  title: ReactNode;
  /** Beside the heading — the status, and Cetak ulang label when it is asked for. The page's row only. */
  badges?: ReactNode;
  /** Under the number on the bar's copy. */
  subtitle?: string;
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
        data-testid={stuck ? "warehouse-order-sticky-back" : "warehouse-order-back"}
        onClick={onBack}
      >
        <Icon as={ArrowLeft} boxSize="4" />
      </IconButton>

      {stuck ? (
        <Stack gap="0" minW="0" flex="1">
          <Heading size="md" truncate minW="0">
            {title}
          </Heading>
          {subtitle && (
            <Text fontSize="sm" color="fg.muted" truncate>
              {subtitle}
            </Text>
          )}
        </Stack>
      ) : (
        <Flex align="center" gap="2" wrap="wrap" flex="1" minW="0">
          <Heading size="lg" data-testid="warehouse-order-title">
            {title}
          </Heading>
          {badges}
        </Flex>
      )}

      {actions}
    </Flex>
  );
}
