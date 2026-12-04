import { Box, Button, Card, Icon, Separator, Stack, Text } from "@chakra-ui/react";
import { LogOut } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../../../features/auth/AuthContext";
import { SignedInPerson } from "../../../components/SignedInPerson";
import { ServerCard } from "./ServerCard";

// THE PANEL'S SETTINGS — what the header's ⚙ opens in place of the panel's work (no dialog: the panel is ~400px), a
// back ← in the header returns (san_warehouse_extension_decision.md, *The panel's sign-out button becomes Settings*):
//   Server   the API address and the web app's — reachable signed out too: the address is set before signing in
//   Account  who is signed in and Sign Out — signed in only
export function SettingsView({ onSignedOut }: { onSignedOut: () => void }) {
  const { identity } = useAuth();

  return (
    <Stack gap="card" data-testid="swx-settings">
      <ServerCard />
      {identity && <AccountCard onSignedOut={onSignedOut} />}
    </Stack>
  );
}

// ACCOUNT — the person as the popup shows them, and Sign Out: the header's old button, the app's own logout.
function AccountCard({ onSignedOut }: { onSignedOut: () => void }) {
  const { t } = useTranslation();
  const { logout } = useAuth();

  return (
    <Card.Root variant="outline" w="full" data-testid="swx-settings-account">
      <Card.Header>
        <Card.Title>{t("swx:settings.account.title")}</Card.Title>
        <Separator mt="card" />
      </Card.Header>

      <Card.Body>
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
            onClick={() => {
              void logout();
              onSignedOut();
            }}
            data-testid="swx-settings-sign-out"
          >
            <Icon as={LogOut} boxSize="4" />
            {t("swx:settings.account.signOut")}
          </Button>
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
