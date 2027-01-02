import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Alert,
  Badge,
  Box,
  Button,
  Card,
  Field,
  Flex,
  Grid,
  HStack,
  Heading,
  Icon,
  IconButton,
  Input,
  Separator,
  Spacer,
  Stack,
  Text,
  Textarea,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ArrowLeft, Lock, Package, PackagePlus, Plus, Save, TriangleAlert, X } from "lucide-react";

import { rpcError } from "../../api/clients";
import { usePresetProduct } from "../../features/products/presetProduct";
import { useProductsByIds } from "../../features/products/queries";
import { cameFrom } from "../../lib/cameFrom";
import { type RestockRequest, RestockKind } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useTeams } from "../../features/teams/queries";
import { actsForEveryTeam, teamPickIn, withTeamPick } from "../../features/team/rootTeamReach";
import {
  type OtherTeamCheck,
  type RefCheck,
  type RefRefusals,
  type RestockRef,
  refusalsOf,
  useCreatedBatchOpenLosses,
  useRestockReceiptHeldByOtherTeam,
  useRestockRefInUse,
  useRestockRequest,
  useSaveRestockRequest,
  withRefusal,
} from "../../features/restock/queries";
import { useLineSuppliers } from "../../features/restock/LineSupplier";
import { restockLabel } from "../../features/restock/restockLabel";
import { toRupiah } from "../../features/restock/counting";
import { OpenLossNotice, isCreatedBatch } from "../../features/restock/createBatch";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { OwnProductPicker } from "../../components/products/OwnProductPicker";
import type { PickedProduct } from "../../components/products/ProductSelect";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { FinancialAccountSelect } from "../../components/pickers/FinancialAccountSelect";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import type { SupplierChannelPick } from "../../components/pickers/SupplierChannelPicker";
import { RestockStatusBadge } from "../../components/badges/RestockStatusBadge";
import { ReceiptDropField, type ReceiptValue, emptyReceipt } from "../../components/orders/ReceiptUpload";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { ReadyLine } from "../../components/feedback/ReadyLine";
import { toaster } from "../../components/feedback/Toaster";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { useIsMobile } from "../../layouts/shell";
import { PhoneFoot } from "../../components/chrome/PhoneFoot";
import {
  type FormMode,
  type LineDraft,
  type Priced,
  lineFromItem,
  lineFromPicked,
  missingParts,
  modeFor,
  sharedSupplier,
  supplierOpen,
  toQty,
} from "./draft";
import { AccountHelp } from "./components/AccountHelp";
import { LineCard } from "./components/LineCard";
import { SummaryCard } from "./components/SummaryCard";
import { SupplierBox } from "../../features/restock/SupplierBox";

// The same defensive parse the detail page makes: a route param is a string from the URL bar, so a non-numeric one is
// a legitimate thing to land on, not a crash. 0n means "not a usable id".
function parseRequestId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// `receipt_file` is ONE string — the uploaded document's key. The upload control speaks a { id, filename, type }
// triple, so a stored key is shown under its last path segment and guessed as a photo unless it ends in .pdf.
function receiptFrom(file: string): ReceiptValue {
  if (!file) return emptyReceipt;

  const filename = file.split("/").pop() || file;

  return { documentId: file, filename, mimeType: filename.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg" };
}

// A field closed while the box is at the door, and why — said next to it, once per card. A created batch says its own
// words (`label`): it never had a box.
function LockedNote({ testId, label }: { testId: string; label?: string }) {
  const { t } = useTranslation();

  return (
    <HStack gap="1" color="fg.muted" data-testid={testId}>
      <Icon as={Lock} boxSize="3.5" />
      <Text fontSize="xs">{label ?? t("restock.form.lockedArrived")}</Text>
    </HStack>
  );
}

// The text fields' limits — the contract's `max_len` — each shown as a count under its field
// (a-limited-field-shows-its-count).
const MAX_ORDER_ID = 100;
const MAX_RECEIPT = 100;
const MAX_NOTE = 1000;

/** How much of a limited field is used — *5/100*, at the field's end. */
function Count({ value, max, testId }: { value: string; max: number; testId: string }) {
  return (
    <Field.HelperText alignSelf="end" data-testid={testId}>
      {value.length}/{max}
    </Field.HelperText>
  );
}

/**
 * What the check found, under the field (a-reference-in-use-stops-the-restock-form): in DANGER when another restock
 * holds the value — its number and its status, so it can be found — and a quiet warning when the check could not run.
 * Nothing while it is free or still being asked: the line by Buat says "checking", and a field that flickers under each
 * keystroke is noise.
 */
function RefCheckLine({ check, refName, testId }: { check: RefCheck; refName: RestockRef; testId: string }) {
  const { t } = useTranslation();

  if (check.state === "taken") {
    return (
      <Field.ErrorText data-testid={`${testId}-taken`}>
        <HStack gap="1.5" wrap="wrap">
          <Text>{t(`restock.form.${refName}Taken`, { id: check.id.toString() })}</Text>
          <RestockStatusBadge status={check.status} />
        </HStack>
      </Field.ErrorText>
    );
  }

  if (check.state === "failed") {
    return (
      <Text fontSize="xs" color="warning.fg" data-testid={`${testId}-failed`}>
        {t("restock.form.refCheckFailed")}
      </Text>
    );
  }

  return null;
}

/**
 * A resi ANOTHER team's restock already holds (a-reference-in-use-stops-the-restock-form, its 🔄 2026-12-09, owner B):
 * a WARNING under the field — *Resi ini sudah dipakai tim lain* — naming neither the team nor its restock (the server
 * never says which), holding nothing: Simpan stays as it is and the save goes through. Shown beside this team's own
 * danger when both hold it. Nothing while it is asked, free, or when the read failed — it holds nothing either way.
 */
function OtherTeamLine({ check, testId }: { check: OtherTeamCheck; testId: string }) {
  const { t } = useTranslation();

  if (check.state !== "held") return null;

  return (
    <HStack gap="1.5" align="start" color="warning.fg" data-testid={testId}>
      <Icon as={TriangleAlert} boxSize="3.5" mt="0.5" flexShrink={0} />
      <Text fontSize="xs">{t("restock.form.receiptHeldByOtherTeam")}</Text>
    </HStack>
  );
}

function CardTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <Flex align="center" gap="card" wrap="wrap">
      <Heading size="sm">{children}</Heading>
      <Spacer />
      {aside}
    </Flex>
  );
}

