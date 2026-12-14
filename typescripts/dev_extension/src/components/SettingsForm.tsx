import { useState, type FormEvent } from "react";
import { Alert, Button, Field, HStack, Input, Stack, Text } from "@chakra-ui/react";
import { useSession } from "../lib/session";
import { DEFAULT_SETTINGS, cleanUrl, grantedUpFront, originPattern } from "../lib/settings";

/**
 * Which server the extension talks to and which web app its links open. A new API address signs out — the token
 * belongs to the server that issued it.
 */
export function SettingsForm({ onDone }: { onDone: () => void }) {
  const { settings, updateSettings } = useSession();
  const [apiUrl, setApiUrl] = useState(settings.apiUrl);
  const [webUrl, setWebUrl] = useState(settings.webUrl);
  const [error, setError] = useState("");

  async function save(e: FormEvent) {
    e.preventDefault();
    setError("");
    const api = cleanUrl(apiUrl);
    const web = cleanUrl(webUrl);
    if (!api || !web) {
      setError("Both must be http:// or https:// addresses.");
      return;
    }

    // A server other than localhost needs its host permission, asked for here — inside the click, as Chrome requires.
    if (!grantedUpFront(api) && typeof chrome !== "undefined" && chrome.permissions) {
      const granted = await chrome.permissions.request({ origins: [originPattern(api)] });
      if (!granted) {
        setError(`Chrome did not grant access to ${new URL(api).hostname}; the extension cannot call it.`);
        return;
      }
    }

    await updateSettings({ apiUrl: api, webUrl: web });
    onDone();
  }

  return (
    <form onSubmit={save}>
      <Stack gap="3">
        <Text textStyle="sm" fontWeight="semibold">
          Settings
        </Text>
        <Field.Root>
          <Field.Label>API server</Field.Label>
          <Input size="sm" value={apiUrl} onChange={(e) => setApiUrl(e.target.value)} data-testid="devext-settings-api" />
          <Field.HelperText>
            san dev run serves {DEFAULT_SETTINGS.apiUrl}; the stable exe http://localhost:8095.
          </Field.HelperText>
        </Field.Root>
        <Field.Root>
          <Field.Label>Web app</Field.Label>
          <Input size="sm" value={webUrl} onChange={(e) => setWebUrl(e.target.value)} data-testid="devext-settings-web" />
          <Field.HelperText>Where “Open in web app” goes — the dev UI is {DEFAULT_SETTINGS.webUrl}.</Field.HelperText>
        </Field.Root>
        {error && (
          <Alert.Root status="error" size="sm">
            <Alert.Indicator />
            <Alert.Description>{error}</Alert.Description>
          </Alert.Root>
        )}
        <HStack justify="space-between">
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              setApiUrl(DEFAULT_SETTINGS.apiUrl);
              setWebUrl(DEFAULT_SETTINGS.webUrl);
            }}
          >
            Reset to local dev
          </Button>
          <Button type="submit" size="sm" colorPalette="blue" data-testid="devext-settings-save">
            Save
          </Button>
        </HStack>
      </Stack>
    </form>
  );
}
