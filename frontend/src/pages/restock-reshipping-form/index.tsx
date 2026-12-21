import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Box,
  Button,
  Card,
  Field,
  Flex,
  Grid,
  Heading,
  Icon,
  IconButton,
  Input,
  Separator,
  SimpleGrid,
  Stack,
  Text,
} from "@chakra-ui/react";
import { ArrowLeft, Plus, Trash2, Truck } from "lucide-react";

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
import { restockLabel } from "../../features/restock/restockLabel";
import { useProductsByIds } from "../../features/products/queries";
import { ProductListItem } from "../../components/products/ProductListItem";
import { ProductSelect } from "../../components/products/ProductSelect";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { QuantityInput } from "../../components/inputs/QuantityInput";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { ReadyLine } from "../../components/feedback/ReadyLine";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { cameFrom } from "../../lib/cameFrom";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { useIsMobile } from "../../layouts/shell";
import { useRecordResolution } from "../../features/restockResolution/queries";
import { NoteField } from "../../features/restockResolution/ResolutionSection";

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

// RECORDING A `reshipping` — the supplier sends the goods again — and its INBOUND custom shipment, in ONE step
// (a-suppliers-reshipping-comes-in-as-a-custom-shipment, 🔄 *"A"* — who creates it and when): RestockResolutionCreate
// with type RESHIPPING and its `reshipping` parcel, under the form's one key (a double tap is refused, never recorded
// twice). Reached from the restock's *Catat Resolusi → Kirim Ulang* (route `/inventories/restock/:requestId/reshipping`).
//
//   ← Restok #503                                    Kiriman Ulang dari Supplier
//   Barang yang dikirim ulang                         the lines — product, count, price, typed by the seller; opened on
//     Beras Pandan Wangi 5kg   [ 3 ]  [Rp 65.000]  ×  the restock's problem lines at their unit price (the build's
//     ＋ Tambah Baris                                 default), each free to change — another product, another price
//                                                    (🔄 *"B"*: the price values the stock, moves no money)
//   Pengiriman   Gudang [Gudang Pusat ▾]  Kurir [JNE ▾]  Resi [ ]   the warehouse opens on the restock's; the resi may
//                                                    follow until Tiba
//   Catatan resolusi                                 what was agreed
//   ✓ Siap dicatat                     [Catat Kiriman Ulang]
//
// THE SCREEN RULES (context_decision.md), AND THE RESTOCK FORM'S SHAPE — the page rises in; the top arrow and the title
// on one row; the lines are rows of their card, a rule between them, each with its product's picture and a SKU that
// copies; a line's count and price share a row under the product on a phone; every typed field shows an example and a
// limited one its count; a page's buttons are the theme's size; from `lg` the note, the ready line and the save stand
// in a column that sticks beside the cards.
//
// The supplier is the server's pick (0 = the one supplier every restock line names); the subtitle names it the same way.
// A page, as the outbound parcel's Paket Baru is: a dialog cannot carry its lines and its pickers.
export function RestockReshippingFormPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { requestId } = useParams();
  const { current } = useTeam();
  const isMobile = useIsMobile();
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
  const { suppliers } = useLineSuppliers(teamId, request?.items ?? []);

  const [lines, setLines] = useState<LineDraft[] | null>(null);
  const [warehouseId, setWarehouseId] = useState(0n);
  const [courierId, setCourierId] = useState(0n);
  const [resi, setResi] = useState("");
  const [note, setNote] = useState("");

  // Opened on the restock's problem: one line per product the supplier still owes, at the line's unit price.
  const opening = useMemo<LineDraft[]>(
    () =>
      (request?.items ?? [])
        .filter((item) => owedOf(item, lost) > 0n)
        .map((item) => ({
          key: nextKey(),
          productId: item.productId,
          productCode: item.productCode,
          name: item.name,
          count: owedOf(item, lost).toString(),
          price: String(Math.round(unitGoods(item.total, item.count))),
        })),
    [request, lost],
  );
  const draft = lines ?? opening;
  // The lines' pictures, in one read (a-product-line-shows-its-picture) — decoration: a failed read leaves the placeholder.
  const coverIds = useMemo(() => [...new Set(draft.map((l) => l.productId).filter((pid) => pid > 0n))], [draft]);
  const covers = useProductsByIds({ teamId, productIds: coverIds });
  const warehouse = warehouseId > 0n ? warehouseId : (request?.warehouseId ?? 0n);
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
  const firstSupplier = request.items.find((i) => i.supplierId > 0n)?.supplierId ?? 0n;
  const supplierName = suppliers[firstSupplier.toString()]?.name ?? t("restockResolution.inbound.supplierUnknown");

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
          // The server's pick: the one supplier every restock line names.
          supplierId: 0n,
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

  const linesCard = (
    <Card.Root>
      <Card.Header>
        <Card.Title>{t("restockResolution.form.lines")}</Card.Title>
        <Card.Description>{t("restockResolution.form.linesHint")}</Card.Description>
      </Card.Header>
      <Card.Body>
        <Stack gap="card">
          {/* THE LINES ARE ROWS OF THIS CARD, a rule between them — never a card inside a card. */}
          <Stack gap="card" separator={<Separator />}>
            {draft.map((line) => {
              const cover = covers.data?.get(line.productId.toString());
              const remove = (
                <IconButton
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
              const numbers = (
                <>
                  <Field.Root w={isMobile ? "full" : "auto"} required>
                    <Field.Label>
                      {t("restockResolution.form.count")}
                      <Field.RequiredIndicator />
                    </Field.Label>
                    <QuantityInput
                      value={line.count}
                      onChange={(v) => setLine(line.key, { count: v })}
                      min={1}
                      width={isMobile ? "full" : "16"}
                      testId={`reshipping-count-${line.productId}`}
                    />
                  </Field.Root>
                  <Field.Root w={isMobile ? "full" : "11rem"} required>
                    <Field.Label>
                      {t("restockResolution.form.price")}
                      <Field.RequiredIndicator />
                    </Field.Label>
                    <CurrencyInput value={line.price} onChange={(v) => setLine(line.key, { price: v })} data-testid={`reshipping-price-${line.productId}`} />
                  </Field.Root>
                </>
              );
              // A line opened on the restock's problem names its product; a line added picks one (the live picker).
              // Another product = remove the line, add one.
              const product =
                line.productId > 0n ? (
                  <Box flex="1" minW="0" data-testid={`reshipping-product-${line.productId}`}>
                    <ProductListItem
                      product={{
                        id: line.productId,
                        productCode: line.productCode,
                        name: line.name,
                        defaultImageUrl: line.imageUrl ?? cover?.defaultImageUrl,
                        defaultImageThumbnailUrl: line.thumbnailUrl ?? cover?.defaultImageThumbnailUrl,
                      }}
                      productCodeCopyable
                    />
                  </Box>
                ) : (
                  <Field.Root flex="1" minW="0" required>
                    <Field.Label>
                      {t("restock.detail.product")}
                      <Field.RequiredIndicator />
                    </Field.Label>
                    <Box w="full">
                      <ProductSelect
                        teamId={teamId}
                        value={line.productId}
                        placeholder={t("restockResolution.form.pickProduct")}
                        onChange={(p) =>
                          setLine(
                            line.key,
                            p
                              ? {
                                  productId: p.id,
                                  productCode: p.productCode,
                                  name: p.name,
                                  imageUrl: p.defaultImageUrl,
                                  thumbnailUrl: p.defaultImageThumbnailUrl,
                                }
                              : { productId: 0n, productCode: "", name: "" },
                          )
                        }
                      />
                    </Box>
                  </Field.Root>
                );

              // ON A PHONE the product takes the row with its bin, the count and the price share the one under it
              // (a-phone-reads-each-line-as-a-block).
              return isMobile ? (
                <Stack key={line.key} gap="card" data-testid={`reshipping-line-${line.productId}`}>
                  <Flex gap="2" align={line.productId > 0n ? "center" : "flex-end"}>
                    {product}
                    {remove}
                  </Flex>
                  <SimpleGrid columns={2} gap="card">
                    {numbers}
                  </SimpleGrid>
                </Stack>
              ) : (
                <Flex key={line.key} gap="card" align={line.productId > 0n ? "center" : "flex-end"} data-testid={`reshipping-line-${line.productId}`}>
                  {product}
                  {numbers}
                  <Box pt={line.productId > 0n ? "6" : undefined}>{remove}</Box>
                </Flex>
              );
            })}
          </Stack>
          <Button
            variant="outline"
            alignSelf="flex-start"
            data-testid="reshipping-add-line"
            onClick={() => setLines([...draft, { key: nextKey(), productId: 0n, productCode: "", name: "", count: "1", price: "" }])}
          >
            <Icon as={Plus} boxSize="4" />
            {t("restockResolution.form.addLine")}
          </Button>
        </Stack>
      </Card.Body>
    </Card.Root>
  );

  const shippingCard = (
    <Card.Root>
      <Card.Header>
        <Card.Title>{t("restockResolution.form.shipping")}</Card.Title>
      </Card.Header>
      <Card.Body>
        <Flex gap="card" wrap="wrap" align="flex-start">
          <Field.Root required flex="1" minW={{ base: "full", md: "14rem" }}>
            <Field.Label>
              {t("restockResolution.form.warehouse")}
              <Field.RequiredIndicator />
            </Field.Label>
            <Box w="full" data-testid="reshipping-warehouse">
              {/* Warehouses only, so the pick is the name alone (a-one-type-picker-shows-the-name-alone). */}
              <TeamSelect value={warehouse > 0n ? warehouse : undefined} teamType={TeamType.WAREHOUSE} showType={false} onChange={setWarehouseId} />
            </Box>
            <Field.HelperText>{t("restockResolution.form.warehouseHint")}</Field.HelperText>
          </Field.Root>
          <Field.Root required flex="1" minW={{ base: "full", md: "12rem" }}>
            <Field.Label>
              {t("restock.detail.courier")}
              <Field.RequiredIndicator />
            </Field.Label>
            <Box w="full" data-testid="reshipping-courier">
              <ShipmentChannelSelect value={courierId} onChange={setCourierId} />
            </Box>
          </Field.Root>
          <Field.Root flex="1" minW={{ base: "full", md: "12rem" }}>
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
        </Flex>
      </Card.Body>
    </Card.Root>
  );

  // THE NOTE OVER THE SAVE, as the restock form's (the-note-sits-over-buat-restok) — and READY, OR THE ONE THING IT WAITS
  // FOR, one line over the button (a-save-button-says-what-it-waits-for). From `lg` the column sticks beside the cards.
  const saveColumn = (
    <Stack gap="section" minW="0" position={{ lg: "sticky" }} top="page" data-testid="reshipping-save-column">
      <Card.Root>
        <Card.Body>
          <NoteField value={note} onChange={setNote} testId="reshipping-note" />
        </Card.Body>
      </Card.Root>
      <Stack gap="2">
        <ReadyLine missing={missing} readyLabel={t("restockResolution.form.ready")} testId="reshipping-ready" />
        <Button colorPalette="brand" disabled={missing.length > 0} loading={record.isPending} data-testid="reshipping-save" onClick={() => void save()}>
          <Icon as={Truck} boxSize="4" />
          {t("restockResolution.form.save")}
        </Button>
      </Stack>
    </Stack>
  );

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared). It fills the canvas, as the restock
    // form does.
    <Stack gap="section" animationStyle="enter" data-testid="reshipping-form">
      {/* THE TOP ARROW AND THE TITLE ON ONE ROW, as the restock form's; what the page does under them. */}
      <Stack gap="1">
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
        {/* ON A PHONE ONE LINE — a shorter sentence, not the long one cut (owner, 2026-12-21, a-phone-subtitle-is-one-short-line). */}
        <Text fontSize="sm" color="fg.muted" truncate={isMobile}>
          {t(
            isMobile
              ? lost
                ? "restockResolution.form.subtitleLostShort"
                : "restockResolution.form.subtitleShort"
              : lost
                ? "restockResolution.form.subtitleLost"
                : "restockResolution.form.subtitle",
            { id: request.id.toString(), supplier: supplierName },
          )}
        </Text>
      </Stack>

      {/*   lg    [ Barang · Pengiriman           ] [ Catatan · Siap · Catat  22rem, sticky ]
            below Barang · Pengiriman · Catatan · Siap · Catat — one column */}
      <Grid templateColumns={{ base: "minmax(0, 1fr)", lg: "minmax(0, 1fr) 22rem" }} gap="section" alignItems="start">
        <Stack gap="section" minW="0">
          {linesCard}
          {shippingCard}
        </Stack>
        {saveColumn}
      </Grid>
    </Stack>
  );
}
