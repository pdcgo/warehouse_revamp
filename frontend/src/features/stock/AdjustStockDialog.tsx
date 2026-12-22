import { useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Box,
  Button,
  Dialog,
  Field,
  Flex,
  HStack,
  Icon,
  IconButton,
  Portal,
  Spinner,
  Stack,
  Text,
  Textarea,
} from "@chakra-ui/react";
import { ClipboardCheck, X } from "lucide-react";

import { rpcError } from "../../api/clients";
import { FilterSearch } from "../../components/chrome/FilterBar";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { ReadyLine, type ReadyLineItem } from "../../components/feedback/ReadyLine";
import { toaster } from "../../components/feedback/Toaster";
import { CharCount } from "../../components/inputs/CharCount";
import { QuantityInput } from "../../components/inputs/QuantityInput";
import { RadioPills } from "../../components/inputs/RadioPills";
import { ProductListItem } from "../../components/products/ProductListItem";
import { AdjustmentType } from "../../gen/warehouse/stock/v1/adjustment_pb";
import { useIsMobile } from "../../layouts/shell";
import { PhotoPick } from "../restock/PhotoPick";
import { type DoorPhoto, keptPhoto, photoUploading } from "../restock/doorPhoto";
import { AddFoundSku } from "./AddFoundSku";
import { type PickedRack, StockRackSelect } from "./StockRackSelect";
import { isWhole, units } from "./counts";
import { RACK_STOCK_LIMIT, type StockSkuRow, useAdjustStock, useRackStock } from "./queries";

/** What the dialog opens on: a RACK (any of its goods) or one SKU (say which rack). */
export type AdjustFrom = { rack: PickedRack } | { sku: StockSkuRow };

type Kind = "broken" | "lost" | "found";
const KINDS: Kind[] = ["broken", "lost", "found"];
const TYPE = { broken: AdjustmentType.BROKEN, lost: AdjustmentType.LOST, found: AdjustmentType.FOUND };

interface Draft {
  count: string;
  notes: string;
  photo: DoorPhoto | null;
}
const NOTHING: Draft = { count: "", notes: "", photo: null };
const MAX_NOTE = 200;

/** A product being counted. `max` is what the rack holds in good units; found goods have no ceiling. */
interface Line {
  key: string;
  skuId: bigint;
  teamId: bigint;
  productCode: string;
  name: string;
  ownerName: string;
  imageUrl: string;
  max?: bigint;
}

