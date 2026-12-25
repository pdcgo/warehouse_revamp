import { useCallback } from "react";
import type { ReactNode } from "react";
import { Alert, Badge, Box, Button, Card, Field, Flex, Grid, Icon, SimpleGrid, Spacer, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { CheckCheck, ClipboardCheck, MessageSquareText, PackageMinus, PackageX, TriangleAlert } from "lucide-react";

import type { ProductPlace } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { ProductListItem } from "../../components/products/ProductListItem";
import { QuantityInput } from "../../components/inputs/QuantityInput";
import { toCount } from "../restock/counting";
import { FLASH_ON_LANDING } from "../../lib/useScrollSpy";
import { formatRupiahNumber } from "../../lib/money";
import { IconHint } from "../../components/feedback/IconHint";
import type { BoxItem, LineDraft, LineState } from "./draft";
import type { BoxSource } from "./source";
import { BOX } from "./source";
// Memoised (#421): the calendar is most of what a key in this card would draw (memoFields.ts).
import { ExpiryField } from "./memoFields";
import { PcsMark } from "../../components/badges/PcsMark";
import type { LineLayout } from "../inventory/countedLineLayout";
import { LINE_GRID } from "../inventory/countedLineLayout";
import type { TakenRack } from "./PlacementPanel";
import { PlacementPanel } from "./PlacementPanel";
import { ProblemNoteInfo } from "./ProblemNoteInfo";
import { RelabelInfo } from "./RelabelInfo";

// ONE LINE OF THE BOX, in three columns (owner): WHAT IT IS · WHAT ARRIVED · WHERE IT GOES — the three questions asked at
// the door, side by side, so a long delivery is scanned down one column at a time. Where the column is narrower, what it
// is goes on top and the two typed parts sit side by side under it; narrower still (a phone), they stack: a count, a
// note and a placement picker cannot share a row narrower than that and stay typeable.
//
// The person types what is in the box and how many of those are broken (any-warehouse-member-counts-what-arrived) — or
// how many are SHORT, which is the same count from the other side: Diterima and Kurang always add up to what was
// ordered, and typing one sets the other (owner, 2026-12-16, received-and-missing-set-each-other). Good is worked out,
// never typed; what a problem was worth is filled from the line (the-problem-price-is-filled-by-the-system). There is
// no picker for a "kind" of problem: broken is a count, and a unit short in the box is missing
// (a-short-unit-at-the-door-is-missing).
//
// AS THE OWNER DREW IT (2026-12-16, a-terima-line-is-drawn-after-the-owners-picture):
//
//   Kopi Arabika 250g              │ ☑ Yang tiba                          │ ▦ Taruh ke penempatan
//   Dipesan [12 pcs]               │ Diterima *              ✓✓ Semua Tiba │ ░ ⟲ Pernah ditaruh di sini ░
//   ──────────────────────────     │ [ −         10         + ]           │ ░ [A-01-1 (4)] [B-02-1 (2)] ░
//   Baik                     (9)   │ Rusak            Kurang               │ [rack ▾]        [− 9 +] 🗑
//   Rusak                    (1)   │ [ −  1  + ]      [ −  2  + ]          │ [   + Pisah ke Penempatan Lain   ]
//                       [−Rp 25.000]│ ▌⊠ Rusak [1 pcs]            ✎ Ubah   │
//   Kurang                   (2)   │ ▌🗒 Karung sobek                       │
//                       [−Rp 50.000]│ ▌⊟ Kurang [2 pcs]         + Tambah   │
//   Tanggal kedaluwarsa (opsional) │ ▌Belum ada catatan.                   │
//   [📅 29 Nov 2026              ] │                                      │
//   [20 hari lagi]                 │                                      │
//
// On a transfer the card is the same less two things: no expiry to type (each unit keeps its batch's) and no worth beside
// a problem (the warehouse is given no price) — ./source.ts. On a return, besides: it opens whole, the broken and the
// missing units share ONE note and no photo, and a borrowed line says the label its units come back under (RelabelInfo).
export function LineCard({
  source,
  item,
  draft,
  st,
  warehouseId,
  photoUploadTo,
  photoMark,
  imageUrl,
  thumbnailUrl,
  recommendations,
  takenFrom,
  layout,
  update,
  today,
}: {
  source: BoxSource;
  item: BoxItem;
  draft: LineDraft;
  st: LineState;
  warehouseId: bigint;
  /** The team the broken units' photo is kept under — absent, it is only shown (nothing keeps it yet). */
  photoUploadTo?: bigint;
  /** The pending mark on that photo, where nothing keeps it yet. */
  photoMark?: ReactNode;
  imageUrl?: string;
  thumbnailUrl?: string;
  recommendations: ProductPlace[];
  /** Where a return's units were taken from when they were shipped. */
  takenFrom?: TakenRack[];
  /** How the three parts sit — from the lines column's width (`lineLayout`). */
  layout: LineLayout;
  update: (fn: (d: LineDraft) => LineDraft) => void;
  /**
   * Today in Jakarta, `yyyy-mm-dd` — the page's, read on every render. The expiry reads the clock (how long is left),
   * and it is memoised: a new day is what renders it again (memoFields.ts).
   */
  today: string;
}) {
  const { t } = useTranslation();
  const pid = item.productId;
  const { words, takesExpiry, takesPhotos, oneNote } = BOX[source];
  // STACKED, THE PARTS ARE SECTIONS OF THE CARD, NOT CARDS IN IT (a-phones-card-holds-no-cards) — on a phone two more
  // frames cost each field ~30px of a narrow screen. What arrived starts at a hairline across the card; where it goes
  // keeps its grey ground, edge to edge and down to the card's foot. Side by side (a wider column) each keeps its frame:
  // that is what tells the columns apart.
  const stacked = layout === "stack";
  // The same function while `update` is (the page makes one per line, once) — so the memoised expiry is skipped on a
  // key in the count or a note (#421).
  const onExpiry = useCallback((expiresOn: string) => update((d) => ({ ...d, expiresOn })), [update]);

  return (
    // A JUMP FROM THE READY LINE LANDS HERE AND BLINKS (the-ready-line-jumps-to-what-it-names) — clear of the sticky
    // header, whose height the page publishes as `--accept-header-h`.
    <Card.Root
      data-testid={`accept-line-${pid}`}
      data-layout={layout}
      data-jump={`line-${pid}`}
      scrollMarginTop="calc(var(--accept-header-h, 0px) + 1rem)"
      css={FLASH_ON_LANDING}
    >
      <Card.Body>
        <Grid templateColumns={LINE_GRID[layout].columns} templateAreas={LINE_GRID[layout].areas} gap="card" alignItems="stretch">
          {/* 1 — WHAT IT IS, AND WHAT IT CAME TO. Read-only: nothing in this column is typed. The name and SKU are the
              line's snapshot — what was ordered — and only the picture is looked up. NO SUPPLIER (owner,
              the-line-reads-ordered-then-what-it-came-to): where it was bought is the selling team's purchase. */}
          <Stack gridArea="product" gap="card" alignSelf="start" minW="0">
            <ProductListItem
              product={{
                id: pid,
                productCode: item.productCode,
                name: item.name,
                defaultImageUrl: imageUrl,
                defaultImageThumbnailUrl: thumbnailUrl,
              }}
            />

            {/* "ORDERED 12" WITH THE SELLING TEAM'S WORD BESIDE IT. A line that says more than was first ordered was
                edited by the selling team (extra-units-are-added-by-the-selling-teams-edit), and the person counting
                should see why without asking. */}
            <Stack gap="1.5">
              {/* IN PCS, AND ONLY THE PCS HIGHLIGHTED (the-pcs-alone-is-highlighted) — the number the box is checked
                  against, found at a glance down a long delivery. */}
              <Flex align="center" gap="1.5" data-testid={`accept-ordered-${pid}`}>
                <Text fontSize="sm" fontWeight="bold">
                  {t(words.expected)}
                </Text>
                <PcsMark tone="primary" testId={`accept-ordered-${pid}-pcs`}>
                  {t("restock.accept.pcs", { n: item.count.toString() })}
                </PcsMark>
              </Flex>
              {item.note && (
                <Flex gap="1.5" align="flex-start" data-testid={`accept-line-note-${pid}`}>
                  <Icon as={MessageSquareText} boxSize="3.5" color="fg.muted" mt="0.5" flexShrink={0} />
                  <Text fontSize="xs" color="fg.muted" minW="0">
                    <Text as="span" fontWeight="bold">
                      {t("restock.accept.lineNote")}
                    </Text>{" "}
                    {item.note}
                  </Text>
                </Flex>
              )}
            </Stack>

            {/* WHAT THE BOX CAME TO, UNDER WHAT WAS ORDERED (owner) — worked out, never typed: good, broken and
                missing, each problem with what it was worth (the-problem-price-is-filled-by-the-system), in its tone
                once it is there. No price per piece (the-accept-line-shows-no-price). Each figure in a pill paler than
                its ink, what a problem cost in a grey badge under it (owner, 2026-12-16,
                the-line-outcomes-are-pills-and-the-loss-a-grey-badge). */}
            <Stack gap="2" borderTopWidth="1px" borderColor="border" pt="2" data-testid={`accept-outcome-${pid}`}>
              <Outcome
                label={t("restock.accept.good")}
                value={st.counted && !st.brokenOver ? st.good.toString() : "—"}
                tone={st.good > 0n ? "success" : undefined}
                testId={`accept-good-${pid}`}
              />
              <Outcome
                label={t("restock.problem.broken")}
                value={st.counted && !st.brokenOver ? st.broken.toString() : "—"}
                worth={st.broken > 0n && !st.brokenOver ? st.brokenValue : undefined}
                worthHintKey="restock.accept.lossBroken"
                tone={st.broken > 0n && !st.brokenOver ? "error" : undefined}
                testId={`accept-broken-count-${pid}`}
                worthTestId={`accept-broken-value-${pid}`}
              />
              <Outcome
                label={t("restock.problem.missing")}
                value={st.counted && st.over === 0n ? st.missing.toString() : "—"}
                worth={st.missing > 0n ? st.missingValue : undefined}
                worthHintKey="restock.accept.lossMissing"
                tone={st.missing > 0n ? "warning" : undefined}
                testId={`accept-missing-${pid}`}
                worthTestId={`accept-missing-value-${pid}`}
              />
            </Stack>

            {item.relabel && (
              <RelabelInfo
                code={item.relabel.productCode}
                name={item.relabel.name}
                over={item.productCode}
                count={Number(st.good)}
                testId={`accept-relabel-${pid}`}
              />
            )}

            {/* THE EXPIRY READ OFF THE BOX (the-warehouse-types-the-expiry-at-the-accept) — under the line's detail,
                its picker across the column, how long is left in a badge under it (owner, 2026-12-16,
                the-terima-expiry-sits-under-the-detail). */}
            {takesExpiry && (
              <Box borderTopWidth="1px" borderColor="border" pt="card">
                <ExpiryField productId={pid} value={draft.expiresOn} onChange={onExpiry} today={today} />
              </Box>
            )}
          </Stack>

          {/* 2 — WHAT ARRIVED. Two typed numbers; then what each problem needs, broken and missing in blocks of their own. */}
          <Box
            gridArea="count"
            minW="0"
            borderColor="border"
            data-testid={`accept-count-section-${pid}`}
            {...(stacked
              ? { ...EDGE_TO_EDGE, borderTopWidth: "1px", mt: "1", pb: "1" }
              : { borderWidth: "1px", borderRadius: "md", p: "card", h: "full" })}
          >
            <Stack gap="card">
              <Flex align="center" gap="2">
                <Icon as={ClipboardCheck} boxSize="4" color="brand.fg" />
                <Text fontSize="sm" fontWeight="bold">
                  {t("restock.accept.count")}
                </Text>
              </Flex>

              {/* THE COUNTS ACROSS THE SECTION (owner, 2026-12-16, with a picture,
                  a-count-at-the-door-is-a-box-across-the-form): Diterima the section's width, Semua Tiba on its label's
                  line; Rusak and Kurang side by side under it. */}
              <Field.Root required invalid={st.over > 0n}>
                <Flex align="center" gap="2" w="full">
                  <Field.Label>
                    {t("restock.accept.received")}
                    <Field.RequiredIndicator />
                  </Field.Label>
                  <Spacer />
                  <Button
                    size="xs"
                    variant="ghost"
                    data-testid={`accept-all-arrived-${pid}`}
                    onClick={() => update((d) => ({ ...d, received: item.count.toString() }))}
                  >
                    <Icon as={CheckCheck} boxSize="4" />
                    {t("restock.accept.allArrived")}
                  </Button>
                </Flex>
                {/* No `max`: a count above the line must SHOW, with its warning — clamping it back would hide the very
                    thing the selling team has to be told. */}
                <QuantityInput
                  fill
                  min={0}
                  value={draft.received}
                  aria-label={t("restock.accept.received")}
                  testId={`accept-received-${pid}`}
                  // Back to 0 (or blank), the broken count goes with it: Rusak is off then, and a number left in a field
                  // nobody can reach would hold the line up (broken-waits-for-something-received).
                  onChange={(received) => update((d) => ({ ...d, received, broken: toCount(received) === 0n ? "" : d.broken }))}
                />
                <Field.HelperText>{t("restock.accept.receivedHint")}</Field.HelperText>
              </Field.Root>

              <SimpleGrid columns={2} gap="card">
                {/* RUSAK IS OFF WHILE NOTHING IS RECEIVED (owner, broken-waits-for-something-received) — broken units
                    are among those in the box, so with Diterima blank or 0 there is nothing that could be broken. */}
                <Field.Root invalid={st.brokenOver} disabled={st.received === 0n} minW="0">
                  <Field.Label>{t("restock.accept.broken")}</Field.Label>
                  <QuantityInput
                    fill
                    min={0}
                    disabled={st.received === 0n}
                    value={draft.broken}
                    aria-label={t("restock.accept.broken")}
                    testId={`accept-broken-${pid}`}
                    onChange={(broken) => update((d) => ({ ...d, broken }))}
                  />
                  <Field.HelperText>{t("restock.accept.brokenHint")}</Field.HelperText>
                </Field.Root>

                {/* KURANG IS DITERIMA FROM THE OTHER SIDE (received-and-missing-set-each-other) — what was ordered and is not
                    in the box. Typed, it sets Diterima to the rest; blank, both are blank — nothing is counted yet. More
                    than was ordered is held at what was ordered: nothing in the box. */}
                <Field.Root minW="0">
                  <Field.Label>{t("restock.accept.missingCount")}</Field.Label>
                  <QuantityInput
                    fill
                    min={0}
                    max={Number(item.count)}
                    value={draft.received === "" ? "" : st.over > 0n ? "0" : (item.count - st.received).toString()}
                    aria-label={t("restock.accept.missingCount")}
                    testId={`accept-missing-input-${pid}`}
                    onChange={(missing) =>
                      update((d) => {
                        if (missing.trim() === "") return { ...d, received: "", broken: "" };
                        const short = toCount(missing) > item.count ? item.count : toCount(missing);
                        const received = item.count - short;

                        return { ...d, received: received.toString(), broken: received === 0n ? "" : d.broken };
                      })
                    }
                  />
                  <Field.HelperText>{t("restock.accept.missingHint")}</Field.HelperText>
                </Field.Root>
              </SimpleGrid>

              {/* accept-refuses-more-than-the-line-says — the warehouse counts; the selling team decides what it owns.
                  Drawn as Tandai Tiba's warning (owner, 2026-12-16, the-over-count-warns-as-tandai-tiba-does): the
                  warning's icon on a grey ground — at Chakra's sm (owner). */}
              {st.over > 0n && (
                <Alert.Root status="warning" size="sm" bg="bg.muted" color="fg" data-testid={`accept-over-${pid}`}>
                  <Alert.Indicator color="warning.fg">
                    <Icon as={TriangleAlert} />
                  </Alert.Indicator>
                  <Alert.Content>
                    <Alert.Title fontWeight="bold">{t(words.overTitle, { n: st.over.toString() })}</Alert.Title>
                    <Alert.Description color="fg.muted">{t(words.overHint)}</Alert.Description>
                  </Alert.Content>
                </Alert.Root>
              )}
              {st.brokenOver && (
                <ErrorLine testId={`accept-broken-error-${pid}`}>
                  {t("restock.accept.brokenOverReceived", { n: st.received.toString() })}
                </ErrorLine>
              )}

              {/* BROKEN AND MISSING, EACH ITS OWN BLOCK (the-broken-and-the-missing-are-blocks-of-their-own) — now INFO
                  with one button, as the COD charge is (owner, 2026-12-16,
                  the-problem-notes-are-info-that-opens-a-dialog): what was written and the photo, or that nothing was;
                  Ubah / Tambah opens the form in a dialog. The broken units are just broken: their count, note and
                  photo — no rack, no placement (a-restocks-broken-units-are-just-broken-for-now). */}
              {!oneNote && st.broken > 0n && !st.brokenOver && (
                <ProblemNoteInfo
                  tone="error"
                  icon={PackageX}
                  title={t("restock.problem.broken")}
                  pcs={t("restock.accept.pcs", { n: st.broken.toString() })}
                  note={draft.brokenNote}
                  photo={takesPhotos ? draft.brokenPhoto : undefined}
                  onSave={(brokenNote, brokenPhoto) => update((d) => ({ ...d, brokenNote, brokenPhoto }))}
                  dialogTitle={t("restock.accept.problemNote.brokenTitle")}
                  noteLabel={t("restock.accept.brokenNote")}
                  notePlaceholder={t("restock.accept.brokenNotePlaceholder")}
                  photoAlt={t("restock.accept.brokenPhoto.alt")}
                  photoUploadTo={photoUploadTo}
                  photoMark={photoMark}
                  testId={`accept-broken-block-${pid}`}
                  noteTestId={`accept-broken-note-${pid}`}
                  photoTestId={`accept-broken-photo-${pid}`}
                />
              )}

              {!oneNote && st.missing > 0n && (
                <ProblemNoteInfo
                  tone="warning"
                  icon={PackageMinus}
                  title={t("restock.problem.missing")}
                  pcs={t("restock.accept.pcs", { n: st.missing.toString() })}
                  note={draft.missingNote}
                  onSave={(missingNote) => update((d) => ({ ...d, missingNote }))}
                  dialogTitle={t("restock.accept.problemNote.missingTitle")}
                  noteLabel={t("restock.accept.missingNote")}
                  notePlaceholder={t("restock.accept.missingNotePlaceholder")}
                  testId={`accept-missing-block-${pid}`}
                  noteTestId={`accept-missing-note-${pid}`}
                />
              )}

              {/* ONE NOTE FOR BOTH, on a return (a-return-door-row-carries-an-optional-note) — copied onto the order's note
                  for the platform claim. */}
              {oneNote && (st.broken > 0n || st.missing > 0n) && !st.brokenOver && (
                <ProblemNoteInfo
                  tone={st.broken > 0n ? "error" : "warning"}
                  icon={st.broken > 0n ? PackageX : PackageMinus}
                  title={t(
                    st.missing === 0n
                      ? "restock.problem.broken"
                      : st.broken === 0n
                        ? "restock.problem.missing"
                        : "picking.returnAccept.problemNote.both",
                  )}
                  pcs={t("restock.accept.pcs", { n: (st.broken + st.missing).toString() })}
                  note={draft.brokenNote}
                  onSave={(note) => update((d) => ({ ...d, brokenNote: note, missingNote: note }))}
                  dialogTitle={t(
                    st.missing === 0n
                      ? "restock.accept.problemNote.brokenTitle"
                      : st.broken === 0n
                        ? "restock.accept.problemNote.missingTitle"
                        : "picking.returnAccept.problemNote.title",
                  )}
                  noteLabel={t("picking.returnAccept.problemNote.label")}
                  notePlaceholder={t("picking.returnAccept.notePlaceholder")}
                  noteHint={t("picking.returnAccept.noteHint")}
                  testId={`accept-problem-block-${pid}`}
                  noteTestId={`accept-problem-note-${pid}`}
                />
              )}
            </Stack>
          </Box>

          {/* 3 — WHERE IT GOES. */}
          <Box gridArea="place" minW="0" {...(stacked ? { mx: EDGE_TO_EDGE.mx, mb: EDGE_TO_EDGE.mx } : {})}>
            <PlacementPanel
              stacked={stacked}
              productId={pid}
              warehouseId={warehouseId}
              draft={draft}
              st={st}
              recommendations={recommendations}
              takenFrom={takenFrom}
              update={update}
            />
          </Box>
        </Grid>
      </Card.Body>
    </Card.Root>
  );
}

/** A section across the whole card: out through the card's own padding, and the same amount back as its own. */
const EDGE_TO_EDGE = { mx: "calc(var(--card-padding) * -1)", px: "var(--card-padding)", pt: "section" } as const;

// A worked-out figure: its name, then the count in a pill paler than its ink — in its tone once it is there (good,
// broken, missing), grey while it is 0 or not counted — and, for a problem, what it cost in a grey badge under the
// pill: *−Rp 25.000*, the words on hover (owner, 2026-12-16, the-line-outcomes-are-pills-and-the-loss-a-grey-badge).
function Outcome({
  label,
  value,
  worth,
  worthHintKey,
  tone,
  testId,
  worthTestId,
}: {
  label: string;
  value: string;
  worth?: number;
  worthHintKey?: string;
  tone?: "success" | "error" | "warning";
  testId: string;
  worthTestId?: string;
}) {
  const { t } = useTranslation();

  return (
    <Flex align="flex-start" gap="2">
      <Text fontSize="sm" color={tone ? `${tone}.fg` : undefined} pt="0.5">
        {label}
      </Text>
      <Spacer />
      <Stack gap="1" align="flex-end">
        <Badge
          colorPalette={tone ?? "gray"}
          variant="subtle"
          rounded="full"
          minW="7"
          h="6"
          px="2"
          justifyContent="center"
          fontSize="sm"
          fontWeight="bold"
          data-tone={tone}
          data-testid={testId}
        >
          {value}
        </Badge>
        {worth !== undefined && worthHintKey && (
          <IconHint hint={t(worthHintKey, { value: formatRupiahNumber(worth) })} testId={`${worthTestId}-hint`}>
            <Badge colorPalette="gray" variant="subtle" tabIndex={0} whiteSpace="nowrap" data-testid={worthTestId}>
              {formatRupiahNumber(-worth)}
            </Badge>
          </IconHint>
        )}
      </Stack>
    </Flex>
  );
}

function ErrorLine({ testId, children }: { testId: string; children: ReactNode }) {
  return (
    <Flex gap="1.5" align="flex-start" color="error.fg" data-testid={testId}>
      <Icon as={TriangleAlert} boxSize="4" mt="0.5" flexShrink={0} />
      <Text fontSize="sm">{children}</Text>
    </Flex>
  );
}
