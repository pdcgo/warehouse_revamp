import { useState, type FormEvent } from "react";
import { Alert, Button, Field, Input, Stack, Text } from "@chakra-ui/react";
import { describeError, useSession } from "../lib/session";

/** Sign in with a warehouse_revamp account — the same login as the web app, on the server named in Settings. */
export function LoginForm() {
  const { login, settings } = useSession();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <Stack gap="3">
        <Text textStyle="sm" color="fg.muted">
          Sign in to {settings.apiUrl} with a warehouse_revamp account.
        </Text>
        <Field.Root required>
          <Field.Label>Username</Field.Label>
          <Input
            size="sm"
            autoFocus
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            data-testid="devext-login-username"
          />
        </Field.Root>
        <Field.Root required>
          <Field.Label>Password</Field.Label>
          <Input
            size="sm"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            data-testid="devext-login-password"
          />
        </Field.Root>
        {error && (
          <Alert.Root status="error" size="sm" data-testid="devext-login-error">
            <Alert.Indicator />
            <Alert.Description>{error}</Alert.Description>
          </Alert.Root>
        )}
        <Button
          type="submit"
          size="sm"
          colorPalette="blue"
          loading={busy}
          disabled={!username.trim() || !password}
          data-testid="devext-login-submit"
        >
          Sign in
        </Button>
      </Stack>
    </form>
  );
}
