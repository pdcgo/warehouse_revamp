import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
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
  Spacer,
  Stack,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ArrowLeft, Package, PackagePlus, Trash2, Truck, X } from "lucide-react";

import { rpcError } from "../../api/clients";
import { RestockRequestStatus } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import type { RestockRequestItem } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockResolutionType } from "../../gen/warehouse/inventory/v1/restock_resolution_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useRestockRequest } from "../../features/restock/queries";
import { brokenQuantity, missingQuantity } from "../../features/restock/summary";
import { unitGoods } from "../../features/restock/counting";
import { useLineSuppliers } from "../../features/restock/LineSupplier";
import { MoneySummary } from "../../features/restock/MoneySummary";
import { SupplierBox } from "../../features/restock/SupplierBox";
import { restockLabel } from "../../features/restock/restockLabel";
import { useProductsByIds } from "../../features/products/queries";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { ProductListItem } from "../../components/products/ProductListItem";
import { OwnProductPicker } from "../../components/products/OwnProductPicker";
import type { PickedProduct } from "../../components/products/ProductSelect";
import type { SupplierChannelPick } from "../../components/pickers/SupplierChannelPicker";
import { PhoneFoot } from "../../components/chrome/PhoneFoot";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { QuantityInput } from "../../components/inputs/QuantityInput";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { ReadyLine } from "../../components/feedback/ReadyLine";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { cameFrom } from "../../lib/cameFrom";
import { formatRupiahNumber } from "../../lib/money";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { useIsMobile } from "../../layouts/shell";
import { useRecordResolution } from "../../features/restockResolution/queries";
import { NoteField } from "../../features/restockResolution/ResolutionSection";
import { RESHIPPING_PENDING } from "./pending";

interface LineDraft {
  key: string;
  productId: bigint;
  productCode: string;
  name: string;
  count: string;
  price: string;
  /** A picked product's picture — a line opened on the restock's problem reads its own (the covers, by id). */
  imageUrl?: string;
  thumbnailUrl?: string;
}

let seq = 0;
const nextKey = () => `l${(seq += 1)}`;

/** The resi's limit — the contract's `max_len`, shown as a count under the field (a-limited-field-shows-its-count). */
const MAX_RESI = 100;

const NO_SUPPLIER: SupplierChannelPick = { supplierId: 0n, supplierChannelId: 0n };

/** What the supplier still owes on a line — a received one's broken + missing units; a lost one's every unit. */
function owedOf(item: RestockRequestItem, lost: boolean): bigint {
  return lost ? item.count : brokenQuantity(item) + missingQuantity(item);
}

function parseId(raw: string | undefined): bigint {
  try {
    return raw ? BigInt(raw) : 0n;
  } catch {
    return 0n;
  }
}

/** A typed count — a whole number of at least 1, else 0. */
function countOf(line: LineDraft): number {
  const n = Number(line.count);

  return line.count.trim() !== "" && Number.isInteger(n) && n > 0 ? n : 0;
}

/** A typed unit price; blank reads 0. */
function priceOf(line: LineDraft): number {
  const n = Number(line.price);

  return line.price.trim() !== "" && Number.isFinite(n) ? n : 0;
}

const samePick = (a: SupplierChannelPick, b: SupplierChannelPick) =>
  a.supplierId === b.supplierId && a.supplierChannelId === b.supplierChannelId;