// RestockFormPage — the SELLING team raises a restock, or changes one (docs/business/inventory/restock_decision.md).
//
// One form for create and edit, because the update RPC is a full replace whose fields mirror create's. The mode comes
// from the ROUTE, and in edit from the restock's STATUS:
//
//   /inventories/restock/new        → create  → RestockRequestCreate → the list
//   /inventories/restock/:id/edit   → ongoing → every field          → RestockRequestUpdate → the detail
//                                   → arrived → the lines only: count, total, note; a product may be ADDED (with a
//                                               note), none REMOVED; the payment and parcel are closed
//                                               (the-lines-stay-editable-until-accepted,
//                                               lines-can-be-added-not-removed-while-arrived)
//                                   → anything else, or another team's restock → "cannot be edited"
//
//   LEFT (2/3)                                   RIGHT (1/3)
//   ┌ Products — one card per line ───────┐      ┌ Warehouse ┐
//   │  count · TOTAL · per piece          │      ├ Summary — goods + shipping = total (never the courier's
//   │  bought from (Connect Supplier …)   │      │           charge: the-couriers-charge-stays-out-of-total)
//   │  line note                          │      ├ Save, and what is still missing
//   └─────────────────────────────────────┘      └───────────┘
//   ┌ Payment and Parcel ┐ ┌ Restock Note ┐
//
// The restock's supplier is GONE — where goods were bought is a fact of each LINE
// (a-line-names-the-channel-it-was-bought-from), connected from a popup that searches every team's suppliers.
//
// ON THE SCREEN RULES (owner: *"inisiasi di restock form ini"*, the-restock-form-follows-the-screen-rules): the store's
// reference is the Order ID; every typed field shows an example, and a limited one its count; Buat carries a plus and
// Simpan a disk; the lines are rows of the Produk card, not cards inside it; no lines is an EmptyHint with the picker;
// the warehouse is its name alone; the first load is the page's shape, and the page rises in.
//
// THE COURIER IS REQUIRED (the-courier-is-required-on-the-form), and a RESI OR ORDER ID ALREADY ON ANOTHER RESTOCK is in
// danger under its field and holds Buat back (a-reference-in-use-stops-the-restock-form) — checked over this team's
// restocks only, which the two pending marks say.
//
// FROM THE ROOT TEAM, THE SELLING TEAM IS PICKED FIRST (owner: *"A"*, a-root-restock-picks-the-selling-team) — as the
// root team's order form does (the-root-team-order-pickers-are-accepted). The root team buys nothing of its own, so Root
// and the System Administrator raise a restock FOR a selling team: the *Tim penjual* picker (TeamSelect, the selling
// teams), a prompt and no form until a team is picked, then that team's own form — its warehouses, suppliers, products
// and accounts — with every team id it sends the picked one; the create is Root's override there, badged *by Root
// team*. The pick lives in the address (`?team=12`, #179's key — rootTeamReach), so a product page in the root team's
// *Produk* scope opens the form already on its team, the product on its first line. Inside any other team, and on
// the edit route, there is no picker: the form is the session team's, as it always was.
//
// ⚠ my build detail — WHY A `teamId` PROP AND NOT A SECOND TeamProvider (#179's way): every part of the form already
// takes its team as a prop (the product picker, the supplier boxes, the account box and its help, the receipt upload,
// the reference check, the line suppliers), so the pick is one variable; a nested provider would add two reads per
// open (the memberships and the team by id) and a guard of its own for a pick that is no selling team.
//
// BUAT BATCH IS THIS FORM, TRIMMED (the-selling-owner-creates-a-batch, point 5 part 2, A) — `createBatch` given, it is a
// created batch's form: the same supplier part, the same product lines (each typed as ONE unit's price — *Harga satuan*,
// never a total), the same warehouse, note and summary — the summary of goods only — and *Buat Batch*; NO *Pembayaran dan
// Paket*, since a created batch names no paying account and has no parcel (point 1). An open loss of a line's product in
// the picked warehouse is said under that line (point 7). One page module for both, so a created batch's edit (its lines
// stay editable until Terima, ⚠ the decision's reading) opens the same trimmed form.
//
//   ← Buat Batch
//     Stok yang sudah ada di gudang — tanpa pembayaran. Gudang menerimanya di Terima, lalu jadi batch.
//   ┌ Supplier ────────────────┐ ┌ Gudang ─────────────────────────┐   ┌ Produk · Total ┐
//   └──────────────────────────┘ └─────────────────────────────────┘   ├ Catatan        ┤
//   ┌ Produk — Jumlah · Harga satuan · Dibeli dari · ⚠ open loss ────┐   └ [+ Buat Batch] ┘
//   └────────────────────────────────────────────────────────────────┘
//
// LIVE (#561): *Buat Batch* sends RestockRequestCreate with `kind` CREATE_BATCH (no account, no parcel, each line's
// `price_unit`), and the open-loss notice reads CreatedBatchOpenLosses. The edit route needs no prop: a restock whose
// `kind` is CREATE_BATCH opens in the same trimmed form.
export function RestockFormPage({ createBatch = false }: { createBatch?: boolean } = {}) {
  const { t } = useTranslation();
  const { current } = useTeam();
  const navigate = useNavigate();
  const location = useLocation();
  const { requestId } = useParams<{ requestId: string }>();

  if (requestId !== undefined || !actsForEveryTeam(current?.teamType, current?.role)) {
    return <RestockForm teamId={current?.teamId} createBatch={createBatch} />;
  }

  const picked = teamPickIn(location.search);
  // ANOTHER TEAM IS ANOTHER FORM, started empty: the pick alone stays in the address — a product a page preset belongs
  // to the last team, and a restock carries only its own team's products (a-restock-carries-only-the-teams-own-products).
  // Where the form was opened from (the navigation's state) stays, so Back still returns there.
  const choose = (teamId: bigint) => {
    void navigate(withTeamPick(location.pathname, teamId), { replace: true, state: location.state });
  };

  // TeamSelect AS IS — the app's one team picker, narrowed to the selling teams (as the order form's).
  const picker = (
    <Field.Root required>
      <Field.Label>
        {t("restock.form.rootTeam.teamLabel")}
        <Field.RequiredIndicator />
      </Field.Label>
      <Box w="full" maxW={{ md: "md" }} data-testid="restock-form-team-picker">
        <TeamSelect
          teamType={TeamType.SELLING}
          value={picked}
          placeholder={t("restock.form.rootTeam.pickPlaceholder")}
          showType={false}
          onChange={choose}
          sheetTitle={t("restock.form.rootTeam.teamLabel")}
        />
      </Box>
      <Field.HelperText data-testid="restock-form-team-help">{t("restock.form.rootTeam.createHelp")}</Field.HelperText>
    </Field.Root>
  );

  // Nothing picked: the picker alone — the form is the picked team's, so there is no form yet. Back returns where the
  // form was opened, else to the root team's *Produk*, where its restocks start — *Buat Batch*'s to Produk ▸ Batch, where
  // it is opened.
  if (picked === 0n) {
    return (
      <Stack gap="section" animationStyle="enter" data-testid="restock-form-pick-team">
        <Flex align="center" gap="card">
          <IconButton
            size="xs"
            variant="ghost"
            aria-label={t("restock.form.back")}
            data-testid="restock-create-back"
            onClick={() => navigate(cameFrom(location) ?? (createBatch ? "/products/batches" : "/products"))}
          >
            <Icon as={ArrowLeft} boxSize="4" />
          </IconButton>
          <Heading size="md">{createBatch ? t("restock.createBatch.title") : t("restock.form.newTitle")}</Heading>
        </Flex>
        {picker}
      </Stack>
    );
  }

  // `key`: another team is another form — changing the team starts it again.
  return (
    <RestockForm
      key={picked.toString()}
      teamId={picked}
      rootTeamPick={picked}
      teamPicker={picker}
      createBatch={createBatch}
    />
  );
}

/**
 * The form itself, for ONE team: the session's own, or — from the root team — the picked selling team (`rootTeamPick`,
 * 0n elsewhere). Every team id it sends is `teamId`. `teamPicker` is drawn under the header, so the pick stays in reach.
 * `createBatch` makes it *Buat Batch* (RestockFormPage); an edit of a restock whose kind is CREATE_BATCH is one too.
 */
