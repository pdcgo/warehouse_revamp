import { useId, useState } from "react";
import { Box, Flex, Icon, IconButton, Popover, Portal, Text, Tooltip } from "@chakra-ui/react";
import { Bell } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { NotificationFeed } from "./NotificationFeed";
import { MarkAllReadButton, NotificationList, UnreadCount } from "./NotificationList";
import { PushPrompt } from "./PushPrompt";

export const description =
  "The desktop sidebar's bell: the current team's unread count on its corner (`9+` past nine, nothing at zero) and, on a click, a panel of the latest 20 under it — beside the rail when the sidebar is collapsed — with Mark All as Read at the top, and Aktifkan notifikasi above the list while push is off in this browser.";

// THE BELL — in the sidebar's logo row, at its right, before the « (`the-bell-is-a-teams-notification-feed`); under
// the mark when the sidebar is collapsed to its icons, before the » (`the-sidebar-collapses-to-its-icons`):
//
//   open sidebar                                collapsed
//   ┌──────────────────────────┐                ┌──────┐
//   │ ⌂ PDC Warehouse   🔔③  « │                │  ⌂   │
//   │            ┌──────────────────────────┐   │ 🔔③ ─┼─► the panel, beside the rail
//   │            │ Notifikasi  ✓✓ Tandai …  │   │  »   │
//   │            │ (📋) Toko Melati …     • │   └──────┘
//   │            │ …the latest 20…          │
//   │            └──────────────────────────┘   ← hangs from the bell, over the page
//
// No top bar comes back (`the-desktop-shell-has-no-top-bar`). The panel is a POPOVER — no backdrop; Escape, a click
// outside or a tap on an item shuts it, and a shut panel is unmounted.
export function NotificationBell({ feed, collapsed }: { feed: NotificationFeed; collapsed: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // ONE trigger for the tooltip AND the popover: both find their trigger by id, and two asChild triggers on one
  // button leave one id on it — the popover then cannot find its anchor and draws the panel at the window's corner.
  const triggerId = useId();

  // The bell's name, and what its figure counts — its tooltip and its accessible name.
  const label =
    feed.unread > 0
      ? `${t("notification.title")} · ${t("notification.unreadCount", { count: feed.unread })}`
      : t("notification.title");

  return (
    <Popover.Root
      lazyMount
      unmountOnExit
      ids={{ trigger: triggerId }}
      // The focus stays on the bell: moved to the panel's first button, Tandai Semua Dibaca opened looking pressed.
      autoFocus={false}
      open={open}
      onOpenChange={(e) => setOpen(e.open)}
      // Collapsed: the bell sits in the middle of the 64px rail, so the gutter clears the rail's edge and then keeps the
      // workspace panel's 10px from it — the panel opens BESIDE the rail, never over it.
      positioning={{ placement: collapsed ? "right-start" : "bottom-start", gutter: collapsed ? 26 : 6 }}
    >
      <Tooltip.Root
        ids={{ trigger: triggerId }}
        openDelay={150}
        closeDelay={50}
        disabled={open}
        positioning={{ placement: collapsed ? "right" : "bottom" }}
      >
        <Tooltip.Trigger asChild>
          <Popover.Trigger asChild>
            <IconButton
              size="xs"
              variant="ghost"
              color="fg.muted"
              position="relative"
              overflow="visible"
              aria-label={label}
              _hover={{ bg: "bg.muted" }}
              // Pressed while its panel hangs from it, as the workspace card reads.
              _expanded={{ bg: "bg.muted", color: "brand.fg" }}
              data-testid="notification-bell"
            >
              <Icon as={Bell} boxSize="4" />
              {/* The figure rides the bell's corner — the sidebar's own count look. */}
              <Box position="absolute" top="-1" right="-1.5">
                <UnreadCount unread={feed.unread} testId="notification-bell-count" />
              </Box>
            </IconButton>
          </Popover.Trigger>
        </Tooltip.Trigger>
        <Portal>
          <Tooltip.Positioner>
            <Tooltip.Content>{label}</Tooltip.Content>
          </Tooltip.Positioner>
        </Portal>
      </Tooltip.Root>

      <Portal>
        <Popover.Positioner>
          <Popover.Content w="400px" maxW="calc(100vw - 2rem)" p="0" overflow="hidden" data-testid="notification-panel">
            <Flex align="center" gap="2" ps="4" pe="2" py="2.5" borderBottomWidth="1px" borderColor="border">
              <Text flex="1" fontSize="md" fontWeight="bold">
                {t("notification.title")}
              </Text>
              <MarkAllReadButton feed={feed} />
            </Flex>
            {/* While push is off in this browser: Aktifkan notifikasi, the how-to, or the iPhone's hint — above the list. */}
            <PushPrompt feed={feed} />
            {/* Twenty rows are taller than a laptop's window: the list scrolls inside the panel. */}
            <Box maxH="min(70dvh, 34rem)" overflowY="auto">
              <NotificationList feed={feed} onOpened={() => setOpen(false)} />
            </Box>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}
