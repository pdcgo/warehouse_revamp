import { useState } from "react";
import type { FormEvent } from "react";
import { Alert, Button, Card, Code, Field, HStack, Icon, Input, Separator, Stack, Text } from "@chakra-ui/react";
import { RotateCcw, Save } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../../../features/auth/AuthContext";
import { extensionPlatform } from "../../../platform";
import { BUILDS, checkSave, inUse, readSaved, writeSaved } from "../../../servers";
import type { Servers } from "../../../servers";
import { useSignOutEverywhere } from "../signOut";

// THE SETTINGS PAGE → SERVER — which server the extension talks to, and which web app *Open the Draft* opens
// (san_warehouse_extension_decision.md, *The panel's sign-out button becomes Settings*; moved AS IT WAS from the panel's
// old Settings view to the extension's settings page — the-icon-opens-the-panel-and-settings-is-the-extensions-page).
// The rule is servers.ts's: an empty field is the build's address (its placeholder), a saved one is http(s) with a
// host, the web app follows the API.
//
// Saving a NEW API address (the address in use moves):
//   1. a non-local one first asks Chrome for that site (manifest `optional_host_permissions`), on the Save click itself —
//      refused → nothing is saved, and it says so;
//   2. it is saved, the session ends (a sign-in belongs to one server — the app's own logout, and the signed-out mark
//      every open panel hears: signOut.ts), and the page reloads: its transport was made with the old address
//      (src/api/apiBase.ts reads the saved one at load). Every open panel reloads on the new address too (sharedStore.ts).
// Saving the web app's address alone needs neither — the draft link reads it when it is drawn, and the open panels
// draw again when they hear it.
export function ServerCard() {
  const { t } = useTranslation();
  const { identity } = useAuth();
  const signOut = useSignOutEverywhere();

  const [saved, setSaved] = useState<Servers>(() => readSaved(window.localStorage));
  const [api, setApi] = useState(saved.api);
  const [web, setWeb] = useState(saved.web);
  const [apiInvalid, setApiInvalid] = useState(false);
  const [webInvalid, setWebInvalid] = useState(false);
  const [notice, setNotice] = useState<{ kind: "saved" } | { kind: "refused"; host: string } | null>(null);
  // Signing out and reloading after a new API address — the page is about to start over.
  const [restarting, setRestarting] = useState(false);

  const current = inUse(saved, BUILDS);
  const dirty = api.trim() !== saved.api || web.trim() !== saved.web;
  const anySaved = saved.api !== "" || saved.web !== "";

  const apply = async (next: Servers, apiChanged: boolean) => {
    writeSaved(window.localStorage, next);

    if (apiChanged) {
      setRestarting(true);
      if (identity) {
        await signOut();
      }
      extensionPlatform.reloadPage();

      return;
    }

    setSaved(next);
    setApi(next.api);
    setWeb(next.web);
    setNotice({ kind: "saved" });
  };

  // ⚠ NO `await` BEFORE requestHostAccess — Chrome shows its prompt only on the click itself.
  const save = (typed: Servers) => {
    setNotice(null);

    const check = checkSave(typed, saved, BUILDS);

    if (!check.ok) {
      setApiInvalid(check.apiInvalid);
      setWebInvalid(check.webInvalid);

      return;
    }

    if (!check.changed) {
      setApi(check.next.api);
      setWeb(check.next.web);

      return;
    }

    const { next, apiChanged, askHost } = check;

    if (askHost === undefined) {
      void apply(next, apiChanged);

      return;
    }

    void extensionPlatform.requestHostAccess(askHost).then((granted) => {
      if (granted) {
        void apply(next, apiChanged);
      } else {
        setNotice({ kind: "refused", host: askHost.replace(/\/\*$/, "") });
      }
    });
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    save({ api, web });
  };

  return (
    <Card.Root variant="outline" w="full" data-testid="swx-settings-server">
      <Card.Header>
        <Card.Title>{t("swx:settings.server.title")}</Card.Title>
        <Separator mt="card" />
      </Card.Header>

      <Card.Body>
        <form onSubmit={onSubmit} noValidate>
          <Stack gap="field">
            <Field.Root invalid={apiInvalid} disabled={restarting}>
              <Field.Label>{t("swx:settings.server.api")}</Field.Label>
              <Input
                value={api}
                // Not `type="url"`: the browser's own check would stop the submit before ours says what is wrong.
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                placeholder={BUILDS.api}
                data-testid="swx-settings-api"
                onChange={(e) => {
                  setApi(e.target.value);
                  setApiInvalid(false);
                }}
              />
              <Field.HelperText>{t("swx:settings.server.apiHelp")}</Field.HelperText>
              {apiInvalid && (
                <Field.ErrorText data-testid="swx-settings-api-error">{t("swx:settings.server.invalid")}</Field.ErrorText>
              )}
            </Field.Root>

            <Field.Root invalid={webInvalid} disabled={restarting}>
              <Field.Label>{t("swx:settings.server.web")}</Field.Label>
              <Input
                value={web}
                inputMode="url"
                autoComplete="off"
                spellCheck={false}
                // The web app follows the API: an API typed above is where an empty web address goes.
                placeholder={api.trim() !== "" ? t("swx:settings.server.webSameAsApi") : BUILDS.web}
                data-testid="swx-settings-web"
                onChange={(e) => {
                  setWeb(e.target.value);
                  setWebInvalid(false);
                }}
              />
              <Field.HelperText>{t("swx:settings.server.webHelp")}</Field.HelperText>
              {webInvalid && (
                <Field.ErrorText data-testid="swx-settings-web-error">{t("swx:settings.server.invalid")}</Field.ErrorText>
              )}
            </Field.Root>

            {/* The addresses the extension uses NOW — what is saved, else the build's. */}
            <Stack gap="1" data-testid="swx-settings-in-use">
              <Text fontSize="xs" fontWeight="bold" color="fg.label">
                {t("swx:settings.server.inUse")}
              </Text>
              <HStack gap="2" align="baseline">
                <Text fontSize="xs" color="fg.muted" minW="16" flexShrink={0}>
                  {t("swx:settings.server.inUseApi")}
                </Text>
                <Code size="sm" wordBreak="break-all" data-testid="swx-settings-in-use-api">
                  {current.api}
                </Code>
              </HStack>
              <HStack gap="2" align="baseline">
                <Text fontSize="xs" color="fg.muted" minW="16" flexShrink={0}>
                  {t("swx:settings.server.inUseWeb")}
                </Text>
                <Code size="sm" wordBreak="break-all" data-testid="swx-settings-in-use-web">
                  {current.web}
                </Code>
              </HStack>
            </Stack>

            <Text fontSize="xs" color="fg.muted" data-testid="swx-settings-signs-out">
              {t("swx:settings.server.signsOut")}
            </Text>

            {notice?.kind === "refused" && (
              <Alert.Root status="error" data-testid="swx-settings-refused">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Description>{t("swx:settings.server.refused", { host: notice.host })}</Alert.Description>
                </Alert.Content>
              </Alert.Root>
            )}

            {notice?.kind === "saved" && (
              <Alert.Root status="success" data-testid="swx-settings-saved">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Description>{t("swx:settings.server.saved")}</Alert.Description>
                </Alert.Content>
              </Alert.Root>
            )}

            <Stack gap="2">
              <Button
                type="submit"
                colorPalette="brand"
                w="full"
                disabled={!dirty || restarting}
                loading={restarting}
                data-testid="swx-settings-save"
              >
                <Icon as={Save} boxSize="4" />
                {t("swx:settings.server.save")}
              </Button>
              <Button
                type="button"
                variant="outline"
                w="full"
                disabled={!anySaved || restarting}
                onClick={() => {
                  setApiInvalid(false);
                  setWebInvalid(false);
                  save({ api: "", web: "" });
                }}
                data-testid="swx-settings-use-build"
              >
                <Icon as={RotateCcw} boxSize="4" />
                {t("swx:settings.server.useBuild")}
              </Button>
            </Stack>
          </Stack>
        </form>
      </Card.Body>
    </Card.Root>
  );
}
