import { useState } from "react";
import { Alert, Badge, Box, Button, Flex, Heading, HStack, IconButton, Spinner, Stack, Text } from "@chakra-ui/react";
import { LogOut, Settings as SettingsIcon, X } from "lucide-react";
import { useSession } from "./lib/session";
import { LoginForm } from "./components/LoginForm";
import { SettingsForm } from "./components/SettingsForm";
import { DraftOrderTool } from "./tools/draftOrder/DraftOrderTool";

/**
 * The popup: a header (who is signed in, on which server), then the tools. One tool so far — *Test: create draft order*;
 * the next ones stack under it.
 */
export function App() {
  const { status, settings, username, problem, logout, retry } = useSession();
  const [showSettings, setShowSettings] = useState(false);

  return (
    <Box w="420px" minH="480px" p="3" bg="bg" color="fg">
      <Flex align="center" justify="space-between" mb="3" gap="2">
        <Stack gap="0" minW="0">
          <Heading size="sm">PDC Developer Extension</Heading>
          <Text textStyle="xs" color="fg.muted" truncate data-testid="devext-server">
            {settings.apiUrl}
            {status === "signedIn" && username ? ` · ${username}` : ""}
          </Text>
        </Stack>
        <HStack gap="1" flexShrink="0">
          {status === "signedIn" && (
            <IconButton aria-label="Sign out" size="xs" variant="ghost" onClick={logout} data-testid="devext-logout">
              <LogOut />
            </IconButton>
          )}
          <IconButton
            aria-label={showSettings ? "Close settings" : "Settings"}
            size="xs"
            variant="ghost"
            onClick={() => setShowSettings((s) => !s)}
            data-testid="devext-settings-toggle"
          >
            {showSettings ? <X /> : <SettingsIcon />}
          </IconButton>
        </HStack>
      </Flex>

      {showSettings ? (
        <SettingsForm onDone={() => setShowSettings(false)} />
      ) : status === "loading" ? (
        <Flex justify="center" py="10">
          <Spinner />
        </Flex>
      ) : status === "unreachable" ? (
        <Alert.Root status="warning" data-testid="devext-unreachable">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>The server gave no answer</Alert.Title>
            <Alert.Description>
              <Stack gap="2" mt="1">
                <Text textStyle="xs">{problem}</Text>
                <Box>
                  <Button size="xs" onClick={retry}>
                    Try again
                  </Button>
                </Box>
              </Stack>
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
      ) : status === "signedOut" ? (
        <LoginForm />
      ) : (
        <Stack gap="3">
          <DraftOrderTool />
          <Text textStyle="2xs" color="fg.subtle" textAlign="right">
            <Badge size="xs" variant="outline">
              v0.1.0
            </Badge>
          </Text>
        </Stack>
      )}
    </Box>
  );
}
