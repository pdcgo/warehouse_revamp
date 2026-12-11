import { useEffect, useState } from "react";
import { Box, Button, Code, HStack, Icon, Spinner, Stack, Text } from "@chakra-ui/react";
import { PanelRightOpen } from "lucide-react";
import { useTranslation } from "react-i18next";

import { StorefrontMark } from "../../components/StorefrontMark";
import { SignedInPerson } from "../../components/SignedInPerson";
import { TeamItem } from "../../../components/entity/TeamItem";
import { useAuth } from "../../../features/auth/AuthContext";
import { useTeam } from "../../../features/team/TeamContext";
import { extensionPlatform } from "../../platform";
import { serversInUse } from "../../servers";
import { ExtensionTeamProvider } from "../../team";

// THE TOOLBAR POPUP (≈320px) — who is signed in, the current team, the API address IN USE (the one saved in the
// panel's Settings, else the build's — servers.ts), and ONE action: Open, which opens the side panel on the TAB the
// popup was opened on — that tab only (the-side-panel-belongs-to-the-tab-it-was-opened-on) — and closes the popup
// (it-works-in-chromes-side-panel-opened-from-the-popup). Signed out, it says to sign in in the panel — the panel holds
// the login form — and still offers Open.
export function Popup() {
  const { t } = useTranslation();
  const { identity, ready } = useAuth();

  // The tab this popup was opened on, read when it opens — so the click below can call sidePanel.open at once.
  const [tabId, setTabId] = useState<number | undefined>(undefined);

  useEffect(() => {
    let live = true;

    void extensionPlatform.currentTabId().then((id) => {
      if (live) setTabId(id);
    });

    return () => {
      live = false;
    };
  }, []);

  // ⚠ NO `await` BEFORE sidePanel.open — Chrome allows it only on the click itself. The popup closes once Chrome took
  // the call.
  const open = () => {
    void extensionPlatform.openSidePanel(tabId).finally(() => extensionPlatform.closeWindow());
  };

  return (
    <Stack w="320px" p="card" gap="section" data-testid="swx-popup">
      <HStack gap="2" color="brand.solid">
        <StorefrontMark size={22} />
        <Text fontSize="md" fontWeight="bold" data-testid="swx-popup-title">
          {t("swx:name")}
        </Text>
      </HStack>

      {!ready ? (
        <HStack gap="2" color="fg.muted" data-testid="swx-popup-loading">
          <Spinner size="sm" />
          <Text fontSize="sm">{t("swx:popup.loading")}</Text>
        </HStack>
      ) : identity ? (
        <ExtensionTeamProvider>
          <SignedIn />
        </ExtensionTeamProvider>
      ) : (
        <Text fontSize="sm" color="fg.muted" data-testid="swx-popup-signed-out">
          {t("swx:popup.signedOut")}
        </Text>
      )}

      <Stack gap="1">
        <Button
          colorPalette="brand"
          w="full"
          onClick={open}
          // Inside the extension the tab is known a moment after the popup opens; outside it (a story) there is none.
          disabled={extensionPlatform.inExtension() && tabId === undefined}
          data-testid="swx-popup-open"
        >
          <Icon as={PanelRightOpen} boxSize="4" />
          {t("swx:popup.open")}
        </Button>
        <Text fontSize="xs" color="fg.muted" textAlign="center">
          {t("swx:popup.openHelp")}
        </Text>
      </Stack>
    </Stack>
  );
}

function SignedIn() {
  const { t } = useTranslation();
  const { current, ready } = useTeam();

  return (
    <Stack gap="card" data-testid="swx-popup-signed-in">
      <Stack gap="1">
        <Text fontSize="xs" fontWeight="bold" color="fg.label">
          {t("swx:popup.signedIn")}
        </Text>
        <Box data-testid="swx-popup-person">
          <SignedInPerson />
        </Box>
      </Stack>

      <Stack gap="1">
        <Text fontSize="xs" fontWeight="bold" color="fg.label">
          {t("swx:popup.team")}
        </Text>
        {!ready ? (
          <Spinner size="sm" data-testid="swx-popup-team-loading" />
        ) : current ? (
          <Box data-testid="swx-popup-team">
            <TeamItem team={current} />
          </Box>
        ) : (
          <Text fontSize="sm" color="fg.muted" data-testid="swx-popup-no-team">
            {t("swx:popup.noTeam")}
          </Text>
        )}
      </Stack>

      <Stack gap="1">
        <Text fontSize="xs" fontWeight="bold" color="fg.label">
          {t("swx:popup.api")}
        </Text>
        <Code size="sm" w="fit-content" wordBreak="break-all" data-testid="swx-popup-api">
          {serversInUse().api}
        </Code>
      </Stack>
    </Stack>
  );
}
