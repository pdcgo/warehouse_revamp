import { useEffect, useState } from "react";
import type { MouseEvent } from "react";
import { Box, Button, Flex, Icon, Stack, StackSeparator, Text } from "@chakra-ui/react";
import { BellOff, CheckCheck, CircleAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { formatUnixRelative } from "../../lib/datetime";
import type { NotificationFeed } from "./NotificationFeed";
import { kindSpec, recordOf, unreadBadge } from "./notificationKinds";
import type { NotificationItem } from "./notificationKinds";

export const description =
  "The current team's latest notifications, newest first — each an icon by kind, who did what on one line, the record it names and the time ago under it; unread ones tinted with a dot. A tap opens the record and marks it read. The desktop bell's panel and the phone's bottom sheet both draw it.";

// THE LIST — one component for the desktop panel and the phone sheet, so the two cannot draw an item two ways
// (`the-bell-is-a-teams-notification-feed`, *opening it*):
//
//   ┌───────────────────────────────────────────┐
//   │ (📋) Toko Melati  mengirim restok        • │  ← unread: tinted, the dot
//   │      Restok #102 · 5 menit yang lalu       │
//   ├───────────────────────────────────────────┤
//   │ (⇄)  Gudang Timur  menerima transfer …     │  ← read: plain, quieter
//   │      Transfer #57 · kemarin                │
//   └───────────────────────────────────────────┘
//
// `roomy` gives a phone's rows the 44px a thumb needs.
export function NotificationList({
  feed,
  onOpened,
  roomy = false,
}: {
  feed: NotificationFeed;
  /** After a tap — the panel or the sheet closes, the record's page is opening. */
  onOpened: () => void;
  roomy?: boolean;
}) {
  const { t } = useTranslation();
  // "5 minutes ago" goes stale while the list stays open — read the clock again every minute.
  const now = useNow(60_000);
  // On screen: the live feed reads the items only while a list is (the count alone is every screen's).
  const watchList = feed.watchList;
  useEffect(() => watchList?.(), [watchList]);
  const state = feed.listState;

  if (state?.loading) {
    return (
      <Box p="4" data-testid="notification-loading">
        <ListSkeleton rows={3} />
      </Box>
    );
  }

  if (state?.error && feed.items.length === 0) {
    return (
      <Box p="4" data-testid="notification-error">
        <EmptyHint size="sm" icon={CircleAlert} title={t("notification.loadFailed")} description={state.error} />
      </Box>
    );
  }

  if (feed.items.length === 0) {
    return (
      <Box p="4" data-testid="notification-empty">
        <EmptyHint size="sm" icon={BellOff} title={t("notification.emptyTitle")} description={t("notification.emptyHint")} />
      </Box>
    );
  }

  return (
    // A re-read (every minute while open, after a mark) keeps the rows on screen — and says it is reading.
    <RefreshOverlay busy={state?.refreshing ?? false}>
      <Stack gap="0" separator={<StackSeparator />} data-testid="notification-list">
        {feed.items.map((item) => (
          <NotificationRow
            key={item.id}
            item={item}
            now={now}
            roomy={roomy}
            onOpen={(e) => {
              // Only an unread one is written — a read item's tap just opens it.
              if (!item.read) {
                feed.markRead(item.id);
              }
              onOpened();
              // A record whose page the feed must read first opens through the feed, not the row's own link.
              if (feed.openRecord?.(item)) {
                e.preventDefault();
              }
            }}
          />
        ))}
      </Stack>
    </RefreshOverlay>
  );
}

function NotificationRow({
  item,
  now,
  roomy,
  onOpen,
}: {
  item: NotificationItem;
  now: Date;
  roomy: boolean;
  onOpen: (e: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const { t } = useTranslation();
  const spec = kindSpec(item.kind);
  const record = recordOf(item);
  const unread = !item.read;

  return (
    <Link
      to={spec.path(item)}
      onClick={onOpen}
      data-testid={`notification-row-${item.id}`}
      data-unread={unread ? "" : undefined}
      data-kind={item.kind}
    >
      <Flex
        align="flex-start"
        gap="3"
        px="4"
        py={roomy ? "3" : "2.5"}
        bg={unread ? "brand.subtle" : "transparent"}
        _hover={{ bg: unread ? "brand.muted" : "bg.muted" }}
        transition="background 120ms ease"
      >
        <Flex
          boxSize="8"
          flexShrink={0}
          rounded="full"
          align="center"
          justify="center"
          bg={unread ? "bg.panel" : "bg.muted"}
          color={unread ? "brand.fg" : "fg.muted"}
        >
          <Icon as={spec.icon} boxSize="4" />
        </Flex>

        <Box flex="1" minW="0">
          {/* Who, then what — ONE line; a long team name gives way to the ellipsis, the verb stays readable. */}
          <Text fontSize="sm" truncate color={unread ? "fg" : "fg.muted"} data-testid="notification-row-text">
            <Text as="span" fontWeight="bold" color="fg">
              {item.actorTeamName}
            </Text>{" "}
            {t(spec.text)}
          </Text>
          <Text fontSize="xs" color="fg.muted" truncate>
            <Text as="span" color="fg">
              {t(record.key, record.values)}
            </Text>
            {" · "}
            {formatUnixRelative(item.createdAt, now)}
          </Text>
        </Box>

        {unread && (
          <>
            <Box boxSize="2" mt="1.5" flexShrink={0} rounded="full" bg="brand.solid" aria-hidden />
            <Text srOnly>{t("notification.unread")}</Text>
          </>
        )}
      </Flex>
    </Link>
  );
}

/** *Tandai Semua Dibaca* — at the top of the panel and of the sheet; off while nothing is unread. */
export function MarkAllReadButton({ feed }: { feed: NotificationFeed }) {
  const { t } = useTranslation();

  return (
    <Button
      size="xs"
      variant="ghost"
      colorPalette="brand"
      disabled={feed.unread === 0}
      onClick={feed.markAllRead}
      data-testid="notification-mark-all-read"
    >
      <Icon as={CheckCheck} boxSize="4" />
      {t("notification.markAllRead")}
    </Button>
  );
}

/** The unread figure as a small rose count — `9+` past nine, nothing at zero. */
export function UnreadCount({ unread, testId }: { unread: number; testId?: string }) {
  const badge = unreadBadge(unread);

  if (badge === null) {
    return null;
  }

  return (
    <Flex
      minW="4"
      h="4"
      px="1"
      rounded="full"
      align="center"
      justify="center"
      fontSize="2xs"
      fontWeight="bold"
      lineHeight="1"
      bg="brand.solid"
      color="brand.contrast"
      data-testid={testId}
    >
      {badge}
    </Flex>
  );
}

function useNow(everyMs: number): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), everyMs);

    return () => window.clearInterval(timer);
  }, [everyMs]);

  return now;
}
