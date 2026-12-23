import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Flex,
  Grid,
  Heading,
  Icon,
  IconButton,
  Portal,
  Separator,
  Spacer,
  Stack,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ArrowLeft, ArrowUpRight, Info, Printer, Tags, TriangleAlert } from "lucide-react";

import { rpcError } from "../../api/clients";
import { PhoneFoot } from "../../components/chrome/PhoneFoot";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { QuantityInput } from "../../components/inputs/QuantityInput";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useIsMobile } from "../../layouts/shell";
import { formatUnixDate } from "../../lib/datetime";
import { useElementWidth } from "../../lib/useElementWidth";
import { useFitToWindow } from "../../lib/useFitToWindow";
import { FLASH_ON_LANDING, jumpTo } from "../../lib/useScrollSpy";
import { useTeam } from "../team/TeamContext";
import { LabelPaper, LabelSticker } from "./LabelPaper";
import { LabelSettingsPanel } from "./LabelSettingsPanel";
import { LabelSourcesCard } from "./LabelSourcesCard";
import { PrintStyles } from "./PrintStyles";
import type { LabelKind, LabelSet, LabelSource, LabelWords, RunLabel, SourceId } from "./labelSet";
import type { LabelSettings } from "./settings";
import {
  DEFAULT_SETTINGS,
  PX_PER_MM,
  clearSettings,
  labelBox,
  loadSettings,
  normalise,
  papersOf,
  runOf,
  saveSettings,
} from "./settings";

/** One label on the print — the transaction it is from, and what it is a label OF. */
interface Entry {
  set: LabelSet;
  label: RunLabel;
  /** Its count's key — see `labelKeyOf`. */
  key: string;
}

/**
 * WHAT A LABEL IS, NOT WHERE IT SITS (a-label-count-follows-its-label) — the transaction, the product, the batch and the
 * placement. So a count typed for the rice on A-01-1 stays the rice's on A-01-1 when a line is added or a refetch reorders
 * the list — keyed by its index it moved to whatever label took that place.
 */
function labelKeyOf(set: LabelSet, label: RunLabel): string {
  return [set.id, label.productId, label.batchId, label.placementCode].join(":");
}

