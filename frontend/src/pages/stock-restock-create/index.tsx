import { useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import {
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
import { Code, ConnectError } from "@connectrpc/connect";
import { ArrowLeft, Package, PackagePlus, Plus, X } from "lucide-react";

import { documentClient, rpcError } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useCreateStockRestock } from "../../features/stock/queries";
import { useLineSuppliers } from "../../features/restock/LineSupplier";
import { cameFrom } from "../../lib/cameFrom";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import { FinancialAccountSelect } from "../../components/pickers/FinancialAccountSelect";
import type { SupplierChannelPick } from "../../components/pickers/SupplierChannelPicker";
import { ReceiptUpload, type ReceiptValue, emptyReceipt, hasReceipt } from "../../components/orders/ReceiptUpload";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import type { PickedProduct } from "../../components/products/ProductSelect";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ReadyLine } from "../../components/feedback/ReadyLine";
import { toaster } from "../../components/feedback/Toaster";
import { type LineDraft, big, lineFromPicked, missingParts } from "./draft";
import { LineRow } from "./components/LineRow";
import { OwnCataloguePicker } from "./components/OwnCataloguePicker";
import { SummaryCard } from "./components/SummaryCard";
import { SupplierBox } from "./components/SupplierBox";

/** RestockCreateRequest.notes — the contract's `max_len`, shown as a count under the field. */
const MAX_NOTES = 500;

function CardTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <Flex align="center" gap="card" wrap="wrap">
      <Heading size="sm">{children}</Heading>
      <Spacer />
      {aside}
    </Flex>
  );
}

