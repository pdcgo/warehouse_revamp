import { useEffect, useLayoutEffect, useRef } from "react";
import { Stack, Switch, Text } from "@chakra-ui/react";
import { BellRing } from "lucide-react";
import { useTranslation } from "react-i18next";

import { FoldSection } from "../../../components/chrome/FoldSection";
import { useNotificationFeed } from "../../../features/notifications/NotificationFeed";
import { PushDeviceLine } from "../../../features/notifications/PushPrompt";
import { pushSwitchOf } from "../../../features/notifications/pushState";
import { profileFold } from "./profileFolds";

// NOTIFIKASI — the person's own *Notifikasi push* switch (`the-notifications-are-pushed-through-fcm`, *turning it off*):
//
//   🔔 Notifikasi                                              ˅
//   ◉ Notifikasi push
//     Kabar untuk tim Anda sampai ke perangkat Anda saat aplikasi tertutup. Halaman Notifikasi tetap mencatat semuanya.
//     ✓ Browser ini menerima notifikasi push.        ← THIS browser: asks when turned on / the how-to when blocked /
//                                                       the iPhone's home-screen hint / "cannot receive"
//
// On by default once a browser allows; off stops the pushes only — the Notifikasi page keeps every notification either
// way (notifications-open-from-a-menu-item-and-their-page).
// Live since backlog #335: the app's feed reads this browser's permission and the person's switch
// (features/notifications/push/useLivePush.ts) — the switch's answer only while this section is on screen (`watchPush`).
// Drawn wherever a feed carries push; with none (a story mounting no provider) the page is as it was.
export function PushNotificationsSection() {
  const { t } = useTranslation();
  const feed = useNotificationFeed();
  // On screen: the live feed reads the person's switch only while it is.
  const watchPush = feed?.watchPush;
  useEffect(() => watchPush?.(), [watchPush]);

  // A SCREEN READER reads the switch's hidden checkbox, not its drawing (backlog #355). A click toggles that checkbox
  // itself before the app decides, and the switch is controlled: when the app keeps it as drawn — the browser's prompt
  // refused or closed — nothing redraws it, so the checkbox kept the click ("checked" under a switch drawn off). After
  // every render it is put back to what is drawn.
  const drawnOn = feed?.push ? pushSwitchOf(feed.push).checked : false;
  const inputRef = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (input && input.checked !== drawnOn) {
      input.checked = drawnOn;
    }
  });

  if (!feed?.push) {
    return null;
  }

  const push = feed.push;
  const { checked, disabled } = pushSwitchOf(push);

  return (
    <FoldSection
      {...profileFold("notifications")}
      icon={BellRing}
      title={t("notification.push.sectionTitle")}
      testId="profile-notifications"
    >
      <Stack gap="1.5">
        <Switch.Root
          checked={checked}
          disabled={disabled || (feed.askingPush ?? false)}
          onCheckedChange={(e) => {
            // Never asked in this browser: turning it on is what asks — the browser's own prompt.
            if (e.checked && push.permission === "unasked") {
              feed.askPush();
              return;
            }
            feed.setPushEnabled(e.checked);
          }}
          data-testid="profile-push-switch"
          data-loading={push.loading ? "" : undefined}
        >
          <Switch.HiddenInput ref={inputRef} />
          <Switch.Control />
          <Switch.Label fontWeight="bold">{t("notification.push.switchLabel")}</Switch.Label>
        </Switch.Root>
        <Text fontSize="xs" color="fg.muted">
          {t("notification.push.switchHint")}
        </Text>
        <PushDeviceLine feed={feed} />
      </Stack>
    </FoldSection>
  );
}
