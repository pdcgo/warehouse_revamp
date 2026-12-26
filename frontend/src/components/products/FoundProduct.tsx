import { Flex, Icon, Span } from "@chakra-ui/react";
import { Package } from "lucide-react";

import { searchedLine } from "../../lib/searchHit";
import { SearchMark } from "../chrome/SearchMark";

// THE PRODUCT A SEARCH FOUND A PHONE'S CARD BY — a list card draws counts, not goods, so a card found by a SKU or a product
// name would not say why it is there. One line, only while the search matched a product; nothing otherwise.
export const description =
  "A phone card's line naming the product the list's search found it by, the matched piece marked yellow. Nothing while there is no search, or when the card matched by something else.";

export function FoundProduct({
  items,
  term,
  testId,
}: {
  items: { productCode: string; name: string }[];
  /** The list's search term. */
  term?: string;
  testId?: string;
}) {
  const found = searchedLine(items, term);
  if (!found) return null;

  return (
    <Flex align="center" gap="1.5" minW="0" fontSize="xs" data-testid={testId}>
      <Icon as={Package} boxSize="3.5" color="fg.muted" flexShrink={0} />
      <Span truncate>
        <SearchMark text={found} term={term} />
      </Span>
    </Flex>
  );
}
