import { Flex, Icon, Span } from "@chakra-ui/react";
import { MapPin } from "lucide-react";

import { SearchMark } from "../../../components/chrome/SearchMark";
import { isFoundIn } from "../../../lib/searchHit";

/**
 * WHO THE PARCEL GOES TO, only while the search found it by that name — a phone's card names no recipient
 * (the-parcels-phone-card), so a parcel found by one would not say why it is there.
 */
export function FoundRecipient({ name, term, testId }: { name: string; term?: string; testId: string }) {
  if (!isFoundIn(name, term)) return null;

  return (
    <Flex align="center" gap="1.5" minW="0" maxW="12rem" fontSize="xs" title={name} data-testid={testId}>
      <Icon as={MapPin} boxSize="3.5" color="fg.muted" flexShrink={0} />
      <Span truncate>
        <SearchMark text={name} term={term} />
      </Span>
    </Flex>
  );
}
