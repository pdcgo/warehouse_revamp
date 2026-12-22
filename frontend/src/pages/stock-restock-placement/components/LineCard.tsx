import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, Card, Field, Flex, Grid, HStack, Icon, IconButton, Spacer, Stack, Text, Textarea } from "@chakra-ui/react";
import { LayoutGrid, PackageCheck, PackageMinus, PackageX, Plus, Trash2 } from "lucide-react";

import { QuantityInput } from "../../../components/inputs/QuantityInput";
import { ProductListItem } from "../../../components/products/ProductListItem";
import { PhotoPick } from "../../../features/restock/PhotoPick";
import { FLASH_ON_LANDING } from "../../../lib/useScrollSpy";
import { formatRupiah } from "../../../lib/money";
import type { RestockItem } from "../../../gen/warehouse/stock/v1/restock_pb";
import { type LineDraft, type LineState, type PlaceRow, type RowKind, newRow } from "../draft";
import { PcsMark } from "./PcsMark";
import { StockRackSelect } from "../../../features/stock/StockRackSelect";

/** Side by side when the lines column has the room for a rack picker beside the product; stacked below that. */
export const lineLayout = (columnWidth: number) => (columnWidth >= 640 ? "two" : "stack");

const KIND: Record<RowKind, { tone: string; icon: typeof PackageCheck }> = {
  good: { tone: "success", icon: PackageCheck },
  broken: { tone: "error", icon: PackageX },
  lost: { tone: "warning", icon: PackageMinus },
};

/** A broken or lost row's note — free text, optional. */
const MAX_NOTE = 200;

