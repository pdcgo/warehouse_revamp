import { useState } from "react";
import { Box, Button, Card, HStack, Icon, Separator, Spinner, Stack, Text } from "@chakra-ui/react";
import { LogOut } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../../../features/auth/AuthContext";
import { SignedInPerson } from "../../../components/SignedInPerson";
import { useSignOutEverywhere } from "../signOut";

// ACCOUNT — the settings page's first card (the-icon-opens-the-panel-and-settings-is-the-extensions-page): who is signed
// in, as the app shows a person, and Sign Out — the panel's old Settings → Account, moved here. Signed out, ONE line:
// sign in through the side panel (⚠ my spec — the login form stays in the panel). Signed in, it sits inside the
// extension's team provider (SignedInPerson names the person's role in the extension's team).
export function AccountCard() {
  const { t } = useTranslation();
  const { identity, ready } = useAuth();

  return (
    <Card.Root variant="outline" w="full" data-testid="swx-settings-account">
      <Card.Header>
        <Card.Title>{t("swx:settings.account.title")}</Card.Title>
        <Separator mt="card" />
      </Card.Header>

      <Card.Body>
        {!ready ? (
          <HStack gap="2" color="fg.muted" data-testid="swx-settings-loading">
            <Spinner size="sm" />
            <Text fontSize="sm">{t("swx:settings.account.loading")}</Text>
          </HStack>
        ) : identity ? (
          <SignedIn />
        ) : (
          <Text fontSize="sm" color="fg.muted" data-testid="swx-settings-signed-out">
            {t("swx:settings.account.signedOut")}
          </Text>
        )}
      </Card.Body>
    </Card.Root>
  );
}

// The person and Sign Out: the app's own logout — then every open panel hears it and shows its login form
// (signOut.ts). No confirm, a red outline, as it was in the panel (*The Settings look is accepted*).
function SignedIn() {
  const { t } = useTranslation();
  const signOut = useSignOutEverywhere();
  const [busy, setBusy] = useState(false);

  return (
    <Stack gap="card">
      <Stack gap="1">
        <Text fontSize="xs" fontWeight="bold" color="fg.label">
          {t("swx:settings.account.signedIn")}
        </Text>
        <Box data-testid="swx-settings-person">
          <SignedInPerson />
        </Box>
      </Stack>

      <Button
        variant="outline"
        colorPalette="error"
        w="full"
        loading={busy}
        onClick={() => {
          setBusy(true);
          void signOut();
        }}
        data-testid="swx-settings-sign-out"
      >
        <Icon as={LogOut} boxSize="4" />
        {t("swx:settings.account.signOut")}
      </Button>
    </Stack>
  );
}
