import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Code,
  Field,
  HStack,
  Link,
  NativeSelect,
  Stack,
  Switch,
  Text,
} from "@chakra-ui/react";
import { ExternalLink, RefreshCw } from "lucide-react";
import { describeError, useSession } from "../../lib/session";
import { readKey, writeKey } from "../../lib/storage";
import { buildFakeDraft, payloadJson, type DraftPush } from "./fakeDraft";
import {
  loadChannelIds,
  loadSellingTeams,
  loadShops,
  loadWarehouses,
  pickRegion,
  type NamedOption,
  type TeamOption,
} from "./data";

/** The tool's last picks, kept so the next popup opens where this one left off. Ids as strings (storage is JSON). */
interface Picks {
  teamId: string;
  shopId: string;
  warehouseId: string;
  lineCount: number;
  minimal: boolean;
}

const PICKS_KEY = "draftOrder.picks";
const LINE_COUNTS = [1, 2, 3, 4, 5];

interface Result {
  draftId: bigint;
  created: boolean;
  /** Read back from OrderDraftDetail — what the server STORED, not what was sent. */
  itemCount: number;
  /** The draft's four region names matched one place, so the order form pre-fills its address (RegionMatch). */
  regionMatched: boolean;
  payload: DraftPush;
  team: TeamOption;
}

// A no-break space after "Rp", so a wrapping line never leaves the amount without its currency.
const rupiah = (n: number) => `Rp\u00a0${new Intl.NumberFormat("id-ID").format(n)}`;

/**
 * TEST: CREATE DRAFT ORDER (the-developer-extension-pushes-test-drafts) — fills a fake but realistic marketplace order
 * and pushes it through OrderDraftPush, the third-party app's door, as the signed-in person. *Push again* re-sends a
 * fresh body under the SAME external id: the push's update path, which must leave fields a person edited alone.
 */