// ONE LINE OF THE ARRIVED RESTOCK, in the accept page's look: WHAT IT IS (and what it came to) · WHERE IT GOES.
//
//   good    → a rack of this warehouse        (SlotPlacement)
//   broken  → a rack, notes, a photo          (BrokenSlotPlacement — the photo is picked, not sent yet)
//   lost    → no rack, notes                  (LostSlotPlacement)
//
// The rows add up to exactly what was sent (restock_flow.md: "jumlah setiap item harus sama dengan saat restock dibuat").
// The first row holds the remainder until it is typed into, so a split reads "how many go elsewhere".
export function LineCard({
  item,
  name,
  productCode,
  imageUrl,
  thumbnailUrl,
  unitCosts,
  warehouseId,
  draft,
  st,
  layout,
  photoMark,
  update,
}: {
  item: RestockItem;
  name: string;
  productCode: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  /** What the placement freezes per unit — floor(total / count), shipping and extra shipping over every unit. */
  unitCosts: { price: bigint; shipping: bigint; additional: bigint };
  warehouseId: bigint;
  draft: LineDraft;
  st: LineState;
  layout: "two" | "stack";
  photoMark: ReactNode;
  update: (fn: (d: LineDraft) => LineDraft) => void;
}) {
  const { t } = useTranslation();
  const p = "stock.placement";
  const id = item.id;

  function patchRow(index: number, patch: Partial<PlaceRow>) {
    update((d) => ({
      ...d,
      // Typing into the first row's count takes it over — it stops holding the remainder.
      firstFollows: index === 0 && patch.count !== undefined ? false : d.firstFollows,
      rows: d.rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    }));
  }

  function removeRow(index: number) {
    update((d) => ({ ...d, firstFollows: index === 0 ? false : d.firstFollows, rows: d.rows.filter((_, i) => i !== index) }));
  }

  const addRow = (kind: RowKind) => update((d) => ({ ...d, rows: [...d.rows, newRow(kind)] }));

  const outcome = (kind: RowKind, value: bigint) => (
    <Flex align="baseline" gap="2" color={value > 0n ? `${KIND[kind].tone}.fg` : undefined}>
      <Text fontSize="sm">{t(`${p}.kind.${kind}`)}</Text>
      <Spacer />
      <Text fontWeight="bold" minW="8" textAlign="end" data-testid={`placement-${kind}-${id}`}>
        {value.toString()}
      </Text>
    </Flex>
  );

  return (
    <Card.Root
      data-testid={`placement-line-${id}`}
      data-jump={`line-${id}`}
      scrollMarginTop="calc(var(--placement-header-h, 0px) + 1rem)"
      css={FLASH_ON_LANDING}
    >
      <Card.Body>
        <Grid templateColumns={layout === "two" ? "minmax(0, 2fr) minmax(0, 3fr)" : "minmax(0, 1fr)"} gap="card">
          {/* WHAT IT IS, AND WHAT IT CAME TO — read-only. */}
          <Stack gap="card" minW="0">
            <ProductListItem
              product={{ id: item.skuId, productCode, name, defaultImageUrl: imageUrl, defaultImageThumbnailUrl: thumbnailUrl }}
            />
            <Flex align="center" gap="1.5" data-testid={`placement-sent-${id}`}>
              <Text fontSize="sm" fontWeight="bold">
                {t(`${p}.sent`)}
              </Text>
              <PcsMark tone="primary">{t(`${p}.pcs`, { n: item.count.toString() })}</PcsMark>
            </Flex>
            <Stack gap="1.5" borderTopWidth="1px" borderColor="border" pt="2">
              {outcome("good", st.good)}
              {outcome("broken", st.broken)}
              {outcome("lost", st.lost)}
            </Stack>
            {/* What Place freezes on each unit (restock_flow.md, "Tandai Di terima Gudang") — every figure rounded down. */}
            <Text fontSize="xs" color="fg.muted" data-testid={`placement-unit-cost-${id}`}>
              {t(`${p}.unitCost`, {
                price: formatRupiah(unitCosts.price),
                shipping: formatRupiah(unitCosts.shipping),
                additional: formatRupiah(unitCosts.additional),
              })}
            </Text>
          </Stack>

          {/* WHERE IT GOES. */}
          <Box borderWidth="1px" borderColor="border" borderRadius="md" bg="bg.muted" p="card" minW="0">
            <Stack gap="card">
              <Flex align="center" gap="2" wrap="wrap">
                <Icon as={LayoutGrid} boxSize="4" color="brand.fg" />
                <Text fontSize="sm" fontWeight="bold">
                  {t(`${p}.putaway`)}
                </Text>
                <Spacer />
                <BalanceBadge id={id} st={st} />
              </Flex>

              {draft.rows.map((row, index) => {
                const follows = index === 0 && draft.firstFollows;
                const kind = KIND[row.kind];

                return (
                  <Stack
                    key={row.key}
                    gap="2"
                    borderTopWidth={index === 0 ? undefined : "1px"}
                    borderColor="border"
                    pt={index === 0 ? undefined : "card"}
                    data-testid={`placement-row-${id}-${index}`}
                    data-kind={row.kind}
                  >
                    <Flex align="center" gap="2" wrap="wrap">
                      <Badge colorPalette={kind.tone} variant="subtle" flexShrink={0}>
                        <Icon as={kind.icon} boxSize="3.5" />
                        {t(`${p}.kind.${row.kind}`)}
                      </Badge>
                      {row.kind !== "lost" && (
                        <Box flex="1" minW="10rem">
                          <StockRackSelect
                            warehouseId={warehouseId}
                            value={row.rack}
                            onChange={(rack) => patchRow(index, { rack })}
                            testId={`placement-rack-${id}-${index}`}
                          />
                        </Box>
                      )}
                      <Flex align="center" gap="2" ml="auto">
                        <QuantityInput
                          min={0}
                          width="16"
                          value={follows ? st.effective[0]!.toString() : row.count}
                          aria-label={t(`${p}.count`)}
                          testId={`placement-qty-${id}-${index}`}
                          onChange={(count) => patchRow(index, { count })}
                        />
                        <IconButton
                          size="xs"
                          variant="ghost"
                          colorPalette="error"
                          flexShrink={0}
                          aria-label={t(`${p}.remove`)}
                          disabled={draft.rows.length === 1}
                          data-testid={`placement-remove-${id}-${index}`}
                          onClick={() => removeRow(index)}
                        >
                          <Icon as={Trash2} boxSize="4" />
                        </IconButton>
                      </Flex>
                    </Flex>

                    {row.kind !== "good" && (
                      <Field.Root>
                        <Field.Label>
                          {t(`${p}.notes`)}{" "}
                          <Text as="span" color="fg.subtle" fontWeight="normal">
                            {t(`${p}.optional`)}
                          </Text>
                        </Field.Label>
                        <Textarea
                          rows={2}
                          autoresize
                          maxLength={MAX_NOTE}
                          value={row.notes}
                          placeholder={t(`${p}.notesPlaceholder.${row.kind}`)}
                          data-testid={`placement-notes-${id}-${index}`}
                          onChange={(e) => patchRow(index, { notes: e.target.value })}
                        />
                      </Field.Root>
                    )}

                    {row.kind === "broken" && (
                      <PhotoPick
                        value={row.photo}
                        onChange={(photo) => patchRow(index, { photo })}
                        crop
                        alt={t(`${p}.photoAlt`)}
                        mark={photoMark}
                        testId={`placement-photo-${id}-${index}`}
                      />
                    )}
                  </Stack>
                );
              })}

              <HStack gap="2" wrap="wrap">
                {(["good", "broken", "lost"] as const).map((kind) => (
                  <Button key={kind} size="xs" variant="outline" data-testid={`placement-add-${kind}-${id}`} onClick={() => addRow(kind)}>
                    <Icon as={Plus} boxSize="4" />
                    {t(`${p}.add.${kind}`)}
                  </Button>
                ))}
              </HStack>
            </Stack>
          </Box>
        </Grid>
      </Card.Body>
    </Card.Root>
  );
}

// The line's balance, in one badge — the first thing still wrong, or how many are placed.
function BalanceBadge({ id, st }: { id: bigint; st: LineState }) {
  const { t } = useTranslation();
  const p = "stock.placement";
  const warn = (label: string) => (
    <Badge colorPalette="warning" data-testid={`placement-unbalanced-${id}`}>
      {label}
    </Badge>
  );

  if (st.toPlace > 0n) return warn(t(`${p}.short`, { n: st.toPlace.toString() }));
  if (st.toPlace < 0n) return warn(t(`${p}.over`, { n: (-st.toPlace).toString() }));
  if (st.needsRack) return warn(t(`${p}.needRack`));
  if (st.emptyRow) return warn(t(`${p}.emptyRow`));

  return (
    <Badge colorPalette="success" data-testid={`placement-balanced-${id}`}>
      {t(`${p}.balanced`, { n: st.placed.toString() })}
    </Badge>
  );
}
