import { useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, Dialog, Field, Flex, HStack, Icon, Portal, Spinner, Stack, Text } from "@chakra-ui/react";
import { ArrowRightLeft } from "lucide-react";

import { rpcError } from "../../api/clients";
import { ReadyLine, type ReadyLineItem } from "../../components/feedback/ReadyLine";
import { toaster } from "../../components/feedback/Toaster";
import { QuantityInput } from "../../components/inputs/QuantityInput";
import { RadioPills } from "../../components/inputs/RadioPills";
import { ProductListItem } from "../../components/products/ProductListItem";
import { useIsMobile } from "../../layouts/shell";
import { type PickedRack, StockRackSelect } from "./StockRackSelect";
import { isWhole, units } from "./counts";
import { type RackStockRow, RACK_STOCK_LIMIT, useMoveRackStock, useRackStock } from "./queries";

/** What the dialog opens on: a RACK (move any of its goods) or one SKU (pick which of its racks it leaves). */
export type MoveFrom = { rack: PickedRack } | { sku: { id: bigint; name: string } };

interface Draft {
  good: string;
  broken: string;
}
const NOTHING: Draft = { good: "", broken: "" };

// MoveRackDialog — goods from one rack to another of the same warehouse (docs/business/stock_thoni/rack_flow.md "Pindah
// rak"). Staff name the racks, the SKU and how many; never a slot — the server takes the oldest first.
//
//   Pindah Rak dari A-02                      opened from a rack: everything on it, many SKU in one move
//   Ke rak * [B-02            ▾]
//   Isi A-02                    [Pindahkan Semua]
//   ▣ Kaos Polos · KP-01
//     Baik   38 di rak   [−] 10 [+]
//     Rusak   2 di rak   [−]  0 [+]           only when some are broken: good and broken are counted apart
//   ⓘ Belum diisi: rak tujuan          [Batal] [⇄ Pindahkan]
//
// Opened from a product it asks "Dari rak" first — the racks holding it — and lists that SKU alone.
export function MoveRackDialog({
  warehouseId,
  from,
  open,
  onOpenChange,
}: {
  warehouseId: bigint;
  from: MoveFrom;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const [pickedFrom, setPickedFrom] = useState("");
  const [pickedTo, setPickedTo] = useState<PickedRack>();
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  const stock = useRackStock({
    warehouseId,
    rackId: "rack" in from ? from.rack.id : 0n,
    skuId: "sku" in from ? from.sku.id : 0n,
    enabled: open,
  });
  const rows = stock.data?.rows ?? [];
  const hidden = (stock.data?.totalItems ?? 0) - rows.length;
  const move = useMoveRackStock();

  // From a product, one rack holding it leaves nothing to choose. A rack PICKED and emptied since is asked again: falling
  // back to the one left would move goods off a rack nobody chose.
  const origin: PickedRack | undefined =
    "rack" in from
      ? from.rack
      : rackOf(rows.find((r) => r.rackId.toString() === pickedFrom) ?? (!pickedFrom && rows.length === 1 ? rows[0] : undefined));
  // A re-read can make the destination the rack the goods are now on.
  const to = pickedTo?.id === origin?.id ? undefined : pickedTo;
  const lines = origin ? rows.filter((r) => r.rackId === origin.id) : [];

  // By rack AND product: a count typed for one rack never follows the product to another.
  const draftKey = (row: RackStockRow) => `${row.rackId}:${row.skuId}`;
  const draftOf = (row: RackStockRow) => drafts[draftKey(row)] ?? NOTHING;
  const edit = (row: RackStockRow, patch: Partial<Draft>) =>
    setDrafts((prev) => ({ ...prev, [draftKey(row)]: { ...(prev[draftKey(row)] ?? NOTHING), ...patch } }));

  const items = lines
    .map((row) => ({ row, good: units(draftOf(row).good), broken: units(draftOf(row).broken) }))
    .filter((i) => i.good + i.broken > 0);
  const total = items.reduce((sum, i) => sum + i.good + i.broken, 0);
  const over = items.filter((i) => BigInt(i.good) > i.row.good || BigInt(i.broken) > i.row.broken);

  const notWhole = lines.filter((r) => !isWhole(draftOf(r).good) || !isWhole(draftOf(r).broken));

  const missing: ReadyLineItem[] = [
    ...(origin ? [] : [{ id: "from", label: t("stock.move.missing.from") }]),
    ...(to ? [] : [{ id: "to", label: t("stock.move.missing.to") }]),
    ...(total > 0 ? [] : [{ id: "count", label: t("stock.move.missing.count") }]),
    ...notWhole.map((r) => ({ id: `whole-${r.skuId}`, label: t("stock.move.missing.whole", { name: r.name }) })),
    ...over.map((i) => ({ id: `over-${i.row.skuId}`, label: t("stock.move.missing.over", { name: i.row.name }) })),
  ];

  const everything = () =>
    setDrafts(
      Object.fromEntries(
        lines.map((r) => [draftKey(r), { good: r.good > 0n ? r.good.toString() : "", broken: r.broken > 0n ? r.broken.toString() : "" }]),
      ),
    );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (missing.length > 0 || !origin || !to || move.isPending) return;

    move.mutate(
      {
        warehouseId,
        fromRackId: origin.id,
        toRackId: to.id,
        items: items.map((i) => ({ skuId: i.row.skuId, good: BigInt(i.good), broken: BigInt(i.broken) })),
      },
      {
        onSuccess: () => {
          toaster.create({ type: "success", title: t("stock.move.done", { count: total, from: origin.name, to: to.name }) });
          onOpenChange(false);
        },
      },
    );
  }

  const quantity = (row: RackStockRow, kind: keyof Draft) => {
    const held = row[kind];
    return (
      <HStack gap="3" justify="space-between">
        <Text fontSize="sm" color={kind === "broken" ? "warning.fg" : undefined}>
          {t(`stock.move.${kind}`)}{" "}
          <Text as="span" color="fg.muted" data-testid={`move-held-${kind}-${row.productCode}`}>
            · {t("stock.move.held", { count: Number(held) })}
          </Text>
        </Text>
        <QuantityInput
          value={draftOf(row)[kind]}
          onChange={(value) => edit(row, { [kind]: value })}
          min={0}
          max={Number(held)}
          width="16"
          aria-label={t(`stock.move.${kind}Of`, { name: row.name })}
          testId={`move-${kind}-${row.productCode}`}
        />
      </HStack>
    );
  };

  function contents() {
    if (stock.isPending) return <Spinner colorPalette="brand" data-testid="move-loading" />;
    if (stock.isError) {
      return (
        <Text color="error.fg" data-testid="move-read-error">
          {rpcError(stock.error)}
        </Text>
      );
    }
    if (rows.length === 0) {
      return (
        <Text color="fg.muted" data-testid="move-empty">
          {t("rack" in from ? "stock.move.emptyRack" : "stock.move.emptySku")}
        </Text>
      );
    }

    return (
      <Stack gap="card">
        {"sku" in from && (
          <Field.Root required>
            <Field.Label>
              {t("stock.move.from")}
              <Field.RequiredIndicator />
            </Field.Label>
            <RadioPills
              value={origin?.id.toString() ?? ""}
              onChange={setPickedFrom}
              ariaLabel={t("stock.move.from")}
              testId="move-from"
              options={rows.map((r) => ({
                value: r.rackId.toString(),
                label: `${r.rackName} · ${t("stock.move.pcs", { count: Number(r.good + r.broken) })}`,
                testId: `move-from-${r.rackName}`,
              }))}
            />
          </Field.Root>
        )}

        <Field.Root required>
          <Field.Label>
            {t("stock.move.to")}
            <Field.RequiredIndicator />
          </Field.Label>
          <StockRackSelect
            warehouseId={warehouseId}
            value={to}
            onChange={setPickedTo}
            excludeRackId={origin?.id}
            ariaLabel={t("stock.move.to")}
            testId="move-to"
          />
        </Field.Root>

        {origin && (
          <Stack gap="field">
            <Flex justify="space-between" align="center" gap="3">
              <Text fontWeight="bold" fontSize="sm">
                {t("stock.move.contents", { name: origin.name })}
              </Text>
              <Button type="button" size="xs" variant="outline" onClick={everything} data-testid="move-everything">
                {t("stock.move.everything")}
              </Button>
            </Flex>
            {lines.map((row) => (
              <Box key={row.skuId.toString()} borderWidth="1px" borderRadius="md" p="3" data-testid={`move-line-${row.productCode}`}>
                <Stack gap="2">
                  <ProductListItem
                    product={{
                      id: row.skuId,
                      teamId: row.teamId,
                      productCode: row.productCode,
                      name: row.name,
                      defaultImageThumbnailUrl: row.imageUrl,
                    }}
                    teamName={row.ownerName}
                  />
                  {/* A typed count keeps its box after the units left, or nothing on screen could lower it. */}
                  {(row.good > 0n || draftOf(row).good !== "") && quantity(row, "good")}
                  {(row.broken > 0n || draftOf(row).broken !== "") && quantity(row, "broken")}
                </Stack>
              </Box>
            ))}
          </Stack>
        )}
        {/* shortcut: one page of RACK_STOCK_LIMIT, page or search it once a rack really holds more SKU, or a SKU lies on more racks. */}
        {hidden > 0 && (
          <Text fontSize="sm" color="warning.fg" data-testid="move-hidden">
            {t("stock.move.hidden", { count: hidden, shown: RACK_STOCK_LIMIT })}
          </Text>
        )}
      </Stack>
    );
  }

  return (
    <Dialog.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} size={isMobile ? "full" : "md"} scrollBehavior="inside">
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="move-rack-dialog">
            <form onSubmit={submit} style={{ display: "contents" }}>
              <Dialog.Header>
                <Dialog.Title>
                  {"rack" in from ? t("stock.move.titleRack", { name: from.rack.name }) : t("stock.move.titleSku", { name: from.sku.name })}
                </Dialog.Title>
              </Dialog.Header>

              <Dialog.Body>
                <Stack gap="card">
                  {/* ALL OR NOTHING: a refusal means nothing moved. */}
                  {move.isError && (
                    <Alert.Root status="error" data-testid="move-refused">
                      <Alert.Indicator />
                      <Alert.Content>
                        <Alert.Title>{t("stock.move.refused")}</Alert.Title>
                        <Alert.Description>{rpcError(move.error)}</Alert.Description>
                      </Alert.Content>
                    </Alert.Root>
                  )}
                  {contents()}
                </Stack>
              </Dialog.Body>

              <Dialog.Footer justifyContent="space-between" flexWrap="wrap">
                {rows.length > 0 ? (
                  <ReadyLine missing={missing} readyLabel={t("stock.move.ready", { count: total })} testId="move-state" />
                ) : (
                  <span />
                )}
                <HStack gap="2" ms="auto">
                  <Button type="button" variant="outline" colorPalette="gray" onClick={() => onOpenChange(false)}>
                    {t("stock.move.cancel")}
                  </Button>
                  <Button
                    type="submit"
                    colorPalette="brand"
                    disabled={missing.length > 0}
                    loading={move.isPending}
                    data-testid="submit-move"
                  >
                    <Icon as={ArrowRightLeft} boxSize="4" />
                    {t("stock.move.submit")}
                  </Button>
                </HStack>
              </Dialog.Footer>
            </form>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

const rackOf = (row: RackStockRow | undefined): PickedRack | undefined => row && { id: row.rackId, name: row.rackName };