export function DraftOrderTool() {
  const { clients, settings } = useSession();

  const [teams, setTeams] = useState<TeamOption[] | null>(null);
  const [shops, setShops] = useState<NamedOption[] | null>(null);
  const [warehouses, setWarehouses] = useState<NamedOption[]>([]);
  const [picks, setPicks] = useState<Picks>({ teamId: "", shopId: "", warehouseId: "0", lineCount: 2, minimal: false });
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [showPayload, setShowPayload] = useState(false);
  const channels = useRef<bigint[] | null>(null);

  const update = useCallback((patch: Partial<Picks>) => {
    setPicks((p) => {
      const next = { ...p, ...patch };
      void writeKey(PICKS_KEY, next);
      return next;
    });
  }, []);

  // Teams, warehouses and the saved picks — once per popup.
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [saved, ts, ws] = await Promise.all([
          readKey<Picks>(PICKS_KEY),
          loadSellingTeams(clients),
          loadWarehouses(clients),
        ]);
        if (!live) return;
        setTeams(ts);
        setWarehouses(ws);
        const teamId = ts.some((t) => t.id.toString() === saved?.teamId) ? saved!.teamId : (ts[0]?.id.toString() ?? "");
        setPicks((p) => ({ ...p, ...(saved ?? {}), teamId }));
      } catch (err) {
        if (live) setLoadError(describeError(err));
      }
    })();
    return () => {
      live = false;
    };
  }, [clients]);

  // The team's shops, whenever the team changes; the picked shop kept when it is still there.
  useEffect(() => {
    if (!picks.teamId) return;
    let live = true;
    setShops(null);
    loadShops(clients, BigInt(picks.teamId))
      .then((ss) => {
        if (!live) return;
        setShops(ss);
        setPicks((p) => {
          const shopId = ss.some((s) => s.id.toString() === p.shopId) ? p.shopId : (ss[0]?.id.toString() ?? "");
          return shopId === p.shopId ? p : { ...p, shopId };
        });
      })
      .catch((err) => {
        if (!live) return;
        setShops([]);
        setLoadError(describeError(err));
      });
    return () => {
      live = false;
    };
  }, [clients, picks.teamId]);

  const team = teams?.find((t) => t.id.toString() === picks.teamId);

  async function push(sameIdAs?: Result) {
    if (!team || !picks.shopId) return;
    setBusy(true);
    setError("");
    try {
      if (!picks.minimal && channels.current === null) {
        channels.current = await loadChannelIds(clients).catch(() => []);
      }
      const region = picks.minimal ? undefined : await pickRegion(clients, Math.random);
      const payload = buildFakeDraft({
        teamId: team.id,
        shopId: BigInt(picks.shopId),
        warehouseId: BigInt(picks.warehouseId || "0"),
        lineCount: picks.lineCount,
        minimal: picks.minimal,
        channelIds: channels.current ?? [],
        region: region ?? { provinsi: "", kabupaten: "", kecamatan: "", desa: "", kodePos: "" },
        externalId: sameIdAs ? String(sameIdAs.payload.externalId) : undefined,
        now: new Date(),
        rand: Math.random,
      });
      const res = await clients.orderDraft.orderDraftPush(payload);
      const draftId = res.draft?.id ?? 0n;
      // The push answers with the header only; the detail read is what the draft page will see — its lines, and whether
      // the address matched a region.
      const detail = await clients.orderDraft.orderDraftDetail({ teamId: team.id, draftId }).catch(() => null);
      setResult({
        draftId,
        created: res.created,
        itemCount: detail?.draft?.items.length ?? payload.items?.length ?? 0,
        regionMatched: !!detail?.draft?.regionMatch?.desaCode,
        payload,
        team,
      });
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  if (loadError && !teams) {
    return (
      <Alert.Root status="error" data-testid="devext-draft-load-error">
        <Alert.Indicator />
        <Alert.Description>{loadError}</Alert.Description>
      </Alert.Root>
    );
  }

  // The draft opens in the order form (the-draft-opens-in-the-order-form). From the root team's reach the link carries
  // the selling team (`&team=`), as the web app's own draft links do.
  const draftUrl = (r: Result) =>
    `${settings.webUrl}/orders/new?draft=${r.draftId}${r.team.viaRoot ? `&team=${r.team.id}` : ""}`;

  return (
    <Card.Root size="sm" data-testid="devext-draft-tool">
      <Card.Header>
        <Card.Title>Test: create draft order</Card.Title>
        <Card.Description>
          Pushes a fake marketplace order through OrderDraftPush — the third-party app's door — as you.
        </Card.Description>
      </Card.Header>
      <Card.Body>
        <Stack gap="3">
          <Field.Root>
            <Field.Label>Selling team</Field.Label>
            <NativeSelect.Root size="sm" disabled={!teams || teams.length === 0}>
              <NativeSelect.Field
                value={picks.teamId}
                onChange={(e) => update({ teamId: e.target.value, shopId: "" })}
                data-testid="devext-draft-team"
              >
                {!teams && <option value="">Loading…</option>}
                {teams?.length === 0 && <option value="">You are in no selling team</option>}
                {teams?.map((t) => (
                  <option key={t.id.toString()} value={t.id.toString()}>
                    {t.name}
                    {t.viaRoot ? " — via the root team" : ""}
                  </option>
                ))}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
          </Field.Root>

          <Field.Root>
            <Field.Label>Shop</Field.Label>
            <NativeSelect.Root size="sm" disabled={!shops || shops.length === 0}>
              <NativeSelect.Field
                value={picks.shopId}
                onChange={(e) => update({ shopId: e.target.value })}
                data-testid="devext-draft-shop"
              >
                {!shops && <option value="">Loading…</option>}
                {shops?.length === 0 && <option value="">No open shop you may write on</option>}
                {shops?.map((s) => (
                  <option key={s.id.toString()} value={s.id.toString()}>
                    {s.name}
                  </option>
                ))}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
          </Field.Root>

          <HStack gap="3" align="start">
            <Field.Root flex="1">
              <Field.Label>Warehouse</Field.Label>
              <NativeSelect.Root size="sm" disabled={picks.minimal}>
                <NativeSelect.Field
                  value={picks.warehouseId}
                  onChange={(e) => update({ warehouseId: e.target.value })}
                  data-testid="devext-draft-warehouse"
                >
                  <option value="0">None — picked in the form</option>
                  {warehouses.map((w) => (
                    <option key={w.id.toString()} value={w.id.toString()}>
                      {w.name}
                    </option>
                  ))}
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
            </Field.Root>
            <Field.Root w="90px">
              <Field.Label>Lines</Field.Label>
              <NativeSelect.Root size="sm" disabled={picks.minimal}>
                <NativeSelect.Field
                  value={String(picks.lineCount)}
                  onChange={(e) => update({ lineCount: Number(e.target.value) })}
                  data-testid="devext-draft-lines"
                >
                  {LINE_COUNTS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
            </Field.Root>
          </HStack>

          <Switch.Root
            size="sm"
            checked={picks.minimal}
            onCheckedChange={(e) => update({ minimal: e.checked })}
            data-testid="devext-draft-minimal"
          >
            <Switch.HiddenInput />
            <Switch.Control>
              <Switch.Thumb />
            </Switch.Control>
            <Switch.Label>Only the required fields (external id and shop)</Switch.Label>
          </Switch.Root>

          {error && (
            <Alert.Root status="error" size="sm" data-testid="devext-draft-error">
              <Alert.Indicator />
              <Alert.Description>{error}</Alert.Description>
            </Alert.Root>
          )}

          <Button
            size="sm"
            colorPalette="blue"
            loading={busy}
            disabled={!team || !picks.shopId}
            onClick={() => push()}
            data-testid="devext-draft-create"
          >
            Create test draft
          </Button>

          {result && (
            <Box borderWidth="1px" borderRadius="md" p="3" data-testid="devext-draft-result">
              <Stack gap="2">
                <HStack justify="space-between">
                  <Text textStyle="sm" fontWeight="semibold" data-testid="devext-draft-result-title">
                    Draft #{result.draftId.toString()} {result.created ? "created" : "updated"}
                  </Text>
                  <Badge colorPalette={result.created ? "green" : "orange"} size="sm">
                    {result.created ? "new" : "same external id"}
                  </Badge>
                </HStack>
                <Text textStyle="xs" color="fg.muted">
                  <Code size="sm">{String(result.payload.externalId)}</Code> in {result.team.name}
                  {result.payload.customerName ? ` · ${result.payload.customerName}` : ""} · {result.itemCount} line
                  {result.itemCount === 1 ? "" : "s"}
                  {result.payload.platformTotal ? ` · ${rupiah(result.payload.platformTotal)}` : ""}
                </Text>
                <HStack gap="2" wrap="wrap">
                  <Button asChild size="xs" variant="outline">
                    <Link href={draftUrl(result)} target="_blank" rel="noreferrer" data-testid="devext-draft-open">
                      Open in web app <ExternalLink />
                    </Link>
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    loading={busy}
                    onClick={() => push(result)}
                    data-testid="devext-draft-push-again"
                  >
                    <RefreshCw /> Push again (same id)
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => setShowPayload((s) => !s)}>
                    {showPayload ? "Hide payload" : "Show payload"}
                  </Button>
                </HStack>
                {result.payload.address && (
                  <Text textStyle="xs" color="fg.muted" data-testid="devext-draft-region">
                    {result.payload.address.kecamatanName}, {result.payload.address.kabupatenName} —{" "}
                    {result.regionMatched ? "matches one region: the form pre-fills the address" : "no single region match"}
                  </Text>
                )}
                <Text textStyle="2xs" color="fg.subtle">
                  A draft is personal: it shows in your drafts list, in {result.team.name}.
                </Text>
                {showPayload && (
                  <Box as="pre" textStyle="2xs" bg="bg.muted" p="2" borderRadius="sm" maxH="220px" overflow="auto">
                    {payloadJson(result.payload)}
                  </Box>
                )}
              </Stack>
            </Box>
          )}
        </Stack>
      </Card.Body>
    </Card.Root>
  );
}
