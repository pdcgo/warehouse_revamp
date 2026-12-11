import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, Card, Flex, Heading, Icon, Skeleton, Stack, Text } from "@chakra-ui/react";
import { Check, Copy, Plug, TriangleAlert } from "lucide-react";

import { writeClipboard } from "../../../lib/clipboard";

// HUBUNGKAN AGEN — the built-in connector's card, IN PLACE OF the Versi Terbaru card and its Unduh
// (the-mcp-is-a-built-in-app, *its detail page*: *"in place of Unduh, the URL (`<API>/mcp`, as Profile shows it today) and
// **Salin**"*). Where Unduh's card stands — at the right of the page on a desktop, first under the header on a phone.
//
//   ┌ 🔌 Hubungkan Agen ─────────────────────────┐
//   │ Di ChatGPT atau Claude, tambahkan …         │
//   │ ┌─────────────────────────────────────────┐ │
//   │ │ https://api.…/mcp                        │ │   ← mono, selectable
//   │ └─────────────────────────────────────────┘ │
//   │ [⧉ Salin]                                   │   ← ✓ Tersalin for a moment; ⚠ when the browser refused
//   └─────────────────────────────────────────────┘
//
// `url` null: this person may not connect one (CS and staff while the team's switch is off — *someone who may not
// connect*): the decision's line stands in place of the URL and Salin. Salin says ✓ only when the browser took the
// write (`writeClipboard`, CopyText's reason); a refusal leaves the URL selectable and says so.
//
// Test ids: app-detail-connect (card, `data-state`: allowed | not-allowed | waiting), app-detail-mcp-url,
// app-detail-copy (`data-state`: idle | copied | failed), app-detail-copy-failed, app-detail-connect-not-allowed.
export function ConnectCard({ url, waiting = false }: { url: string | null; waiting?: boolean }) {
  const { t } = useTranslation();
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function onCopy(value: string) {
    const ok = await writeClipboard(value);
    setCopy(ok ? "copied" : "failed");
    window.clearTimeout(timer.current);
    if (ok) timer.current = window.setTimeout(() => setCopy("idle"), 2000);
  }

  const state = waiting ? "waiting" : url === null ? "not-allowed" : "allowed";

  return (
    <Card.Root data-testid="app-detail-connect" data-state={state}>
      <Card.Body gap="3">
        <Flex align="center" gap="2">
          <Icon as={Plug} boxSize="4" color="fg.muted" />
          <Heading size="sm">{t("apps.connector.connectTitle")}</Heading>
        </Flex>

        {waiting ? (
          <Stack gap="2">
            <Skeleton h="4" w="80%" />
            <Skeleton h="9" />
          </Stack>
        ) : url === null ? (
          <Alert.Root status="info" data-testid="app-detail-connect-not-allowed">
            <Alert.Indicator />
            <Alert.Title fontWeight="normal">{t("apps.connector.notAllowed")}</Alert.Title>
          </Alert.Root>
        ) : (
          <>
            <Text fontSize="sm" color="fg.muted">
              {t("apps.connector.connectHint")}
            </Text>
            <Box
              px="3"
              py="2"
              rounded="l2"
              bg="bg.muted"
              fontFamily="mono"
              fontSize="sm"
              overflowWrap="anywhere"
              userSelect="all"
              data-testid="app-detail-mcp-url"
            >
              {url}
            </Box>
            <Button colorPalette="brand" w="full" data-testid="app-detail-copy" data-state={copy} onClick={() => void onCopy(url)}>
              <Icon as={copy === "copied" ? Check : copy === "failed" ? TriangleAlert : Copy} boxSize="4" />
              {copy === "copied" ? t("apps.connector.copied") : t("apps.connector.copy")}
            </Button>
            {copy === "failed" && (
              <Text fontSize="xs" color="fg.error" data-testid="app-detail-copy-failed">
                {t("apps.connector.copyFailed")}
              </Text>
            )}
          </>
        )}
      </Card.Body>
    </Card.Root>
  );
}
