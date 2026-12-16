import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Box,
  Button,
  Card,
  Flex,
  Grid,
  Heading,
  Icon,
  IconButton,
  Spacer,
  Stack,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ArrowLeft, ArrowUpRight, PackageCheck } from "lucide-react";

import { rpcError } from "../../api/clients";
import type { ProductPlace } from "../../gen/warehouse/inventory/v1/inventory_pb";
import type { RestockRequest, RestockRequestItem } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockRequestStatus } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { RestockStatusBadge } from "../../components/badges/RestockStatusBadge";
import { CompactActions } from "../../components/chrome/CompactActions";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { ReadyLine } from "../../components/feedback/ReadyLine";
import type { ReadyLineItem } from "../../components/feedback/ReadyLine";
import { toaster } from "../../components/feedback/Toaster";
import { cameFrom } from "../../lib/cameFrom";
import { dateInputToUnix, todayWibDateInput } from "../../lib/datetime";
import { useElementSize, useElementWidth } from "../../lib/useElementWidth";
import { FLASH_ON_LANDING, jumpTo } from "../../lib/useScrollSpy";
import { useTeamDetail } from "../../features/teams/queries";
import { useProductsByIds } from "../../features/products/queries";
import { useProductPlaces } from "../../features/inventory/queries";
import { toRupiah, unitHpp } from "../../features/restock/counting";
import { useAcceptRestockRequest, useRestockDoorPhotos, useRestockRequest } from "../../features/restock/queries";
import { RESTOCK_STATUS_TABS } from "../../features/restock/statusTabs";
import { restockLabel } from "../../features/restock/restockLabel";
import { useTeam } from "../../features/team/TeamContext";
import { useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { ConfirmSummary } from "./components/ConfirmSummary";
// The line cards, the stat cards, the summary and the charge — each memoised (#421, components/memoCards.ts).
import { AcceptSummary, BoxStatCards, ChargeSection, LineCard } from "./components/memoCards";
import { lineLayout } from "../../features/inventory/countedLineLayout";
import { PcsMark } from "../../components/badges/PcsMark";
import type { LineDraft, LineState } from "./draft";
import { emptyLine, lineState, receivedLine } from "./draft";
import { keptDoorPhoto, keptPhoto, photoUploading } from "../../features/restock/doorPhoto";
import type { DoorPhoto } from "../../features/restock/doorPhoto";

function parseRequestId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// Accept takes a restock from ONGOING or ARRIVED only (accept-locks-the-restock) — a box that turns up before anybody
// signed for it can still be counted in.
function acceptable(request: RestockRequest): boolean {
  return request.status === RestockRequestStatus.ONGOING || request.status === RestockRequestStatus.ARRIVED;
}

// A LINE NOBODY HAS TYPED INTO — ONE draft for every such line (#421), so an untouched line hands its memoised card the
// same draft on every key and the card is skipped (components/memoCards.ts). Never changed in place: every update
// makes a new draft (the page's `update`, PlacementPanel's), and lineState builds its rows anew.
const UNTOUCHED: LineDraft = emptyLine();

/** A line with no put-away suggestion — one array, so its card's `recommendations` stay the same from key to key. */
const NO_PLACES: ProductPlace[] = [];

interface WorkedLine {
  item: RestockRequestItem;
  draft: LineDraft;
  landed: number;
  st: LineState;
}

// THE LINE'S WORKED-OUT STATE, MADE AGAIN ONLY WHEN ITS ITEM, ITS DRAFT OR ITS LANDED PRICE CHANGED (#421) — so a key
// in one line leaves every other line's `st` the very object it was, and their memoised cards are skipped. A cache of
// a pure function (lineState) by the line: whatever a render left in it is right for any later render with the same
// three.
function workedOut(cache: Map<string, WorkedLine>, item: RestockRequestItem, draft: LineDraft, landed: number): LineState {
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

// RestockAcceptPage — the receiving warehouse COUNTS THE BOX IN (any-warehouse-member-counts-what-arrived), in one act:
// per line, what is in the box and how many of those are broken; the good units onto placements; the courier's charge
// at the door. Everything else is worked out on screen exactly as the accept handler works it out
// (restock_request_accept.go), so Accept only presses on a count the server takes.
//
//   good    = received − broken      → stock, on placements holding exactly that many (there-is-no-unplaced-pile)
//   missing = ordered − received     → a missing row (a-short-unit-at-the-door-is-missing)
//   more than ordered                → refused: the selling team edits the line first (accept-refuses-more-than-the-line-says)
//   the courier's charge             → its own debt, outside the total, inside the unit price
//                                       (the-couriers-charge-stays-out-of-total)
//   a photo of the broken units      → optional, one per line, kept on its broken row (a-broken-product-carries-a-photo)
//   the broken units                 → recorded as broken only — their count, note and photo; no rack, no placement
//                                       (a-restocks-broken-units-are-just-broken-for-now)
//   a photo of the courier's slip    → optional, kept with the charge (the-courier-slip-has-an-optional-photo)
//   the charge noted at Tandai Tiba  → the page opens with it — amount, note and slip — still open to change; what
//                                       Terima sends is FINAL and replaces it (the-courier-charge-is-noted-at-tiba-and-
//                                       final-at-terima)
//   both photos are uploaded under this warehouse the moment they are picked (PhotoPick); Terima waits only while one is
//   still on its way, and sends their documents with the count.
export function RestockAcceptPage() {
  const { current } = useTeam();
  const { requestId: rawId } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const mobile = useIsMobile();
  // THE BOX ON THE LEFT, THE INFO ON THE RIGHT where there is room (the-accept-page-puts-the-box-left-and-the-info-right)
  // — the warehouse detail's breakpoint, so the two pages split at the same width.
  const wide = useBreakpointValue({ base: false, xl: true }, { ssr: false }) ?? false;
  // The lines' column, measured: a line card arranges its three parts by the room IT has (lineLayout).
  const [linesRef, linesWidth] = useElementWidth<HTMLDivElement>();
  // The sticky header's height, published as `--accept-header-h` — a jump lands clear of it.
  const [headerRef, header] = useElementSize<HTMLDivElement>();
  const pageRef = useRef<HTMLDivElement>(null);

  // THE READY LINE TAKES YOU TO WHAT IT NAMES (owner: *"usulan 1 oke"*, the-ready-line-jumps-to-what-it-names) — a line,
  // or the courier's charge; it scrolls there, clear of the header, and the card blinks (a-nav-jump-blinks-where-it-lands).
  function jumpToMissing(id: string) {
    // A photo still uploading is named by where it sits: its line's (`photo-line-…`), or the charge's.
    const named = id.replace(/^photo-/, "");
    const target = named.startsWith("line-") ? named : "charge";
    const el = pageRef.current?.querySelector<HTMLElement>(`[data-jump="${target}"]`);
    if (el) jumpTo(el);
  }
  const layout = lineLayout(linesWidth);

  const requestId = parseRequestId(rawId);
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened; owner, on the restock form: *"kalau
  // detail ke detail, kalau list ke list"*) — the list with its filters, or this restock's page. Reached by a link, the
  // restock's page: what Terima was about.
  const openedFrom = cameFrom(useLocation());
  const backTo = openedFrom ?? `/inventories/restock/${rawId ?? ""}`;

  // Only what the person at the door TYPES is state — the restock comes from a query. A line nobody has touched reads
  // as an empty draft, so a line the selling team adds while the box is open simply appears, uncounted.
  const [drafts, setDrafts] = useState<Record<string, LineDraft>>({});
  // ASKED FIRST, THEN FILLED (the-charge-is-asked-for-before-it-is-filled) — the tick that reveals the charge.
  const [chargeAsked, setChargeAsked] = useState(false);
  const [charge, setCharge] = useState("");
  const [chargeNote, setChargeNote] = useState("");
  // The courier's slip, optional (the-courier-slip-has-an-optional-photo) — uploaded as it is picked, kept with the charge.
  const [chargePhoto, setChargePhoto] = useState<DoorPhoto | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const accept = useAcceptRestockRequest();

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const teamId = isWarehouse ? current?.teamId : undefined;

  const query = useRestockRequest({ teamId, requestId });
  const request = query.data ?? null;

  // TERIMA STARTS FROM THE CHARGE NOTED AT TIBA (owner: *"tiba dan diterima bisa mengubah ongkir, kalau sudah diset di
  // tiba, diterima tidak perlu set lagi"*, terima-starts-from-the-charge-noted-at-tiba) — the restock's own charge, note
  // and slip, as Tandai Tiba kept them (the-courier-charge-is-noted-at-tiba-and-final-at-terima), read ONCE per restock so
  // a refetch never overwrites what is being typed; still open to change here, and what Terima sends replaces them.
  const seededCharge = useRef("");
  useEffect(() => {
    if (!request || seededCharge.current === request.id.toString()) return;
    seededCharge.current = request.id.toString();
    if (request.warehouseAdditionalCost > 0) {
      // A charge already on the restock opens ticked.
      setChargeAsked(true);
      setCharge(String(request.warehouseAdditionalCost));
      setChargeNote(request.warehouseAdditionalCostNote);
      // …with its slip, already kept: sent again as it is unless replaced or removed.
      if (request.warehouseAdditionalCostFile !== "") setChargePhoto(keptDoorPhoto(request.warehouseAdditionalCostFile));
    }
  }, [request]);
  // The kept slip is drawn from its signed link — the restock's door photos, read only when it keeps one.
  const doorPhotos = useRestockDoorPhotos({ teamId, request });
  // Made again only when the slip or its link changes — the memoised charge section takes it (#421).
  const shownChargePhoto = useMemo(
    () =>
      chargePhoto && chargePhoto.file === null ? { ...chargePhoto, link: chargePhoto.link || doorPhotos.slip } : chargePhoto,
    [chargePhoto, doorPhotos.slip],
  );
  const items = request?.items ?? [];
  const loading = query.isPending && teamId !== undefined && requestId !== 0n;
  const loadError = query.isError ? rpcError(query.error) : "";
  // THE TAB NAMES THE RESTOCK (the-browser-tab-names-the-page-and-its-record) — the page's own heading, then the restock
  // as the warehouse's detail page names it (restockLabel: the tracking number, no order id), once loaded and this
  // warehouse's; the heading alone while it loads, fails or is not found.
  usePageTitle({
    heading: t("restock.accept.title"),
    record: request && !query.isError && request.warehouseId === teamId ? restockLabel(request, false) : undefined,
  });

  const productIds = items.map((i) => i.productId);
  // Where these products already sit, so a put-away joins the existing pile (#156). Help, never a gate. Real placements
  // only — a pile with no placement is not somewhere to put things. Grouped once per answer, so each line's
  // suggestions are the same array from key to key (#421).
  const placesData = useProductPlaces({ warehouseId: teamId, productIds }).data;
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
  const products = useProductsByIds({ teamId, productIds }).data;

  const draftOf = (itemId: bigint) => drafts[itemId.toString()] ?? UNTOUCHED;
  // ONE `update` PER LINE, MADE ONCE (#421) — it only names its line and hands the change to `setDrafts`, which never
  // changes, so the same function serves every render and a memoised card is never handed a new one.
  const updaters = useRef(new Map<string, (fn: (d: LineDraft) => LineDraft) => void>());
  const updater = (itemId: bigint) => {
    const id = itemId.toString();
    let update = updaters.current.get(id);
    if (!update) {
      update = (fn) => setDrafts((prev) => ({ ...prev, [id]: fn(prev[id] ?? emptyLine()) }));
      updaters.current.set(id, update);
    }

    return update;
  };
  const worked = useRef(new Map<string, WorkedLine>());

  // On Tidak ada, there is no charge, whatever was typed before.
  const courierCharge = chargeAsked ? toRupiah(charge) : 0;
  // On Ada, the amount is required (the-courier-is-paid-once-per-restock); what it was for is optional
  // (the-couriers-charge-note-is-optional), so Terima never waits for it.
  const chargeAmountMissing = chargeAsked && courierCharge <= 0;
  // Who owes the charge back — named in the charge's text (the-cod-paid-is-said-in-its-own-section).
  const requester = useTeamDetail({ teamId: request?.requestingTeamId ?? 0n, enabled: (request?.requestingTeamId ?? 0n) > 0n });
  const sellingTeam =
    requester.data?.name || t("restock.teamRef", { id: (request?.requestingTeamId ?? 0n).toString() });

  // The landed unit price: shipping + the courier's charge, spread over every unit ORDERED in the restock
  // (unit-price-is-line-price-plus-costs-per-unit, all-qty-is-every-unit-ordered). It does not move as the box is
  // counted, and a broken or missing unit is worth the same price as a good one. Not SHOWN as a price per piece
  // (the-accept-line-shows-no-price) — only as what a broken or missing unit was worth.
  const costs = (request?.shipmentCost ?? 0) + courierCharge;
  const allQty = items.reduce((sum, i) => sum + i.count, 0n);
  const landedOf = (item: (typeof items)[number]) => unitHpp(item.total, item.count, costs, allQty);

  const lines = items.map((item) => {
    const draft = draftOf(item.id);
    const landed = landedOf(item);
    return { item, draft, landed, st: workedOut(worked.current, item, draft, landed) };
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
      .filter((l) => l.st.broken > 0n && photoUploading(l.draft.brokenPhoto))
      .map((l) => ({ id: `photo-line-${l.item.productId}`, label: t("restock.accept.missing.photo", { name: l.item.name }) })),
    courierCharge > 0 &&
      photoUploading(chargePhoto) && { id: "photo-charge", label: t("restock.accept.missing.slipPhoto") },
  ].filter((m): m is ReadyLineItem => Boolean(m));
  const ready = lines.length > 0 && missing.length === 0;
  const busy = accept.isPending;

  const ordered = allQty;
  const inBox = lines.reduce((sum, l) => sum + l.st.received, 0n);
  // HOW THE BOX STANDS, IN ITS COLOUR (owner: *"keterangan n dari n pcs di atas buat lebih kelihatan secara warna"*,
  // the-box-count-says-its-state-in-colour): still counting → info; every line counted and the box whole → success;
  // counted and short → warning (the missing units); more than ordered → error (the selling team edits first).
  const allCounted = lines.length > 0 && lines.every((l) => l.st.counted);
  const boxTone = inBox > ordered ? "error" : !allCounted ? "info" : inBox < ordered ? "warning" : "success";

  async function submit() {
    if (teamId === undefined || !request) return;
    setSubmitError("");

    try {
      await accept.mutateAsync({
        teamId,
        requestId: request.id,
        // Built from the restock's own lines, so every line is counted exactly once — the handler's first check.
        lines: lines.map((l) => receivedLine(l.item, l.draft, l.st)),
        warehouseAdditionalCost: courierCharge,
        warehouseAdditionalCostNote: courierCharge > 0 ? chargeNote.trim() : "",
        // The slip goes with the charge, or not at all (the-courier-slip-has-an-optional-photo).
        warehouseAdditionalCostFile: courierCharge > 0 ? keptPhoto(chargePhoto) : "",
      });

      toaster.create({ type: "success", title: t("restock.accept.toast.accepted") });
      navigate(openedFrom ?? `/inventories/restock/${request.id}`);
    } catch (err) {
      setSubmitError(rpcError(err));
      toaster.create({ type: "error", title: t("restock.accept.toast.failed"), description: rpcError(err) });
    }
  }

  // Back is its icon alone, on every width (owner: *"kembali ke restok di accept icon saja"*) — as on the restock's own
  // page (RestockTitleRow); its words are its name and its hover.
  const back = (
    <IconButton
      size="sm"
      variant="ghost"
      flexShrink={0}
      aria-label={t("restock.accept.back")}
      title={t("restock.accept.back")}
      onClick={() => navigate(backTo)}
      data-testid="accept-back"
    >
      <Icon as={ArrowLeft} boxSize="4" />
    </IconButton>
  );

  if (!current || !isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("restock.accept.title")}</Heading>
        <Text color="fg.muted" data-testid={current ? "accept-not-warehouse" : "accept-no-team"}>
          {current ? t("restock.accept.warehouseOnly") : t("restock.selectTeam")}
        </Text>
      </Stack>
    );
  }

  // The first load shows the page's shape (motion-is-small-quick-and-shared).
  if (loading) {
    return <ListSkeleton heading rows={3} testId="accept-loading" />;
  }

  if (loadError || !request || request.warehouseId !== teamId) {
    return (
      <Stack gap="section">
        <Box>{back}</Box>
        <Text color="error.fg" data-testid="accept-error">
          {loadError || t("restock.accept.notFound")}
        </Text>
      </Stack>
    );
  }

  // NOT ACCEPTABLE — already accepted, lost or cancelled. Said plainly, with the way back, rather than a form whose
  // Accept the server would refuse after a full count.
  if (!acceptable(request)) {
    const statusKey = RESTOCK_STATUS_TABS.find((tab) => tab.status === request.status)?.labelKey;

    return (
      <Stack gap="section" animationStyle="enter" data-testid="restock-accept-page">
        <Flex align="center" gap="card" wrap="wrap">
          {back}
          <Heading size="md">{t("restock.accept.title")}</Heading>
          <RestockStatusBadge status={request.status} />
        </Flex>

        <Alert.Root status="info" maxW="3xl" data-testid="accept-not-acceptable">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>
              {t("restock.accept.notAcceptable.title", {
                id: request.id.toString(),
                status: statusKey ? t(statusKey) : "",
              })}
            </Alert.Title>
            <Alert.Description>{t("restock.accept.notAcceptable.description")}</Alert.Description>
          </Alert.Content>
        </Alert.Root>

        <Button
          variant="outline"
          alignSelf="flex-start"
          data-testid="accept-open-restock"
          onClick={() => navigate(`/inventories/restock/${request.id}`)}
        >
          <Icon as={ArrowUpRight} boxSize="4" />
          {t("restock.accept.openRestock")}
        </Button>
      </Stack>
    );
  }

  // How far the count has got, and what Terima still waits for — ONE line (a-save-button-says-what-it-waits-for): the
  // first thing missing, the rest on asking, or ✓ Siap diterima. Beside Terima on a desktop, under the sticky row on a
  // phone.
  const progress = (
    <Stack gap="1" align={mobile ? "flex-start" : "flex-end"} minW="0">
      {/* Only the pcs is highlighted, in the box's tone; the rest is plain (the-pcs-alone-is-highlighted). *Diterima*
          before it, and no *di dalam paket* after it (owner, 2026-12-16: *"di dalam paket di atas hilangkan, di sebelum n
          dari n pcs kasih diterima"*, the-header-count-reads-diterima). */}
      <Flex align="center" gap="1.5" fontSize="sm" data-tone={boxTone} data-testid="accept-restock-count">
        <Text>{t("restock.accept.received")}</Text>
        <PcsMark tone={boxTone} testId="accept-restock-count-pcs">
          {t("restock.accept.countPcs", { received: inBox.toString(), ordered: ordered.toString() })}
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
  // card's expiry reads the new day (components/memoFields.ts).
  const today = todayWibDateInput();
  const linesColumn = (
    <Stack ref={linesRef} gap="section" minW="0" data-testid="accept-lines">
      {lines.map(({ item, draft, st }) => {
        const product = products?.get(item.productId.toString());

        return (
          <LineCard
            key={item.id.toString()}
            item={item}
            draft={draft}
            st={st}
            warehouseId={teamId ?? 0n}
            imageUrl={product?.defaultImageUrl}
            thumbnailUrl={product?.defaultImageThumbnailUrl}
            recommendations={placesByProduct.get(item.productId.toString()) ?? NO_PLACES}
            layout={layout}
            update={updater(item.id)}
            today={today}
          />
        );
      })}
    </Stack>
  );

  // THE INFO — the courier's charge FIRST, then the restock's record (owner, 2026-12-16: *"ongkir taruh di atas restock
  // #id oleh dan dari"*, the-accept-cod-is-its-info-and-a-button). The charge lives OUTSIDE the summary cards (owner):
  // everything in them is already on the record, and this is a figure the person at the door may change. It says what the
  // warehouse paid, as text, and changes in a dialog from Ubah / Tambah; it moves every landed price in the lines.
  const infoColumn = (
    <Stack gap="section" minW="0" data-testid="accept-info">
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
            onPhoto={setChargePhoto}
            photoUploadTo={teamId ?? 0n}
            team={sellingTeam}
          />
        </Card.Body>
      </Card.Root>
      <AcceptSummary request={request} teamId={teamId} narrow={wide} />
    </Stack>
  );

  return (
    // NOT capped at the page level (owner): the cap belongs to the read-only summary, not to the counting. The page
    // arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack
      ref={pageRef}
      gap="section"
      animationStyle="enter"
      data-testid="restock-accept-page"
      style={{ ["--accept-header-h" as string]: `${header.height}px` }}
    >
      {/* The action header rides at the top of the scroll: on a long delivery Terima and what it waits for must stay in
          reach. On a phone it is ONE row — back, the title, the status, Terima as its icon
          (the-phone-header-is-one-row, a-phone-header-action-is-an-icon) — and the progress comes down under it. */}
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
            {t("restock.accept.title")}
          </Heading>
          <RestockStatusBadge status={request.status} />
          <Spacer />

          {mobile ? (
            <CompactActions
              menuLabel={t("restock.accept.actions")}
              actions={[
                {
                  id: "accept",
                  label: t("restock.accept.action"),
                  icon: PackageCheck,
                  primary: true,
                  disabled: !ready || busy,
                  testId: "accept-submit",
                  onClick: () => setConfirmOpen(true),
                },
              ]}
            />
          ) : (
            <>
              {progress}
              {/* The same icon as the act that opened this page (WarehouseRestockActions) — an-action-button-carries-its-icon. */}
              <Button
                colorPalette="brand"
                disabled={!ready}
                loading={busy}
                data-testid="accept-submit"
                onClick={() => setConfirmOpen(true)}
              >
                <Icon as={PackageCheck} boxSize="4" />
                {t("restock.accept.action")}
              </Button>
            </>
          )}
        </Flex>
      </Box>

      {mobile && progress}

      {submitError && (
        <Text color="error.fg" data-testid="accept-error">
          {submitError}
        </Text>
      )}

      {/* THE BOX'S SUMMARY ON TOP (owner: *"di restock juga"*, *"ada summarynya"*, terima-leads-with-the-box-stats) — the
          restock page's own five cards (BoxStats), from what is being counted, live: under the header, over the lines and
          the info. Until a line is counted the four after Produk read "—", not counted yet. */}
      <BoxStatCards
        prefix="accept"
        counted={lines.some((l) => l.st.counted)}
        products={lines.length}
        ordered={ordered}
        received={inBox}
        good={lines.reduce((sum, l) => sum + l.st.good, 0n)}
        broken={lines.reduce((sum, l) => sum + l.st.broken, 0n)}
        missing={lines.reduce((sum, l) => sum + l.st.missing, 0n)}
      />

      {/* THE BOX ON THE LEFT, THE INFO ON THE RIGHT (owner: *"produk semua di kiri, info lain di kanan"*,
          the-accept-page-puts-the-box-left-and-the-info-right) — every line in the main column; the restock's record and
          the courier's charge in a 20rem column beside it from `xl`, as the warehouse's restock page has it. Narrower, one
          column: the lines first, then the info. A JS branch, so no card exists twice. */}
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

      {/* Accepting moves stock and cannot be undone, so it confirms first. One dialog for both shells — the desktop
          button and the phone's icon both open it. It SAYS THE COUNT (owner: *"2 oke"*, the-confirm-says-the-count):
          the figures first, then what happens to them. */}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        destructive={false}
        title={t("restock.accept.confirm.title")}
        confirmLabel={t("restock.accept.confirm.label")}
        onConfirm={submit}
      >
        <ConfirmSummary
          good={lines.reduce((sum, l) => sum + l.st.good, 0n)}
          broken={lines.reduce((sum, l) => sum + l.st.broken, 0n)}
          missing={lines.reduce((sum, l) => sum + l.st.missing, 0n)}
          charge={courierCharge}
          expiries={lines.map((l) => ({
            productId: l.item.productId,
            name: l.item.name,
            // What is SENT: a line with no good unit carries no date (receivedLine), so its row reads a dash.
            unix: l.st.good > 0n ? dateInputToUnix(l.draft.expiresOn, false) : 0n,
          }))}
        />
        <Text fontSize="sm" color="fg.muted">
          {t("restock.accept.confirm.message")}
        </Text>
      </ConfirmDialog>
    </Stack>
  );
}
