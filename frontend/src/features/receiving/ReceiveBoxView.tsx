import { useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, Card, Flex, Grid, Heading, Icon, Spacer, Stack, Text, useBreakpointValue } from "@chakra-ui/react";
import { PackageCheck } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { ProductPlace } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { PcsMark } from "../../components/badges/PcsMark";
import { PhoneFoot } from "../../components/chrome/PhoneFoot";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { ReadyLine } from "../../components/feedback/ReadyLine";
import type { ReadyLineItem } from "../../components/feedback/ReadyLine";
import { toaster } from "../../components/feedback/Toaster";
import { dateInputToUnix, todayWibDateInput } from "../../lib/datetime";
import { useElementSize, useElementWidth } from "../../lib/useElementWidth";
import { FLASH_ON_LANDING, jumpTo } from "../../lib/useScrollSpy";
import { useIsMobile } from "../../layouts/shell";
import { lineLayout } from "../inventory/countedLineLayout";
import { useProductPlaces } from "../inventory/queries";
import { useProductsByIds } from "../products/queries";
import { toRupiah } from "../restock/counting";
import { keptDoorPhoto, keptPhoto, photoUploading } from "../restock/doorPhoto";
import type { DoorPhoto } from "../restock/doorPhoto";
import { ConfirmSummary } from "./ConfirmSummary";
import type { BoxItem, BoxTotals, CountedLine, LineDraft, LineState } from "./draft";
import { boxTotals, countedLine, emptyLine, lineState, sameTotals, wholeLine } from "./draft";
// The line cards, the stat cards and the charge — each memoised (#421, memoCards.ts).
import { BoxStatCards, ChargeSection, LineCard } from "./memoCards";
import type { TakenRack } from "./PlacementPanel";
import type { BoxSource } from "./source";
import { BOX } from "./source";

// A LINE NOBODY HAS TYPED INTO — ONE draft for every such line (#421), so an untouched line hands its memoised card the
// same draft on every key and the card is skipped (memoCards.ts). Never changed in place: every update makes a new draft
// (the body's `update`, PlacementPanel's), and lineState builds its rows anew.
const UNTOUCHED: LineDraft = emptyLine();

/** A line with no put-away suggestion — one array, so its card's `recommendations` stay the same from key to key. */
const NO_PLACES: ProductPlace[] = [];

interface WorkedLine {
  item: BoxItem;
  draft: LineDraft;
  landed: number | undefined;
  st: LineState;
}

// THE LINE'S WORKED-OUT STATE, MADE AGAIN ONLY WHEN ITS ITEM, ITS DRAFT OR ITS LANDED PRICE CHANGED (#421) — so a key
// in one line leaves every other line's `st` the very object it was, and their memoised cards are skipped. A cache of
// a pure function (lineState) by the line: whatever a render left in it is right for any later render with the same
// three.
function workedOut(
  cache: Map<string, WorkedLine>,
  item: BoxItem,
  draft: LineDraft,
  landed: number | undefined,
): LineState {
  const id = item.id.toString();
  const hit = cache.get(id);
  if (hit && hit.item === item && hit.draft === draft && hit.landed === landed) return hit.st;

  const st = lineState(item, draft, landed);
  cache.set(id, { item, draft, landed, st });

  return st;
}

// What still holds a line up — the FIRST of it, in the card's order: the count, then the put-away. The broken units hold
// nothing up of their own — no rack (a-restocks-broken-units-are-just-broken-for-now).
// The line itself says the detail (its badge, its error); the ready line only names what to go and finish.
function lineBlocker(st: LineState): string {
  if (!st.counted) return "restock.accept.missing.received";
  if (st.over > 0n || st.brokenOver) return "restock.accept.missing.count";
  return "restock.accept.missing.placement";
}