// StockRestockCreatePage — a selling team's CS or admin records goods bought and on their way to a warehouse
// (docs/business/stock_thoni/restock_flow.md, "Transaksi restock dibuat"). In the LOOK of the restock form
// (tampilan-ikut-layar-yang-ada); the payload and the rules are the flow's, through stock_service's RestockCreate:
//
//   2xl   [ Produk 2fr ] [ Gudang · Pembayaran dan Paket 1fr ] [ Rincian · Catatan · Buat 22rem, sticky ]
//   lg    [ Produk · Gudang · Pembayaran dan Paket           ] [ Rincian · Catatan · Buat 22rem, sticky ]
//   below one column
//
//   - only THIS team's products are offered (Periksa item terlampir — the server refuses another team's anyway);
//   - every line names its supplier — and, optionally, the supplier's store it was bought from — a count ≥ 1 and the
//     total paid (excluding shipping);
//   - an optional photo of the receipt: a PRIVATE document, shared with the destination warehouse before the create so
//     the warehouse can open it, then sent as `receipt_image_url`;
//   - a receipt held by a restock that is not cancelled is refused (kunci resi) — said under the receipt field;
//   - CREATE only: the flow has no update. Created, the page opens the new restock.
export function StockRestockCreatePage() {
  const { t } = useTranslation();
  const { current } = useTeam();
  const navigate = useNavigate();
  const create = useCreateStockRestock();
  const p = "stock.restockCreate";

  const backTo = cameFrom(useLocation()) ?? "/stock/restock";

  const [lines, setLines] = useState<LineDraft[]>([]);
  // The supplier (and store) for all products — every line that has not picked its own follows it. Never sent: each line
  // carries its own.
  const [allSupplier, setAllSupplier] = useState<SupplierChannelPick | null>(null);
  const [warehouseId, setWarehouseId] = useState(0n);
  const [paymentId, setPaymentId] = useState(0n);
  const [orderId, setOrderId] = useState("");
  const [shippingId, setShippingId] = useState(0n);
  const [receipt, setReceipt] = useState("");
  const [receiptPhoto, setReceiptPhoto] = useState<ReceiptValue>(emptyReceipt);
  const [sharing, setSharing] = useState(false);
  // kunci resi's refusal, for the receipt it was given for — typing another receipt clears it.
  const [receiptTaken, setReceiptTaken] = useState<{ receipt: string; message: string } | null>(null);
  const [shippingFee, setShippingFee] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const columns = useBreakpointValue({ base: "one", lg: "two", "2xl": "three" }, { ssr: false }) ?? "one";
  const pickedIds = useMemo(() => lines.map((l) => l.productId), [lines]);
  const lineSuppliers = useLineSuppliers(current?.teamId, allSupplier ? [...lines, allSupplier] : lines);

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t(`${p}.title`)}</Heading>
        <Text color="fg.muted" data-testid="restock-create-no-team">
          {t(`${p}.selectTeam`)}
        </Text>
      </Stack>
    );
  }
  const teamId = current.teamId;

  const takenNow = receiptTaken !== null && receiptTaken.receipt === receipt.trim();
  const missing = missingParts({ lines, warehouseId, paymentId, shippingId, receipt });
  const canSave = missing.length === 0 && !takenNow;

  function patchLine(productId: bigint, patch: Partial<LineDraft>) {
    setLines((prev) => prev.map((l) => (l.productId === productId ? { ...l, ...patch } : l)));
  }

  // The picker hands back the WHOLE ticked set: a still-ticked product keeps its line, a new one is appended (following
  // the supplier for all products) — a product is never on two lines.
  function pickProducts(products: PickedProduct[]) {
    const ticked = new Set(products.map((x) => x.id.toString()));
    const kept = lines.filter((l) => ticked.has(l.productId.toString()));
    const known = new Set(kept.map((l) => l.productId.toString()));
    const added = products
      .filter((x) => !known.has(x.id.toString()))
      .map(lineFromPicked)
      .map((l) => ({ ...l, ...(allSupplier ?? {}) }));
    setLines([...kept, ...added]);
  }

  // Set, it moves every line that follows it; cleared, those lines are connected to nothing again.
  function setAll(pick: SupplierChannelPick | null) {
    setAllSupplier(pick);
    const moved = pick ?? { supplierId: 0n, supplierChannelId: 0n };
    setLines((prev) => prev.map((l) => (l.followsAll ? { ...l, ...moved } : l)));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setError("");

    // The photo is the SELLING team's private document: the warehouse can open it only once it is shared — before the
    // create, so a restock never names a photo its warehouse cannot read.
    if (hasReceipt(receiptPhoto)) {
      setSharing(true);
      try {
        await documentClient.shareDocument({ teamId, documentId: receiptPhoto.documentId, withTeamId: warehouseId });
      } catch (err) {
        setError(rpcError(err));
        return;
      } finally {
        setSharing(false);
      }
    }

    try {
      const res = await create.mutateAsync({
        teamId,
        warehouseId,
        shippingId,
        receipt: receipt.trim(),
        paymentId,
        shippingFee: big(shippingFee),
        orderId: orderId.trim() || undefined,
        notes: notes.trim() || undefined,
        receiptImageUrl: hasReceipt(receiptPhoto) ? receiptPhoto.documentId : undefined,
        items: lines.map((l) => ({
          skuId: l.productId,
          supplierId: l.supplierId,
          // Unset = bought offline.
          supplierChannelId: l.supplierChannelId > 0n ? l.supplierChannelId : undefined,
          count: big(l.count),
          total: big(l.total),
        })),
      });
      toaster.create({ type: "success", title: t(`${p}.created`, { id: res.txId.toString() }) });
      void navigate(`/stock/restock/${res.txId}`);
    } catch (err) {
      // kunci resi — the receipt is held by a restock that is not cancelled: said where it was typed.
      if (ConnectError.from(err).code === Code.AlreadyExists) {
        setReceiptTaken({ receipt: receipt.trim(), message: rpcError(err) });
        return;
      }
      setError(rpcError(err));
    }
  }

  const header = (
    <Flex align="center" gap="card">
      <IconButton
        size="xs"
        variant="ghost"
        aria-label={t(`${p}.back`)}
        data-testid="restock-create-back"
        onClick={() => navigate(backTo)}
      >
        <Icon as={ArrowLeft} boxSize="4" />
      </IconButton>
      <Heading size="md">{t(`${p}.title`)}</Heading>
    </Flex>
  );

  const picker = (testId: string) => (
    <OwnCataloguePicker
      teamId={teamId}
      value={pickedIds}
      onChange={pickProducts}
      trigger={
        <Button type="button" size="xs" variant="outline" data-testid={testId}>
          <Icon as={PackagePlus} boxSize="4" />
          {t(`${p}.addProduct`)}
        </Button>
      }
    />
  );

  // ONE CARD, SUPPLIER THEN PRODUK — the supplier for all products, a rule, then the lines as rows of the card.
  const productsCard = (
    <Card.Root>
      <Card.Body>
        <Stack gap="card">
          <Stack gap="card" data-testid="restock-all-supplier-part">
            <Stack gap="0.5">
              <CardTitle>{t(`${p}.supplierTitle`)}</CardTitle>
              <Text fontSize="xs" color="fg.muted">
                {t(`${p}.supplierHelp`)}
              </Text>
            </Stack>
            <Box maxW={{ md: "md" }}>
              <SupplierBox
                teamId={teamId}
                value={allSupplier ?? { supplierId: 0n, supplierChannelId: 0n }}
                suppliers={lineSuppliers.suppliers}
                channels={lineSuppliers.channels}
                onPick={setAll}
                noneText={t(`${p}.supplierNone`)}
                testId="restock-all-supplier"
                actions={
                  allSupplier && (
                    <IconButton
                      type="button"
                      size="xs"
                      variant="ghost"
                      aria-label={t(`${p}.clearAllSupplier`)}
                      data-testid="restock-all-supplier-clear"
                      onClick={() => setAll(null)}
                    >
                      <Icon as={X} boxSize="4" />
                    </IconButton>
                  )
                }
              />
            </Box>
          </Stack>
          <Separator my="1" />

          <CardTitle aside={lines.length > 0 && picker("restock-pick-products")}>{t(`${p}.items.title`)}</CardTitle>

          {lines.length === 0 && (
            <EmptyHint
              icon={Package}
              title={t(`${p}.noProducts`)}
              description={t(`${p}.items.help`)}
              action={picker("restock-pick-products")}
              testId="restock-no-products"
            />
          )}

          <Stack gap="card" separator={<Separator />} data-testid="restock-lines">
            {lines.map((line, i) => (
              <LineRow
                key={line.productId.toString()}
                line={line}
                index={i}
                teamId={teamId}
                suppliers={lineSuppliers.suppliers}
                channels={lineSuppliers.channels}
                hasAllSupplier={allSupplier !== null}
                onPatch={(patch) => patchLine(line.productId, patch)}
                onRemove={() => setLines((prev) => prev.filter((l) => l.productId !== line.productId))}
              />
            ))}
          </Stack>
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  const warehouseCard = (
    <Card.Root>
      <Card.Body>
        <Field.Root required>
          <Field.Label>
            {t(`${p}.warehouse`)}
            <Field.RequiredIndicator />
          </Field.Label>
          <Box w="full" data-testid="restock-warehouse">
            <TeamSelect
              teamType={TeamType.WAREHOUSE}
              showType={false}
              value={warehouseId}
              placeholder={t(`${p}.warehousePlaceholder`)}
              onChange={setWarehouseId}
            />
          </Box>
          <Field.HelperText>{t(`${p}.warehouseHelp`)}</Field.HelperText>
        </Field.Root>
      </Card.Body>
    </Card.Root>
  );

  const paymentCard = (
    <Card.Root>
      <Card.Body>
        <Stack gap="card">
          <CardTitle>{t(`${p}.shipment.title`)}</CardTitle>

          <Field.Root required>
            <Field.Label>
              <HStack gap="1">
                {t(`${p}.payment`)}
                <Field.RequiredIndicator />
              </HStack>
            </Field.Label>
            <Box w="full">
              <FinancialAccountSelect
                teamId={teamId}
                // The existing restock's rule (dibayar-dari-rekening-operasional-tim): operational accounts only, and the one
                // there is when there is one.
                operationalOnly
                autoPickSingle
                value={paymentId}
                placeholder={t(`${p}.paymentPlaceholder`)}
                onChange={setPaymentId}
                testId="restock-payment"
              />
            </Box>
            <Field.HelperText>{t(`${p}.paymentHelp`)}</Field.HelperText>
          </Field.Root>

          <Field.Root>
            <Field.Label>{t(`${p}.orderId`)}</Field.Label>
            <Input
              value={orderId}
              placeholder={t(`${p}.orderIdPlaceholder`)}
              data-testid="restock-order-id"
              onChange={(e) => setOrderId(e.target.value)}
            />
            <Field.HelperText>{t(`${p}.orderIdHelp`)}</Field.HelperText>
          </Field.Root>

          <Field.Root required>
            <Field.Label>
              {t(`${p}.courier`)}
              <Field.RequiredIndicator />
            </Field.Label>
            <Box w="full" data-testid="restock-courier">
              <ShipmentChannelSelect value={shippingId} placeholder={t(`${p}.courierPlaceholder`)} onChange={setShippingId} />
            </Box>
          </Field.Root>

          <Field.Root required invalid={takenNow}>
            <Field.Label>
              {t(`${p}.receipt`)}
              <Field.RequiredIndicator />
            </Field.Label>
            <Input
              value={receipt}
              placeholder={t(`${p}.receiptPlaceholder`)}
              data-testid="restock-receipt"
              onChange={(e) => setReceipt(e.target.value)}
            />
            {takenNow ? (
              <Field.ErrorText data-testid="restock-receipt-taken">{receiptTaken?.message}</Field.ErrorText>
            ) : (
              <Field.HelperText>{t(`${p}.receiptHelp`)}</Field.HelperText>
            )}
          </Field.Root>

          <Field.Root>
            <Field.Label>{t(`${p}.receiptPhoto`)}</Field.Label>
            <Box w="full" data-testid="restock-receipt-photo">
              <ReceiptUpload teamId={teamId} value={receiptPhoto} onChange={setReceiptPhoto} />
            </Box>
          </Field.Root>

          <Field.Root>
            <Field.Label>{t(`${p}.shippingFee`)}</Field.Label>
            <CurrencyInput value={shippingFee} data-testid="restock-shipping-fee" onChange={setShippingFee} />
            <Field.HelperText>{t(`${p}.shippingFeeHelp`)}</Field.HelperText>
          </Field.Root>
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  const notesCard = (
    <Card.Root>
      <Card.Body>
        <Stack gap="card">
          <CardTitle>{t(`${p}.notes`)}</CardTitle>
          <Field.Root>
            <Textarea
              rows={4}
              maxLength={MAX_NOTES}
              value={notes}
              placeholder={t(`${p}.notesPlaceholder`)}
              aria-label={t(`${p}.notes`)}
              data-testid="restock-notes"
              onChange={(e) => setNotes(e.target.value)}
            />
            <Field.HelperText alignSelf="end" data-testid="restock-notes-count">
              {notes.length}/{MAX_NOTES}
            </Field.HelperText>
          </Field.Root>
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  // THE MONEY AND CREATE, STICKY beside the lines; capped at the window so the button never falls under the fold.
  const moneyColumn = (
    <Stack
      gap="section"
      minW="0"
      position={columns === "one" ? undefined : "sticky"}
      top="page"
      maxH={columns === "one" ? undefined : "calc(100dvh - var(--chakra-spacing-page) * 2)"}
      css={{ "& > *:not([data-testid='restock-summary'])": { flexShrink: 0 } }}
    >
      <SummaryCard lines={lines} shippingFee={shippingFee} />
      {notesCard}
      <Stack gap="2">
        <ReadyLine
          missing={missing.map((m) => ({ id: m, label: t(`${p}.missing.${m}`) }))}
          readyLabel={t("readyLine.readyCreate")}
          testId="restock-form"
        />
        <Button type="submit" colorPalette="brand" loading={create.isPending || sharing} disabled={!canSave} data-testid="restock-submit">
          <Icon as={Plus} boxSize="4" />
          {t(`${p}.submit`)}
        </Button>
      </Stack>
    </Stack>
  );

  return (
    <Stack gap="section" animationStyle="enter" data-testid="stock-restock-create-page">
      {header}

      {error && (
        <Text color="error.fg" data-testid="restock-form-error">
          {error}
        </Text>
      )}

      <form onSubmit={save} noValidate>
        {columns === "three" ? (
          <Grid templateColumns="minmax(0, 2fr) minmax(0, 1fr) 22rem" gap="section" alignItems="start" data-columns="3">
            {productsCard}
            <Stack gap="section" minW="0">
              {warehouseCard}
              {paymentCard}
            </Stack>
            {moneyColumn}
          </Grid>
        ) : columns === "two" ? (
          <Grid templateColumns="minmax(0, 1fr) 22rem" gap="section" alignItems="start" data-columns="2">
            <Stack gap="section" minW="0">
              {productsCard}
              {warehouseCard}
              {paymentCard}
            </Stack>
            {moneyColumn}
          </Grid>
        ) : (
          <Stack gap="section" data-columns="1">
            {productsCard}
            {warehouseCard}
            {paymentCard}
            {moneyColumn}
          </Stack>
        )}
      </form>
    </Stack>
  );
}
