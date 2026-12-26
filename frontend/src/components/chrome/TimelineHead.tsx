import type { ReactNode } from "react";
import { Box, Button, Flex, Icon, Popover, Portal, Text } from "@chakra-ui/react";
import { UserRound } from "lucide-react";

import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { formatUnixDateTimeLong, formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { useElementWidth } from "../../lib/useElementWidth";
import { personName } from "../../lib/users";
import { RootTeamBadge } from "../entity/ActorName";
import { UserItem } from "../entity/UserItem";

// THE FIRST LINE OF A TIMELINE STEP — WHEN, AND WHO (a-timeline-step-is-headed-by-its-date-and-person): the date first,
// then the person with their icon — right after it where the timeline is wide, at the far right where it is narrow, a long
// name cut with an ellipsis.
//
//   WIDE (a page's main column)                     NARROW (a phone, a side column, a popup)
//   ● 16 Desember 2026 11:11  👤 Budi Santoso        ● 16 Des 11:11              👤 Budi Sant…
//   │ Restok dibuat [Dalam Perjalanan]              │ Restok dibuat [Dalam Perjalanan]
//
// The width is the TIMELINE's, measured (useWideTimeline) — a restock page's side column is narrow on a wide screen, so a
// viewport breakpoint would pick the wrong date. The person is an icon and the name; a person the screen could look up
// opens their card — picture, name, @username — in a popover (⚠ my reading: what the screen knows of them
// beyond the name opens from the name). The Root team badge stays beside the name (an-override-shows-a-platform-badge).
export const description =
  "The first line of a timeline step: its date and time, then who did it — an icon and the name, cut with an ellipsis when it is too long. Wide, the date is spelled out (16 Desember 2026 11:11) and the person sits right after it; narrow (a phone, a side column, a popup), the date is short (16 Des 11:11) and the person sits at the far right. A person the screen could look up opens their card (picture, name, @username) in a popover; an override carries the 'by Root team' badge.";

/** At or past this many px the timeline is WIDE — the long date, the person right after it. */
export const WIDE_TIMELINE_PX = 480;

/** The timeline's own width, measured — a callback ref for its root, and whether it is wide. */
export function useWideTimeline<T extends HTMLElement>(): [(el: T | null) => void, boolean] {
  const [ref, width] = useElementWidth<T>();

  return [ref, width >= WIDE_TIMELINE_PX];
}

export interface TimelineHeadProps {
  /** When it happened, unix seconds. 0 → `noDate`. */
  at: bigint;
  /** What a step with no time says — "Tanggal tidak tercatat". A dash when not given. */
  noDate?: string;
  /** The person, looked up — their name opens their card. */
  user?: PublicUser;
  /** The person's name when they could not be looked up ("Pengguna #7", "penulis tidak tercatat"). Nobody → no person. */
  name?: string;
  /** The record's `is_override` — the "by Root team" badge after the name. */
  isOverride?: boolean;
  /** After the person — which team's side they did it for, where two teams move one record (a return: Penjual / Gudang). */
  side?: ReactNode;
  /** From `useWideTimeline`. */
  wide: boolean;
  /** `<testId>-at` on the date, `<testId>-by` on the person, `<testId>-by-card` on the popover's card. */
  testId: string;
}

export function TimelineHead({ at, noDate = "—", user, name, isOverride = false, side, wide, testId }: TimelineHeadProps) {
  const shown = user ? personName(user) : name;
  const date = at > 0n ? (wide ? formatUnixDateTimeLong(at) : formatUnixDateTimeShort(at)) : noDate;

  return (
    // 12px EVERYWHERE, never the `xs` token: a phone page's `phoneText` moves that one up to 13 (a-phones-text-is-a-size-up),
    // and when and who are the quiet line over what was done.
    <Flex align="center" gap="3" minW="0" fontSize="0.75rem" data-testid={`${testId}-head`} data-wide={wide ? "true" : "false"}>
      <Text
        as="span"
        color="fg.muted"
        whiteSpace="nowrap"
        flexShrink={0}
        title={wide ? undefined : formatUnixDateTimeShortHover(at)}
        data-testid={`${testId}-at`}
      >
        {date}
      </Text>

      {shown && (
        <Flex align="center" gap="1.5" minW="0" ms={wide ? undefined : "auto"} data-testid={`${testId}-by`}>
          {user ? (
            <Popover.Root positioning={{ placement: "bottom-start" }} lazyMount unmountOnExit>
              <Popover.Trigger asChild>
                <Button
                  variant="plain"
                  size="xs"
                  h="auto"
                  minW="0"
                  px="0"
                  gap="1"
                  flexShrink={1}
                  color="fg"
                  fontSize="inherit"
                  fontWeight="normal"
                  _hover={{ textDecoration: "underline" }}
                  data-testid={`${testId}-by-open`}
                  // The step may sit in a clickable row or a dialog: reading who it was opens nothing else.
                  onClick={(e) => e.stopPropagation()}
                >
                  <Icon as={UserRound} boxSize="3.5" color="fg.muted" />
                  <Text as="span" truncate>
                    {shown}
                  </Text>
                </Button>
              </Popover.Trigger>
              <Portal>
                <Popover.Positioner>
                  <Popover.Content w="64" maxW="calc(100vw - 2rem)">
                    <Popover.Body p="3" data-testid={`${testId}-by-card`}>
                      <UserItem user={user} size="md" />
                    </Popover.Body>
                  </Popover.Content>
                </Popover.Positioner>
              </Portal>
            </Popover.Root>
          ) : (
            <Flex align="center" gap="1" minW="0">
              <Icon as={UserRound} boxSize="3.5" color="fg.muted" flexShrink={0} />
              <Text as="span" truncate>
                {shown}
              </Text>
            </Flex>
          )}
          {isOverride && (
            <Box flexShrink={0}>
              <RootTeamBadge size="xs" />
            </Box>
          )}
          {side && <Box flexShrink={0}>{side}</Box>}
        </Flex>
      )}
    </Flex>
  );
}
