import { useEffect, useState } from "react";
import type { MouseEvent } from "react";
import { Box, Flex, Icon, Text } from "@chakra-ui/react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { formatUnixRelative } from "../../lib/datetime";
import type { NotificationFeed } from "./NotificationFeed";
import { kindSpec, recordOf, unreadBadge } from "./notificationKinds";
import type { NotificationItem } from "./notificationKinds";

export const description =
  "One notification as a row — an icon by kind, who did what, the record it names and the time ago; an unread one tinted with a dot. A tap opens the record and marks it read. The Notifikasi page draws its rows with it; the unread figure beside the menu's item and the phone's line is here too.";

// A NOTIFICATION, DRAWN ONCE — the Notifikasi page's rows (notifications-open-from-a-menu-item-and-their-page), so no
// screen draws an item a second way:
//
//   ┌───────────────────────────────────────────┐
//   │ (📋) Toko Melati  mengirim restok        • │  ← unread: tinted, the dot
//   │      Restok #102 · 5 menit yang lalu       │
//   ├───────────────────────────────────────────┤
//   │ (⇄)  Gudang Timur  menerima transfer …     │  ← read: plain, quieter
//   │      Transfer #57 · kemarin                │
//   └───────────────────────────────────────────┘
//
// `roomy` gives a phone's rows the 44px a thumb needs; `wide` puts a desktop row on one line.

/**
 * A tap on an item — the Notifikasi page's: an unread one is marked read for this person (a read one is written
 * nothing); a record whose page the feed must read first (a parcel that may be coming IN) opens through the feed, not
 * the row's own link.
 */
export function openItem(feed: NotificationFeed, item: NotificationItem, e: MouseEvent<HTMLAnchorElement>) {
  if (!item.read) {
    feed.markRead(item.id);
  }
  if (feed.openRecord?.(item)) {
    e.preventDefault();
  }
}

/**
 * One item. Stacked (the panel, a phone): who did what on one line, *record · time ago* under it. `wide` (the Notifikasi
 * page on a desktop, notifications-open-from-a-menu-item-and-their-page): all on ONE line — who did what, then *record ·
 * time ago* at the row's right.
 */
export function NotificationRow({
  item,
  now,
  roomy,
  wide = false,
  onOpen,
}: {
  item: NotificationItem;
  now: Date;
  roomy: boolean;
  wide?: boolean;
  onOpen: (e: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const { t } = useTranslation();
  const spec = kindSpec(item.kind);
  const record = recordOf(item);
  const unread = !item.read;

  // Who, then what — ONE line; a long team name gives way to the ellipsis, the verb stays readable.
  const what = (
    <Text fontSize="sm" truncate color={unread ? "fg" : "fg.muted"} data-testid="notification-row-text">
      <Text as="span" fontWeight="bold" color="fg">
        {item.actorTeamName}
      </Text>{" "}
      {t(spec.text)}
    </Text>
  );
  const where = (
    <Text fontSize="xs" color="fg.muted" truncate={!wide} flexShrink={wide ? 0 : undefined} data-testid="notification-row-record">
      <Text as="span" color="fg">
        {t(record.key, record.values)}
      </Text>
      {" · "}
      {formatUnixRelative(item.createdAt, now)}
    </Text>
  );

  return (
    <Link
      to={spec.path(item)}
      onClick={onOpen}
      data-testid={`notification-row-${item.id}`}
      data-unread={unread ? "" : undefined}
      data-kind={item.kind}
    >
      <Flex
        align={wide ? "center" : "flex-start"}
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

        {wide ? (
          <Flex flex="1" minW="0" align="center" gap="4">
            <Box flex="1" minW="0">
              {what}
            </Box>
            {where}
          </Flex>
        ) : (
          <Box flex="1" minW="0">
            {what}
            {where}
          </Box>
        )}

        {/* Unread: the dot, in its own slot so a read row's text ends where an unread one's does. */}
        <Box boxSize="2" mt={wide ? undefined : "1.5"} flexShrink={0} rounded="full" bg={unread ? "brand.solid" : "transparent"} aria-hidden />
        {unread && <Text srOnly>{t("notification.unread")}</Text>}
      </Flex>
    </Link>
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

/** The clock, read again every `everyMs` — so "5 minutes ago" does not go stale while a list stays open. */
export function useNow(everyMs: number): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), everyMs);

    return () => window.clearInterval(timer);
  }, [everyMs]);

  return now;
}
