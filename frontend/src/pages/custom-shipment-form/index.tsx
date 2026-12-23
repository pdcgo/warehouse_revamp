import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Badge,
  Box,
  Button,
  Card,
  Field,
  Flex,
  Grid,
  Heading,
  HStack,
  Icon,
  IconButton,
  Input,
  Separator,
  SimpleGrid,
  Skeleton,
  Spacer,
  Stack,
  Text,
  Textarea,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ArrowLeft, ClipboardList, Gift, Package, PackagePlus, Plus, Trash2, Undo2, Warehouse } from "lucide-react";

import { rpcError } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { GoodsSummary } from "../../features/inventory/GoodsSummary";
import { useStockAvailability } from "../../features/inventory/queries";
import { useProductsByIds } from "../../features/products/queries";
import type {
  CustomShipmentKind,
  CustomShipmentPayer,
  CustomShipmentRecipient,
  ReshipLine,
  ReshipSupplier,
} from "../../features/customShipment/customShipments";
import { CUSTOM_SHIPMENTS_PATH, customShipmentPath, reshipLeft } from "../../features/customShipment/customShipments";
import { useCreateCustomShipment, useReshipOptions } from "../../features/customShipment/queries";
import { wireKind, wirePayer } from "../../features/customShipment/adapt";
import { PayerField } from "../../features/customShipment/PayerField";
import { useRestockRequest } from "../../features/restock/queries";
import { RestockStatusBadge } from "../../components/badges/RestockStatusBadge";
import { CopyText } from "../../components/chrome/CopyText";
import { IdentityCard } from "../../components/chrome/IdentityCard";
import { PhoneFoot } from "../../components/chrome/PhoneFoot";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { OwnStockedProductPicker } from "../../components/products/OwnStockedProductPicker";
import { ProductListItem } from "../../components/products/ProductListItem";
import type { PickedProduct } from "../../components/products/ProductSelect";
import { CharCount } from "../../components/inputs/CharCount";
import { QuantityInput } from "../../components/inputs/QuantityInput";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { RadioPills } from "../../components/inputs/RadioPills";
import { FinancialAccountSelect } from "../../components/pickers/FinancialAccountSelect";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ReadyLine } from "../../components/feedback/ReadyLine";
import { toaster } from "../../components/feedback/Toaster";
import { useIsMobile } from "../../layouts/shell";
import { cameFrom } from "../../lib/cameFrom";
import { formatUnixDate } from "../../lib/datetime";
// Backlog #101 — a restock's `return` resolution opens this form on its restock.
import { isReturnFormState } from "../../features/restockResolution/resolutions";
import { NoteField } from "../../features/restockResolution/ResolutionSection";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { ReshipRestockSelect } from "./components/ReshipRestockSelect";
import { ReshipSupplierSelect } from "./components/ReshipSupplierSelect";
import { CUSTOM_SHIPMENT_FORM_PENDING } from "./pending";

interface SampleLine {
  productId: bigint;
  productCode: string;
  name: string;
  count: string;
  /** The cover, as the picker showed it — how the product looks, never saved. */
  imageUrl?: string;
  thumbnailUrl?: string;
}

const countOf = (raw: string) => (/^\d+$/.test(raw) ? BigInt(raw) : 0n);
// The contract's limits (custom_shipment.proto), each shown as a count under its field (a-limited-field-shows-its-count).
const MAX_NAME = 200;
const MAX_PHONE = 50;
const MAX_ADDRESS = 500;
const MAX_NOTE = 1000;
const EMPTY_RECIPIENT: CustomShipmentRecipient = { name: "", phone: "", address: "" };
/** The supplier key of a reship line — its supplier's id, or "none" for a line that named none. */
const supplierKey = (line: ReshipLine) => (line.supplierId > 0n ? line.supplierId.toString() : "none");

function CardTitle({ title, hint, hintTestId }: { title: string; hint?: ReactNode; hintTestId?: string }) {
  return (
    <Stack gap="0.5" minW="0">
      <Heading size="sm">{title}</Heading>
      {hint && (
        <Text fontSize="xs" color="fg.muted" data-testid={hintTestId}>
          {hint}
        </Text>
      )}
    </Stack>
  );
}