// RECORDING A `reshipping` — the supplier sends the goods again — and its INBOUND custom shipment, in ONE step
// (a-suppliers-reshipping-comes-in-as-a-custom-shipment, 🔄 *"A"* — who creates it and when): RestockResolutionCreate
// with type RESHIPPING and its `reshipping` parcel, under the form's one key (a double tap is refused, never recorded
// twice). Reached from the restock's *Catat Resolusi → Kirim Ulang* (route `/inventories/restock/:requestId/reshipping`).
//
//   ← Kirim Ulang
//   [Restok #503]  Barang bermasalah diselesaikan dengan kirim ulang …
//   Supplier Utama  [CV Cahaya Abadi  ⇄ ✕]          who sends it — one per parcel, from the restock's own suppliers and
//   ───────────────────────────────────────────      stores; opened on the one every problem line names
//   Barang yang dikirim ulang      [Pilih Produk]     the lines — opened on the restock's problem lines at their unit
//     Beras Pandan Wangi 5kg  [Rusak 2]  [ 3 ] [Rp 65.000]  ×   price, the problem marked under the SKU; a product
//                                       Total Rp 195.000       added from the picker carries no mark
//   Pengiriman   Gudang · Kurir · Resi                   the warehouse opens on the restock's; the resi may follow
//   Ringkasan · Catatan resolusi · ✓ Siap · [Catat Kiriman Ulang]
//
// THE SCREEN RULES (context_decision.md), AND THE RESTOCK FORM'S SHAPE — the page rises in; the top arrow and the title
// on one row; the lines are rows of their card, a rule between them, each with its product's picture and a SKU that
// copies; a line's count and price share a row under the product on a phone; every typed field shows an example and a
// limited one its count; a page's buttons are the theme's size; from `lg` the summary, the note, the ready line and the
// save stand in a column that sticks beside the cards, from `2xl` the parcel between them; on a phone the supplier is its
// own card, the save is at the screen's foot and every picker a drawer.
//
// THE PARCEL CARRIES ONE SUPPLIER, SO THE FORM ASKS ONE (owner, 2026-12-22): the main supplier, held to the suppliers
// and stores the restock's lines name — the server takes no other supplier — else 0, the server's pick (the one supplier
// every restock line names). Its store is picked and not sent yet (pending.ts).
// A page, as the outbound parcel's Paket Baru is: a dialog cannot carry its lines and its pickers.
export function RestockReshippingFormPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { requestId } = useParams();
  const { current } = useTeam();
  const isMobile = useIsMobile();
  // THREE PARTS, AS THE RESTOCK FORM (owner, 2026-12-22): from 2xl the lines, the parcel, the note and the save side by
  // side; from lg the save column beside the rest; one column below. A JS breakpoint, so no card exists twice.
  const columns = useBreakpointValue({ base: "one", lg: "two", "2xl": "three" }, { ssr: false }) ?? "one";
  const record = useRecordResolution();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const teamId = current?.teamType === TeamType.SELLING ? current.teamId : undefined;
  const id = parseId(requestId);
  const query = useRestockRequest({ teamId, requestId: id });
  const request = query.data ?? null;
  const lost = request?.status === RestockRequestStatus.LOST;
  // THE TAB NAMES THE RESTOCK (the-browser-tab-names-the-page-and-its-record) — the page's own heading, then the restock
  // as its detail page names it (restockLabel: the order id), once loaded; the heading alone while it loads or is not
  // found, and for a team that is no selling team (the page draws no restock then).
  usePageTitle({
    heading: t("restockResolution.form.title"),
    record: teamId !== undefined && request ? restockLabel(request) : undefined,
  });

  const [lines, setLines] = useState<LineDraft[] | null>(null);
  // Undefined until the person picks or clears it: the main supplier opens on the restock's.
  const [mainPick, setMainPick] = useState<SupplierChannelPick | null | undefined>(undefined);
  // Null until the person picks: the field opens on the restock's warehouse, and a clear (0n) stays cleared rather than
  // falling back to it — the ✕ that could not close (owner, 2026-12-22).
  const [warehouseId, setWarehouseId] = useState<bigint | null>(null);
  const [courierId, setCourierId] = useState(0n);
  const [resi, setResi] = useState("");
  const [note, setNote] = useState("");

  // Opened on the restock's problem: one line per product the supplier still owes, at the line's unit price. THE MAIN
  // SUPPLIER OPENS ON THE ONE THEY ALL NAME (owner, 2026-12-22) — with its store; lines that differ, or one that names
  // none, open with no main supplier.
  const opening = useMemo(() => {
    const owed = (request?.items ?? []).filter((item) => owedOf(item, lost) > 0n);
    const first = owed[0];
    const shared: SupplierChannelPick | null =
      first && first.supplierId > 0n && owed.every((i) => samePick(i, first))
        ? { supplierId: first.supplierId, supplierChannelId: first.supplierChannelId }
        : null;

    return {
      shared,
      lines: owed.map(
        (item): LineDraft => ({
          key: nextKey(),
          productId: item.productId,
          productCode: item.productCode,
          name: item.name,
          count: owedOf(item, lost).toString(),
          price: String(Math.round(unitGoods(item.total, item.count))),
        }),
      ),
    };
  }, [request, lost]);
  const draft = lines ?? opening.lines;
  const mainSupplier = mainPick === undefined ? opening.shared : mainPick;
  // The main supplier's name and store, for its box.
  const mainNames = useLineSuppliers(teamId, mainSupplier ? [mainSupplier] : []);
  // The lines' pictures, in one read (a-product-line-shows-its-picture) — decoration: a failed read leaves the placeholder.
  const coverIds = useMemo(() => [...new Set(draft.map((l) => l.productId).filter((pid) => pid > 0n))], [draft]);
  const covers = useProductsByIds({ teamId, productIds: coverIds });
  const warehouse = warehouseId ?? request?.warehouseId ?? 0n;
  const back = () => navigate(cameFrom(location) ?? `/inventories/restock/${id}`);

  if (teamId === undefined) {
    return (
      <Text color="fg.muted" data-testid="reshipping-unavailable">
        {t("customShipment.sellingOnly")}
      </Text>
    );
  }
  if (query.isPending) return <ListSkeleton heading rows={3} testId="reshipping-loading" />;
  if (!request) {
    return (
      <Text color="error.fg" data-testid="reshipping-not-found">
        {t("restock.detail.notFound")}
      </Text>
    );
  }

  const setLine = (key: string, patch: Partial<LineDraft>) => setLines(draft.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const pickedIds = draft.map((l) => l.productId);
  // WHAT THE MAIN SUPPLIER MAY BE (owner, 2026-12-22) — the suppliers the restock's lines name, each with only the stores
  // they name: the server takes no other supplier, and a store the restock never bought from is not where this comes from.
  const restockPicks = request.items
    .filter((i) => i.supplierId > 0n)
    .map((i): SupplierChannelPick => ({ supplierId: i.supplierId, supplierChannelId: i.supplierChannelId }))
    .filter((p, i, all) => all.findIndex((q) => samePick(p, q)) === i);

  // PRODUCTS ARE ADDED FROM THE PRODUCT PICKER, as on the restock form (owner, 2026-12-22) — several at once. It hands
  // back the WHOLE ticked set, so this reconciles: a still-ticked product keeps its line and what was typed into it, an
  // unticked one leaves, a new one is appended — at the restock's unit price when the restock carries it, else priced by
  // hand. A product is on one line at most, because a tick is per product.
  function pickProducts(products: PickedProduct[]) {
    if (!request) return;
    const ticked = new Set(products.map((p) => p.id.toString()));
    const kept = draft.filter((l) => ticked.has(l.productId.toString()));
    const known = new Set(kept.map((l) => l.productId.toString()));
    const added = products
      .filter((p) => !known.has(p.id.toString()))
      .map((p): LineDraft => {
        const item = request.items.find((i) => i.productId === p.id);

        return {
          key: nextKey(),
          productId: p.id,
          productCode: p.productCode,
          name: p.name,
          count: "1",
          price: item ? String(Math.round(unitGoods(item.total, item.count))) : "",
          imageUrl: p.defaultImageUrl,
          thumbnailUrl: p.defaultImageThumbnailUrl,
        };
      });

    setLines([...kept, ...added]);
  }

  const missing: { id: string; label: string }[] = [];
  if (draft.length === 0 || draft.some((l) => l.productId === 0n)) missing.push({ id: "product", label: t("restockResolution.form.missing.product") });
  if (draft.some((l) => l.count === "" || l.count === "0")) missing.push({ id: "count", label: t("restockResolution.form.missing.count") });
  if (draft.some((l) => l.price === "")) missing.push({ id: "price", label: t("restockResolution.form.missing.price") });
  if (warehouse === 0n) missing.push({ id: "warehouse", label: t("restockResolution.form.missing.warehouse") });
  if (courierId === 0n) missing.push({ id: "courier", label: t("restockResolution.form.missing.courier") });

  async function save() {
    if (!request) return;
    try {
      await record.mutateAsync({
        teamId: request.requestingTeamId,
        restockId: request.id,
        type: RestockResolutionType.RESHIPPING,
        note: note.trim(),
        reshipping: {
          warehouseId: warehouse,
          shipmentChannelId: courierId,
          resi: resi.trim(),
          // The parcel's one supplier: the main one — one the restock names, the picker offers no other — else 0, the
          // server's pick. Its store has no field yet (pending.ts).
          supplierId: mainSupplier?.supplierId ?? 0n,
          lines: draft.map((l) => ({ productId: l.productId, count: BigInt(l.count), priceUnit: Number(l.price) })),
        },
        idempotencyKey,
      });
      toaster.create({ type: "success", title: t("restockResolution.toast.reshipping") });
      back();
    } catch (err) {
      toaster.create({ type: "error", title: t("restockResolution.toast.failed"), description: rpcError(err) });
    }
  }

  // WHAT WENT WRONG ON THE RESTOCK, ON ITS OWN LINE ONLY (owner, 2026-12-22) — under the SKU: a received restock's
  // broken and missing units, a lost one's every unit. A product added here was never on the restock's problem, so it
  // carries none.
  const problemOf = (productId: bigint) => {
    const item = request.items.find((i) => i.productId === productId);
    if (!item) return undefined;
    const broken = lost ? 0n : brokenQuantity(item);
    const short = lost ? 0n : missingQuantity(item);
    if (!lost && broken === 0n && short === 0n) return undefined;

    return (
      <HStack gap="1.5" wrap="wrap" data-testid={`reshipping-problem-${productId}`}>
        {lost && (
          <Badge colorPalette="error" size="sm">
            {t("restock.problem.lost")} {item.count.toString()}
          </Badge>
        )}
        {broken > 0n && (
          <Badge colorPalette="error" size="sm">
            {t("restock.problem.broken")} {broken.toString()}
          </Badge>
        )}
        {short > 0n && (
          <Badge colorPalette="warning" size="sm">
            {t("restock.problem.missing")} {short.toString()}
          </Badge>
        )}
      </HStack>
    );
  };

  // THE MAIN SUPPLIER — ONE, because the parcel carries one (owner, 2026-12-22): in the restock form's supplier box, held
  // to the restock's suppliers and their stores; opened on the one every problem line names, empty when they differ.
  const supplierSection = (
    <Stack gap="card" data-testid="reshipping-supplier">
      <Stack gap="0.5">
        <Flex align="center" gap="2">
          <Heading size="sm">{t("restockResolution.form.mainSupplier")}</Heading>
          <NotImplemented list={RESHIPPING_PENDING} id="store" />
        </Flex>
        <Text fontSize="xs" color="fg.muted" data-testid="reshipping-supplier-help">
          {t("restockResolution.form.supplierHelp")}
        </Text>
      </Stack>
      <SupplierBox
        teamId={teamId}
        value={mainSupplier ?? NO_SUPPLIER}
        suppliers={mainNames.suppliers}
        channels={mainNames.channels}
        onPick={setMainPick}
        noneText={t("restock.form.allSupplierNone")}
        pickerTitle={t("restockResolution.form.mainSupplier")}
        only={{
          picks: restockPicks,
          hint: t("restockResolution.form.supplierOnlyHint"),
          emptyText: t("restockResolution.form.supplierNoneOnRestock"),
        }}
        testId="reshipping-main-supplier"
        shownTestId={mainSupplier ? "reshipping-main-supplier-shown" : "reshipping-main-supplier-none"}
        pickerTestId="reshipping-main-supplier-picker"
        changeTestId="reshipping-main-supplier-change"
        actions={
          mainSupplier && (
            <IconButton
              type="button"
              size="xs"
              variant="ghost"
              aria-label={t("restockResolution.form.clearMainSupplier")}
              data-testid="reshipping-main-supplier-clear"
              onClick={() => setMainPick(null)}
            >
              <Icon as={X} boxSize="4" />
            </IconButton>
          )
        }
      />
    </Stack>
  );

  // The picker, with its trigger — the card's action, and the empty hint's; full width under the title on a phone.
  const picker = (testId: string, full = false) => (
    <OwnProductPicker
      teamId={teamId}
      stockWarehouseId={warehouse > 0n ? warehouse : undefined}
      value={pickedIds}
      onChange={pickProducts}
      trigger={
        <Button type="button" variant="outline" w={full ? "full" : undefined} data-testid={testId}>
          <Icon as={PackagePlus} boxSize="4" />
          {t("restockResolution.form.addProduct")}
        </Button>
      }
    />
  );

  // THE LINES ON GREY, EDGE TO EDGE, as the restock form's (owner, 2026-12-22) — the rule runs the card's full width, the
  // lines sit on a grey ground down to the card's foot, and the line under the pointer is a shade darker. The main
  // supplier heads the card, a rule under it, as the restock form's supplier; on a phone it is its own card.
  const bleed = "calc(var(--card-padding) * -1)";
  const linesCard = (
    <Card.Root>
      <Card.Body>
        <Stack gap="card">
          {!isMobile && supplierSection}
          {!isMobile && <Separator mx={bleed} />}

          {/* ON A PHONE THE TITLE AND ITS HINT TAKE THE WIDTH, PILIH PRODUK UNDER THEM (owner, 2026-12-22) — full width,
              over the lines; beside them from a tablet up. */}
          <Flex gap="card" direction={isMobile ? "column" : "row"} align={isMobile ? "stretch" : "center"}>
            <Stack gap="0.5" minW="0" flex="1">
              <Heading size="sm">{t("restockResolution.form.lines")}</Heading>
              <Text fontSize="xs" color="fg.muted">
                {t("restockResolution.form.linesHint")}
              </Text>
            </Stack>
            {!isMobile && <Spacer />}
            {draft.length > 0 && picker("reshipping-add-line", isMobile)}
          </Flex>

          {/* No lines: the hint, and the picker as its action (an-empty-list-shows-a-hint). */}
          {draft.length === 0 && (
            <EmptyHint
              icon={Package}
              title={t("restockResolution.form.noLines")}
              description={t("restockResolution.form.noLinesHint")}
              action={picker("reshipping-add-line")}
              testId="reshipping-no-lines"
            />
          )}

          {/* THE LINES ARE ROWS OF THIS CARD, a rule between them — never a card inside a card. Their fields keep a white
              ground on the grey. */}
          {draft.length > 0 && (
            <Stack
              gap="0"
              mx={bleed}
              mb={bleed}
              bg="bg.subtle"
              borderTopWidth="1px"
              borderBottomRadius="l3"
              separator={<Separator />}
              css={{ "& :is(input, textarea)": { bg: "bg" } }}
              data-testid="reshipping-lines"
            >
              {draft.map((line) => {
                const cover = covers.data?.get(line.productId.toString());
                const lineId = `reshipping-line-${line.productId}`;
                const remove = (
                  <IconButton
                    type="button"
                    size="xs"
                    variant="ghost"
                    colorPalette="error"
                    aria-label={t("restockResolution.form.removeLine")}
                    data-testid={`reshipping-remove-${line.productId}`}
                    onClick={() => setLines(draft.filter((l) => l.key !== line.key))}
                  >
                    <Icon as={Trash2} boxSize="4" />
                  </IconButton>
                );
                // THE COUNT AS TERIMA DRAWS IT, as the restock form's (a-count-at-the-door-is-a-box-across-the-form) — one
                // box, the − and the + inside it at its two ends, a size down to sit level with the price beside it.
                const numbers = (
                  <>
                    <Field.Root w={isMobile ? "full" : "36"} required>
                      <Field.Label>
                        {t("restockResolution.form.count")}
                        <Field.RequiredIndicator />
                      </Field.Label>
                      <QuantityInput
                        fill
                        size="sm"
                        min={1}
                        value={line.count}
                        onChange={(v) => setLine(line.key, { count: v })}
                        aria-label={t("restockResolution.form.count")}
                        testId={`reshipping-count-${line.productId}`}
                      />
                    </Field.Root>
                    <Field.Root w={isMobile ? "full" : "32"} required>
                      <Field.Label>
                        {t("restockResolution.form.price")}
                        <Field.RequiredIndicator />
                      </Field.Label>
                      <CurrencyInput value={line.price} onChange={(v) => setLine(line.key, { price: v })} data-testid={`reshipping-price-${line.productId}`} />
                      {/* THE LINE'S TOTAL UNDER ITS PRICE (owner, 2026-12-22) — the count × the price of one. */}
                      <Field.HelperText data-testid={`reshipping-line-total-${line.productId}`}>
                        {t("restockResolution.form.lineTotal", { amount: formatRupiahNumber(countOf(line) * priceOf(line)) })}
                      </Field.HelperText>
                    </Field.Root>
                  </>
                );

                return (
                  <Box
                    key={line.key}
                    px="var(--card-padding)"
                    py="card"
                    transitionProperty="background-color"
                    transitionDuration="hover"
                    _hover={{ bg: "bg.muted" }}
                    _last={{ borderBottomRadius: "l3" }}
                    data-testid={lineId}
                  >
                    {/* The product with its count, price and bin at its end; ON A PHONE the bin at its end and the count
                        and the price sharing the row under it (a-phone-reads-each-line-as-a-block). */}
                    <Stack gap="card">
                      <Box data-testid={`reshipping-product-${line.productId}`}>
                        <ProductListItem
                          product={{
                            id: line.productId,
                            productCode: line.productCode,
                            name: line.name,
                            defaultImageUrl: line.imageUrl ?? cover?.defaultImageUrl,
                            defaultImageThumbnailUrl: line.thumbnailUrl ?? cover?.defaultImageThumbnailUrl,
                          }}
                          productCodeCopyable
                          below={problemOf(line.productId)}
                          action={
                            isMobile ? (
                              remove
                            ) : (
                              <Flex gap="card" align="start" justify="end">
                                {numbers}
                                <Box pt="6">{remove}</Box>
                              </Flex>
                            )
                          }
                        />
                      </Box>
                      {isMobile && (
                        <SimpleGrid columns={2} gap="card">
                          {numbers}
                        </SimpleGrid>
                      )}

                    </Stack>
                  </Box>
                );
              })}
            </Stack>
          )}
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  // ON A PHONE THE SUPPLIER IS ITS OWN CARD, as the restock form's — over the lines, which keep theirs.
  const supplierCard = (
    <Card.Root data-testid="reshipping-supplier-card">
      <Card.Body>{supplierSection}</Card.Body>
    </Card.Root>
  );

  const shippingCard = (
    <Card.Root>
      <Card.Header>
        <Card.Title>{t("restockResolution.form.shipping")}</Card.Title>
      </Card.Header>
      <Card.Body>
        {/* ONE FIELD PER ROW, as the restock form's payment card — the parcel is its own part. */}
        <Stack gap="card">
          <Field.Root required>
            <Field.Label>
              {t("restockResolution.form.warehouse")}
              <Field.RequiredIndicator />
            </Field.Label>
            <Box w="full" data-testid="reshipping-warehouse">
              {/* Warehouses only, so the pick is the name alone (a-one-type-picker-shows-the-name-alone). */}
              <TeamSelect
                value={warehouse > 0n ? warehouse : undefined}
                teamType={TeamType.WAREHOUSE}
                showType={false}
                onChange={setWarehouseId}
                placeholder={t("restock.form.warehousePlaceholder")}
                // On a phone a drawer from the bottom, as the restock form's pickers (owner, 2026-12-22).
                sheetTitle={t("restockResolution.form.warehouse")}
              />
            </Box>
            <Field.HelperText>{t("restockResolution.form.warehouseHint")}</Field.HelperText>
          </Field.Root>
          <Field.Root required>
            <Field.Label>
              {t("restock.detail.courier")}
              <Field.RequiredIndicator />
            </Field.Label>
            <Box w="full" data-testid="reshipping-courier">
              <ShipmentChannelSelect value={courierId} onChange={setCourierId} sheetTitle={t("restock.detail.courier")} />
            </Box>
          </Field.Root>
          <Field.Root>
            <Field.Label>{t("restock.detail.tracking")}</Field.Label>
            <Input
              value={resi}
              maxLength={MAX_RESI}
              placeholder={t("restock.form.trackingNumberPlaceholder")}
              data-testid="reshipping-resi"
              onChange={(e) => setResi(e.target.value)}
            />
            <Flex w="full" gap="card" justify="space-between" align="start">
              <Field.HelperText>{t("restockResolution.form.resiHint")}</Field.HelperText>
              <Field.HelperText flexShrink={0} data-testid="reshipping-resi-count">
                {resi.length}/{MAX_RESI}
              </Field.HelperText>
            </Flex>
          </Field.Root>
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  // READY, OR THE ONE THING IT WAITS FOR, one line over the button (a-save-button-says-what-it-waits-for) — in the save
  // column, or at a phone's foot.
  const saveBlock = (
    <Stack gap="2">
      <ReadyLine missing={missing} readyLabel={t("restockResolution.form.ready")} testId="reshipping-ready" />
      <Button
        colorPalette="brand"
        // The big button at a phone's foot (a-phone-pages-main-act-is-the-big-button-at-the-foot).
        size={isMobile ? "md" : undefined}
        disabled={missing.length > 0}
        loading={record.isPending}
        data-testid="reshipping-save"
        onClick={() => void save()}
      >
        <Icon as={Truck} boxSize="4" />
        {t("restockResolution.form.save")}
      </Button>
    </Stack>
  );

  // THE SUMMARY, THEN THE NOTE OVER THE SAVE (owner, 2026-12-22) — the restock form's summary without its shipping, and
  // a note opened taller. Beside the cards the column sticks, capped at the window: the summary's line list gives way,
  // the note and the button never do.
  const saveColumn = (
    <Stack
      gap="section"
      minW="0"
      position={columns === "one" ? undefined : "sticky"}
      top="page"
      maxH={columns === "one" ? undefined : "calc(100dvh - var(--chakra-spacing-page) * 2)"}
      css={{ "& > *:not([data-testid='reshipping-summary'])": { flexShrink: 0 } }}
      data-testid="reshipping-save-column"
    >
      <MoneySummary
        lines={draft.map((l) => ({
          key: l.key,
          name: l.name || l.productCode,
          count: countOf(l),
          perPiece: priceOf(l),
          money: countOf(l) * priceOf(l),
        }))}
        testId="reshipping-summary"
      />
      <Card.Root>
        <Card.Body>
          <NoteField value={note} onChange={setNote} rows={6} testId="reshipping-note" />
        </Card.Body>
      </Card.Root>
      {!isMobile && saveBlock}
    </Stack>
  );

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared). It fills the canvas, as the restock
    // form does.
    <Stack gap="section" animationStyle="enter" data-testid="reshipping-form">
      {/* THE TOP ARROW AND THE TITLE ON ONE ROW, as the restock form's; the restock and what the page does under them. */}
      <Stack gap="1.5">
        <Flex align="center" gap="card">
          <IconButton
            size="xs"
            variant="ghost"
            aria-label={t("restockResolution.form.back", { id: request.id.toString() })}
            data-testid="reshipping-back"
            onClick={back}
          >
            <Icon as={ArrowLeft} boxSize="4" />
          </IconButton>
          <Heading size="md">{t("restockResolution.form.title")}</Heading>
        </Flex>
        {/* THE RESTOCK AS A BADGE, THEN WHAT SAVING DOES (owner, 2026-12-22) — on a phone one short line
            (a-phone-subtitle-is-one-short-line). */}
        <Flex align="center" gap="2" minW="0">
          <Badge size="md" variant="subtle" flexShrink={0} data-testid="reshipping-restock">
            {t("restockResolution.form.restockBadge", { id: request.id.toString() })}
          </Badge>
          <Text fontSize="sm" color="fg.muted" truncate={isMobile} minW="0">
            {t(isMobile ? "restockResolution.form.subtitleShort" : "restockResolution.form.subtitle")}
          </Text>
        </Flex>
        <NotImplementedSummary list={RESHIPPING_PENDING} />
      </Stack>

      {/*   2xl   [ Supplier · Barang 2fr ] [ Pengiriman 1fr ] [ Ringkasan · Catatan · Siap · Catat 22rem, sticky ]
            lg    [ Supplier · Barang · Pengiriman     ] [ Ringkasan · Catatan · Siap · Catat 22rem, sticky ]
            below Supplier · Barang · Pengiriman · Ringkasan · Catatan · Siap · Catat — one column
            phone Supplier · Barang · Pengiriman · Ringkasan · Catatan, and Catat at the screen's foot */}
      {columns === "three" ? (
        <Grid templateColumns="minmax(0, 2fr) minmax(0, 1fr) 22rem" gap="section" alignItems="start" data-testid="reshipping-columns" data-columns="3">
          {linesCard}
          {shippingCard}
          {saveColumn}
        </Grid>
      ) : columns === "two" ? (
        <Grid templateColumns="minmax(0, 1fr) 22rem" gap="section" alignItems="start" data-testid="reshipping-columns" data-columns="2">
          <Stack gap="section" minW="0">
            {linesCard}
            {shippingCard}
          </Stack>
          {saveColumn}
        </Grid>
      ) : (
        <Stack gap="section" data-testid="reshipping-columns" data-columns="1">
          {isMobile && supplierCard}
          {linesCard}
          {shippingCard}
          {saveColumn}
          {/* CATAT AND WHAT IT WAITS FOR, AT THE SCREEN'S FOOT on a phone (owner, 2026-12-22) — wherever the page is
              scrolled to, the tab bar giving way (PhoneFoot). */}
          {isMobile && <PhoneFoot testId="reshipping-foot">{saveBlock}</PhoneFoot>}
        </Stack>
      )}
    </Stack>
  );
}
