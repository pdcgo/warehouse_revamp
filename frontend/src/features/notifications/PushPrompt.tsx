import { Box, Button, Flex, Icon, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { BellOff, BellRing, Check, MonitorX, SquarePlus } from "lucide-react";
import { useTranslation } from "react-i18next";

import type { NotificationFeed } from "./NotificationFeed";
import { PUSH_DEVICE_TEXT, PUSH_PROMPT_TEXT, pushPromptOf } from "./pushState";
import type { PushPermission, PushPrompt as PushPromptKind } from "./pushState";

export const description =
  "The row at the top of the Notifikasi page while push is off in this browser — Aktifkan notifikasi with its button when never asked, a one-line how-to when the browser blocked it, an add-to-home-screen hint on an iPhone — gone once the browser allows. Never a prompt at sign-in.";

// THE PUSH ROW — at the top of the Notifikasi page, above its chips (`the-notifications-are-pushed-through-fcm`,
// *asking permission*; notifications-open-from-a-menu-item-and-their-page moved it there from the bell's panel):
//
//   never asked     ┌──────────────────────────────────────────────┐
//                   │ (🔔) Aktifkan notifikasi           [Aktifkan] │   ← the button opens the browser's own prompt
//                   │      Dapat kabar di perangkat ini, walau …    │
//                   └──────────────────────────────────────────────┘
//   blocked         │ (🔕) Notifikasi diblokir di browser ini       │   ← amber: only the browser's settings undo it
//                   │      Klik ikon gembok … → Notifikasi → Izinkan │
//   an iPhone       │ (⊞)  Aktifkan notifikasi                      │
//   (not on home)   │      Di iPhone: Bagikan → Tambah ke Layar …   │
//   allowed         (no row)

const PROMPT: Record<PushPromptKind, { icon: LucideIcon; palette: string }> = {
  ask: { icon: BellRing, palette: "info" },
  blocked: { icon: BellOff, palette: "warning" },
  homeScreen: { icon: SquarePlus, palette: "info" },
};

/**
 * The top row while this browser has no push yet — nothing once it allows. Full-bleed by default (under a header, as
 * the prototype's stories draw it); `framed` on a page, where it stands as a box of its own (the Notifikasi page's top,
 * notifications-open-from-a-menu-item-and-their-page).
 */
export function PushPrompt({ feed, framed = false }: { feed: NotificationFeed; framed?: boolean }) {
  const { t } = useTranslation();
  // Nothing wired (a story with no push): nothing to offer.
  const prompt = feed.push ? pushPromptOf(feed.push.permission) : null;

  if (prompt === null) {
    return null;
  }

  const spec = PROMPT[prompt];
  const text = PUSH_PROMPT_TEXT[prompt];

  return (
    <Flex
      colorPalette={spec.palette}
      align="center"
      gap="3"
      px="4"
      py="2.5"
      bg="colorPalette.subtle"
      borderBottomWidth={framed ? undefined : "1px"}
      borderWidth={framed ? "1px" : undefined}
      rounded={framed ? "l2" : undefined}
      borderColor={framed ? "colorPalette.muted" : "border"}
      data-testid="notification-push-prompt"
      data-state={prompt}
    >
      <Flex boxSize="8" flexShrink={0} rounded="full" align="center" justify="center" bg="bg.panel" color="colorPalette.fg">
        <Icon as={spec.icon} boxSize="4" />
      </Flex>
      <Box flex="1" minW="0">
        <Text fontSize="sm" fontWeight="bold">
          {t(text.title)}
        </Text>
        <Text fontSize="xs" color="fg.muted" data-testid="notification-push-hint">
          {t(text.hint)}
        </Text>
      </Box>
      {prompt === "ask" && (
        <Button
          size="xs"
          colorPalette="brand"
          flexShrink={0}
          onClick={feed.askPush}
          loading={feed.askingPush ?? false}
          data-testid="notification-push-ask"
        >
          <Icon as={BellRing} boxSize="3.5" />
          {t("notification.push.askButton")}
        </Button>
      )}
    </Flex>
  );
}

const DEVICE_LINE: Record<PushPermission, { icon: LucideIcon; color: string }> = {
  unasked: { icon: BellRing, color: "fg.muted" },
  blocked: { icon: BellOff, color: "warning.fg" },
  needsHomeScreen: { icon: SquarePlus, color: "info.fg" },
  allowed: { icon: Check, color: "success.fg" },
  unsupported: { icon: MonitorX, color: "fg.muted" },
};

/**
 * Under the profile's switch: what THIS browser can do — it asks when turned on, the how-to when blocked, the
 * home-screen hint on an iPhone, "cannot receive" with no push at all; "receives" only while it is on.
 */
export function PushDeviceLine({ feed }: { feed: NotificationFeed }) {
  const { t } = useTranslation();

  if (!feed.push) {
    return null;
  }

  const { permission, enabled } = feed.push;

  if (permission === "allowed" && !enabled) {
    return null;
  }

  const line = DEVICE_LINE[permission];

  return (
    <Flex align="center" gap="1.5" fontSize="xs" color={line.color} data-testid="profile-push-device" data-state={permission}>
      <Icon as={line.icon} boxSize="3.5" flexShrink={0} />
      <Text>{t(PUSH_DEVICE_TEXT[permission])}</Text>
    </Flex>
  );
}
