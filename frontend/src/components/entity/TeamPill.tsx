import type { ElementType, MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, Icon, Popover, Portal, Span } from "@chakra-ui/react";
import { Warehouse } from "lucide-react";

import type { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { TeamItem } from "./TeamItem";

export const description =
  "A team in a list row, as simple as it gets: a pill — an icon and the name — and a click opens a popover with the team's card (TeamItem: avatar, name, type). For a column whose heading already says what the team is (a restock's warehouse). Its clicks never reach the row it sits on.";

const stop = (e: MouseEvent) => e.stopPropagation();

// A TEAM AS A PILL (owner, 2026-12-21, on the selling restock list: the warehouse column — an icon and the name, its
// detail a popover on a click; "from now on like this"). The row says WHICH team; the card behind the click says the rest.
export function TeamPill({
  team,
  name,
  icon = Warehouse,
  testId,
}: {
  /** The team as known — absent while it is still being read. */
  team?: { teamId?: bigint; teamName?: string; teamType?: TeamType; imageUrl?: string };
  /** The name on the pill — the team's, or its stand-in while it is not known. */
  name: string;
  /** The pill's icon — a warehouse's by default. */
  icon?: ElementType;
  testId: string;
}) {
  const { t } = useTranslation();

  return (
    <Popover.Root positioning={{ placement: "bottom-start" }} lazyMount unmountOnExit>
      <Popover.Trigger asChild>
        <Button
          variant="subtle"
          colorPalette="gray"
          size="xs"
          h="6"
          px="2.5"
          gap="1.5"
          rounded="full"
          maxW="full"
          minW="0"
          fontWeight="medium"
          aria-label={`${name} — ${t("teamPill.open")}`}
          data-testid={testId}
          onClick={stop}
        >
          <Icon as={icon} boxSize="3.5" color="fg.muted" flexShrink={0} />
          <Span truncate>{name}</Span>
        </Button>
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner onClick={stop}>
          <Popover.Content w="72" maxW="calc(100vw - 2rem)">
            <Popover.Body p="3" data-testid={`${testId}-card`}>
              <TeamItem team={team ?? { teamName: name }} />
            </Popover.Body>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}