/** THE BOX AS IT WAS COUNTED — what Terima hands the page, which turns it into its own request. */
export interface CountedBox {
  /** Every line of the box, once — the handlers' first check. */
  lines: CountedLine[];
  /** What the courier asked at the door; 0 = nothing, and then neither note nor slip. */
  charge: number;
  chargeNote: string;
  /** The slip's document, "" = none. */
  chargeFile: string;
}

/** The record's info sits beside the lines from `xl`, under them below — the page's own cards stack by the same answer. */
export function useInfoBeside(): boolean {
  return useBreakpointValue({ base: false, xl: true }, { ssr: false }) ?? false;
}

// A BOX COUNTED IN AT THE DOOR — the body of every accept page: a restock's (pages/restock-accept), a stock transfer's
// (pages/warehouse-transfer-accept), a supplier's reshipping (pages/custom-shipment-accept) and a buyer's return
// (pages/order-return-accept — it opens whole, source.ts `startsWhole`). The warehouse counts it in one act (any-warehouse-member-counts-what-arrived): per
// line, what is in the box and how many of those are broken; the good units onto placements; the courier's charge at the
// door. Everything else is worked out on screen exactly as the accept handlers work it out, so Terima only presses on a
// count the server takes.
//
//   good    = received − broken      → stock, on placements holding exactly that many (there-is-no-unplaced-pile)
//   missing = ordered − received     → a missing row (a-short-unit-at-the-door-is-missing); on a transfer, sent − received
//   more than ordered                → refused: the selling team edits the line first (accept-refuses-more-than-the-line-says);
//                                       on a transfer, more than was sent
//   the courier's charge             → its own debt, outside the total, inside the unit price
//                                       (the-couriers-charge-stays-out-of-total)
//   a photo of the broken units      → optional, one per line, kept on its broken row (a-broken-product-carries-a-photo)
//   the broken units                 → recorded as broken only — their count, note and photo; no rack, no placement
//                                       (a-restocks-broken-units-are-just-broken-for-now)
//   a photo of the courier's slip    → optional, kept with the charge (the-courier-slip-has-an-optional-photo)
//   both photos are uploaded under this warehouse the moment they are picked (PhotoPick); Terima waits only while one is
//   still on its way, and sends their documents with the count. Where nothing keeps a photo yet (`photoUploadTo` absent —
//   a transfer), it is only shown, and nothing waits for it.
//
// THE PAGE KEEPS WHAT IS ITS OWN: its read, who may be here, the title and the status, the record's cards (`info`), and
// turning the count into its request (`onAccept`). It mounts this once its record may be counted, keyed by the record, so
// what is typed is that record's alone.
export function ReceiveBoxView<T extends BoxItem>({
  source,
  testId,
  title,
  action,
  confirmTitle,
  failedTitle,
  back,
  badge,
  marks,
  warehouseId,
  items,
  landedOf,
  openingCharge,
  openingSlipLink,
  withCharge = true,
  team,
  photoUploadTo,
  photoMark,
  busy,
  mayAccept = true,
  takenFrom,
  cards,
  confirmTop,
  confirmMore,
  confirmMessage,
  onAccept,
  info,
}: {
  source: BoxSource;
  testId: string;
  title: string;
  /** Terima, in the page's words. */
  action: string;
  confirmTitle: string;
  /** The toast's title when the server refuses the count. */
  failedTitle: string;
  back: ReactNode;
  badge: ReactNode;
  /** The page's pending strip, under the header. */
  marks?: ReactNode;
  /** The warehouse counting the box in. */
  warehouseId: bigint;
  items: T[];
  /** A line's landed unit price with the courier's charge in it — absent where the warehouse is given no price. */
  landedOf?: (item: T, courierCharge: number) => number;
  /**
   * The charge already noted when the box was signed for (terima-starts-from-the-charge-noted-at-tiba) — read ONCE, as the
   * body opens, so a refetch never overwrites what is being typed. `file` "" = no slip.
   */
  openingCharge?: { amount: number; note: string; file: string };
  /** That slip's signed link, once read. */
  openingSlipLink?: string;
  /**
   * Off for a box with no courier — a created batch (the-selling-owner-creates-a-batch: no tracking number, no courier and
   * no courier's charge): no charge part is drawn, and the count is sent with no charge, note or slip.
   */
  withCharge?: boolean;
  /** The selling team that owes the charge back. */
  team: string;
  /** The team the door's photos are kept under — absent, they are only shown. */
  photoUploadTo?: bigint;
  /** The pending mark on the photos, where nothing keeps them yet — one element, made once (the cards are memoised). */
  photoMark?: ReactNode;
  busy: boolean;
  /** Off for a team that only reads — the page is drawn with no Terima. */
  mayAccept?: boolean;
  /** Where each product's units were taken from when they were shipped, by product id — a return's. */
  takenFrom?: ReadonlyMap<string, TakenRack[]>;
  /** The page's own cards over the lines, in place of the box's five. */
  cards?: (box: BoxTotals) => ReactNode;
  /** The confirm's top — which record, and what the act does to its status (an-act-names-its-record-and-its-status-move). */
  confirmTop?: ReactNode;
  /** The page's own lines under the confirm's figures. */
  confirmMore?: (box: BoxTotals) => ReactNode;
  /** The confirm's last sentence, where the shared one does not fit. */
  confirmMessage?: string;
  /** Sends the count; a refusal is thrown, and said here. */
  onAccept: (box: CountedBox) => Promise<void>;
  /** The record being counted, read-only — beside the lines, or under them (useInfoBeside). */
  info: ReactNode;
}) {
  const { t } = useTranslation();
  const { words, takesExpiry, takesPhotos, startsWhole } = BOX[source];
  const mobile = useIsMobile();
  // THE BOX ON THE LEFT, THE INFO ON THE RIGHT where there is room (the-accept-page-puts-the-box-left-and-the-info-right)
  // — the warehouse detail's breakpoint, so the two pages split at the same width.
  const wide = useInfoBeside();
  // The lines' column, measured: a line card arranges its three parts by the room IT has (lineLayout).
  const [linesRef, linesWidth] = useElementWidth<HTMLDivElement>();
  const layout = lineLayout(linesWidth);
  // The sticky header's height, published as `--accept-header-h` — a jump lands clear of it.
  const [headerRef, header] = useElementSize<HTMLDivElement>();
  const pageRef = useRef<HTMLDivElement>(null);

  // THE READY LINE TAKES YOU TO WHAT IT NAMES (the-ready-line-jumps-to-what-it-names) — a line, or the courier's charge; it
  // scrolls there, clear of the header, and the card blinks (a-nav-jump-blinks-where-it-lands).
  function jumpToMissing(id: string) {
    // A photo still uploading is named by where it sits: its line's (`photo-line-…`), or the charge's.
    const named = id.replace(/^photo-/, "");
    const target = named.startsWith("line-") ? named : "charge";
    const el = pageRef.current?.querySelector<HTMLElement>(`[data-jump="${target}"]`);
    if (el) jumpTo(el);
  }

  // Only what the person at the door TYPES is state — the record comes from a query. A line nobody has touched reads
  // as an empty draft, so a line the selling team adds while the box is open simply appears, uncounted.
  const [drafts, setDrafts] = useState<Record<string, LineDraft>>({});
  // ASKED FIRST, THEN FILLED (the-charge-is-asked-for-before-it-is-filled) — a charge already on the record opens asked,
  // with its slip already kept: sent again as it is unless replaced or removed.
  const [chargeAsked, setChargeAsked] = useState(openingCharge !== undefined);
  const [charge, setCharge] = useState(openingCharge ? String(openingCharge.amount) : "");
  const [chargeNote, setChargeNote] = useState(openingCharge?.note ?? "");
  // The courier's slip, optional (the-courier-slip-has-an-optional-photo) — uploaded as it is picked, kept with the charge.
  const [chargePhoto, setChargePhoto] = useState<DoorPhoto | null>(() =>
    openingCharge && openingCharge.file !== "" ? keptDoorPhoto(openingCharge.file) : null,
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // The kept slip is drawn from its signed link. Made again only when the slip or its link changes — the memoised charge
  // section takes it (#421).
  const shownChargePhoto = useMemo(
    () =>
      chargePhoto && chargePhoto.file === null ? { ...chargePhoto, link: chargePhoto.link || openingSlipLink } : chargePhoto,
    [chargePhoto, openingSlipLink],
  );

  const productIds = items.map((i) => i.productId);
  // What the units are put away AS — a borrowed line of a return comes back as the selling team's own product.
  const shelvedAs = (item: BoxItem) => item.relabel?.productId ?? item.productId;
  // Where these products already sit, so a put-away joins the existing pile (#156). Help, never a gate. Real placements
  // only — a pile with no placement is not somewhere to put things. Grouped once per answer, so each line's
  // suggestions are the same array from key to key (#421).
  const placesData = useProductPlaces({ warehouseId, productIds: items.map(shelvedAs) }).data;
  const placesByProduct = useMemo(() => {
    const out = new Map<string, ProductPlace[]>();
    for (const p of placesData ?? []) {
      if (p.rackId === 0n) continue;
      const key = p.productId.toString();
      out.set(key, [...(out.get(key) ?? []), p]);
    }

    return out;
  }, [placesData]);
  // The cover pictures, in one batch — someone matching a box recognises the picture before the SKU.
  const products = useProductsByIds({ teamId: warehouseId, productIds }).data;

  // A line nobody has typed into — the one empty draft, or on a return the line whole, made once per line so its
  // memoised card is handed the same draft on every key (#421, #431).
  const whole = useRef(new Map<string, LineDraft>());
  const opening = (item: BoxItem): LineDraft => {
    if (!startsWhole) return UNTOUCHED;
    const id = item.id.toString();
    let draft = whole.current.get(id);
    if (!draft || draft.received !== item.count.toString()) {
      draft = wholeLine(item.count);
      whole.current.set(id, draft);
    }

    return draft;
  };
  const draftOf = (item: BoxItem) => drafts[item.id.toString()] ?? opening(item);
  // ONE `update` PER LINE, MADE ONCE (#421) — it only names its line and hands the change to `setDrafts`, which never
  // changes, so the same function serves every render and a memoised card is never handed a new one.
  const updaters = useRef(new Map<string, (fn: (d: LineDraft) => LineDraft) => void>());
  const updater = (item: BoxItem) => {
    const id = item.id.toString();
    let update = updaters.current.get(id);
    if (!update) {
      update = (fn) => setDrafts((prev) => ({ ...prev, [id]: fn(prev[id] ?? whole.current.get(id) ?? emptyLine()) }));
      updaters.current.set(id, update);
    }

    return update;
  };
  const worked = useRef(new Map<string, WorkedLine>());

  // On Tidak ada, there is no charge, whatever was typed before — nor on a box with no courier (`withCharge` off).
  const courierCharge = withCharge && chargeAsked ? toRupiah(charge) : 0;
  // On Ada, the amount is required (the-courier-is-paid-once-per-restock); what it was for is optional
  // (the-couriers-charge-note-is-optional), so Terima never waits for it.
  const chargeAmountMissing = withCharge && chargeAsked && courierCharge <= 0;
  // A photo holds Terima up only where it is kept: one that is only shown never finishes uploading.
  const uploading = (photo: DoorPhoto | null) => photoUploadTo !== undefined && photoUploading(photo);

  const lines = items.map((item) => {
    const draft = draftOf(item);
    // The landed price does not move as the box is counted, and it is never SHOWN as a price per piece
    // (the-accept-line-shows-no-price) — only as what a broken or missing unit was worth.
    const landed = landedOf?.(item, courierCharge);

    return { item, draft, st: workedOut(worked.current, item, draft, landed) };
  });

  // WHAT TERIMA WAITS FOR, in the page's order — each unfinished line by its product, then the charge in the info
  // beside or under them (a-save-button-says-what-it-waits-for): one line by the button, the rest on asking.
  const missing: ReadyLineItem[] = [
    ...lines
      .filter((l) => !l.st.ready)
      .map((l) => ({ id: `line-${l.item.productId}`, label: t(lineBlocker(l.st), { name: l.item.name }) })),
    chargeAmountMissing && { id: "chargeAmount", label: t("restock.accept.missing.chargeAmount") },
    // A PHOTO STILL ON ITS WAY — Terima would send the count without it. Only a photo that will be sent: the broken
    // units' on a line with broken units, the slip with a charge.
    ...lines
      .filter((l) => l.st.broken > 0n && uploading(l.draft.brokenPhoto))
      .map((l) => ({ id: `photo-line-${l.item.productId}`, label: t("restock.accept.missing.photo", { name: l.item.name }) })),
    courierCharge > 0 && uploading(chargePhoto) && { id: "photo-charge", label: t("restock.accept.missing.slipPhoto") },
  ].filter((m): m is ReadyLineItem => Boolean(m));
  const ready = lines.length > 0 && missing.length === 0;

  // The totals as last handed while their figures stay — a page's own memoised cards are skipped (#431).
  const keptTotals = useRef<BoxTotals | null>(null);
  const fresh = boxTotals(lines);
  if (!keptTotals.current || !sameTotals(keptTotals.current, fresh)) keptTotals.current = fresh;
  const totals = keptTotals.current;
  const { expected, received: inBox, good, broken, missing: short } = totals;
  // HOW THE BOX STANDS, IN ITS COLOUR (the-box-count-says-its-state-in-colour): still counting → info; every line counted
  // and the box whole → success; counted and short → warning (the missing units); more than the record says → error.
  const allCounted = lines.length > 0 && lines.every((l) => l.st.counted);
  // A box that opens whole is counted from the start, so what it is still doing is finding its racks: info until every
  // line is done, then the warning of anything broken or missing.
  const boxTone =
    inBox > expected
      ? "error"
      : startsWhole
        ? missing.length > 0
          ? "info"
          : broken + short > 0n
            ? "warning"
            : "success"
        : !allCounted
          ? "info"
          : inBox < expected
            ? "warning"
            : "success";
  const placed = [...totals.byPlace.values()].reduce((total, n) => total + n, 0n);

  async function submit() {
    setSubmitError("");

    try {
      await onAccept({
        // Built from the record's own lines, so every line is counted exactly once.
        lines: lines.map((l) => countedLine(l.item, l.draft, l.st)),
        charge: courierCharge,
        // The note and the slip go with the charge, or not at all (the-courier-slip-has-an-optional-photo).
        chargeNote: courierCharge > 0 ? chargeNote.trim() : "",
        chargeFile: courierCharge > 0 ? keptPhoto(chargePhoto) : "",
      });
    } catch (err) {
      setSubmitError(rpcError(err));
      toaster.create({ type: "error", title: failedTitle, description: rpcError(err) });
    }
  }

  // How far the count has got, and what Terima still waits for — ONE line (a-save-button-says-what-it-waits-for): the
  // first thing missing, the rest on asking, or ✓ Siap diterima. Beside Terima on a desktop, under the sticky row on a
  // phone.
  const progress = (
    <Stack gap="1" align={mobile ? "flex-start" : "flex-end"} minW="0">
      {/* Only the pcs is highlighted, in the box's tone; the rest is plain (the-pcs-alone-is-highlighted). *Diterima*
          before it, and no *di dalam paket* after it (the-header-count-reads-diterima). */}
      <Flex align="center" gap="1.5" fontSize="sm" data-tone={boxTone} data-testid={`accept-${source}-count`}>
        <Text>{t(startsWhole ? "picking.returnAccept.countPlaced" : "restock.accept.received")}</Text>
        <PcsMark tone={boxTone} testId={`accept-${source}-count-pcs`}>
          {t(
            "restock.accept.countPcs",
            startsWhole
              ? { received: placed.toString(), ordered: good.toString() }
              : { received: inBox.toString(), ordered: expected.toString() },
          )}
        </PcsMark>
      </Flex>
      <ReadyLine
        missing={missing}
        readyLabel={t("restock.accept.readyToAccept")}
        testId="accept-ready-line"
        onSelect={jumpToMissing}
      />
    </Stack>
  );

  // EVERY LINE OF THE BOX — measured, so each card arranges its three parts by this column's width. `today` (Jakarta's)
  // is read on every render: equal all day, so it re-renders no card — until the first render after midnight, when each
  // card's expiry reads the new day (memoFields.ts).
  const today = todayWibDateInput();
  const linesColumn = (
    <Stack ref={linesRef} gap="section" minW="0" data-testid="accept-lines">
      {lines.map(({ item, draft, st }) => {
        const product = products?.get(item.productId.toString());

        return (
          <LineCard
            key={item.id.toString()}
            source={source}
            item={item}
            draft={draft}
            st={st}
            warehouseId={warehouseId}
            photoUploadTo={photoUploadTo}
            photoMark={photoMark}
            imageUrl={product?.defaultImageUrl}
            thumbnailUrl={product?.defaultImageThumbnailUrl}
            recommendations={placesByProduct.get(shelvedAs(item).toString()) ?? NO_PLACES}
            // The racks a borrowed line was taken from are the lender's: its units come back as another product.
            takenFrom={item.relabel ? undefined : takenFrom?.get(item.productId.toString())}
            layout={layout}
            update={updater(item)}
            today={today}
          />
        );
      })}
    </Stack>
  );

  // THE INFO — the courier's charge FIRST, then the record (the-accept-cod-is-its-info-and-a-button). The charge lives
  // OUTSIDE the record's cards: everything in them is already written, and this is a figure the person at the door may
  // change. It says what the warehouse paid, as text, and changes in a dialog from Ubah / Tambah; on a restock it moves
  // every landed price in the lines.
  const infoColumn = (
    <Stack gap="section" minW="0" data-testid="accept-info">
      {withCharge && (
        <Card.Root data-jump="charge" scrollMarginTop="calc(var(--accept-header-h, 0px) + 1rem)" css={FLASH_ON_LANDING}>
          <Card.Body>
            <ChargeSection
              asked={chargeAsked}
              onAsked={setChargeAsked}
              amount={charge}
              charge={courierCharge}
              note={chargeNote}
              onAmount={setCharge}
              onNote={setChargeNote}
              photo={shownChargePhoto}
              onPhoto={takesPhotos ? setChargePhoto : undefined}
              photoUploadTo={photoUploadTo}
              photoMark={photoMark}
              team={team}
            />
          </Card.Body>
        </Card.Root>
      )}
      {info}
    </Stack>
  );

  return (
    // NOT capped at the page level: the cap belongs to the read-only summary, not to the counting. The page arrives — a
    // fade and a short rise (motion-is-small-quick-and-shared).
    <Stack
      ref={pageRef}
      gap="section"
      animationStyle="enter"
      data-testid={testId}
      style={{ ["--accept-header-h" as string]: `${header.height}px` }}
    >
      {/* The action header rides at the top of the scroll: on a long delivery Terima and what it waits for must stay in
          reach. On a phone it is ONE row — back, the title, the status (the-phone-header-is-one-row) — and Terima with its
          progress is at the foot of the screen instead (a-foot-button-takes-the-tab-bars-place). */}
      <Box
        ref={headerRef}
        position="sticky"
        top="0"
        zIndex="1"
        bg="bg"
        borderBottomWidth="1px"
        borderColor="border"
        py="card"
      >
        <Flex align="center" gap={mobile ? "2" : "card"} wrap={mobile ? "nowrap" : "wrap"}>
          {back}
          <Heading size="md" truncate>
            {title}
          </Heading>
          {badge}
          <Spacer />

          {!mobile && (
            <>
              {progress}
              {/* The same icon as the act that opened this page — an-action-button-carries-its-icon. */}
              {mayAccept && (
                <Button
                  colorPalette="brand"
                  disabled={!ready}
                  loading={busy}
                  data-testid="accept-submit"
                  onClick={() => setConfirmOpen(true)}
                >
                  <Icon as={PackageCheck} boxSize="4" />
                  {action}
                </Button>
              )}
            </>
          )}
        </Flex>
      </Box>

      {marks}

      {submitError && (
        <Text color="error.fg" data-testid="accept-error">
          {submitError}
        </Text>
      )}

      {/* THE BOX'S SUMMARY ON TOP (terima-leads-with-the-box-stats) — the restock page's own five cards, from what is being
          counted, live: under the header, over the lines and the info. Until a line is counted the four after Produk read
          "—", not counted yet. */}
      {cards ? (
        cards(totals)
      ) : (
        <BoxStatCards
          prefix="accept"
          counted={lines.some((l) => l.st.counted)}
          products={lines.length}
          ordered={expected}
          received={inBox}
          good={good}
          broken={broken}
          missing={short}
          orderedLine={t(words.cardExpected, { count: Number(expected) })}
          ofOrderedLine={t(words.cardOfExpected, { count: Number(expected) })}
        />
      )}

      {/* THE BOX ON THE LEFT, THE INFO ON THE RIGHT (the-accept-page-puts-the-box-left-and-the-info-right) — every line in
          the main column; the record and the courier's charge in a 20rem column beside it from `xl`. Narrower, one column:
          the lines first, then the info. A JS branch, so no card exists twice. */}
      {wide ? (
        <Grid templateColumns="minmax(0, 1fr) 20rem" gap="section" alignItems="start">
          {linesColumn}
          {infoColumn}
        </Grid>
      ) : (
        <>
          {linesColumn}
          {infoColumn}
        </>
      )}

      {/* ON A PHONE TERIMA IS AT THE FOOT OF THE SCREEN (a-foot-button-takes-the-tab-bars-place) — how far the count has
          got over it, the button across the screen; the shell's tab bar is gone while it is there. */}
      {mobile && mayAccept && (
        <PhoneFoot testId="accept-foot">
          <Stack gap="2">
            {progress}
            <Button
              colorPalette="brand"
              size="md"
              w="full"
              disabled={!ready}
              loading={busy}
              data-testid="accept-submit"
              onClick={() => setConfirmOpen(true)}
            >
              <Icon as={PackageCheck} boxSize="4" />
              {action}
            </Button>
          </Stack>
        </PhoneFoot>
      )}

      {/* Accepting moves stock and cannot be undone, so it confirms first. One confirm for both shells — a dialog on a
          desktop, a drawer from the bottom on a phone (a-phones-dialog-is-a-drawer). It SAYS THE COUNT (the-confirm-says-the-count): the figures first, then
          what happens to them. */}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        destructive={false}
        sheetOnPhone
        title={confirmTitle}
        confirmLabel={t("restock.accept.confirm.label")}
        onConfirm={submit}
      >
        {confirmTop}
        <ConfirmSummary
          good={good}
          broken={broken}
          missing={short}
          charge={courierCharge}
          expiries={
            takesExpiry
              ? lines.map((l) => ({
                  productId: l.item.productId,
                  name: l.item.name,
                  // What is SENT: a line with no good unit carries no date (countedLine), so its row reads a dash.
                  unix: l.st.good > 0n ? dateInputToUnix(l.draft.expiresOn, false) : 0n,
                }))
              : []
          }
        />
        {confirmMore?.(totals)}
        <Text fontSize="sm" color="fg.muted">
          {confirmMessage ?? t("restock.accept.confirm.message")}
        </Text>
      </ConfirmDialog>
    </Stack>
  );
}