// AdjustStockDialog — goods on a rack turned out broken, lost, or found again (docs/business/stock_thoni/
// adjustment_flow.md). The admin names the rack, the product and how many, never a slot: the server takes the oldest
// first, and gives found goods the price of the oldest loss.
//
//   Sesuaikan Stok di A-01
//   Yang terjadi *           (● Rusak) (○ Hilang) (○ Ketemu)
//   Simpan barang rusak di * [A-01            ▾]      broken only: starts on the same rack
//   [🔍 Cari nama atau kode produk]                    from a rack: hides lines, a typed count still counts
//   ▣ Kaos Polos · KP-01
//     Rusak · 60 baik di rak            [−] 1 [+]
//     [Catatan] [📷 Foto]                             once a count is typed
//   ⓘ Belum diisi: jumlah             [Batal] [✓ Catat]     Catat reads it all back first
//
// Found goods may never have been on that rack, so from a rack they are searched for and added; from a product the rack
// is picked among ALL of the warehouse's.
export function AdjustStockDialog({
  warehouseId,
  from,
  open,
  onOpenChange,
}: {
  warehouseId: bigint;
  from: AdjustFrom;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const [kind, setKind] = useState<Kind>("broken");
  const [pickedFrom, setPickedFrom] = useState("");
  const [foundOn, setFoundOn] = useState<PickedRack>();
  const [keptOn, setKeptOn] = useState<PickedRack>();
  const [found, setFound] = useState<StockSkuRow[]>([]);
  // Another kind starts the lines over. The round is in every line's key, so a photo still uploading for the old kind
  // lands on a line nobody reads.
  const [round, setRound] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  const stock = useRackStock({
    warehouseId,
    rackId: "rack" in from ? from.rack.id : 0n,
    skuId: "sku" in from ? from.sku.skuId : 0n,
    enabled: open,
  });
  const adjust = useAdjustStock();

  const [confirming, setConfirming] = useState(false);
  const [search, setSearch] = useState("");

  // A change answers a refusal: the red box goes, and the form says it is ready again.
  const changing =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      if (adjust.isError) adjust.reset();
      set(value);
    };

  const draftOf = (key: string) => drafts[key] ?? NOTHING;
  const edit = (key: string, patch: Partial<Draft>) =>
    changing(setDrafts)((prev) => ({ ...prev, [key]: { ...(prev[key] ?? NOTHING), ...patch } }));

  const rowKey = (r: { rackId: bigint; skuId: bigint }) => `${round}:${r.rackId}:${r.skuId}`;

  // Only good units break or go missing here. A typed line stays after its units left, or nothing could lower it.
  const rows = (stock.data?.rows ?? []).filter((r) => r.good > 0n || draftOf(rowKey(r)).count !== "");
  const hidden = (stock.data?.totalItems ?? 0) - (stock.data?.rows.length ?? 0);

  // From a product, one rack holding it leaves nothing to choose. A rack PICKED and emptied since is asked again.
  const holding =
    rows.find((r) => r.rackId.toString() === pickedFrom) ?? (!pickedFrom && rows.length === 1 ? rows[0] : undefined);
  const rack: PickedRack | undefined =
    "rack" in from ? from.rack : kind === "found" ? foundOn : holding && { id: holding.rackId, name: holding.rackName };
  const brokenRack = keptOn ?? rack;

  const lines: Line[] =
    kind === "found"
      ? ("sku" in from ? [from.sku] : found).map((s) => ({ ...s, key: `${round}:found:${s.skuId}` }))
      : rows.filter((r) => r.rackId === rack?.id).map((r) => ({ ...r, key: rowKey(r), max: r.good }));

  const items = lines.map((line) => ({ line, count: units(draftOf(line.key).count) })).filter((i) => i.count > 0);
  const total = items.reduce((sum, i) => sum + i.count, 0);

  // Only what is DRAWN: a line the search hides keeps its count, and is recorded with the rest.
  const term = search.trim().toLowerCase();
  const shown = lines.filter((l) => l.name.toLowerCase().includes(term) || l.productCode.toLowerCase().includes(term));

  const isOver = (line: Line) => line.max !== undefined && BigInt(units(draftOf(line.key).count)) > line.max;
  const notWhole = lines.filter((l) => !isWhole(draftOf(l.key).count));

  const missing: ReadyLineItem[] = [
    ...(rack ? [] : [{ id: "rack", label: t("stock.adjust.missing.rack") }]),
    // "1.5" is not a missing count: the line names what is wrong with it instead.
    ...(total > 0 || notWhole.length > 0 ? [] : [{ id: "count", label: t("stock.adjust.missing.count") }]),
    ...notWhole.map((l) => ({ id: `whole-${l.skuId}`, label: t("stock.move.missing.whole", { name: l.name }) })),
    ...items
      .filter((i) => isOver(i.line))
      .map((i) => ({ id: `over-${i.line.skuId}`, label: t("stock.move.missing.over", { name: i.line.name }) })),
    ...items
      .filter((i) => kind === "broken" && photoUploading(draftOf(i.line.key).photo))
      .map((i) => ({ id: `photo-${i.line.skuId}`, label: t("stock.adjust.missing.photo", { name: i.line.name }) })),
  ];

  function submit(event: FormEvent) {
    event.preventDefault();
    if (missing.length === 0) setConfirming(true);
  }

  // Refused, the confirmation closes and the form says why.
  async function record() {
    if (!rack) return;

    try {
      await adjust.mutateAsync({
        warehouseId,
        type: TYPE[kind],
        rackId: rack.id,
        brokenRackId: kind === "broken" ? (brokenRack ?? rack).id : 0n,
        items: items.map(({ line, count }) => {
          const draft = draftOf(line.key);
          return {
            skuId: line.skuId,
            count: BigInt(count),
            notes: (kind !== "found" && draft.notes.trim()) || undefined,
            imageOfProofUrl: (kind === "broken" && keptPhoto(draft.photo)) || undefined,
          };
        }),
      });
    } catch {
      return; // shown from adjust.error
    }
    toaster.create({ type: "success", title: t(`stock.adjust.done.${kind}`, { count: total, rack: rack.name }) });
    onOpenChange(false);
  }

  const lineCard = (line: Line) => {
    const draft = draftOf(line.key);
    return (
      <Box key={line.key} borderWidth="1px" borderRadius="md" p="3" data-testid={`adjust-line-${line.productCode}`}>
        <Stack gap="2">
          <Flex gap="2" align="flex-start">
            <Box flex="1" minW="0">
              <ProductListItem
                product={{
                  id: line.skuId,
                  teamId: line.teamId,
                  productCode: line.productCode,
                  name: line.name,
                  defaultImageThumbnailUrl: line.imageUrl,
                }}
                teamName={line.ownerName}
              />
            </Box>
            {kind === "found" && "rack" in from && (
              <IconButton
                type="button"
                size="xs"
                variant="ghost"
                aria-label={t("stock.adjust.remove", { name: line.name })}
                data-testid={`adjust-remove-${line.productCode}`}
                onClick={() => {
                  setFound((prev) => prev.filter((s) => s.skuId !== line.skuId));
                  edit(line.key, NOTHING);
                }}
              >
                <Icon as={X} boxSize="4" />
              </IconButton>
            )}
          </Flex>
          <Field.Root invalid={isOver(line)}>
            <HStack gap="3" justify="space-between" w="full">
              <Text fontSize="sm">
                {t(`stock.adjust.kind.${kind}`)}
                {line.max !== undefined && (
                  <Text as="span" color="fg.muted" data-testid={`adjust-held-${line.productCode}`}>
                    {" "}
                    · {t("stock.adjust.held", { count: Number(line.max) })}
                  </Text>
                )}
              </Text>
              <QuantityInput
                value={draft.count}
                onChange={(count) => edit(line.key, { count })}
                min={0}
                max={line.max === undefined ? undefined : Number(line.max)}
                // 99 typed for 9 on a rack of 60 must not settle as 60: it cannot be taken back.
                clampOnBlur={false}
                width="16"
                aria-label={t("stock.adjust.countOf", { name: line.name })}
                testId={`adjust-count-${line.productCode}`}
              />
            </HStack>
            <Field.ErrorText data-testid={`adjust-over-${line.productCode}`}>
              {t("stock.adjust.over", { count: Number(line.max ?? 0n) })}
            </Field.ErrorText>
          </Field.Root>
          {kind !== "found" && units(draft.count) > 0 && (
            <Field.Root>
              <Field.Label>
                {t("stock.placement.notes")}{" "}
                <Text as="span" color="fg.subtle" fontWeight="normal">
                  {t("stock.placement.optional")}
                </Text>
              </Field.Label>
              <Textarea
                rows={2}
                autoresize
                maxLength={MAX_NOTE}
                value={draft.notes}
                placeholder={t(`stock.adjust.notesPlaceholder.${kind}`)}
                data-testid={`adjust-notes-${line.productCode}`}
                onChange={(e) => edit(line.key, { notes: e.target.value })}
              />
              <CharCount value={draft.notes} max={MAX_NOTE} testId={`adjust-notes-count-${line.productCode}`} />
            </Field.Root>
          )}
          {kind === "broken" && units(draft.count) > 0 && (
            <PhotoPick
              value={draft.photo}
              onChange={(photo) => edit(line.key, { photo })}
              uploadTo={warehouseId}
              crop
              alt={t("stock.placement.photoAlt")}
              testId={`adjust-photo-${line.productCode}`}
            />
          )}
        </Stack>
      </Box>
    );
  };

  function takenFromARack() {
    if (stock.isPending) return <Spinner colorPalette="brand" data-testid="adjust-loading" />;
    if (stock.isError) {
      return (
        <Text color="error.fg" data-testid="adjust-read-error">
          {rpcError(stock.error)}
        </Text>
      );
    }
    if (rows.length === 0 && hidden === 0) {
      return (
        <Text color="fg.muted" data-testid="adjust-empty">
          {t("rack" in from ? "stock.adjust.emptyRack" : "stock.adjust.emptySku")}
        </Text>
      );
    }

    return (
      <>
        {"sku" in from && (
          <Field.Root required>
            <Field.Label>
              {t("stock.adjust.rack")}
              <Field.RequiredIndicator />
            </Field.Label>
            <RadioPills
              value={rack?.id.toString() ?? ""}
              onChange={changing(setPickedFrom)}
              ariaLabel={t("stock.adjust.rack")}
              testId="adjust-from"
              options={rows.map((r) => ({
                value: r.rackId.toString(),
                label: `${r.rackName} · ${t("stock.move.pcs", { count: Number(r.good) })}`,
                testId: `adjust-from-${r.rackName}`,
              }))}
            />
          </Field.Root>
        )}
        {kind === "broken" && rack && (
          <Field.Root required>
            <Field.Label>
              {t("stock.adjust.brokenRack")}
              <Field.RequiredIndicator />
            </Field.Label>
            <StockRackSelect
              warehouseId={warehouseId}
              value={brokenRack}
              onChange={changing(setKeptOn)}
              clearable={false}
              ariaLabel={t("stock.adjust.brokenRack")}
              testId="adjust-broken-rack"
            />
            <Field.HelperText>{t("stock.adjust.brokenRackHelp")}</Field.HelperText>
          </Field.Root>
        )}
        {"rack" in from && (
          // A scanner ends a code with Enter, which would send the form.
          <Box onKeyDown={(e) => e.key === "Enter" && e.target instanceof HTMLInputElement && e.preventDefault()}>
            <FilterSearch
              full
              value={search}
              onChange={setSearch}
              placeholder={t("stock.rackDetail.shelf.search")}
              testId="adjust-search"
            />
          </Box>
        )}
        {("rack" in from ? shown : lines).map(lineCard)}
        {"rack" in from && shown.length === 0 && (
          <Text color="fg.muted" data-testid="adjust-search-none">
            {t("stock.adjust.addEmpty")}
          </Text>
        )}
        {/* shortcut: one page of RACK_STOCK_LIMIT, and the search reads only that page; search on the server (`q`) once a
            rack really holds more SKU. */}
        {hidden > 0 && (
          <Text fontSize="sm" color="warning.fg" data-testid="adjust-hidden">
            {t("stock.move.hidden", { count: hidden, shown: RACK_STOCK_LIMIT })}
          </Text>
        )}
      </>
    );
  }

  const foundAgain = () => (
    <>
      {"sku" in from ? (
        <Field.Root required>
          <Field.Label>
            {t("stock.adjust.foundRack")}
            <Field.RequiredIndicator />
          </Field.Label>
          <StockRackSelect
            warehouseId={warehouseId}
            value={foundOn}
            onChange={changing(setFoundOn)}
            ariaLabel={t("stock.adjust.foundRack")}
            testId="adjust-found-rack"
          />
        </Field.Root>
      ) : (
        // Not `required`: the search empties after every pick, and the browser would hold the form back for it.
        <Field.Root>
          <Field.Label>{t("stock.adjust.add")}</Field.Label>
          <AddFoundSku
            warehouseId={warehouseId}
            taken={found.map((s) => s.skuId)}
            onAdd={(row) => changing(setFound)((prev) => [...prev, row])}
          />
        </Field.Root>
      )}
      {lines.map(lineCard)}
      <Text fontSize="sm" color="fg.muted">
        {t("stock.adjust.foundHelp")}
      </Text>
    </>
  );

  return (
    <>
      <Dialog.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} size={isMobile ? "full" : "md"} scrollBehavior="inside">
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content data-testid="adjust-stock-dialog">
              <form onSubmit={submit} style={{ display: "contents" }}>
                <Dialog.Header>
                  <Dialog.Title>
                    {"rack" in from
                      ? t("stock.adjust.titleRack", { name: from.rack.name })
                      : t("stock.adjust.titleSku", { name: from.sku.name })}
                  </Dialog.Title>
                </Dialog.Header>

                <Dialog.Body>
                  <Stack gap="card">
                    {/* ALL OR NOTHING: a refusal means nothing was recorded. */}
                    {adjust.isError && (
                      <Alert.Root status="error" data-testid="adjust-refused">
                        <Alert.Indicator />
                        <Alert.Content>
                          <Alert.Title>{t("stock.adjust.refused")}</Alert.Title>
                          <Alert.Description>{rpcError(adjust.error)}</Alert.Description>
                        </Alert.Content>
                      </Alert.Root>
                    )}
                    <Field.Root required>
                      <Field.Label>
                        {t("stock.adjust.what")}
                        <Field.RequiredIndicator />
                      </Field.Label>
                      <RadioPills
                        value={kind}
                        onChange={changing((next: Kind) => {
                          setKind(next);
                          setRound((n) => n + 1);
                        })}
                        ariaLabel={t("stock.adjust.what")}
                        testId="adjust-kind"
                        options={KINDS.map((k) => ({
                          value: k,
                          label: t(`stock.adjust.kind.${k}`),
                          testId: `adjust-kind-${k}`,
                        }))}
                      />
                    </Field.Root>
                    {kind === "found" ? foundAgain() : takenFromARack()}
                    <Text fontSize="sm" color="fg.muted" data-testid="adjust-final">
                      {t("stock.adjust.final")}
                    </Text>
                  </Stack>
                </Dialog.Body>

                <Dialog.Footer justifyContent="space-between" flexWrap="wrap">
                  {!adjust.isError && (
                    <ReadyLine missing={missing} readyLabel={t("stock.adjust.ready", { count: total })} testId="adjust-state" />
                  )}
                  <HStack gap="2" ms="auto">
                    <Button type="button" variant="outline" colorPalette="gray" onClick={() => onOpenChange(false)}>
                      {t("stock.move.cancel")}
                    </Button>
                    <Button
                      type="submit"
                      colorPalette="brand"
                      disabled={missing.length > 0}
                      loading={adjust.isPending}
                      data-testid="submit-adjust"
                    >
                      <Icon as={ClipboardCheck} boxSize="4" />
                      {t("stock.adjust.submit")}
                    </Button>
                  </HStack>
                </Dialog.Footer>
              </form>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
      {/* It cannot be undone, so it is read back once before it counts (penyesuaian-dibaca-ulang-sebelum-dicatat). */}
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("stock.adjust.confirm.title")}
        dismissLabel={t("stock.adjust.confirm.back")}
        confirmLabel={t("stock.adjust.submit")}
        destructive={false}
        onConfirm={record}
      >
        <Stack gap="2" data-testid="adjust-summary">
          <Text>{t(`stock.adjust.confirm.${kind}`, { rack: rack?.name, kept: brokenRack?.name })}</Text>
          {items.map(({ line, count }) => (
            <HStack key={line.key} justify="space-between" align="flex-start" gap="3">
              <Text minW="0">
                {line.name}{" "}
                <Text as="span" color="fg.muted">
                  {line.productCode}
                </Text>
              </Text>
              <Text fontWeight="bold" flexShrink={0}>
                {t("stock.move.pcs", { count })}
              </Text>
            </HStack>
          ))}
        </Stack>
        <Text fontSize="sm" color="fg.muted">
          {t("stock.adjust.final")}
        </Text>
      </ConfirmDialog>
    </>
  );
}