// CETAK LABEL'S BODY — the stickers for what just came in, so a picker can find and scan it: a restock's
// (pages/restock-labels) and an incoming stock transfer's (pages/warehouse-transfer-labels) differ only in what is printed,
// so the page is here once and each screen brings its data and its words.
//
// It is warehouse-only, like accepting: the crew that shelved the goods prints them. The QR is the product's code alone
// (the-label-qr-is-the-product-code), so the sticker scans wherever the product is asked for.
//
// ACCEPTED, AND ARRIVED (labels-print-from-arrived) — accepted: one label per placement, every good unit being on one
// (there-is-no-unplaced-pile). Arrived: signed for and not counted, so nothing is on a placement — one label per line, no
// placement. Any other status has none, and the page says so. Broken and missing units never became stock, so they have no
// label; how many were left out is said, so a short run reads as deliberate.
//
// SET UP IN MM (the-label-is-set-up-in-mm) — the paper, the grid of labels on it, the padding, the text and each text's
// size, the run's limit and page; remembered on this device (settings.ts). The screen previews each paper at its true
// proportions, scaled up; the print sends every paper of the run, one paper a page, the page exactly the paper's size.
//
// SEVERAL IN ONE PRINT (labels-print-several-restocks) — the run is every label of every one on the page, in that order,
// each with its own count.
export function LabelsView({
  kind,
  ids,
  sets,
  sourceOf,
  words,
  picker,
  marks,
  onRemove,
  onOpen,
  onBack,
}: {
  kind: LabelKind;
  ids: SourceId[];
  /** Each one's labels, in the ids' order — a new array only when an answer changes. */
  sets: LabelSet[];
  sourceOf: (id: SourceId) => LabelSource;
  words: LabelWords;
  /** The box that puts another on the print — off when it is full. */
  picker: (full: boolean) => ReactNode;
  /** The page's pending marks, if it has any. */
  marks?: ReactNode;
  onRemove: (id: SourceId) => void;
  /** Open one's own page. */
  onOpen: (id: SourceId) => void;
  onBack: () => void;
}) {
  const { current } = useTeam();
  const { t } = useTranslation();
  const mobile = useIsMobile();
  // From `lg` the settings stand in a column beside the preview, held in view and fitted to the window.
  const wide = useBreakpointValue({ base: false, lg: true }) ?? false;
  const column = useFitToWindow<HTMLDivElement>(wide);
  const one = ids.length === 1;
  const readySets = sets.filter((s) => s.state === "ready");

  // Remembered on this device (the-label-settings-are-remembered); the run's page is not — a new visit starts at 1.
  const [settings, setSettings] = useState<LabelSettings>(loadSettings);
  const [page, setPage] = useState(1);
  useEffect(() => saveSettings(settings), [settings]);
  const change = (patch: Partial<LabelSettings>) => setSettings((prev) => normalise({ ...prev, ...patch }));
  const reset = () => {
    clearSettings();
    setSettings(DEFAULT_SETTINGS);
    setPage(1);
  };

  // Every label of every one, in their order — the one it is from travels with it. Two alike, which the rules above never
  // produce, keep apart by a suffix rather than share one count.
  const entries = useMemo<Entry[]>(
    () => {
      const seen = new Map<string, number>();
      return readySets.flatMap((set) =>
        set.labels.map((label) => {
          const base = labelKeyOf(set, label);
          const n = seen.get(base) ?? 0;
          seen.set(base, n + 1);
          return { set, label, key: n === 0 ? base : `${base}#${n}` };
        }),
      );
    },
    // `sets` is rebuilt only when an answer changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sets],
  );
  const labels = useMemo(() => entries.map((e) => e.label), [entries]);

  // HOW MANY OF EACH LABEL (the-print-list-is-each-label-and-its-count) — each label (a product on a placement) with its own
  // count, typed over. Until typed, *Satu label per* says: a piece,
  // the units on that placement; a placement, 1. Choosing it again starts every count over from it.
  const [counts, setCounts] = useState<Record<string, string>>({});
  const defaultCount = (label: RunLabel) => (settings.mode === "shelf" ? 1 : Number(label.quantity));
  const countOf = (entry: Entry) => {
    const typed = counts[entry.key];
    if (typed === undefined) return defaultCount(entry.label);
    const n = Number(typed);
    return typed === "" || !Number.isFinite(n) ? 0 : Math.max(0, Math.round(n));
  };
  const changeSettings = (patch: Partial<LabelSettings>) => {
    if (patch.mode !== undefined) setCounts({});
    change(patch);
  };

  // The full job — each label as many times as its count.
  const job: RunLabel[] = [];
  for (const entry of entries) {
    for (let n = 0; n < countOf(entry); n++) job.push(entry.label);
  }
  /** How many of one's labels print — its counts summed. */
  const printedOf = (id: SourceId) => entries.filter((e) => e.set.id === id).reduce((s, e) => s + countOf(e), 0);

  const productCount = useMemo(() => new Set(labels.map((l) => l.productCode)).size, [labels]);
  // The run this print sends — `limit` labels, the `page`-th of them — cut into papers.
  const run = runOf(job, settings.limit, page);
  const papers = papersOf(run.items, settings);
  // Today, in the app's language — printed when the date is on.
  const today = formatUnixDate(BigInt(Math.floor(Date.now() / 1000)));

  // THE PREVIEW — one paper, the run's first, filled as it will print; else the first label on its own. As large as the
  // card holds, up to 3×, never below its true size; 24px is the grey ground's padding.
  const [previewRef, previewWidth] = useElementWidth<HTMLDivElement>();
  const paperPx = settings.paperWidth * PX_PER_MM;
  const scale = previewWidth > 0 ? Math.min(3, Math.max(1, (previewWidth - 24) / paperPx)) : 1;
  const previewLabels = papers[0] ?? (labels[0] ? [labels[0]] : []);
  // Yang Dicetak's stickers — each label at up to 2× its box.
  const stickerPx = labelBox(settings).width * PX_PER_MM;
  const stickerScale = Math.min(2, Math.max(1, 200 / Math.max(1, stickerPx)));

  // OUR PRINT — the run's papers, through the browser's dialog (which is where a PDF is saved too). Nothing to print is
  // said, never a blank page sent.
  const printLabels = () => {
    if (papers.length === 0) {
      toaster.create({ type: "warning", title: t("restock.labels.nothingToPrint") });
      return;
    }
    window.print();
  };
  // CTRL+P IS OUR PRINT (ctrl-p-prints-the-labels) — and ⌘P on a Mac: the same act as Cetak, so the shortcut never prints the page as it looks, nor a run with nothing in it. Read through a ref, so
  // the one listener always prints the latest run.
  const printRef = useRef(printLabels);
  printRef.current = printLabels;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        printRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // IT TAKES YOU TO ITS LABELS (labels-a-restock-jumps-to-its-labels) — its group in Yang Dicetak, scrolled to and blinking
  // once (a-nav-jump-blinks-where-it-lands).
  const jumpToSource = (id: SourceId) => {
    const el = document.querySelector<HTMLElement>(`[data-jump="${kind}-${id}"]`);
    if (el) jumpTo(el);
  };

  // Back is its icon alone, in the title's row.
  const backLabel = one ? words.back(ids[0]!) : t("restock.labels.backAny");
  const back = (
    <IconButton
      size="sm"
      variant="ghost"
      flexShrink={0}
      className="no-print"
      aria-label={backLabel}
      title={backLabel}
      onClick={onBack}
      data-testid="labels-back"
    >
      <Icon as={ArrowLeft} boxSize="4" />
    </IconButton>
  );

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("restock.labels.title")}</Heading>
        <Text color="fg.muted">{words.selectTeam}</Text>
      </Stack>
    );
  }

  if (current.teamType !== TeamType.WAREHOUSE) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("restock.labels.title")}</Heading>
        <Text color="fg.muted" data-testid="labels-not-warehouse">
          {words.warehouseOnly}
        </Text>
      </Stack>
    );
  }

  // The first load shows the page's shape (motion-is-small-quick-and-shared) — until the first one is in; one added
  // later loads in its own row, and the rest of the page stays.
  if (ids.length > 0 && sets.every((s) => s.state === "loading")) {
    return <ListSkeleton heading rows={3} testId="labels-loading" />;
  }

  const first = sets[0];

  // ONE ALONE, NEITHER ACCEPTED NOR ARRIVED — said plainly, with the way to it, as Terima says one it cannot take. Among
  // several, it is a row of the card that says so.
  if (one && first?.state === "notPrintable") {
    return (
      <Stack gap="section" animationStyle="enter">
        <Flex align="center" gap="2">
          {back}
          <Heading size="md" truncate>
            {t("restock.labels.title")}
          </Heading>
          {sourceOf(first.id).status}
        </Flex>
        <Alert.Root status="info" maxW="3xl" data-testid="labels-not-printable">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{words.notPrintable.title(first.id)}</Alert.Title>
            <Alert.Description>{words.notPrintable.text}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
        <Button variant="outline" alignSelf="flex-start" data-testid={`labels-open-${kind}`} onClick={() => onOpen(first.id)}>
          <Icon as={ArrowUpRight} boxSize="4" />
          {words.notPrintable.open}
        </Button>
      </Stack>
    );
  }

  // NOTHING TO SHOW — none in the address, or the only one could not be read. Among several, an unreadable one is a row of
  // the card that says so.
  if (!first || (one && first.state === "error")) {
    return (
      <Stack gap="section">
        <Box>{back}</Box>
        <Text color="error.fg" data-testid="labels-error">
          {first?.error ? rpcError(first.error) : t("restock.labels.notFound")}
        </Text>
      </Stack>
    );
  }

  // How many will print — beside Cetak on a desktop, over it at the foot of a phone's screen.
  const summary = (
    <Stack gap="0" textAlign={mobile ? "start" : "end"} data-testid="labels-count">
      <Text fontSize="sm">
        <Text as="span" fontWeight="bold">
          {job.length}
        </Text>{" "}
        {t("restock.labels.count", { products: productCount })}
      </Text>
      <Text fontSize="xs" color="fg.muted" data-testid="labels-run">
        {t("restock.labels.settings.runLine", { from: run.from, to: run.to, total: job.length, papers: papers.length })}
      </Text>
    </Stack>
  );

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack gap="section" animationStyle="enter" data-testid="labels-page">
      <PrintStyles settings={settings} />

      {/* THE TITLE'S ROW — back, the title, the status, and Cetak: the browser's own print dialog, which is where a PDF
          is saved too — so there is no Unduh PDF beside it (cetak-is-the-one-print-button). On a phone ONE row
          (the-phone-header-is-one-row), and Cetak with how many will print is at the foot of the screen
          (a-foot-button-takes-the-tab-bars-place). */}
      {/* It rides at the top of the scroll, as the accept page's — the title and, on a desktop, Cetak stay in reach down
          a long run of labels. */}
      <Flex
        align="center"
        gap={mobile ? "2" : "card"}
        wrap={mobile ? "nowrap" : "wrap"}
        className="no-print"
        position="sticky"
        top="0"
        zIndex="1"
        bg="bg"
        borderBottomWidth="1px"
        borderColor="border"
        py="card"
      >
        {back}
        {/* One names itself and its status; several are counted in a badge, and the card names each. */}
        <Heading size="md" truncate data-testid="labels-heading">
          {one ? words.heading(first.id) : t("restock.labels.titleMany")}
        </Heading>
        {one ? (
          sourceOf(first.id).status
        ) : (
          <Badge colorPalette="gray" rounded="full" flexShrink={0} data-testid="labels-heading-count">
            {words.headingMany(ids.length)}
          </Badge>
        )}
        <Spacer />
        {!mobile && (
          <>
            {summary}
            <Button
              colorPalette="brand"
              disabled={papers.length === 0}
              title={t("restock.labels.printShortcut")}
              onClick={printLabels}
              data-testid="labels-print"
            >
              <Icon as={Printer} boxSize="4" />
              {t("restock.labels.print")}
            </Button>
          </>
        )}
      </Flex>


      {marks && <Box className="no-print">{marks}</Box>}

      {/* THE SETTINGS BESIDE THE PREVIEW where there is room — held in view while the preview scrolls
          (the-label-page-is-settings-and-a-preview); on the right, what is printed: the transactions, the Pratinjau,
          Yang Dicetak. On a phone it all stacks, the transactions first (labels-print-several-restocks).

            lg                                   base
            ┌ settings ┐ ┌ Restok ──────────┐   Restok
            │ (sticky, │ ├ Pratinjau ───────┤   settings
            │  fitted) │ ├ Yang Dicetak ────┤   Pratinjau
            └──────────┘ └──────────────────┘   Yang Dicetak

          The second row is `1fr`, so the settings — spanning both rows — never stretch the Restok card's. */}
      <Grid
        templateColumns={{ base: "minmax(0, 1fr)", lg: "22rem minmax(0, 1fr)" }}
        templateRows={{ lg: "auto 1fr" }}
        gap="section"
        alignItems="start"
      >
        <Box gridColumn={{ lg: "2" }} gridRow={{ lg: "1" }} minW="0">
          <LabelSourcesCard
            kind={kind}
            words={words.list}
            sets={sets}
            sourceOf={sourceOf}
            printedOf={printedOf}
            picker={picker}
            onRemove={onRemove}
            onJump={jumpToSource}
          />
        </Box>

        {/* THE SETTINGS ARE THE WHOLE COLUMN (the-label-settings-scroll-inside-their-card) — as Product Discover's filter panel is its column: it sticks and
            ends a gutter above the window's foot wherever it stands (useFitToWindow); its title stays and the groups
            scroll inside. Sharing the column with the Restok card left them a window of ~430px for ~900px of settings. */}
        <Box
          ref={column}
          gridColumn={{ lg: "1" }}
          gridRow={{ lg: "1 / span 2" }}
          position={wide ? "sticky" : "static"}
          top="page"
          display="flex"
          flexDirection="column"
          minW="0"
        >
          <LabelSettingsPanel
            settings={settings}
            onChange={changeSettings}
            page={run.page}
            pages={run.pages}
            onPage={setPage}
            onReset={reset}
            fill={wide}
          />
        </Box>

        {/* THE RIGHT COLUMN — the Pratinjau on top, one paper as it will print; under it Yang Dicetak, every label once
            with its count (the-print-list-is-each-label-and-its-count). */}
        <Stack gap="section" minW="0" className="no-print" gridColumn={{ lg: "2" }} gridRow={{ lg: "2" }}>
          <Card.Root minW="0" data-testid="labels-preview">
            <Card.Body>
              <Stack gap="card">
                <Flex align="baseline" gap="2" wrap="wrap">
                  <Text fontWeight="bold">{t("restock.labels.settings.preview")}</Text>
                  <Text fontSize="xs" color="fg.muted" data-testid="labels-preview-size">
                    {t("restock.labels.settings.previewSize", {
                      width: settings.paperWidth,
                      height: settings.paperHeight,
                      rows: settings.rows,
                      columns: settings.columns,
                    })}
                  </Text>
                </Flex>

                {previewLabels.length === 0 ? (
                  // AN EMPTY RUN SAYS WHY (an-empty-list-shows-a-hint) — nothing of this delivery went into stock.
                  <EmptyHint icon={Tags} title={t("restock.labels.none")} testId="labels-empty" />
                ) : (
                  // ONE PAPER on a grey ground, as large as the card holds; a paper wider than a phone scrolls in it
                  // (nothing-runs-past-a-phones-edge).
                  <Box ref={previewRef} bg="bg.muted" borderRadius="md" p="card" overflowX="auto" minW="0">
                    <Flex justify="center">
                      <Box flexShrink={0} bg="white" borderRadius="sm" boxShadow="sm" overflow="hidden">
                        <Box style={{ zoom: scale }}>
                          <LabelPaper labels={previewLabels} settings={settings} today={today} testId="labels-paper-0" />
                        </Box>
                      </Box>
                    </Flex>
                  </Box>
                )}
              </Stack>
            </Card.Body>
          </Card.Root>

          {(entries.length > 0 || (!one && readySets.length > 0)) && (
            <Card.Root minW="0" data-testid="labels-to-print">
              <Card.Body>
                <Stack gap="card">
                  <Flex align="baseline" gap="2" wrap="wrap">
                    <Text fontWeight="bold">{t("restock.labels.settings.toPrint")}</Text>
                    <Text fontSize="xs" color="fg.muted" data-testid="labels-to-print-total">
                      {t("restock.labels.settings.toPrintLine", { total: job.length, kinds: labels.length })}
                    </Text>
                  </Flex>

                  {/* EVERY LABEL ONCE, WITH ITS COUNT — the sticker on a grey tile, the product and its placement, and how
                      many to print, typed over. Several of them: one group each, under its number and status, in the
                      order they print (labels-print-several-restocks). On a phone the labels are not cards in the card:
                      a line edge to edge between two labels, and between two groups. */}
                  <Stack gap="section" className="labels-sheet" data-testid="labels-sheet">
                    {readySets.map((set, at) => {
                      const id = set.id;
                      const source = sourceOf(id);
                      const items = entries.filter((e) => e.set.id === set.id);

                      return (
                        <Fragment key={id}>
                          {mobile && at > 0 && <EdgeLine />}

                          {/* Where a row of the card lands (labels-a-restock-jumps-to-its-labels) — clear of the
                              window's top, blinking once. */}
                          <Stack
                            gap="card"
                            data-jump={`${kind}-${id}`}
                            scrollMarginTop="page"
                            borderRadius="md"
                            css={FLASH_ON_LANDING}
                            data-testid={`labels-group-${id}`}
                          >
                            {!one && (
                              <Flex align="center" gap="2" wrap="wrap">
                                {source.number ?? <Text fontWeight="bold">#{id}</Text>}
                                {source.status}
                                <Text fontSize="xs" color="fg.muted">
                                  {t("restock.labels.restocks.labelCount", { count: printedOf(set.id) })}
                                </Text>
                              </Flex>
                            )}

                            {/* ARRIVED, NOT COUNTED (labels-print-from-arrived) — said once each: no placement on its labels
                                yet, and where the counts come from. */}
                            {set.arrived && (
                              <Flex align="flex-start" gap="2" color="fg.muted" fontSize="sm" data-testid="labels-arrived-note">
                                <Icon as={Info} boxSize="4" color="info.fg" flexShrink={0} mt="0.5" />
                                <Text>{words.arrivedNote(id)}</Text>
                              </Flex>
                            )}

                            {/* The honest hard case: broken and missing units never entered stock, so they got no label. */}
                            {set.excludedCount > 0n && (
                              <Flex align="center" gap="2" color="fg.muted" fontSize="sm" data-testid="labels-excluded">
                                <Icon as={TriangleAlert} boxSize="4" color="warning.fg" flexShrink={0} />
                                <Text>{t("restock.labels.excluded", { count: Number(set.excludedCount) })}</Text>
                              </Flex>
                            )}

                            {items.length === 0 ? (
                              <Text fontSize="sm" color="fg.muted">
                                {t("restock.labels.none")}
                              </Text>
                            ) : (
                              <Grid
                                templateColumns={mobile ? "minmax(0, 1fr)" : "repeat(auto-fill, minmax(min(15rem, 100%), 1fr))"}
                                gap="card"
                              >
                                {items.map((entry, i) => (
                                  <Fragment key={entry.key}>
                                    {mobile && i > 0 && <EdgeLine />}
                                    <LabelItem
                                      entry={entry}
                                      index={entries.indexOf(entry)}
                                      count={countOf(entry)}
                                      value={counts[entry.key] ?? String(defaultCount(entry.label))}
                                      onChange={(value) => setCounts((prev) => ({ ...prev, [entry.key]: value }))}
                                      settings={settings}
                                      today={today}
                                      stickerScale={stickerScale}
                                      expected={(count) => words.expected(count, id)}
                                      bare={mobile}
                                    />
                                  </Fragment>
                                ))}
                              </Grid>
                            )}
                          </Stack>
                        </Fragment>
                      );
                    })}
                  </Stack>
                </Stack>
              </Card.Body>
            </Card.Root>
          )}
        </Stack>
      </Grid>

      {mobile && (
        <PhoneFoot className="no-print" testId="labels-foot">
          <Stack gap="2">
            {summary}
            <Button
              colorPalette="brand"
              size="md"
              w="full"
              disabled={papers.length === 0}
              onClick={printLabels}
              data-testid="labels-print"
            >
              <Icon as={Printer} boxSize="4" />
              {t("restock.labels.print")}
            </Button>
          </Stack>
        </PhoneFoot>
      )}

      {/* WHAT PRINTS — every paper of the run, at its true size, one paper a page. Hidden on screen; outside the app's
          root, so the print can drop everything else whole. */}
      <Portal>
        <div className="labels-print-root" data-testid="labels-print-root">
          {papers.map((paperLabels, i) => (
            <LabelPaper key={i} labels={paperLabels} settings={settings} today={today} />
          ))}
        </div>
      </Portal>
    </Stack>
  );
}

