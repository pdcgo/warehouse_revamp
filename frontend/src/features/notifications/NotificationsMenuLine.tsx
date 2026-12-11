import { Box, Flex, Icon, Text } from "@chakra-ui/react";
import { Bell } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import type { NotificationFeed } from "./NotificationFeed";
import { UnreadCount } from "./NotificationRow";

export const description =
  "The phone's notifications: Notifikasi with the unread count as the More sheet's first line, opening the Notifikasi page and lit while on it; and the dot the ☰ tab carries while something is unread.";

// THE PHONE'S NOTIFICATIONS — it has no top bar to hang anything on (`the-phone-shell-has-no-top-bar`), so
// (notifications-open-from-a-menu-item-and-their-page, *the phone*):
//
//   the tab bar               the More sheet                      the Notifikasi page
//   ⌂  🛒  (TM)  📦  ☰•       ╭──────────────────────────────╮    Notifikasi                  ✓✓
//                 └ unread   │ Menu                       ✕ │    (Semua) (Belum dibaca)
//                            │ 🔔 Notifikasi            (3) │ ─► (📋) Toko Melati …          •
//                            │ ──────────────────────────── │    …a page at a time…
//                            │ Beranda …                    │
//
// The line closes the sheet as it opens the page — the same page the desktop's menu item opens, no list sheet of its own
// (the bell's bottom sheet went with the bell).

/**
 * The More sheet's first line — *Notifikasi* and the unread count; a tap opens the Notifikasi page and closes the sheet
 * (notifications-open-from-a-menu-item-and-their-page). Lit while on that page, as the sheet's other lines are.
 */
export function NotificationsMenuLine({
  feed,
  active,
  onOpen,
}: {
  feed: NotificationFeed;
  active: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Box pb="2" mb="1" borderBottomWidth="1px" borderColor="border">
      <Link
        to={NOTIFICATIONS_PATH}
        onClick={onOpen}
        aria-current={active ? "page" : undefined}
        aria-label={
          feed.unread > 0
            ? `${t("notification.title")} · ${t("notification.unreadCount", { count: feed.unread })}`
            : t("notification.title")
        }
        data-testid="menu-sheet-notifications"
      >
        <Flex
          align="center"
          gap="3"
          w="full"
          rounded="md"
          px="3"
          // 44px, as the sheet's other rows — a thumb's target.
          py="2.5"
          fontSize="sm"
          fontWeight="medium"
          bg={active ? "brand.solid" : "transparent"}
          color={active ? "brand.contrast" : "fg.muted"}
          _active={{ bg: active ? "brand.solid" : "bg.muted" }}
        >
          <Icon as={Bell} boxSize="4" flexShrink={0} />
          <Text flex="1">{t("notification.title")}</Text>
          <UnreadCount unread={feed.unread} testId="menu-sheet-notifications-count" />
        </Flex>
      </Link>
    </Box>
  );
}

/** Where the line goes — the menu's own Notifikasi item's page (layouts/nav.ts `NOTIFICATIONS`). */
const NOTIFICATIONS_PATH = "/notifications";

/** The ☰ tab's mark while something is unread — a dot, never a figure (the tab bar has no room for one). */
export function UnreadDot() {
  return (
    <Box
      position="absolute"
      top="-0.5"
      right="-1"
      boxSize="2.5"
      rounded="full"
      bg="brand.solid"
      borderWidth="2px"
      borderColor="bg.subtle"
      aria-hidden
      data-testid="bottom-nav-more-dot"
    />
  );
}