// PAKET BARU — the selling team asks its warehouse to send a parcel that is not an order
// (the-selling-team-asks-the-warehouse-ships). The form asks only what the TEAM decides — what goes, to whom, by which
// courier, and who pays it; what the warehouse does (the pick, the handover, a *Gudang bayar* cost) is the warehouse's.
//
//   Jenis       (• Sampel) ( Kirim balik ke supplier )             a-custom-shipment-is-a-parcel-that-is-not-an-order
//   Barang      SAMPLE: the warehouse, then the team's products it holds and how many (≤ what it holds) — the stock is
//                 taken at create, oldest batch first, the system picking the racks, as an order and a transfer out;
//               RESHIP: a problem restock (Diterima, *Barang rusak*), its supplier when its broken lines name several
//                 (one parcel, one supplier), and its broken units — at most the broken count less what a live reship
//                 already carries. Broken units were never on a rack, so a reship takes no rack stock
//                 (a-restocks-broken-units-are-just-broken-for-now).
//   Penerima    name · phone · address — free text. A reship's is the supplier, PREFILLED from what supplier_service keeps
//               (its name, its `contact`, its `address`), each still editable; a fact it lacks is left to type.
//   Pengiriman  the courier (a shipment channel) on its own row, then WHO PAYS IT
//               (the-courier-is-paid-by-the-team-or-by-the-warehouse, 🔄 A):
//                 (• Tanpa ongkir)   — nobody here pays it, the receiver does;
//                 ( Dibayar gudang ) — nothing more now: the warehouse types the real cost at the handover;
//                 ( Dibayar tim )    — the team's account (required) and its cost (may follow, until the handover).
//               Asked first, then filled (the-charge-is-asked-for-before-it-is-filled): Dibayar tim's fields are hidden
//               until it is picked. ⚠ Tanpa ongkir carries a mark: pending.ts.
//   Catatan     for the warehouse.
// One ready line over the button (a-save-button-says-what-it-waits-for).
//
// IN THE TRANSFER FORM'S SHAPE (the-restock-form-follows-the-screen-rules, as Kirim Ulang's):
//
//   2xl   [ Asal barang · Barang 2fr ] [ Penerima · Pengiriman 1fr ] [ Ringkasan · Catatan · Siap · Buat 22rem, sticky ]
//   lg    [ Asal barang · Barang · Penerima · Pengiriman           ] [ Ringkasan · Catatan · Siap · Buat 22rem, sticky ]
//   below one column; phone — Asal barang its own card, and Buat Paket at the screen's foot
//
// WHERE THE GOODS COME FROM LEADS THEM, as the transfer's route does: the kind, then the warehouse or the problem restock.
// OPENED FOR A RESTOCK'S RETURN (#101) the kind and the restock are given, not asked — the form names the restock as its
// identity and takes the act's own title, *Retur ke Supplier*.
//
// It sends CustomShipmentCreate as the team: a sample names its warehouse and each product with its count; a reship its
// restock and each broken line (restock line + product) with its count — the server copies the codes, names, broken notes
// and the supplier from its own rows. *Dibayar tim* sends the account, the cost as typed (empty = 0); the other two send
// account 0 and cost 0. One key per form (`idempotency_key`): a double tap cannot take a sample's stock twice.
export function CustomShipmentFormPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { current } = useTeam();
  const selling = current?.teamType === TeamType.SELLING;
  const teamId = selling ? current?.teamId : undefined;
  const create = useCreateCustomShipment();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  // #101: opened by a restock's *Catat Resolusi → Retur ke Supplier* — the reship kind, that restock picked, and the
  // resolution recorded WITH the parcel it creates, in the server's one step (CustomShipmentCreate's `resolution` —
  // a-restock-problem-is-settled-by-resolution-rows: `return` rides the outbound reship parcel). 0 = a plain Paket Baru.
  const returnFor = isReturnFormState(location.state) ? BigInt(location.state.resolutionReturn.restockId) : 0n;
  const returning = returnFor > 0n;
  // Its status and resi — the restock's own read, the choices below carry neither.
  const returnRestock = useRestockRequest({ teamId, requestId: returnFor });
  const [resolutionNote, setResolutionNote] = useState("");
  const phone = useIsMobile();
  // How many columns the width holds — read on the first render (`ssr: false`), so a wide screen never paints one column
  // first and then jumps.
  const columns = useBreakpointValue({ base: "one", lg: "two", "2xl": "three" }, { ssr: false }) ?? "one";

  const [kind, setKind] = useState<CustomShipmentKind>(returning ? "RESTOCK_RESHIP" : "SAMPLE");
  // SAMPLE
  const [warehouseId, setWarehouseId] = useState(0n);
  const [lines, setLines] = useState<SampleLine[]>([]);
  // RESHIP
  const [restockId, setRestockId] = useState(0n);
  const [supplierPick, setSupplierPick] = useState("");
  const [reshipCounts, setReshipCounts] = useState<Record<string, string>>({});
  // BOTH
  const [recipient, setRecipient] = useState<CustomShipmentRecipient>(EMPTY_RECIPIENT);
  const [courierId, setCourierId] = useState(0n);
  const [payer, setPayer] = useState<CustomShipmentPayer>("NONE");
  const [accountId, setAccountId] = useState(0n);
  const [cost, setCost] = useState("");
  const [note, setNote] = useState("");

  const availability = useStockAvailability({
    teamId,
    warehouseId: kind === "SAMPLE" ? warehouseId : 0n,
    productIds: lines.map((l) => l.productId),
  });
  const availableOf = (id: bigint) => availability.data?.get(id.toString());

  const reshipOptions = useReshipOptions({ teamId, enabled: kind === "RESTOCK_RESHIP" });
  const options = useMemo(() => reshipOptions.data?.options ?? [], [reshipOptions.data]);
  const option = options.find((o) => o.restockId === restockId);
  const teams = useTeamsByIds({ ids: options.map((o) => o.warehouseId) });
  const warehouseName = (id: bigint) => teams.data?.[id.toString()]?.name || t("customShipment.teamRef", { id: id.toString() });

  // One parcel goes to ONE supplier: the restock's broken lines grouped by theirs — picked for the person when there is
  // only one, asked when there are several.
  const suppliers = useMemo(() => {
    const seen = new Map<string, { key: string; supplier?: ReshipSupplier; broken: number }>();
    for (const line of option?.lines ?? []) {
      const key = supplierKey(line);
      const row = seen.get(key) ?? { key, supplier: line.supplier, broken: 0 };
      row.broken += Number(reshipLeft(line));
      seen.set(key, row);
    }

    return [...seen.values()];
  }, [option]);
  const supplierChosen = suppliers.length === 1 ? suppliers[0]!.key : supplierPick;
  const reshipLines = (option?.lines ?? []).filter((line) => supplierKey(line) === supplierChosen);
  const chosenSupplier = suppliers.find((s) => s.key === supplierChosen)?.supplier;

  // The broken lines' pictures, in one read (a-product-line-shows-its-picture) — a failed read leaves the placeholder.
  const covers = useProductsByIds({
    teamId,
    productIds: useMemo(() => (option?.lines ?? []).map((line) => line.productId), [option]),
  });

  const back = () => navigate(cameFrom(location) ?? CUSTOM_SHIPMENTS_PATH);

  // #101 — the restock a return was opened for, picked once its choices land.
  useEffect(() => {
    if (returning && restockId === 0n && options.some((o) => o.restockId === returnFor)) pickRestock(returnFor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returnFor, options]);

  if (teamId === undefined) {
    return (
      <Text color="fg.muted" data-testid="custom-shipment-wrong-team">
        {t("customShipment.sellingOnly")}
      </Text>
    );
  }

  // A different kind or a different restock asks every line again — the units come from somewhere else.
  function changeKind(next: CustomShipmentKind) {
    setKind(next);
    setLines([]);
    setRestockId(0n);
    setSupplierPick("");
    setReshipCounts({});
    setRecipient(EMPTY_RECIPIENT);
  }

  function changeWarehouse(id: bigint) {
    setWarehouseId(id);
    setLines([]);
  }

  // THE SUPPLIER AS THE RECIPIENT — prefilled from its three facts; what it lacks is left to type.
  function prefill(supplier: ReshipSupplier | undefined) {
    setRecipient({ name: supplier?.name ?? "", phone: supplier?.contact ?? "", address: supplier?.address ?? "" });
  }

  function pickRestock(id: bigint) {
    const picked = options.find((o) => o.restockId === id);
    setRestockId(id);
    setSupplierPick("");
    // Every broken unit left, by default — a reship usually sends them all back.
    setReshipCounts(Object.fromEntries((picked?.lines ?? []).map((line) => [line.restockItemId.toString(), reshipLeft(line).toString()])));
    const keys = new Set((picked?.lines ?? []).map(supplierKey));
    prefill(keys.size === 1 ? picked?.lines[0]?.supplier : undefined);
  }

  function pickSupplier(key: string) {
    setSupplierPick(key);
    prefill(suppliers.find((s) => s.key === key)?.supplier);
  }

  function pick(products: PickedProduct[]) {
    setLines((before) =>
      products.map(
        (p) =>
          before.find((l) => l.productId === p.id) ?? {
            productId: p.id,
            productCode: p.productCode,
            name: p.name,
            count: "1",
            imageUrl: p.defaultImageUrl,
            thumbnailUrl: p.defaultImageThumbnailUrl,
          },
      ),
    );
  }

  const setCount = (productId: bigint, count: string) =>
    setLines((before) => before.map((l) => (l.productId === productId ? { ...l, count } : l)));

  const sending =
    kind === "SAMPLE"
      ? lines.map((l) => ({ productId: l.productId, productCode: l.productCode, name: l.name, quantity: countOf(l.count), restockItemId: 0n, brokenNote: "" }))
      : reshipLines
          .map((line) => ({
            productId: line.productId,
            productCode: line.productCode,
            name: line.name,
            quantity: countOf(reshipCounts[line.restockItemId.toString()] ?? ""),
            restockItemId: line.restockItemId,
            brokenNote: line.brokenNote,
          }))
          .filter((l) => l.quantity > 0n);
  const pieces = sending.reduce((sum, l) => sum + l.quantity, 0n);
  const overStock = lines.some((l) => {
    const available = availableOf(l.productId);
    return available !== undefined && countOf(l.count) > available;
  });
  const overBroken = reshipLines.some((line) => countOf(reshipCounts[line.restockItemId.toString()] ?? "") > reshipLeft(line));

  // WHAT STILL STANDS BETWEEN THE FORM AND THE PARCEL — in the order the form asks (a-save-button-says-what-it-waits-for).
  const missing: { id: string; label: string }[] = [];
  if (kind === "SAMPLE") {
    if (warehouseId === 0n) missing.push({ id: "warehouse", label: t("customShipment.form.missing.warehouse") });
    if (lines.length === 0) missing.push({ id: "lines", label: t("customShipment.form.missing.lines") });
    if (lines.some((l) => countOf(l.count) === 0n)) missing.push({ id: "count", label: t("customShipment.form.missing.count") });
    if (overStock) missing.push({ id: "stock", label: t("customShipment.form.missing.stock") });
  } else {
    if (restockId === 0n) missing.push({ id: "restock", label: t("customShipment.form.missing.restock") });
    else if (supplierChosen === "") missing.push({ id: "supplier", label: t("customShipment.form.missing.supplier") });
    else if (pieces === 0n) missing.push({ id: "broken", label: t("customShipment.form.missing.broken") });
    if (overBroken) missing.push({ id: "overBroken", label: t("customShipment.form.missing.overBroken") });
  }
  if (recipient.name.trim() === "") missing.push({ id: "name", label: t("customShipment.form.missing.name") });
  if (recipient.phone.trim() === "") missing.push({ id: "phone", label: t("customShipment.form.missing.phone") });
  if (recipient.address.trim() === "") missing.push({ id: "address", label: t("customShipment.form.missing.address") });
  if (courierId === 0n) missing.push({ id: "courier", label: t("customShipment.form.missing.courier") });
  if (payer === "TEAM" && accountId === 0n) missing.push({ id: "account", label: t("customShipment.form.missing.account") });

  async function submit() {
    if (teamId === undefined) return;

    try {
      const created = await create.mutateAsync({
        teamId,
        kind: wireKind(kind),
        warehouseId: kind === "SAMPLE" ? warehouseId : (option?.warehouseId ?? 0n),
        restockId: kind === "SAMPLE" ? 0n : restockId,
        lines: sending.map((l) => ({ productId: l.productId, restockItemId: l.restockItemId, quantity: l.quantity })),
        recipient: { name: recipient.name.trim(), phone: recipient.phone.trim(), address: recipient.address.trim() },
        shipmentChannelId: courierId,
        payer: wirePayer(payer),
        financeAccountId: payer === "TEAM" ? accountId : 0n,
        shippingCost: payer === "TEAM" && cost !== "" ? Number(cost) : 0,
        note: note.trim(),
        idempotencyKey,
        // #101 — the restock's RETURN row, recorded with this parcel under the restock's lock.
        resolution: returning ? { note: resolutionNote.trim() } : undefined,
      });
      toaster.create({ type: "success", title: t("customShipment.toast.created") });
      // #101 — the return resolution was recorded with its parcel: back to the restock.
      if (created && returning) {
        back();
        return;
      }
      if (created) navigate(customShipmentPath(created.id));
    } catch (err) {
      toaster.create({ type: "error", title: t("customShipment.toast.createFailed"), description: rpcError(err) });
    }
  }

  const setCountOf = (key: string, value: string) => setReshipCounts((c) => ({ ...c, [key]: value }));
  const removeLine = (productId: bigint) => setLines((before) => before.filter((l) => l.productId !== productId));
  const setField = (field: keyof CustomShipmentRecipient) => (value: string) => setRecipient((r) => ({ ...r, [field]: value }));

  // ── WHERE THE GOODS COME FROM — the kind on its own row; under it a sample's warehouse, or a return's problem restock with
  // its supplier beside it. ─────────────────────────────────────────────────────────────────────────────────────────────
  const restockFacts = option && (
    <Text as="span" data-testid="custom-shipment-form-restock-facts">
      {t("customShipment.form.restockFacts", {
        warehouse: warehouseName(option.warehouseId),
        date: formatUnixDate(option.acceptedAtUnix),
      })}
    </Text>
  );

  const kindField = (
    <Field.Root required>
      <Field.Label>
        {t("customShipment.form.kind")}
        <Field.RequiredIndicator />
      </Field.Label>
      <RadioPills
        value={kind}
        onChange={changeKind}
        ariaLabel={t("customShipment.form.kind")}
        testId="custom-shipment-form-kind"
        options={[
          { value: "SAMPLE", label: t("customShipment.kind.sample"), icon: Gift, testId: "custom-shipment-form-kind-sample" },
          { value: "RESTOCK_RESHIP", label: t("customShipment.kind.reship"), icon: Undo2, testId: "custom-shipment-form-kind-reship" },
        ]}
      />
      <Field.HelperText data-testid="custom-shipment-form-kind-hint">
        {t(kind === "SAMPLE" ? "customShipment.form.sampleHint" : "customShipment.form.reshipHint")}
      </Field.HelperText>
    </Field.Root>
  );

  const warehouseField = (
    <Field.Root required>
      <Field.Label>
        {t("customShipment.form.warehouse")}
        <Field.RequiredIndicator />
      </Field.Label>
      <Box w="full" data-testid="custom-shipment-form-warehouse">
        {/* Warehouses only, so the pick is the name alone (a-one-type-picker-shows-the-name-alone). */}
        <TeamSelect
          value={warehouseId > 0n ? warehouseId : undefined}
          teamType={TeamType.WAREHOUSE}
          showType={false}
          icon={Warehouse}
          placeholder={t("customShipment.form.warehousePlaceholder")}
          onChange={changeWarehouse}
          sheetTitle={t("customShipment.form.warehouse")}
        />
      </Box>
      <Field.HelperText>{t("customShipment.form.warehouseHint")}</Field.HelperText>
    </Field.Root>
  );

  const restockField = (
    <Field.Root required>
      <Field.Label>
        {t("customShipment.form.restock")}
        <Field.RequiredIndicator />
      </Field.Label>
      <Box w="full">
        <ReshipRestockSelect
          options={reshipOptions.isPending ? undefined : options}
          value={restockId}
          onChange={pickRestock}
          title={t("customShipment.form.restock")}
          testId="custom-shipment-form-restock"
        />
      </Box>
      {reshipOptions.isError ? (
        <Text fontSize="xs" color="error.fg" data-testid="custom-shipment-form-restock-error">
          {rpcError(reshipOptions.error)}
        </Text>
      ) : (
        restockFacts && <Field.HelperText>{restockFacts}</Field.HelperText>
      )}
    </Field.Root>
  );

  // ONE PARCEL, ONE SUPPLIER — beside the restock: filled in when its broken lines name one, asked when they name several.
  const supplierField = (
    <Field.Root required disabled={suppliers.length === 0}>
      <Field.Label>
        {t("customShipment.form.supplier")}
        <Field.RequiredIndicator />
      </Field.Label>
      <Box w="full">
        <ReshipSupplierSelect
          suppliers={suppliers}
          value={suppliers.length === 0 ? "" : supplierChosen}
          onChange={pickSupplier}
          title={t("customShipment.form.supplier")}
          placeholder={t(suppliers.length === 0 && !returning ? "customShipment.form.supplierAfterRestock" : "customShipment.form.supplierPlaceholder")}
          disabled={suppliers.length === 0}
          testId="custom-shipment-form-supplier"
        />
      </Box>
      {suppliers.length > 1 && <Field.HelperText>{t("customShipment.form.supplierHint")}</Field.HelperText>}
    </Field.Root>
  );

  const sourceSection = (
    <Stack gap="card" data-testid="custom-shipment-form-source">
      <CardTitle
        title={t("customShipment.form.source")}
        hint={t(returning ? "customShipment.form.returnSourceHint" : "customShipment.form.sourceHint")}
      />
      {returning ? (
        // THE RESTOCK GIVEN, NOT ASKED — the one this return was opened from, its number and status over its
        // resi to copy; its supplier beside it.
        <SimpleGrid columns={{ base: 1, md: 2 }} gap="card">
          <IdentityCard
            icon={ClipboardList}
            title={
              <HStack gap="2" minW="0" wrap="wrap">
                <Text>{t("customShipment.detail.restockRef", { id: returnFor.toString() })}</Text>
                {returnRestock.data && <RestockStatusBadge status={returnRestock.data.status} />}
              </HStack>
            }
            under={
              <Box fontSize="sm" minW="0" color="fg.muted">
                {reshipOptions.isError || returnRestock.isError ? (
                  rpcError(reshipOptions.error ?? returnRestock.error)
                ) : returnRestock.isPending ? (
                  <Skeleton h="5" w="32" />
                ) : returnRestock.data?.receipt ? (
                  <CopyText value={returnRestock.data.receipt} mono fontSize="sm" maxW="full" testId="custom-shipment-form-return-resi" />
                ) : (
                  t("restock.actions.sign.noReceipt")
                )}
              </Box>
            }
            testId="custom-shipment-form-return"
          />
          {supplierField}
        </SimpleGrid>
      ) : (
        <>
          {kindField}
          <SimpleGrid columns={{ base: 1, md: 2 }} gap="card">
            {kind === "SAMPLE" ? (
              warehouseField
            ) : (
              <>
                {restockField}
                {supplierField}
              </>
            )}
          </SimpleGrid>
        </>
      )}
    </Stack>
  );

  // ── THE GOODS ON GREY, EDGE TO EDGE, as the transfer form's lines — the rule runs the card's full width, the lines sit on
  // a grey ground down to the card's foot, and the line under the pointer is a shade darker. ───────────────────────────────
  const picker = (testId: string, full = false) => (
    <OwnStockedProductPicker
      teamId={teamId}
      warehouseId={warehouseId}
      value={lines.map((l) => l.productId)}
      onChange={pick}
      disabled={warehouseId === 0n}
      trigger={
        <Button type="button" variant="outline" w={full ? "full" : undefined} disabled={warehouseId === 0n} data-testid={testId}>
          <Icon as={PackagePlus} boxSize="4" />
          {t("customShipment.form.pickProducts")}
        </Button>
      }
    />
  );

  const bleed = "calc(var(--card-padding) * -1)";
  const rows = (children: ReactNode, testId: string) => (
    <Stack
      gap="0"
      mx={bleed}
      mb={bleed}
      bg="bg.subtle"
      borderTopWidth="1px"
      borderBottomRadius="l3"
      separator={<Separator />}
      css={{ "& :is(input, textarea)": { bg: "bg" } }}
      data-testid={testId}
    >
      {children}
    </Stack>
  );

  // ONE LINE — the product with its count (and its bin) at its end; ON A PHONE the bin at its end and the count under it,
  // across the row (a-phone-reads-each-line-as-a-block).
  const row = ({
    key,
    product,
    below,
    count,
    remove,
    testId,
  }: {
    key: string;
    product: { id: bigint; productCode: string; name: string; defaultImageUrl?: string; defaultImageThumbnailUrl?: string };
    below?: ReactNode;
    count: ReactNode;
    remove?: ReactNode;
    testId: string;
  }) => (
    <Box
      key={key}
      px="var(--card-padding)"
      py="card"
      transitionProperty="background-color"
      transitionDuration="hover"
      _hover={{ bg: "bg.muted" }}
      _last={{ borderBottomRadius: "l3" }}
      data-testid={testId}
    >
      <Stack gap="card">
        <ProductListItem
          product={product}
          productCodeCopyable
          below={below}
          action={
            phone ? (
              remove
            ) : (
              <Flex gap="card" align="start" justify="end">
                {count}
                {remove && <Box pt="6">{remove}</Box>}
              </Flex>
            )
          }
        />
        {phone && count}
      </Stack>
    </Box>
  );

  const countField = ({
    value,
    onChange,
    min,
    max,
    over,
    helper,
    testId,
  }: {
    value: string;
    onChange: (v: string) => void;
    min: number;
    max?: number;
    over: boolean;
    helper?: ReactNode;
    testId: string;
  }) => (
    <Field.Root w={phone ? "full" : "40"} required={min > 0} invalid={over}>
      <Field.Label>
        {t("customShipment.form.count")}
        <Field.RequiredIndicator />
      </Field.Label>
      <QuantityInput fill size="sm" min={min} max={max} value={value} onChange={onChange} aria-label={t("customShipment.form.count")} testId={testId} />
      {helper}
    </Field.Root>
  );

  const sampleLines = lines.map((line) => {
    const available = availableOf(line.productId);
    const over = available !== undefined && countOf(line.count) > available;

    return row({
      key: line.productId.toString(),
      product: {
        id: line.productId,
        productCode: line.productCode,
        name: line.name,
        defaultImageUrl: line.imageUrl,
        defaultImageThumbnailUrl: line.thumbnailUrl,
      },
      count: countField({
        value: line.count,
        onChange: (v) => setCount(line.productId, v),
        min: 1,
        max: available !== undefined ? Number(available) : undefined,
        over,
        helper: (
          <Field.HelperText color={over ? "error.fg" : undefined} data-testid={`custom-shipment-form-available-${line.productId}`}>
            {available === undefined
              ? t("customShipment.form.availableUnknown")
              : t("customShipment.form.available", { count: available.toString() })}
          </Field.HelperText>
        ),
        testId: `custom-shipment-form-count-${line.productId}`,
      }),
      remove: (
        <IconButton
          type="button"
          size="xs"
          variant="ghost"
          colorPalette="error"
          aria-label={t("customShipment.form.removeLine")}
          data-testid={`custom-shipment-form-remove-${line.productId}`}
          onClick={() => removeLine(line.productId)}
        >
          <Icon as={Trash2} boxSize="4" />
        </IconButton>
      ),
      testId: `custom-shipment-form-line-${line.productId}`,
    });
  });

  // WHAT IS LEFT OF THE BROKEN UNITS, as badges — how many can still go, how many broke, and those a goods-missing note named
  // on a cancelled parcel (only when there are any). Those already on another parcel are left out: *sisa* has them taken off.
  const leftBadges = (line: ReshipLine, over: boolean) => (
    <Flex gap="1.5" wrap="wrap" data-testid={`custom-shipment-form-broken-left-${line.productId}`}>
      <Badge colorPalette={over ? "error" : "gray"}>{t("customShipment.form.brokenLeft", { count: reshipLeft(line).toString() })}</Badge>
      <Badge colorPalette="error">{t("customShipment.form.brokenUnits", { count: Number(line.broken) })}</Badge>
      {line.notFound > 0n && (
        <Badge colorPalette="warning">{t("customShipment.goodsMissing.rowBadge", { count: line.notFound.toString() })}</Badge>
      )}
    </Flex>
  );

  const brokenLines = reshipLines.map((line) => {
    const key = line.restockItemId.toString();
    const left = reshipLeft(line);
    const over = countOf(reshipCounts[key] ?? "") > left;
    const cover = covers.data?.get(line.productId.toString());

    return row({
      key,
      product: {
        id: line.productId,
        productCode: line.productCode,
        name: line.name,
        defaultImageUrl: cover?.defaultImageUrl,
        defaultImageThumbnailUrl: cover?.defaultImageThumbnailUrl,
      },
      below: leftBadges(line, over),
      count: countField({
        value: reshipCounts[key] ?? "",
        onChange: (v) => setCountOf(key, v),
        min: 0,
        max: Number(left),
        over,
        testId: `custom-shipment-form-broken-count-${line.productId}`,
      }),
      testId: `custom-shipment-form-broken-${line.productId}`,
    });
  });

  // The reship's empty words: nothing to send back at all, else the thing to pick first.
  const nothingBroken = reshipOptions.isSuccess && (returning ? !option : options.length === 0);
  const goodsCard = (
    <Card.Root data-testid={kind === "SAMPLE" ? "custom-shipment-form-sample" : "custom-shipment-form-reship"}>
      <Card.Body>
        <Stack gap="card">
          {!phone && sourceSection}
          {!phone && <Separator mx={bleed} />}

          {kind === "SAMPLE" ? (
            <>
              {/* ON A PHONE THE TITLE AND ITS HINT TAKE THE WIDTH, PILIH PRODUK UNDER THEM. */}
              <Flex gap="card" direction={phone ? "column" : "row"} align={phone ? "stretch" : "center"}>
                <CardTitle title={t("customShipment.form.products")} hint={t("customShipment.form.productsHint")} />
                {!phone && <Spacer />}
                {lines.length > 0 && picker("custom-shipment-form-pick", phone)}
              </Flex>
              {lines.length === 0 ? (
                <EmptyHint
                  icon={Package}
                  title={t("customShipment.form.noLines")}
                  description={t(warehouseId === 0n ? "customShipment.form.warehouseFirst" : "customShipment.form.noLinesHint")}
                  action={picker("custom-shipment-form-pick")}
                  testId={warehouseId === 0n ? "custom-shipment-form-warehouse-first" : "custom-shipment-form-no-lines"}
                />
              ) : (
                rows(sampleLines, "custom-shipment-form-lines")
              )}
            </>
          ) : (
            <>
              <CardTitle title={t("customShipment.form.brokenGoods")} hint={reshipLines.length > 0 && t("customShipment.form.brokenGoodsHint")} />
              {reshipLines.length > 0 ? (
                rows(brokenLines, "custom-shipment-form-broken-lines")
              ) : reshipOptions.isPending ? (
                <Skeleton h="24" data-testid="custom-shipment-form-restock-loading" />
              ) : (
                <EmptyHint
                  icon={Package}
                  title={t("customShipment.form.noBroken")}
                  description={t(
                    nothingBroken
                      ? returning
                        ? "customShipment.form.returnNothing"
                        : "customShipment.form.noRestock"
                      : restockId > 0n
                        ? "customShipment.form.supplierFirst"
                        : "customShipment.form.restockFirst",
                  )}
                  testId={nothingBroken ? "custom-shipment-form-no-restock" : "custom-shipment-form-no-broken"}
                />
              )}
            </>
          )}
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  // ON A PHONE WHERE THE GOODS COME FROM IS ITS OWN CARD, as the transfer form's route — over the goods, which keep theirs.
  const sourceCard = (
    <Card.Root data-testid="custom-shipment-form-source-card">
      <Card.Body>{sourceSection}</Card.Body>
    </Card.Root>
  );

  // Two fields a row where the card is wide, one where it is narrow (the third column, a phone).
  const pair = columns === "three" || phone ? 1 : 2;

  // ── PENERIMA — free text, the label the warehouse writes. A return's comes from its supplier. ───────────────────────
  const prefilledFrom = kind === "RESTOCK_RESHIP" && supplierChosen !== "" && restockId > 0n;
  const recipientCard = (
    <Card.Root data-testid="custom-shipment-form-recipient">
      <Card.Body>
        <Stack gap="card">
          <CardTitle
            title={t("customShipment.form.recipient")}
            hint={
              !prefilledFrom
                ? t("customShipment.form.recipientHint")
                : !chosenSupplier
                  ? t("customShipment.form.prefilledNone")
                  : chosenSupplier.contact && chosenSupplier.address
                    ? t("customShipment.form.prefilled", { name: chosenSupplier.name })
                    : t("customShipment.form.prefilledPartly", { name: chosenSupplier.name })
            }
            hintTestId={prefilledFrom ? "custom-shipment-form-prefilled" : undefined}
          />
          <SimpleGrid columns={pair} gap="card">
            <Field.Root required>
              <Field.Label>
                {t("customShipment.form.name")}
                <Field.RequiredIndicator />
              </Field.Label>
              <Input
                value={recipient.name}
                maxLength={MAX_NAME}
                placeholder={t("customShipment.form.namePlaceholder")}
                data-testid="custom-shipment-form-name"
                onChange={(e) => setField("name")(e.target.value)}
              />
              <CharCount value={recipient.name} max={MAX_NAME} testId="custom-shipment-form-name-limit" />
            </Field.Root>
            <Field.Root required>
              <Field.Label>
                {t("customShipment.form.phone")}
                <Field.RequiredIndicator />
              </Field.Label>
              <Input
                value={recipient.phone}
                maxLength={MAX_PHONE}
                placeholder={t("customShipment.form.phonePlaceholder")}
                data-testid="custom-shipment-form-phone"
                onChange={(e) => setField("phone")(e.target.value)}
              />
              <CharCount value={recipient.phone} max={MAX_PHONE} testId="custom-shipment-form-phone-limit" />
            </Field.Root>
            <Field.Root required gridColumn="1 / -1">
              <Field.Label>
                {t("customShipment.form.address")}
                <Field.RequiredIndicator />
              </Field.Label>
              <Textarea
                value={recipient.address}
                maxLength={MAX_ADDRESS}
                rows={3}
                autoresize
                maxH="12rem"
                placeholder={t("customShipment.form.addressPlaceholder")}
                data-testid="custom-shipment-form-address"
                onChange={(e) => setField("address")(e.target.value)}
              />
              <CharCount value={recipient.address} max={MAX_ADDRESS} testId="custom-shipment-form-address-limit" />
            </Field.Root>
          </SimpleGrid>
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  // ── PENGIRIMAN — the courier, then who pays it; the team's account and cost only once it is the team. ───────────────
  const shippingCard = (
    <Card.Root data-testid="custom-shipment-form-shipping">
      <Card.Body>
        <Stack gap="card">
          <CardTitle title={t("customShipment.form.shipping")} />
          <SimpleGrid columns={pair} gap="card">
            <Field.Root required>
              <Field.Label>
                {t("customShipment.form.courier")}
                <Field.RequiredIndicator />
              </Field.Label>
              <Box w="full">
                <ShipmentChannelSelect
                  value={courierId > 0n ? courierId : undefined}
                  onChange={setCourierId}
                  placeholder={t("customShipment.form.courierPlaceholder")}
                  sheetTitle={t("customShipment.form.courier")}
                />
              </Box>
            </Field.Root>
          </SimpleGrid>
          <PayerField
            value={payer}
            onChange={setPayer}
            noFreightMark={<NotImplemented list={CUSTOM_SHIPMENT_FORM_PENDING} id="noFreight" />}
            testId="custom-shipment-form-payer"
          />
          {payer === "TEAM" && (
            <SimpleGrid columns={pair} gap="card" data-testid="custom-shipment-form-team-pays">
              <Field.Root required>
                <Field.Label>
                  {t("customShipment.form.account")}
                  <Field.RequiredIndicator />
                </Field.Label>
                <Box w="full">
                  <FinancialAccountSelect
                    teamId={teamId}
                    value={accountId > 0n ? accountId : undefined}
                    onChange={setAccountId}
                    sheetTitle={t("customShipment.form.account")}
                    testId="custom-shipment-form-account"
                  />
                </Box>
              </Field.Root>
              <Field.Root>
                <Field.Label>{t("customShipment.form.cost")}</Field.Label>
                <CurrencyInput value={cost} onChange={setCost} data-testid="custom-shipment-form-cost" />
                <Field.HelperText>{t("customShipment.form.costHint")}</Field.HelperText>
              </Field.Root>
            </SimpleGrid>
          )}
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  // ── THE NOTE OVER BUAT PAKET — the warehouse's. A return has a second, its resolution's, in the same card: each then
  // says whom it is for. ───────────────────────────────────────────────────────────────────────────────────────────────
  const noteCard = (
    <Card.Root>
      <Card.Body>
        <Stack gap="card">
          <Heading size="sm">{t(returning ? "customShipment.form.notesTitle" : "customShipment.form.noteTitle")}</Heading>
          <Field.Root>
            {returning && <Field.Label>{t("customShipment.form.noteForWarehouse")}</Field.Label>}
            <Textarea
              value={note}
              maxLength={MAX_NOTE}
              rows={returning ? 3 : 6}
              autoresize
              maxH="24rem"
              placeholder={t("customShipment.form.notePlaceholder")}
              aria-label={t("customShipment.form.noteTitle")}
              data-testid="custom-shipment-form-note"
              onChange={(e) => setNote(e.target.value)}
            />
            <Flex w="full" gap="card" justify="space-between" align="start">
              <Field.HelperText>{t("customShipment.form.noteHint")}</Field.HelperText>
              <CharCount value={note} max={MAX_NOTE} testId="custom-shipment-form-note-limit" />
            </Flex>
          </Field.Root>
          {returning && (
            <NoteField
              label={t("customShipment.form.noteForResolution")}
              value={resolutionNote}
              onChange={setResolutionNote}
              rows={3}
              testId="custom-shipment-form-return-note"
            />
          )}
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  const saveBlock = (
    <Stack gap="2">
      <ReadyLine missing={missing} readyLabel={t("customShipment.form.ready")} testId="custom-shipment-form" />
      <Button
        colorPalette="brand"
        // The big button at a phone's foot (a-phone-pages-main-act-is-the-big-button-at-the-foot).
        size={phone ? "md" : undefined}
        disabled={missing.length > 0}
        loading={create.isPending}
        data-testid="custom-shipment-form-submit"
        onClick={() => void submit()}
      >
        <Icon as={Plus} boxSize="4" />
        {t("customShipment.form.submit")}
      </Button>
    </Stack>
  );

  // THE SUMMARY, THE NOTE AND BUAT, STICKY beside the cards — capped at the window: the summary's line list gives way, the
  // note and the button never do. One column on a phone: nothing sticks.
  const saveColumn = (
    <Stack
      gap="section"
      minW="0"
      position={columns === "one" ? undefined : "sticky"}
      top="page"
      maxH={columns === "one" ? undefined : "calc(100dvh - var(--chakra-spacing-page) * 2)"}
      css={{ "& > *:not([data-testid='custom-shipment-form-summary'])": { flexShrink: 0 } }}
      data-testid="custom-shipment-form-save-column"
    >
      <GoodsSummary
        lines={sending.map((l) => ({ key: `${l.restockItemId}-${l.productId}`, name: l.name || l.productCode, count: l.quantity }))}
        hint={t(kind === "SAMPLE" ? "customShipment.form.sampleValueHint" : "customShipment.form.reshipValueHint")}
        testId="custom-shipment-form-summary"
        piecesTestId="custom-shipment-form-pieces"
      />
      {noteCard}
      {!phone && saveBlock}
    </Stack>
  );

  const words = (id: "subtitle" | "returnSubtitle") => t(`customShipment.form.${id}${phone ? "Short" : ""}`);

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared). It fills the canvas, as the transfer
    // form does.
    <Stack gap="section" animationStyle="enter" data-testid="custom-shipment-form">
      <NotImplementedSummary list={CUSTOM_SHIPMENT_FORM_PENDING} />

      {/* THE TOP ARROW AND THE TITLE ON ONE ROW, what the page does under them — one short line on a phone; a return names
          its restock as a badge, as Kirim Ulang does. */}
      <Stack gap="1.5">
        <Flex align="center" gap="card">
          <IconButton size="xs" variant="ghost" aria-label={t("customShipment.form.back")} data-testid="custom-shipment-form-back" onClick={back}>
            <Icon as={ArrowLeft} boxSize="4" />
          </IconButton>
          <Heading size="md" data-testid="custom-shipment-form-title">
            {returning ? t("customShipment.form.returnTitle") : t("customShipment.new")}
          </Heading>
        </Flex>
        <Flex align="center" gap="2" minW="0">
          {returning && (
            <Badge size="md" variant="subtle" flexShrink={0}>
              {t("customShipment.detail.restockRef", { id: returnFor.toString() })}
            </Badge>
          )}
          <Text fontSize="sm" color="fg.muted" truncate={phone} minW="0" data-testid="custom-shipment-form-subtitle">
            {words(returning ? "returnSubtitle" : "subtitle")}
          </Text>
        </Flex>
      </Stack>

      {columns === "three" ? (
        <Grid templateColumns="minmax(0, 2fr) minmax(0, 1fr) 22rem" gap="section" alignItems="start" data-testid="custom-shipment-form-columns" data-columns="3">
          {goodsCard}
          <Stack gap="section" minW="0">
            {recipientCard}
            {shippingCard}
          </Stack>
          {saveColumn}
        </Grid>
      ) : columns === "two" ? (
        <Grid templateColumns="minmax(0, 1fr) 22rem" gap="section" alignItems="start" data-testid="custom-shipment-form-columns" data-columns="2">
          <Stack gap="section" minW="0">
            {goodsCard}
            {recipientCard}
            {shippingCard}
          </Stack>
          {saveColumn}
        </Grid>
      ) : (
        <Stack gap="section" data-testid="custom-shipment-form-columns" data-columns="1">
          {phone && sourceCard}
          {goodsCard}
          {recipientCard}
          {shippingCard}
          {saveColumn}
          {/* BUAT PAKET AND WHAT IT WAITS FOR, AT THE SCREEN'S FOOT on a phone, the tab bar giving way (PhoneFoot). */}
          {phone && <PhoneFoot testId="custom-shipment-form-foot">{saveBlock}</PhoneFoot>}
        </Stack>
      )}
    </Stack>
  );
}
