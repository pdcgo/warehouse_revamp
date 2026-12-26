import type { ReactNode, RefObject } from "react";
import { Flex, HStack, Heading, Icon, IconButton, Stack } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

// A RETURN PAGE'S TITLE ROW — the restock page's shape: back as its icon, the title, its badges, the act held right. Drawn
// twice: as the page's title, and as the sticky bar once that title has scrolled behind it.
export function ReturnTitleRow({
  stuck,
  title,
  backLabel,
  onBack,
  titleRef,
  badges,
  actions,
}: {
  /** The bar's copy — smaller, its ids suffixed so the page's stay unique. */
  stuck: boolean;
  title: string;
  backLabel: string;
  onBack: () => void;
  /** The page's own row — what useStickyTitle watches. */
  titleRef: RefObject<HTMLDivElement>;
  badges: ReactNode;
  actions: ReactNode;
}) {
  return (
    <Flex ref={stuck ? undefined : titleRef} align="center" gap={stuck ? "2" : { base: "2", md: "card" }} minW="0">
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

      <Stack minW="0" flex="1">
        <HStack gap="2" minW="0" wrap={stuck ? "nowrap" : "wrap"}>
          <Heading size={stuck ? "md" : "lg"} minW="0" truncate data-testid={stuck ? undefined : "warehouse-order-title"}>
            {title}
          </Heading>
          {badges}
        </HStack>
      </Stack>

      {actions}
    </Flex>
  );
}