function RestockForm({
  teamId,
  rootTeamPick = 0n,
  teamPicker,
  createBatch = false,
}: {
  teamId: bigint | undefined;
  rootTeamPick?: bigint;
  teamPicker?: ReactNode;
  createBatch?: boolean;
}) {
  const { t } = useTranslation();
  const { current } = useTeam();
  const navigate = useNavigate();
  const saveMutation = useSaveRestockRequest();
  const { requestId } = useParams<{ requestId: string }>();

  const isEdit = requestId !== undefined;
  const id = parseRequestId(requestId);

  // OPENED FROM A PRODUCT'S PAGE (a-product-page-opens-the-order-and-restock-forms) — `?product=` starts a NEW restock
  // with that product as its first line, `&warehouse=` with that warehouse; Back and Save return to the page.
  const preset = usePresetProduct(isEdit ? undefined : teamId);
  // BACK AND SAVE RETURN WHERE THE FORM WAS OPENED (owner: *"untuk navigasi edit bukan ke detail, tapi sesuai halaman
  // sebelumnya, kalau detail ke detail, kalau list ke list"*, a-form-returns-where-it-was-opened) — the restock's page,
  // the list (with its filters), a product's page. Reached by a link, with nothing to return to: the list, as the
  // product form does.
  //
  // ⚠ my build detail — FROM THE ROOT TEAM, reached with nothing to return to, Back and Buat go to the picked team's
  // *Produk* (`/products?team=12`): the root team has no restock list (a-root-restock-picks-the-selling-team, *not
  // changed*), and the restock just raised is the picked team's — its products show it as ongoing, with no switch.
  const openedFrom = cameFrom(useLocation());
  const backTo =
    openedFrom ??
    // *Buat Batch* is opened from Produk ▸ Batch (point 5 part 1): with nothing to return to, it goes back there — from
    // the root team's pick too (the-create-batch-prototype-is-accepted: *then back to Produk ▸ Batch*).
    (createBatch
      ? "/products/batches"
      : rootTeamPick > 0n
        ? withTeamPick("/products", rootTeamPick)
        : "/inventories/restock");

  // ── The draft ────────────────────────────────────────────────────────────────────────────────
  const [warehouseId, setWarehouseId] = useState<bigint>(() => (isEdit ? 0n : preset.warehouseId));
  const [lines, setLines] = useState<LineDraft[]>([]);
  // REQUIRED (a-restock-names-its-paying-account) — the account that paid, any active one (any-active-account-pays).
  const [financeAccountId, setFinanceAccountId] = useState<bigint>(0n);
  // The store's invoice or order number, one per restock (a-restock-has-one-invoice).
  const [invoiceRef, setInvoiceRef] = useState("");
  // The parcel (the-receipt-is-the-tracking-number): the courier, the resi, a photo of the label.
  const [shipmentId, setShipmentId] = useState<bigint>(0n);
  const [receipt, setReceipt] = useState("");
  const [receiptFile, setReceiptFile] = useState<ReceiptValue>(emptyReceipt);
  const [shippingCost, setShippingCost] = useState("");
  // The selling team's note at the raise — the restock's first note (a-restocks-notes-are-a-timeline-added-to-never-edited:
  // *the raise*). Typed on Buat Restok only: an edit adds no note here — a note is added to the timeline, never rewritten.
  const [note, setNote] = useState("");
  // THE SUPPLIER FOR ALL PRODUCTS (one-supplier-for-all-in-two-steps, the-supplier-leads-the-produk-card) — Pilih
  // Supplier, then a pick. Every open line follows it unless it picks its own. Never sent: each line saves its own.
  const [allSupplier, setAllSupplier] = useState<SupplierChannelPick | null>(null);

  const [error, setError] = useState("");
  // The references the SERVER refused on the last save, and who holds each (a-reference-in-use-stops-the-restock-form)
  // — shown as the field's own danger while the field still holds that value.
  const [refused, setRefused] = useState<RefRefusals>({});

  // ── Create from a product's page: that product as the first line, once ───────────────────────
  const seededPreset = useRef("");
  useEffect(() => {
    if (isEdit || !preset.product || seededPreset.current === preset.productId.toString()) return;
    seededPreset.current = preset.productId.toString();
    setLines([{ ...lineFromPicked(preset.product), count: preset.quantity }]);
  }, [isEdit, preset.product, preset.productId, preset.quantity]);

  // ── Edit: the stored restock, read once into the draft ──────────────────────────────────────
  const detail = useRestockRequest({ teamId: isEdit ? teamId : undefined, requestId: id });
  const [loaded, setLoaded] = useState<RestockRequest | null>(null);
  // Which restock the draft was seeded from. The query refetches (always fresh, HARD RULE 10) — a refetch must never
  // overwrite what somebody is halfway through typing, so the draft is seeded ONCE per restock and team.
  const seededFor = useRef("");

  useEffect(() => {
    const request = detail.data;
    if (!isEdit || !request || teamId === undefined) return;

    const key = `${teamId}:${request.id}`;
    if (seededFor.current === key) return;
    seededFor.current = key;

    setLoaded(request);
    setWarehouseId(request.warehouseId);

    // Open lines that already share one supplier open WITH it as the supplier for all products, following it; lines
    // that differ keep their own, and the form opens without one. A created batch's lines open at their stored UNIT price.
    const seeded = request.items.map((item) => lineFromItem(item, isCreatedBatch(request) ? "unit" : "total"));
    const seededMode = modeFor(request, teamId);
    const shared = sharedSupplier(seededMode, seeded);
    setAllSupplier(shared);
    setLines(shared ? seeded.map((l) => (supplierOpen(seededMode, l) ? { ...l, followsAll: true } : l)) : seeded);
    setFinanceAccountId(request.financeAccountId);
    setInvoiceRef(request.invoiceRefId);
    setShipmentId(request.shipmentId);
    setReceipt(request.receipt);
    setReceiptFile(receiptFrom(request.receiptFile));
    setShippingCost(String(request.shipmentCost));
  }, [isEdit, teamId, detail.data]);

  // The covers, in ONE read for every stored line (useProductsByIds, #122) — decoration, so best-effort and patched in
  // by product id, never over anything typed: only a line's picture moves, and a failed read leaves the placeholder, a
  // correct rendering of "no picture".
  const storedProductIds = useMemo(
    () => (loaded ? [...new Set(loaded.items.map((i) => i.productId).filter((pid) => pid > 0n))] : []),
    [loaded],
  );
  const covers = useProductsByIds({ teamId: isEdit ? teamId : undefined, productIds: storedProductIds });

  useEffect(() => {
    const found = covers.data;
    if (!found) return;

    setLines((prev) =>
      prev.map((l) => {
        const p = found.get(l.productId.toString());

        return p ? { ...l, imageUrl: p.defaultImageUrl, thumbnailUrl: p.defaultImageThumbnailUrl } : l;
      }),
    );
  }, [covers.data]);

  const mode: FormMode | null = !isEdit ? "create" : loaded && teamId !== undefined ? modeFor(loaded, teamId) : null;
  const headerLocked = mode === "arrived";
  // A CREATED BATCH'S FORM (the-selling-owner-creates-a-batch) — opened as *Buat Batch*, or an edit of a restock whose
  // kind is CREATE_BATCH (its lines stay editable until Terima, ⚠ the decision's reading). Its lines are typed as one
  // unit's price; a restock's as their total.
  const createdBatch = createBatch || isCreatedBatch(loaded);
  const priced: Priced = createdBatch ? "unit" : "total";

  // THE TAB NAMES THE RESTOCK BEING EDITED (the-browser-tab-names-the-page-and-its-record) — the page's own heading, then
  // the restock as the team's detail page names it (restockLabel: the order id; a warehouse's, the tracking number), once
  // the form holds it; the heading alone while it loads, fails or is not found. A new restock is no record yet: /new
  // claims nothing, and the tab keeps the section alone.
  usePageTitle(
    isEdit
      ? {
          heading: createdBatch ? t("restock.createBatch.editTitle") : t("restock.form.editTitle"),
          record:
            loaded && mode !== null ? restockLabel(loaded, current?.teamType !== TeamType.WAREHOUSE) : undefined,
        }
      : {},
  );

  // IS THE RESI, OR THE ORDER ID, ON ANOTHER RESTOCK? (a-reference-in-use-stops-the-restock-form) — asked while the
  // parcel is open; an arrived restock's are closed and were checked when they were typed.
  const checksOpen = mode === "create" || mode === "ongoing";
  const invoiceRefAsked = useRestockRefInUse({ teamId, ref: "invoiceRef", value: invoiceRef, exceptId: id, enabled: checksOpen });
  const receiptAsked = useRestockRefInUse({ teamId, ref: "receipt", value: receipt, exceptId: id, enabled: checksOpen });
  // …and what the server answered a save: a restock saved with the same value after the list was asked is refused there,
  // and that refusal is the field's danger like any other holder.
  const invoiceRefCheck = withRefusal(invoiceRefAsked, refused.invoiceRef, invoiceRef);
  const receiptCheck = withRefusal(receiptAsked, refused.receipt, receipt);
  // …and the resi on ANOTHER team's restock — a warning only: it never reaches missingParts below, so it holds nothing.
  const receiptOtherTeam = useRestockReceiptHeldByOtherTeam({ teamId, value: receipt, enabled: checksOpen });

  // How many columns the width holds — read on the first render (`ssr: false`), so a wide screen never paints one
  // column first and then jumps.
  const columns = useBreakpointValue({ base: "one", lg: "two", "2xl": "three" }, { ssr: false }) ?? "one";
  // A PHONE (owner, 2026-12-22): the supplier its own card, every picker a drawer, Buat Restok at the screen's foot.
  const phone = useIsMobile();

  // Every line's supplier and store, in two by-id reads — the supplier for all products among them, which no line may
  // be following.
  const lineSuppliers = useLineSuppliers(teamId, allSupplier ? [...lines, allSupplier] : lines);

  // ── Lines ────────────────────────────────────────────────────────────────────────────────────
  function patchLine(productId: bigint, patch: Partial<LineDraft>) {
    setLines((prev) => prev.map((l) => (l.productId === productId ? { ...l, ...patch } : l)));
  }

  // ── The supplier for all products (one-supplier-for-all-in-two-steps) ────────────────────────────
  // Set the FIRST time, it is the same supplier on every open line — that is what it is for. Changed later, it
  // moves only the lines that follow it: a line that picked its own picked it on purpose.
  function setAll(pick: SupplierChannelPick) {
    const first = allSupplier === null;

    setAllSupplier(pick);
    setLines((prev) =>
      prev.map((l) =>
        supplierOpen(mode ?? "create", l) && (first || l.followsAll) ? { ...l, ...pick, followsAll: true } : l,
      ),
    );
  }

  // Cleared, the lines that followed it are connected to nothing again; a line with its own keeps it.
  function clearAll() {
    setAllSupplier(null);
    setLines((prev) =>
      prev.map((l) => (l.followsAll ? { ...l, supplierId: 0n, supplierChannelId: 0n, followsAll: false } : l)),
    );
  }

  function followAll(productId: bigint) {
    if (allSupplier) patchLine(productId, { ...allSupplier, followsAll: true });
  }

  // The picker hands back the WHOLE ticked set, so this RECONCILES: a still-ticked product keeps its line and what was
  // typed into it, a new one is appended — and a product can never be on two lines (a-product-appears-once-per-restock),
  // because a tick is per product.
  //
  // While ARRIVED a stored line is never dropped, even when unticked (lines-can-be-added-not-removed-while-arrived): what
  // was ordered and is not in the box is written as missing at accept, and removing it would erase the shortfall.
  function pickProducts(products: PickedProduct[]) {
    const ticked = new Set(products.map((p) => p.id.toString()));
    let blocked = false;

    const kept = lines.filter((l) => {
      if (ticked.has(l.productId.toString())) return true;
      if (mode === "arrived" && l.stored) {
        blocked = true;
        return true;
      }
      return false;
    });
    const known = new Set(kept.map((l) => l.productId.toString()));
    // A product added under a supplier for all products follows it.
    const added = products
      .filter((p) => !known.has(p.id.toString()))
      .map(lineFromPicked)
      .map((l) => (allSupplier ? { ...l, ...allSupplier, followsAll: true } : l));

    setLines([...kept, ...added]);

    if (blocked) {
      toaster.create({ type: "info", title: t("restock.form.cannotRemoveArrived") });
    }
  }

  function removeLine(productId: bigint) {
    setLines((prev) => prev.filter((l) => !(l.productId === productId && !(mode === "arrived" && l.stored))));
  }

  const pickedIds = useMemo(() => lines.map((l) => l.productId), [lines]);

  // AN OPEN LOSS UNDER ITS LINE (point 7) — a created batch's form asks the server for the team's open losses of the lines'
  // products in the picked warehouse (CreatedBatchOpenLosses, one read per warehouse and product set), and names the
  // warehouse as its field shows it: the same warehouse list the field's picker reads (a cache hit, no read of its own).
  const openLosses = useCreatedBatchOpenLosses({
    teamId,
    warehouseId,
    productIds: pickedIds,
    enabled: createdBatch && mode !== null && mode !== "closed",
  });
  const warehouses = useTeams({
    teamType: TeamType.WAREHOUSE,
    page: 1,
    pageSize: 200,
    reference: true,
    enabled: createdBatch && warehouseId > 0n,
  });
  const warehouseName =
    warehouses.data?.teams.find((w) => w.id === warehouseId)?.name || t("restock.teamRef", { id: warehouseId.toString() });

  // ── Save ─────────────────────────────────────────────────────────────────────────────────────
  const missing = mode
    ? missingParts({
        mode,
        warehouseId,
        financeAccountId,
        shipmentId,
        receipt,
        invoiceRefCheck: invoiceRefCheck.state,
        receiptCheck: receiptCheck.state,
        lines,
        priced,
      })
    : [];
  const canSave = mode !== null && mode !== "closed" && missing.length === 0;

  async function save(event: FormEvent) {
    event.preventDefault();

    if (teamId === undefined || !canSave) return;

    setError("");

    // While ARRIVED the payment and parcel are closed, so they are sent back EXACTLY as stored — a re-parsed cost would
    // read to the server as a change, and it refuses any. A NEW CREATED BATCH names no paying account and has no parcel
    // (point 1): every one of those at its zero value — the server refuses any sent non-empty.
    const header =
      headerLocked && loaded
        ? {
            warehouseId: loaded.warehouseId,
            receipt: loaded.receipt,
            receiptFile: loaded.receiptFile,
            shipmentId: loaded.shipmentId,
            invoiceRefId: loaded.invoiceRefId,
            financeAccountId: loaded.financeAccountId,
            shipmentCost: loaded.shipmentCost,
          }
        : createdBatch
          ? { warehouseId, receipt: "", receiptFile: "", shipmentId: 0n, invoiceRefId: "", financeAccountId: 0n, shipmentCost: 0 }
          : {
              warehouseId,
              receipt: receipt.trim(),
              receiptFile: receiptFile.documentId,
              shipmentId,
              invoiceRefId: invoiceRef.trim(),
              financeAccountId,
              shipmentCost: toRupiah(shippingCost),
            };

    const fields = {
      teamId,
      ...header,
      // WHAT IS RAISED — *Buat Batch* raises a created batch (the-selling-owner-creates-a-batch); an edit never changes it.
      ...(createBatch && !isEdit ? { kind: RestockKind.CREATE_BATCH } : {}),
      // THE RAISE'S NOTE — the timeline's first (a-restocks-notes-are-a-timeline-added-to-never-edited: *the raise*). Only
      // Buat Restok sends one; an edit carries no note at all (backlog #218) — a note is added to the timeline, never
      // rewritten by an edit.
      ...(isEdit ? {} : { note: note.trim() }),
      items: lines.map((l) => {
        const count = toQty(l.count);
        // A CREATED BATCH'S LINE IS ITS TYPED UNIT PRICE (`price_unit`, stored as typed); the server works its total out
        // as price × count and ignores the one sent — sent the same, so the request reads as one thing.
        const priceUnit = createdBatch ? toRupiah(l.unitPrice) : undefined;

        return {
          id: l.itemId,
          productId: l.productId,
          productCode: l.productCode,
          name: l.name,
          count: BigInt(count),
          ...(priceUnit === undefined ? { total: toRupiah(l.total) } : { priceUnit, total: priceUnit * count }),
          supplierId: l.supplierId,
          supplierChannelId: l.supplierChannelId,
          note: l.note.trim(),
        };
      }),
    };

    try {
      await saveMutation.mutateAsync(isEdit ? { requestId: id, fields } : { fields });

      toaster.create({
        type: "success",
        title: isEdit
          ? t("restock.form.toastUpdated")
          : createdBatch
            ? t("restock.createBatch.toastCreated")
            : t("restock.form.toastCreated"),
      });

      void navigate(backTo);
    } catch (err) {
      // A resi or an Order ID another restock took first: the server names it, and it goes under its field in danger —
      // the line by Buat names it too, so no second message is needed (a-reference-in-use-stops-the-restock-form).
      const held = refusalsOf(err, { receipt: header.receipt, invoiceRef: header.invoiceRefId });
      if (held.receipt || held.invoiceRef) {
        setRefused(held);
        return;
      }

      setError(rpcError(err));
    }
  }

  // ── Render ───────────────────────────────────────────────────────────────────────────────────
  const title = isEdit
    ? createdBatch
      ? t("restock.createBatch.editTitle")
      : t("restock.form.editTitle")
    : createdBatch
      ? t("restock.createBatch.title")
      : t("restock.form.newTitle");

  const header = (
    <Flex align={createdBatch ? "flex-start" : "center"} gap="card">
      <IconButton
        size="xs"
        variant="ghost"
        mt={createdBatch ? "1" : undefined}
        aria-label={t("restock.form.back")}
        data-testid={isEdit ? "restock-edit-back" : "restock-create-back"}
        onClick={() => navigate(backTo)}
      >
        <Icon as={ArrowLeft} boxSize="4" />
      </IconButton>
      {createdBatch ? (
        // WHAT IT IS, UNDER ITS TITLE — stock already in the warehouse, no payment, received at Terima. On a phone one short
        // line (a-phone-subtitle-is-one-short-line).
        <Stack gap="0" minW="0">
          <Heading size="md">{title}</Heading>
          <Text fontSize="sm" color="fg.muted" truncate={phone} data-testid="create-batch-subtitle">
            {t(phone ? "restock.createBatch.subtitleShort" : "restock.createBatch.subtitle")}
          </Text>
        </Stack>
      ) : (
        <Heading size="md">{title}</Heading>
      )}
      {loaded && <RestockStatusBadge status={loaded.status} />}
    </Flex>
  );

  if (!current || teamId === undefined) {
    return (
      <Stack gap="section">
        <Heading size="md">{title}</Heading>
        <Text color="fg.muted" data-testid="restock-create-no-team">
          {isEdit ? t("restock.form.selectTeamEdit") : t("restock.form.selectTeamCreate")}
        </Text>
      </Stack>
    );
  }

  if (isEdit && mode === null) {
    // Nothing to edit until the restock is in hand; and if it cannot be read, there is no form — an empty one would
    // offer to REPLACE the restock with blanks.
    const loadError =
      id === 0n
        ? t("restock.form.invalidId")
        : detail.isError
          ? rpcError(detail.error)
          : detail.isSuccess && detail.data === null
            ? t("restock.form.notFound")
            : "";

    if (!loadError) {
      // The first load shows the page's shape (motion-is-small-quick-and-shared).
      return <ListSkeleton heading rows={3} testId="restock-edit-loading" />;
    }

    return (
      <Stack gap="section">
        <Button
          size="xs"
          variant="ghost"
          alignSelf="flex-start"
          data-testid="restock-edit-back"
          onClick={() => navigate("/inventories/restock")}
        >
          <Icon as={ArrowLeft} boxSize="4" />
          {t("restock.form.backToList")}
        </Button>
        <Text color="error.fg" data-testid="restock-edit-load-error">
          {loadError}
        </Text>
      </Stack>
    );
  }

  if (mode === "closed" && loaded) {
    // Accepted, lost or cancelled — or another team's restock. The status says which, and the way back is the detail.
    const ours = loaded.requestingTeamId === teamId;

    return (
      <Stack gap="section" maxW="3xl" data-testid="restock-not-editable">
        {header}
        <Card.Root>
          <Card.Body>
            <Stack gap="card" align="start">
              <HStack gap="2" color="fg.muted">
                <Icon as={Lock} boxSize="4" />
                <Text data-testid="restock-not-editable-reason">
                  {ours ? t("restock.form.notEditable") : t("restock.form.notEditableOwner")}
                </Text>
              </HStack>
              <Button variant="outline" data-testid="restock-not-editable-back" onClick={() => navigate(backTo)}>
                <Icon as={ArrowLeft} boxSize="4" />
                {t("restock.form.backToRestock")}
              </Button>
            </Stack>
          </Card.Body>
        </Card.Root>
      </Stack>
    );
  }

  const formMode = mode ?? "create";

  // The picker, with its trigger — the Produk card's action, and the empty hint's.
  const picker = (testId: string) => (
    <OwnProductPicker
      teamId={teamId}
      // No warehouse yet: Siap is what the team owns at every warehouse together (acceptance restock.md given 85).
      stockWarehouseId={warehouseId > 0n ? warehouseId : undefined}
      value={pickedIds}
      onChange={pickProducts}
      trigger={
        // The theme's size, as every page button (a-page-button-is-the-default-size).
        <Button type="button" variant="outline" data-testid={testId}>
          <Icon as={PackagePlus} boxSize="4" />
          {t("restock.form.addProduct")}
        </Button>
      }
    />
  );

  // THE SUPPLIER LEADS THE CARD (owner: *"supplier jadikan semacam div sendiri, 1 section pilih produk dan supplier,
  // supplier di atas dan muncul dari awal"*, the-supplier-leads-the-produk-card) — on screen from the start, so an empty
  // card is the two things to choose rather than a hint in a lot of space. Two steps (one-supplier-for-all-in-two-steps):
  // Pilih Supplier opens the supplier popup, and every product follows the pick.
  //
  // ITS OWN TITLE AND A LINE THAT STAYS (owner: *"kasih judul sub judul tidak hilang keterangan pilih untuk semua atau
  // kustomisasi diproduk sendiri, opsional"*, the-card-is-supplier-then-produk) — the line says what the choice does
  // whether or not one is made; the choice itself sits in a field-like box, and a rule parts it from the products.
  //
  // Not while the box is at the door: the stored lines' suppliers are closed then, and an added line names its own.
  const supplierSection = formMode !== "arrived" && (
    <Stack gap="card" data-testid="restock-all-supplier">
      <Stack gap="0.5">
        <CardTitle>{t("restock.form.supplierTitle")}</CardTitle>
        <Text fontSize="xs" color="fg.muted" data-testid="restock-all-supplier-help">
          {t("restock.form.supplierHelp")}
        </Text>
      </Stack>

      {/* ONE HEIGHT, PICKED OR NOT (owner: *"buat tingginya sama ketika select dan tidak suppliernya"*,
          the-note-sits-over-buat-restok) — and the same box every product's *Dibeli dari* draws
          (a-product-picks-its-supplier-from-the-same-box). */}
      <SupplierBox
        teamId={teamId}
        value={allSupplier ?? { supplierId: 0n, supplierChannelId: 0n }}
        suppliers={lineSuppliers.suppliers}
        channels={lineSuppliers.channels}
        onPick={setAll}
        noneText={t("restock.form.allSupplierNone")}
        // Its popup is named for what it picks (owner, 2026-12-22).
        pickerTitle={t("restock.form.defaultSupplierTitle")}
        // THE DEFAULT FOR EVERY PRODUCT, said on it — *Default*, as each line following it is marked (owner, 2026-12-22).
        after={
          allSupplier && (
            <Badge size="sm" variant="subtle" colorPalette="info" flexShrink={0} data-testid="restock-all-supplier-default">
              {t("restock.form.followsAll")}
            </Badge>
          )
        }
        testId="restock-all-supplier"
        shownTestId={allSupplier ? "restock-all-supplier-shown" : "restock-all-supplier-none"}
        pickerTestId="restock-all-supplier-picker"
        changeTestId="restock-all-supplier-change"
        actions={
          allSupplier && (
            <IconButton
              type="button"
              size="xs"
              variant="ghost"
              aria-label={t("restock.form.clearAllSupplier")}
              data-testid="restock-all-supplier-clear"
              onClick={clearAll}
            >
              <Icon as={X} boxSize="4" />
            </IconButton>
          )
        }
      />
    </Stack>
  );

  const warehousePick = (
    <Box w="full" data-testid="restock-warehouse">
      {/* Warehouses only, so the pick is the name alone (a-one-type-picker-shows-the-name-alone). */}
      <TeamSelect
        teamType={TeamType.WAREHOUSE}
        showType={false}
        value={warehouseId}
        onChange={setWarehouseId}
        disabled={headerLocked}
        placeholder={t("restock.form.warehousePlaceholder")}
        sheetTitle={t("restock.form.warehouse")}
      />
    </Box>
  );

  // ON A CREATED BATCH THE WAREHOUSE STANDS BESIDE THE SUPPLIER, over the products and in its look — the form has no
  // *Pembayaran dan Paket* for it to stand over, so under the products it was one field alone; and it is picked before the
  // lines, since an open loss under a line (point 7) is read for the picked warehouse.
  const warehouseSection = createdBatch && (
    <Field.Root required disabled={headerLocked} gap="card" data-testid="create-batch-warehouse">
      <Stack gap="0.5" w="full">
        <Flex align="center" gap="card" justify="space-between" wrap="wrap">
          {/* The label is the section's title, in Supplier's and Produk's size. */}
          <Field.Label fontSize="0.9375rem" lineHeight="1.35" color="fg">
            {t("restock.form.warehouse")}
            <Field.RequiredIndicator />
          </Field.Label>
          {headerLocked && <LockedNote testId="restock-warehouse-locked" label={t("restock.createBatch.lockedWarehouse")} />}
        </Flex>
        {/* The supplier help line's height, so the two boxes start on one line. */}
        <Field.HelperText lineHeight="1.5">{t("restock.form.warehouseHelp")}</Field.HelperText>
      </Stack>
      {warehousePick}
    </Field.Root>
  );

  // ── THE CARDS, built once and laid out by the width below ───────────────────────────────────────
  // ONE CARD, SUPPLIER THEN PRODUK (the-card-is-supplier-then-produk): the supplier's part, a rule, then the products'
  // part with Pilih Produk in its own title — under the supplier, not in the card's corner.
  // THE PRODUCTS ON GREY, EDGE TO EDGE (owner, 2026-12-22) — every rule runs the card's full width, the lines sit on a
  // grey ground down to the card's foot, and the line under the pointer is a shade darker.
  const bleed = "calc(var(--card-padding) * -1)";
  // In a card of its own on a phone, and beside the warehouse on a created batch.
  const supplierApart = phone || createdBatch;
  const productsCard = (
    <Card.Root>
      <Card.Body>
        <Stack gap="card">
          {!supplierApart && supplierSection}
          {!supplierApart && supplierSection && <Separator mx={bleed} data-testid="restock-supplier-products-rule" />}

          <CardTitle aside={lines.length > 0 && picker("restock-pick-products")}>{t("restock.form.products")}</CardTitle>

          {headerLocked && (
            <Text fontSize="xs" color="fg.muted" data-testid="restock-lines-locked-hint">
              {createdBatch ? t("restock.createBatch.linesHint") : t("restock.form.linesLockedHint")}
            </Text>
          )}

          {/* No lines yet: the hint, and the picker as its action (an-empty-list-shows-a-hint) — one way to add,
              where the eye already is, rather than a grey line under a button in the corner. */}
          {lines.length === 0 && (
            <EmptyHint
              icon={Package}
              title={t("restock.form.noProducts")}
              description={t("restock.form.noProductsHint")}
              action={picker("restock-pick-products")}
              testId="restock-no-products"
            />
          )}

          {/* THE LINES ARE ROWS OF THIS CARD, a rule between them — never a card inside a card (CLAUDE.md). Their
              fields keep a white ground on the grey. */}
          {lines.length > 0 && (
            <Stack
              gap="0"
              mx={bleed}
              mb={bleed}
              bg="bg.subtle"
              borderTopWidth="1px"
              borderBottomRadius="l3"
              separator={<Separator />}
              css={{ "& :is(input, textarea)": { bg: "bg" } }}
              data-testid="restock-lines"
            >
              {lines.map((line, i) => {
                // AN OPEN LOSS OF THIS PRODUCT IN THE PICKED WAREHOUSE, said under its line (point 7) — a created batch only.
                const lost = createdBatch && warehouseId > 0n ? (openLosses.get(line.productId.toString()) ?? 0) : 0;

                return (
                  <Box
                    key={line.productId.toString()}
                    px="var(--card-padding)"
                    py="card"
                    transitionProperty="background-color"
                    transitionDuration="hover"
                    _hover={{ bg: "bg.muted" }}
                    _last={{ borderBottomRadius: "l3" }}
                  >
                    <LineCard
                      line={line}
                      index={i}
                      mode={formMode}
                      teamId={teamId}
                      suppliers={lineSuppliers.suppliers}
                      channels={lineSuppliers.channels}
                      hasAllSupplier={allSupplier !== null}
                      priced={priced}
                      notice={
                        lost > 0 ? (
                          <OpenLossNotice
                            loss={{ units: lost, warehouseName }}
                            count={toQty(line.count)}
                            testId={`restock-line-${i}-open-loss`}
                          />
                        ) : undefined
                      }
                      onPatch={(patch) => patchLine(line.productId, patch)}
                      onFollowAll={() => followAll(line.productId)}
                      onRemove={() => removeLine(line.productId)}
                    />
                  </Box>
                );
              })}
            </Stack>
          )}
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  // ON A PHONE THE SUPPLIER IS ITS OWN CARD (owner, 2026-12-22) — over the products, which keep theirs.
  const supplierCard = supplierApart && supplierSection && (
    <Card.Root data-testid="restock-supplier-card">
      <Card.Body>{supplierSection}</Card.Body>
    </Card.Root>
  );

  // SUPPLIER | GUDANG, SIDE BY SIDE over the products of a created batch — one over the other on a phone. Its edit has no
  // supplier part, so the warehouse takes the width.
  const leadCards = createdBatch ? (
    <Grid
      templateColumns={!phone && supplierCard ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)"}
      gap="section"
      data-testid="create-batch-leads"
    >
      {supplierCard}
      <Card.Root>
        <Card.Body>{warehouseSection}</Card.Body>
      </Card.Root>
    </Grid>
  ) : (
    supplierCard
  );

  // NONE ON A CREATED BATCH (point 5 part 2): no paying account, no Order ID, no courier, resi, its photo or shipping.
  const paymentCard = !createdBatch && (
    <Card.Root>
      <Card.Body>
        <Stack gap="card">
          <CardTitle aside={headerLocked && <LockedNote testId="restock-header-locked" />}>
            {t("restock.form.paymentAndParcel")}
          </CardTitle>

          <Field.Root required disabled={headerLocked}>
            <Field.Label>
              <HStack gap="1">
                {t("restock.form.financeAccount")}
                <Field.RequiredIndicator />
              </HStack>
            </Field.Label>
            <Box w="full">
              <FinancialAccountSelect
                teamId={teamId}
                // One account is the answer; asking would be ceremony. Only on create — an edit shows what the
                // restock was raised with.
                autoPickSingle={!isEdit}
                value={financeAccountId}
                onChange={setFinanceAccountId}
                disabled={headerLocked}
                // NOTHING TO PICK is said short in the box, and under it who can fix that — the owner and admin a link
                // to Financial Accounts in a new tab, CS whom to ask (the-account-box-points-to-the-accounts-page); back
                // on this tab, the accounts are read again (a-helper-link-opens-a-new-tab).
                emptyText={t("restock.form.noAccount")}
                rereadOnReturn
                sheetTitle={t("restock.form.financeAccount")}
                testId="restock-finance-account"
              />
            </Box>
            {!headerLocked && <AccountHelp teamId={teamId} linkTeam={rootTeamPick} />}
            <Field.HelperText>{t("restock.form.financeAccountHelp")}</Field.HelperText>
          </Field.Root>

          {/* THE ORDER ID (the-store-reference-is-the-order-id) — what the store calls it, as the list and the
              restock page do; "invoice" is not the word here. */}
          {/* Optional — but never one another restock holds: that is in DANGER under the field and holds Buat back
              (a-reference-in-use-stops-the-restock-form). */}
          <Field.Root disabled={headerLocked} invalid={invoiceRefCheck.state === "taken"}>
            <Field.Label>
              <HStack gap="1">
                {t("restock.form.invoiceRef")}
              </HStack>
            </Field.Label>
            <Input
              value={invoiceRef}
              maxLength={MAX_ORDER_ID}
              placeholder={t("restock.form.invoiceRefPlaceholder")}
              data-testid="restock-invoice-ref"
              onChange={(e) => setInvoiceRef(e.target.value)}
            />
            <RefCheckLine check={invoiceRefCheck} refName="invoiceRef" testId="restock-invoice-ref-check" />
            <Flex w="full" gap="card" justify="space-between" align="start">
              <Field.HelperText>{t("restock.form.invoiceRefHelp")}</Field.HelperText>
              <Count value={invoiceRef} max={MAX_ORDER_ID} testId="restock-invoice-ref-count" />
            </Flex>
          </Field.Root>

          {/* REQUIRED on this form (the-courier-is-required-on-the-form) — the resi under it means nothing without it. */}
          <Field.Root required disabled={headerLocked}>
            <Field.Label>
              <HStack gap="1">
                {t("restock.form.courier")}
                <Field.RequiredIndicator />
              </HStack>
            </Field.Label>
            <Box w="full" data-testid="restock-courier">
              <ShipmentChannelSelect
                value={shipmentId}
                onChange={setShipmentId}
                disabled={headerLocked}
                sheetTitle={t("restock.form.courier")}
              />
            </Box>
            <Field.HelperText>{t("restock.form.courierHelp")}</Field.HelperText>
          </Field.Root>

          {/* REQUIRED on this form (the-checks-run-products-warehouse-account-resi) — the last thing it checks, and never
              one another restock of this team holds (a-reference-in-use-stops-the-restock-form). One ANOTHER team's
              restock holds is a warning under it, and saving still works (that decision's 🔄 2026-12-09). */}
          <Field.Root required disabled={headerLocked} invalid={receiptCheck.state === "taken"}>
            <Field.Label>
              <HStack gap="1">
                {t("restock.form.trackingNumber")}
                <Field.RequiredIndicator />
              </HStack>
            </Field.Label>
            <Input
              value={receipt}
              maxLength={MAX_RECEIPT}
              placeholder={t("restock.form.trackingNumberPlaceholder")}
              data-testid="restock-receipt"
              onChange={(e) => setReceipt(e.target.value)}
            />
            <RefCheckLine check={receiptCheck} refName="receipt" testId="restock-receipt-check" />
            <OtherTeamLine check={receiptOtherTeam} testId="restock-receipt-other-team" />
            <Flex w="full" gap="card" justify="space-between" align="start">
              <Field.HelperText>{t("restock.form.trackingNumberHelp")}</Field.HelperText>
              <Count value={receipt} max={MAX_RECEIPT} testId="restock-receipt-count" />
            </Flex>
          </Field.Root>

          <Field.Root disabled={headerLocked}>
            <Field.Label>
              <HStack gap="1">
                {t("restock.form.labelPhoto")}
              </HStack>
            </Field.Label>
            {/* THE RESI AS A FIELD (owner, 2026-12-22) — dropped on or picked into a box across the form; attached, the
                box shows its preview and name, opening it in a new tab, and an ×. */}
            <Box w="full" data-testid="restock-receipt-file">
              <ReceiptDropField
                teamId={teamId}
                value={receiptFile}
                onChange={setReceiptFile}
                disabled={headerLocked}
                testId="restock-receipt-drop"
              />
            </Box>
            <Field.HelperText>{t("orders.receiptHelp")}</Field.HelperText>
          </Field.Root>

          <Field.Root disabled={headerLocked}>
            <Field.Label>{t("restock.form.shippingCost")}</Field.Label>
            <CurrencyInput
              value={shippingCost}
              disabled={headerLocked}
              data-testid="restock-shipping-cost"
              onChange={setShippingCost}
            />
            <Field.HelperText>{t("restock.form.shippingCostHelp")}</Field.HelperText>
          </Field.Root>
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  // THE WAREHOUSE OVER THE PAYMENT (owner: *"gudang taruh di atas pembayaran dan paket"*,
  // the-note-sits-over-buat-restok) — where the goods go, then how they were paid and sent.
  const warehouseCard = !createdBatch && (
    <Card.Root>
      <Card.Body>
        <Stack gap="card">
          {headerLocked && <LockedNote testId="restock-warehouse-locked" />}
          <Field.Root required disabled={headerLocked}>
            <Field.Label>
              {t("restock.form.warehouse")}
              <Field.RequiredIndicator />
            </Field.Label>
            {warehousePick}
            <Field.HelperText>{t("restock.form.warehouseHelp")}</Field.HelperText>
          </Field.Root>
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  // THE NOTE OVER BUAT RESTOK (owner: *"catatan taruh di atas buat restok"*, the-note-sits-over-buat-restok) — the last
  // thing written before the restock is raised, so it sits in the money column between the total and the button. Four
  // rows, not eight: the column is sticky and must still fit a laptop's window.
  const noteCard = (
    <Card.Root>
      <Card.Body>
        <Stack gap="card">
          <CardTitle>{createBatch ? t("restock.createBatch.noteTitle") : t("restock.form.restockNote")}</CardTitle>

          <Field.Root>
            {/* ROOM TO WRITE (owner, 2026-12-22: too small) — six rows to start, and it GROWS with what is written, to a
                cap after which it scrolls; in the sticky column the summary's lines give way, never Buat Restok. */}
            <Textarea
              rows={6}
              autoresize
              maxH="24rem"
              maxLength={MAX_NOTE}
              value={note}
              placeholder={createBatch ? t("restock.createBatch.notePlaceholder") : t("restock.form.notePlaceholder")}
              aria-label={createBatch ? t("restock.createBatch.noteTitle") : t("restock.form.restockNote")}
              data-testid="restock-note"
              onChange={(e) => setNote(e.target.value)}
            />
            <Flex w="full" gap="card" justify="space-between" align="start">
              <Field.HelperText>{createBatch ? t("restock.createBatch.noteHelp") : t("restock.form.noteHelp")}</Field.HelperText>
              <Count value={note} max={MAX_NOTE} testId="restock-note-count" />
            </Flex>
          </Field.Root>
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  // READY, OR THE ONE THING IT WAITS FOR, over Buat Restok — in the money column, or at a phone's foot.
  const saveBlock = (
    <Stack gap="2">
      {/* READY, OR THE ONE THING IT WAITS FOR — one line over the button (owner: *"catatan di bawah buat tidak butuh,
          atau buat lebih bagus sebelum buat restok, tapi jangan makan tempat"*, then *"aku ingin info 1 aja ditampilkan
          yang belum saja, kalau sudah semua berarti ada tanda siap, masih bisa didetailkan"*,
          a-save-button-says-what-it-waits-for). */}
      <ReadyLine
        missing={missing.map((m) => ({ id: m, label: t(`restock.form.missing.${m}`) }))}
        readyLabel={isEdit ? t("readyLine.readySave") : t("readyLine.readyCreate")}
        testId="restock-form"
      />

      <Button
        type="submit"
        colorPalette="brand"
        // The big button at a phone's foot (a-phone-pages-main-act-is-the-big-button-at-the-foot).
        size={phone ? "md" : undefined}
        loading={saveMutation.isPending}
        disabled={!canSave}
        data-testid={createBatch ? "submit-create-batch" : "submit-restock"}
      >
        {/* Buat with a plus, Simpan with a disk (an-action-button-carries-its-icon), as the product form's. */}
        <Icon as={isEdit ? Save : Plus} boxSize="4" data-testid={isEdit ? "submit-restock-save-icon" : "submit-restock-create-icon"} />
        {createBatch ? t("restock.createBatch.action") : isEdit ? t("restock.form.saveChanges") : t("restock.form.submit")}
      </Button>
    </Stack>
  );

  // THE MONEY AND SAVE, STICKY (owner: *"perincian sticky berarti"*) — the column beside the lines stays in view while
  // they scroll, so the total and Save are where the eye is after the last line. One column on a phone: nothing sticks.
  const moneyColumn = (
    // CAPPED AT THE WINDOW while it sticks — with the note in it the column outgrew a laptop's window, hiding Buat
    // Restok under the fold. The cap makes the summary's line list give way instead; the note and the button never do.
    <Stack
      gap="section"
      minW="0"
      position={columns === "one" ? undefined : "sticky"}
      top="page"
      maxH={columns === "one" ? undefined : "calc(100dvh - var(--chakra-spacing-page) * 2)"}
      css={{ "& > *:not([data-testid='restock-summary'])": { flexShrink: 0 } }}
      data-testid="restock-form-money"
    >
      <SummaryCard lines={lines} shippingCost={shippingCost} priced={priced} />

      {/* Buat Restok only — once raised, a note is added to the restock's timeline (its page, the list's ⋯ Catatan), never
          rewritten here (a-restocks-notes-are-a-timeline-added-to-never-edited). */}
      {!isEdit && noteCard}

      {!phone && saveBlock}
    </Stack>
  );

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared). It fills the canvas, as the
    // product form does (owner: *"halaman tidak penuh"*).
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid={createBatch ? "create-batch-page" : isEdit ? "restock-edit-page" : "restock-create-page"}
    >
      {header}

      {/* From the root team: the picked selling team, still in reach above its form. */}
      {teamPicker}

      {headerLocked && (
        <Alert.Root status="info" data-testid="restock-arrived-banner">
          <Alert.Indicator />
          <Alert.Description>
            {createdBatch ? t("restock.createBatch.editBanner") : t("restock.form.arrivedBanner")}
          </Alert.Description>
        </Alert.Root>
      )}

      {error && (
        <Text color="error.fg" data-testid="restock-create-error">
          {error}
        </Text>
      )}

      {/* THREE COLUMNS FROM 2xl (owner: *"3 kotak buat memenuhi halaman 2xl"*) — the lines, the warehouse over the
          payment, the money with the note over Buat Restok (the-note-sits-over-buat-restok):

            2xl   [ Produk 2fr ] [ Gudang · Pembayaran 1fr ] [ Rincian · Catatan · Buat 22rem, sticky ]
            lg    [ Produk · Gudang · Pembayaran          ] [ Rincian · Catatan · Buat 22rem, sticky ]
            below Produk · Gudang · Pembayaran · Rincian · Catatan · Buat   — one column
            phone Supplier · Produk · Gudang · Pembayaran · Rincian · Catatan, and Buat at the screen's foot

          A JS breakpoint, so no card exists twice. A created batch has no Gudang and no Pembayaran card, so it is two
          columns at every width from lg. */}
      <form onSubmit={save} noValidate>
        {columns === "three" && !createdBatch ? (
          <Grid templateColumns="minmax(0, 2fr) minmax(0, 1fr) 22rem" gap="section" alignItems="start" data-testid="restock-form-columns" data-columns="3">
            {productsCard}
            <Stack gap="section" minW="0">
              {warehouseCard}
              {paymentCard}
            </Stack>
            {moneyColumn}
          </Grid>
        ) : columns !== "one" ? (
          <Grid templateColumns="minmax(0, 1fr) 22rem" gap="section" alignItems="start" data-testid="restock-form-columns" data-columns="2">
            <Stack gap="section" minW="0">
              {leadCards}
              {productsCard}
              {warehouseCard}
              {paymentCard}
            </Stack>
            {moneyColumn}
          </Grid>
        ) : (
          <Stack gap="section" data-testid="restock-form-columns" data-columns="1">
            {leadCards}
            {productsCard}
            {warehouseCard}
            {paymentCard}
            {moneyColumn}
            {/* BUAT RESTOK AND WHAT IT WAITS FOR, AT THE SCREEN'S FOOT on a phone (owner, 2026-12-22) — wherever the form
                is scrolled to, the tab bar giving way (PhoneFoot). Inside the form, so it still submits it. */}
            {phone && <PhoneFoot testId="restock-form-foot">{saveBlock}</PhoneFoot>}
          </Stack>
        )}
      </form>
    </Stack>
  );
}
