import type { MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, Popover, Portal, Span, Stack, Text } from "@chakra-ui/react";

import type { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { TeamItem } from "./TeamItem";
import { UserItem } from "./UserItem";

export const description =
  "A list row's *Dari*: the team a record comes from and, under it, who made it. A click opens a popover with the team's card and the person's — never the record the row opens.";

const stop = (e: MouseEvent) => e.stopPropagation();

export function FromCell({
  team,
  teamName,
  user,
  by,
  testId,
}: {
  /** The team as known — absent while its name is still being read. */
  team?: { teamName?: string; teamType?: TeamType; teamId?: bigint; imageUrl?: string };
  /** The name on the row — the team's, or its stand-in while it is not known. */
  teamName: string;
  /** Who made the record — absent when the reader may not know, or it is not read yet. */
  user?: Pick<PublicUser, "name" | "username" | "avatarUrl">;
  /** The second line — *oleh Ani*; "" draws none. */
  by: string;
  testId: string;
}) {
  const { t } = useTranslation();

  return (
    <Popover.Root positioning={{ placement: "bottom-start" }} lazyMount unmountOnExit>
      <Popover.Trigger asChild>
        <Button
          variant="plain"
          h="auto"
          p="0"
          minW="0"
          maxW="full"
          justifyContent="flex-start"
          textAlign="start"
          fontWeight="normal"
          aria-label={t("fromCard.open")}
          data-testid={testId}
          onClick={stop}
        >
          <Stack gap="0" minW="0">
            <Span lineClamp={1} textDecoration="underline" textDecorationStyle="dotted" textDecorationColor="border.emphasized">
              {teamName}
            </Span>
            {by && (
              <Span fontSize="xs" color="fg.muted" lineClamp={1}>
                {by}
              </Span>
            )}
          </Stack>
        </Button>
      </Popover.Trigger>
      <Portal>
        <Popover.Positioner onClick={stop}>
          <Popover.Content w="72" maxW="calc(100vw - 2rem)">
            <Popover.Body p="3" data-testid={`${testId}-card`}>
              <Stack gap="3">
                <Stack gap="1">
                  <Text fontSize="xs" color="fg.muted">
                    {t("fromCard.team")}
                  </Text>
                  <TeamItem team={team ?? { teamName }} />
                </Stack>
                {user && (
                  <Stack gap="1">
                    <Text fontSize="xs" color="fg.muted">
                      {t("fromCard.by")}
                    </Text>
                    <UserItem user={user} size="md" />
                  </Stack>
                )}
              </Stack>
            </Popover.Body>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}
