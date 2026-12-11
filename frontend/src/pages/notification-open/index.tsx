import { useEffect, useMemo, useRef } from "react";
import { Center, Spinner, Stack, Text } from "@chakra-ui/react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { parsePush, pushOpenStep } from "../../features/notifications/push/pushOpen";
import { useNotificationMarkRead } from "../../features/notifications/queries";
import { recordPathOf } from "../../features/notifications/recordPath";
import { CURRENT_TEAM_KEY, useTeam } from "../../features/team/TeamContext";
import { usePageTitle } from "../../layouts/PageTitleProvider";

// A PUSH'S TAP LANDS HERE — /notifications/open?push=<the push's protojson> (public/sw.js), backlog #335,
// `the-notifications-are-pushed-through-fcm` (*on the device*: a tap opens the app on the record, switching to its
// team, and marks it read). It takes ONE step (features/notifications/push/pushOpen.ts) and leaves:
//
//   | the push                             | here                                                                  |
//   | ------------------------------------ | --------------------------------------------------------------------- |
//   | this tab's team                      | the item marked read for this person, its record opened in place of   |
//   |                                      | this page (as a row's tap opens it — a parcel read first)             |
//   | another team the person is in        | this tab moves to that team (its session key, as the switcher does)    |
//   |                                      | and loads this same page again — a team switch reloads the whole app  |
//   | unreadable / a team no longer theirs | the home page                                                         |
//
// Signed out, the shell sends the person to sign in first and back here after (ProtectedRoute keeps the address).
export function NotificationOpenPage() {
  const { t } = useTranslation();
  // The tab reads what the page says, not the menu's Notifikasi (the-browser-tab-names-the-page-and-its-record).
  usePageTitle({ heading: t("notification.push.opening") });
  const [params] = useSearchParams();
  const raw = params.get("push");
  const push = useMemo(() => parsePush(raw), [raw]);
  const { current, teams, ready } = useTeam();
  const navigate = useNavigate();
  const markRead = useNotificationMarkRead(current?.teamId).mutate;
  // One step per arrival — StrictMode runs the effect twice, and a mark or a reload must not.
  const stepped = useRef(false);

  useEffect(() => {
    if (!ready || stepped.current) {
      return;
    }
    stepped.current = true;

    const step = pushOpenStep(
      push,
      current?.teamId,
      teams.map((team) => team.teamId),
    );

    switch (step.kind) {
      case "open":
        markRead(step.item.id);
        void recordPathOf(step.item, step.teamId).then((to) => navigate(to, { replace: true }));

        return;
      case "switch":
        window.sessionStorage.setItem(CURRENT_TEAM_KEY, step.teamId.toString());
        window.location.replace(window.location.href);

        return;
      default:
        navigate("/", { replace: true });
    }
  }, [ready, push, current?.teamId, teams, markRead, navigate]);

  return (
    <Center py="16" data-testid="notification-opening">
      <Stack align="center" gap="3">
        <Spinner color="brand.solid" />
        <Text color="fg.muted" fontSize="sm">
          {t("notification.push.opening")}
        </Text>
      </Stack>
    </Center>
  );
}