// A LINE FROM ONE EDGE OF THE CARD TO THE OTHER — what parts two labels, and two groups, on a phone.
function EdgeLine() {
  return <Separator mx="calc(var(--card-padding) * -1)" />;
}

// ONE LABEL IN YANG DICETAK — its sticker on a grey tile, the product's name, where it is and how many there, and how
// many of it to print, typed over (the-print-list-is-each-label-and-its-count). `index` is its place in the whole run,
// across every one, so the test ids read down the page. `bare` (a phone) draws it without a card of its own.
function LabelItem({
  entry,
  index,
  count,
  value,
  onChange,
  settings,
  today,
  stickerScale,
  expected,
  bare,
}: {
  entry: Entry;
  index: number;
  count: number;
  value: string;
  onChange: (value: string) => void;
  settings: LabelSettings;
  today: string;
  stickerScale: number;
  expected: (count: number) => string;
  bare: boolean;
}) {
  const { t } = useTranslation();
  const { label } = entry;

  return (
    <Stack
      gap="2"
      {...(bare ? {} : { borderWidth: "1px", borderColor: "border", borderRadius: "md", p: "3" })}
      opacity={count === 0 ? 0.55 : 1}
      data-testid={`labels-item-${index}`}
    >
      <Flex justify="center" bg="bg.muted" borderRadius="sm" p="2" overflowX="auto">
        <Box flexShrink={0} bg="white" boxShadow="xs" borderRadius="xs" overflow="hidden">
          <Box style={{ zoom: stickerScale }}>
            <LabelSticker label={label} settings={settings} today={today} />
          </Box>
        </Box>
      </Flex>
      {/* The name on its own line; under it where it is and how many there, beside the count. */}
      <Text fontSize="sm" fontWeight="bold" lineClamp={1} title={label.name}>
        {label.name}
      </Text>
      <Flex align="center" gap="2">
        <Text fontSize="xs" color="fg.muted" flex="1" minW="0" data-testid={`labels-item-${index}-where`}>
          {label.placementCode
            ? `${label.placementCode} · ${t("restock.labels.settings.onPlacement", { count: Number(label.quantity) })}`
            : expected(Number(label.quantity))}
        </Text>
        <QuantityInput
          min={0}
          width="12"
          value={value}
          aria-label={t("restock.labels.settings.countOf", { name: label.name, placement: label.placementCode })}
          testId={`labels-count-${index}`}
          onChange={onChange}
        />
      </Flex>
    </Stack>
  );
}
