import { useEffect, useReducer } from "react";
import { HStack, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../../features/auth/AuthContext";
import { getToken } from "../../../features/auth/tokenStorage";
import { LanguageSwitch } from "../../../layouts/PreferenceSwitches";
import { StorefrontMark } from "../../components/StorefrontMark";
import { extensionPlatform } from "../../platform";
import { useSharedStoreChanges } from "../../sharedStore";
import { EXTENSION_TEAM_KEY, ExtensionTeamProvider } from "../../team";
import { AccountCard } from "./components/AccountCard";
import { ServerCard } from "./components/ServerCard";
import { TeamCard } from "./components/TeamCard";

// THE EXTENSION'S SETTINGS PAGE — manifest.json's `options_ui` (options.html, opened in a TAB): Chrome's right-click ▸
// Opsi on the toolbar icon, and the side panel's ⚙ (the-icon-opens-the-panel-and-settings-is-the-extensions-page,
// owner C — it replaced the toolbar popup AND the panel's Settings view):
//   the title    the extension's name with its storefront, *Settings* under it; the language switch at the right
//   Account      who is signed in + Sign Out; signed out, one line: sign in through the side panel (⚠ my spec — the
//                login form stays in the panel, where the work is)
//   Team         the extension's current team, as the popup showed it — signed in only
//   Server       the panel's old Server card, as it was (components/ServerCard.tsx)
// One column for a whole browser tab (the cards were drawn for the 400px panel), centred.
//
// THE OPEN PANELS FOLLOW THIS PAGE (sharedStore.ts): Sign Out here — and a new API address, which signs out — writes
// the signed-out mark every open panel hears; a new web app address the panels read from the next click. And THIS PAGE
// FOLLOWS THE PANELS (⚠ my spec): a team picked in a panel is drawn here again, and a sign-in in a panel while this page
// says signed out loads the page again — its person, its team — so a page opened earlier never shows a stale account.
export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const { identity, ready } = useAuth();
  // Each team picked in a panel: the team provider read the stored team when it mounted, so it mounts again.
  const [teamPicks, teamPicked] = useReducer((n: number) => n + 1, 0);

  useSharedStoreChanges((change, key) => {
    // Another settings page signed out, or moved the server: this one's sign-in and transport are stale too.
    if (change === "signed-out" || change === "api") {
      extensionPlatform.reloadPage();

      return;
    }

    if (key === EXTENSION_TEAM_KEY) {
      teamPicked();

      return;
    }

    // Signed in in a panel ("remember me" — the token lands in the shared store) while this page says signed out.
    if (ready && identity === null && getToken() !== null) {
      extensionPlatform.reloadPage();
    }
  });

  // The tab's title names the page.
  useEffect(() => {
    document.title = `${t("swx:settings.title")} · ${t("swx:name")}`;
  }, [t, i18n.language]);

  return (
    <Stack maxW="xl" mx="auto" p="page" gap="section" data-testid="swx-settings">
      <HStack justify="space-between" align="center" gap="card">
        <HStack gap="2.5" minW="0" color="brand.solid">
          <StorefrontMark size={28} />
          <Stack gap="0" minW="0">
            <Text fontSize="lg" fontWeight="bold" lineHeight="short" truncate data-testid="swx-settings-name">
              {t("swx:name")}
            </Text>
            <Text fontSize="sm" color="fg.muted" data-testid="swx-settings-title">
              {t("swx:settings.title")}
            </Text>
          </Stack>
        </HStack>
        <LanguageSwitch size="md" />
      </HStack>

      {identity ? (
        <ExtensionTeamProvider key={teamPicks}>
          <AccountCard />
          <TeamCard />
        </ExtensionTeamProvider>
      ) : (
        <AccountCard />
      )}

      <ServerCard />
    </Stack>
  );
}
