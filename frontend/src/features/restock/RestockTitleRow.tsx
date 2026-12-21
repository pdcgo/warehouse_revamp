import type { ReactNode, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Flex, Heading, HStack, Icon, IconButton, Stack } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";

// A RESTOCK PAGE'S TITLE ROW — the product page's shape (the-restock-detail-is-the-product-pages-shape): back as its icon,
// the title, its badges, the actions held right. ONE builder, drawn twice: as the page's title, and as the sticky bar once
// that title has scrolled behind it.
//
// THE TITLE IS THE RESTOCK'S NUMBER, ON EVERY WIDTH (owner, 2026-12-21, a-restocks-title-is-its-number — 🔄 the order id
// that led it, the-title-is-the-reference-alone):
//
//   ←  Restok #1001   [Dalam Perjalanan] [kurang 1]                                 [✎ Ubah] [⊘ Batalkan] …
//      (🧾 INV/2026/10/1001 ⧉) (▥ JNE0123456789 ⧉)      ← NOT this row's: the page draws ReferencePills under it
//
// The order id and the resi are pills the PAGE draws under this row, over the products — never part of the heading, and
// never on the bar's copy.
//
// `badgesUnder` — THE BADGES ON A LINE OF THEIR OWN, UNDER THE TITLE (owner, 2026-12-17, the warehouse's page on a phone,
// the-phones-restock-badges-sit-under-the-resi): the status and the marks leave the title's line, so the title has the row
// beside the back arrow and the actions to itself. The bar's copy too.
export function RestockTitleRow({
  stuck,
  request,
  backLabel,
  onBack,
  titleRef,
  badges,
  actions,
  badgesUnder = false,
}: {
  /** The bar's copy — smaller, its ids suffixed so the page's stay unique. */
  stuck: boolean;
  request: RestockRequest;
  backLabel: string;
  onBack: () => void;
  /** The page's own row — what useStickyTitle watches, all of it. Ignored on the bar's copy. */
  titleRef?: RefObject<HTMLDivElement>;
  badges?: ReactNode;
  actions?: ReactNode;
  /** The badges on their own line under the title, not beside it — the page's copy and the bar's alike. */
  badgesUnder?: boolean;
}) {
  const { t } = useTranslation();
  const under = badgesUnder;

  return (
    // On a phone the row is as tight as the bar's — every pixel beside the back arrow and the actions is the title's
    // (every-phone-title-is-20px).
    <Flex ref={stuck ? undefined : titleRef} align="center" gap={stuck ? "2" : { base: "2", md: "card" }} minW="0">
      <IconButton
        size="sm"
        variant="ghost"
        flexShrink={0}
        aria-label={backLabel}
        title={backLabel}
        data-testid={stuck ? "restock-detail-sticky-back" : "restock-detail-back"}
        onClick={onBack}
      >
        <Icon as={ArrowLeft} boxSize="4" />
      </IconButton>

      <Stack gap={stuck ? "0" : "1"} minW="0" flex="1">
        <HStack gap="2" minW="0" wrap={stuck ? "nowrap" : "wrap"}>
          <Heading size={stuck ? "md" : "lg"} minW="0" truncate data-testid={stuck ? undefined : "restock-detail-title"}>
            {t("restock.detail.requestTitle", { id: request.id.toString() })}
          </Heading>
          {!under && badges}
        </HStack>

        {under && badges && (
          <HStack gap="2" wrap="wrap" data-testid={stuck ? "restock-detail-sticky-badges" : "restock-detail-badges"}>
            {badges}
          </HStack>
        )}
      </Stack>

      {actions}
    </Flex>
  );
}
