import { useRef } from "react";
import { Box, CloseButton, Drawer, Flex, Icon, Portal, Text } from "@chakra-ui/react";
import { Bell } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { NotificationFeed } from "./NotificationFeed";
import { MarkAllReadButton, NotificationList, UnreadCount } from "./NotificationList";
import { PushPrompt } from "./PushPrompt";

export const description =
  "The phone's notifications: Notifikasi with the unread count as the More sheet's first line, opening the latest 20 in a bottom sheet with Mark All as Read at its top and Aktifkan notifikasi above the list while push is off on the phone; and the dot the ☰ tab carries while something is unread.";

// THE PHONE'S NOTIFICATIONS — it has no top bar to hang a bell on (`the-phone-shell-has-no-top-bar`), so
// (`the-bell-is-a-teams-notification-feed`, *the bell — phone*):
//
//   the tab bar               the More sheet                      the list — a sheet from the bottom
//   ⌂  🛒  (TM)  📦  ☰•       ╭──────────────────────────────╮    ╭──────────────────────────────╮
//                 └ unread   │ Menu                       ✕ │    │ Notifikasi  ✓✓ Tandai …    ✕ │
//                            │ 🔔 Notifikasi            (3) │ ─► │ (📋) Toko Melati …         • │
//                            │ ──────────────────────────── │    │ …the latest 20…              │
//                            │ Beranda …                    │    ╰──────────────────────────────╯
//
// A sheet, not the whole screen (`the-phone-opens-its-panels-from-the-bottom`). The More sheet's line closes the menu as
// it opens the list: the list is where the next tap goes, and two sheets stacked are two layers to dismiss.

/** The More sheet's first line — *Notifikasi* and the unread count; a tap opens the list. */
export function NotificationsMenuLine({ feed, onOpen }: { feed: NotificationFeed; onOpen: () => void }) {
  const { t } = useTranslation();

  return (
    <Box pb="2" mb="1" borderBottomWidth="1px" borderColor="border">
      <Flex
        as="button"
        align="center"
        gap="3"
        w="full"
        rounded="md"
        px="3"
        // 44px, as the sheet's other rows — a thumb's target.
        py="2.5"
        fontSize="sm"
        fontWeight="medium"
        color="fg.muted"
        textAlign="start"
        cursor="pointer"
        _active={{ bg: "bg.muted" }}
        aria-label={
          feed.unread > 0
            ? `${t("notification.title")} · ${t("notification.unreadCount", { count: feed.unread })}`
            : t("notification.title")
        }
        onClick={onOpen}
        data-testid="menu-sheet-notifications"
      >
        <Icon as={Bell} boxSize="4" flexShrink={0} />
        <Text flex="1">{t("notification.title")}</Text>
        <UnreadCount unread={feed.unread} testId="menu-sheet-notifications-count" />
      </Flex>
    </Box>
  );
}

/** The list as a sheet from the bottom. */
export function NotificationSheet({
  feed,
  open,
  onClose,
}: {
  feed: NotificationFeed;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  // The sheet opens with the focus on its ✕, as the More sheet does — not on Tandai Semua Dibaca, its first button.
  const closeRef = useRef<HTMLButtonElement>(null);

  return (
    <Drawer.Root
      open={open}
      onOpenChange={(e) => {
        if (!e.open) {
          onClose();
        }
      }}
      initialFocusEl={() => closeRef.current}
      placement="bottom"
      // Mounted only while open — the list on it is what makes the live feed read its items (`watchList`).
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Drawer.Backdrop />
        <Drawer.Positioner>
          <Drawer.Content roundedTop="l3" maxH="90dvh" data-testid="notification-sheet">
            <Drawer.Header display="flex" alignItems="center" gap="2" borderBottomWidth="1px" borderColor="border" px="card" py="3">
              <Drawer.Title flex="1" fontSize="md">
                {t("notification.title")}
              </Drawer.Title>
              <MarkAllReadButton feed={feed} />
              {/* In the header's row, after Tandai Semua Dibaca — the recipe places a drawer's ✕ absolutely, over it. */}
              <Drawer.CloseTrigger asChild position="static">
                <CloseButton ref={closeRef} size="sm" />
              </Drawer.CloseTrigger>
            </Drawer.Header>
            <Drawer.Body p="0" pb="env(safe-area-inset-bottom)">
              {/* While push is off on this phone: Aktifkan notifikasi, the how-to, or the iPhone's home-screen hint. */}
              <PushPrompt feed={feed} />
              <NotificationList feed={feed} roomy onOpened={onClose} />
            </Drawer.Body>
          </Drawer.Content>
        </Drawer.Positioner>
      </Portal>
    </Drawer.Root>
  );
}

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
