import { useState } from "react";
import type { FormEvent } from "react";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Field,
  Flex,
  Heading,
  Input,
  Stack,
} from "@chakra-ui/react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Logo } from "../../components/chrome/Logo";
import { PasswordInput } from "../../components/inputs/PasswordInput";
import { ForgotPasswordDialog } from "./components/ForgotPasswordDialog";
import { useAuth } from "../../features/auth/AuthContext";
import { returnPath } from "../../features/auth/returnTo";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { rpcError } from "../../api/clients";

export function LoginPage() {
  const { t } = useTranslation();
  // The tab: "Sign in · PDC Warehouse" (the-browser-tab-names-the-page-and-its-record) — on the web app's /login only;
  // the extension's side panel mounts this page with no title frame and keeps its own tab.
  usePageTitle({ heading: t("account.signIn") });
  const { identity, login } = useAuth();
  const navigate = useNavigate();
  // Back where the visitor was sent from — the path and its query, e.g. an agent's connect page — or home.
  const back = returnPath(useLocation().state);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (identity) {
    return <Navigate to={back} replace />;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();

    setBusy(true);
    setError("");

    try {
      await login(username, password, remember);
      void navigate(back, { replace: true });
    } catch (err) {
      // The server returns the SAME message for an unknown user and a wrong password — do not
      // embellish it here, or the UI reintroduces the account-enumeration leak the API avoids.
      setError(err instanceof Error ? rpcError(err) : t("account.loginFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack align="center" justify="center" minH="100dvh" p="page">
      <Card.Root maxW="sm" w="full">
        <Card.Body>
          <form onSubmit={onSubmit}>
            <Stack gap="section">
              <Logo size={40} justify="center" pb="1" />

              <Heading size="md">{t("account.signIn")}</Heading>

              {error && (
                <Alert.Root status="error" data-testid="login-error">
                  <Alert.Indicator />
                  <Alert.Content>{error}</Alert.Content>
                </Alert.Root>
              )}

              <Field.Root>
                <Field.Label>{t("account.username")}</Field.Label>
                <Input
                  value={username}
                  autoComplete="username"
                  data-testid="login-form-username"
                  onChange={(e) => setUsername(e.target.value)}
                />
              </Field.Root>

              <Field.Root>
                <Field.Label>{t("account.password")}</Field.Label>
                <PasswordInput
                  value={password}
                  autoComplete="current-password"
                  data-testid="login-form-password"
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field.Root>

              <Checkbox.Root
                checked={remember}
                onCheckedChange={(e) => setRemember(!!e.checked)}
                data-testid="login-form-remember"
              >
                <Checkbox.HiddenInput />
                <Checkbox.Control />
                <Checkbox.Label>{t("account.rememberMe")}</Checkbox.Label>
              </Checkbox.Root>

              {/* A click is traced by its test id (the-browser-records-and-exports-its-own-spans) — never by its text. */}
              <Button type="submit" colorPalette="brand" loading={busy} data-testid="login-form-submit">
                {t("account.signIn")}
              </Button>

              <Flex justify="center">
                <ForgotPasswordDialog />
              </Flex>
            </Stack>
          </form>
        </Card.Body>
      </Card.Root>
    </Stack>
  );
}
