import type { ElementType, ReactNode } from "react";
import { Badge, Box, Button, Flex, Icon, IconButton, Spacer, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { History, LayoutGrid, Plus, Trash2, Undo2 } from "lucide-react";

import type { ProductPlace } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { QuantityInput } from "../../components/inputs/QuantityInput";
import type { LineDraft, LineState } from "./draft";
import { nextKey } from "./draft";
import { PlacementSelect } from "./PlacementSelect";

/** A rack a line's units were taken from when they were shipped — a return's, by the order's own take. */
export interface TakenRack {
  rackId: bigint;
  rackCode: string;
}

// WHERE THE UNITS GO — the good units onto placements of this warehouse, adding up to exactly received − broken
// (there-is-no-unplaced-pile). The broken units go on no rack: they are just broken
// (a-restocks-broken-units-are-just-broken-for-now). The badge in the corner is the line's put-away balance; until it
// balances, the header's ready line names this line's placement as what Terima waits for.
//
// NOTHING HERE MOVES UNTIL DITERIMA IS SET (owner, putaway-waits-for-the-count): before the box is counted there is
// nothing to place, so every picker, count and button is off; once it is, a good row holds at most what Diterima leaves
// good.
//
// The first row FOLLOWS the good units until somebody types into it: count 12, pick a placement, done. Split the line
// and the first row keeps the remainder, so a split is "how many go elsewhere", not a second sum to get right.
export function PlacementPanel({
  productId,
  warehouseId,
  draft,
  st,
  recommendations,
  takenFrom,
  update,
  stacked = false,
}: {
  productId: bigint;
  warehouseId: bigint;
  draft: LineDraft;
  st: LineState;
  recommendations: ProductPlace[];
  /** Where the units were taken from when they left — a return's; none elsewhere. */
  takenFrom?: TakenRack[];
  update: (fn: (d: LineDraft) => LineDraft) => void;
  /** The last section of a stacked line card: its ground across the card and down to its foot, no frame of its own. */
  stacked?: boolean;
}) {
  const { t } = useTranslation();
  const locked = !st.counted;
  const nothingToPlace = st.counted && st.good === 0n;
  // The most one good row can hold: what Diterima leaves good.
  const maxGood = st.counted && st.good > 0n ? Number(st.good) : undefined;

  function patchRow(index: number, patch: { place?: string; quantity?: string }) {
    update((d) => ({
      ...d,
      // Typing into the first row's quantity takes it over — it stops following the good units.
      firstFollows: index === 0 && patch.quantity !== undefined ? false : d.firstFollows,
      placements: d.placements.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    }));
  }

  function addRow() {
    update((d) => ({
      ...d,
      placements: [...d.placements, { key: nextKey(), place: "", quantity: "" }],
    }));
  }

  function removeRow(index: number) {
    update((d) => ({
      ...d,
      // The row that becomes first was typed by hand; it does not start following now.
      firstFollows: index === 0 ? false : d.firstFollows,
      placements: d.placements.filter((_, i) => i !== index),
    }));
  }

  // ONE RACK ONCE PER LINE (one-rack-once-per-line) — each row's picker shows the racks the OTHER rows hold, disabled.
  // (`duplicate` in draft.ts stays as the guard the accept handler also is.)
  const chosen = draft.placements.map((row) => row.place).filter((place) => place !== "");
  const takenBy = (index: number) =>
    draft.placements.filter((row, i) => i !== index && row.place !== "").map((row) => row.place);

  // A "placed here before" chip drops the goods onto a shelf they already sit on (#156): the first row with no
  // placement yet, else the first row. A rack another row already holds is off — a chip must not make the duplicate the
  // picker refuses.
  function recommend(rackId: bigint) {
    update((d) => {
      const target = d.placements.findIndex((row) => row.place === "");
      const index = target === -1 ? 0 : target;

      return {
        ...d,
        placements: d.placements.map((row, i) => (i === index ? { ...row, place: rackId.toString() } : row)),
      };
    });
  }

  // A rack that is both where the units came from and where the product still sits is said once, with its count.
  const origins = (takenFrom ?? []).map((rack) => ({
    ...rack,
    onHand: recommendations.find((rec) => rec.rackId === rack.rackId)?.onHand,
  }));
  const before = recommendations.filter((rec) => !origins.some((rack) => rack.rackId === rec.rackId));

  return (
    <Box
      borderColor="border"
      bg="bg.muted"
      h="full"
      {...(stacked
        ? {
            borderTopWidth: "1px",
            // The card's own corners, inside its 1px edge.
            borderBottomRadius: "calc(var(--chakra-radii-l3) - 1px)",
            px: "var(--card-padding)",
            pt: "section",
            pb: "var(--card-padding)",
          }
        : { borderWidth: "1px", borderRadius: "md", p: "card" })}
      data-locked={locked || undefined}
      data-testid={`accept-putaway-${productId}`}
    >
      <Stack gap="card">
        <Flex align="center" gap="2" wrap="wrap">
          <Icon as={LayoutGrid} boxSize="4" color="brand.fg" />
          <Text fontSize="sm" fontWeight="bold">
            {t("restock.accept.putaway")}
          </Text>
          <Spacer />
          <BalanceBadge productId={productId} st={st} />
        </Flex>

        {nothingToPlace ? (
          <Text fontSize="sm" color="fg.muted" data-testid={`accept-nothing-to-place-${productId}`}>
            {t("restock.accept.nothingToPlaceHint")}
          </Text>
        ) : (
          <>
            {/* PLACED HERE BEFORE, A CARD OF ITS OWN (owner, 2026-12-16, placed-before-is-a-darker-card): its title,
                then each placement with what it already holds in a pill — no "di sini". A BORDER, NO GROUND (owner, the
                same day, after a darker grey, an indigo and a pale indigo card, placed-before-is-a-bordered-card): the
                card is its hairline alone on the panel's grey; each option a grey chip a step darker than that ground,
                its count in a dark round pill. */}
            {(origins.length > 0 || before.length > 0) && (
              <Stack gap="3" borderWidth="1px" borderColor="border" rounded="l2" p="3">
                {/* THE RACKS THE RETURNED UNITS WERE TAKEN FROM, FIRST — where they go back to, more often than not. */}
                {origins.length > 0 && (
                  <RackChips icon={Undo2} title={t("restock.accept.takenFrom")} testId={`accept-origins-${productId}`}>
                    {origins.map((rack) => (
                      <RackChip
                        key={rack.rackId.toString()}
                        rack={rack}
                        disabled={locked || chosen.includes(rack.rackId.toString())}
                        testId={`accept-origin-${productId}-${rack.rackId}`}
                        onClick={() => recommend(rack.rackId)}
                      />
                    ))}
                  </RackChips>
                )}
                {before.length > 0 && (
                  <RackChips icon={History} title={t("restock.accept.placedBefore")} testId={`accept-recs-${productId}`}>
                    {before.map((rec) => (
                      <RackChip
                        key={rec.rackId.toString()}
                        rack={rec}
                        disabled={locked || chosen.includes(rec.rackId.toString())}
                        testId={`accept-rec-${productId}-${rec.rackId}`}
                        onClick={() => recommend(rec.rackId)}
                      />
                    ))}
                  </RackChips>
                )}
              </Stack>
            )}

            {st.rows.map((row, index) => {
              const follows = index === 0 && draft.firstFollows;
              // A following row shows the units it will hold — and before the box is counted, the empty box's 0.
              const shown = follows ? (st.counted ? row.effective.toString() : "") : row.quantity;

              return (
                <Flex key={row.key} align="center" gap="2" wrap="wrap">
                  <PlacementSelect
                    warehouseId={warehouseId}
                    value={row.place}
                    disabled={locked}
                    takenRackIds={takenBy(index)}
                    size="md"
                    testId={`accept-placement-${productId}-${index}`}
                    onChange={(place) => patchRow(index, { place })}
                  />
                  <Flex align="center" gap="2" ml="auto" w={stacked ? "full" : undefined}>
                    {/* THE ROW AT md (owner, 2026-12-16, the-terima-put-away-row-is-md) — the picker, the quantity and
                        the trash one height, a thumb's target at the shelf. The quantity is Diterima's box, as wide as
                        what it holds (a-count-at-the-door-is-a-box-across-the-form). Stacked, it has a line to itself
                        and takes it, up to the trash. */}
                    <Box flex={stacked ? "1" : "none"} minW="0">
                      <QuantityInput
                        boxed={!stacked}
                        fill={stacked}
                        min={0}
                        max={maxGood}
                        value={shown}
                        disabled={locked}
                        aria-label={t("restock.accept.placementQty")}
                        testId={`accept-placement-qty-${productId}-${index}`}
                        onChange={(quantity) => patchRow(index, { quantity })}
                      />
                    </Box>
                    <IconButton
                      size="md"
                      variant="ghost"
                      colorPalette="error"
                      flexShrink={0}
                      aria-label={t("restock.accept.removePlacement")}
                      disabled={locked || st.rows.length === 1}
                      data-testid={`accept-remove-placement-${productId}-${index}`}
                      onClick={() => removeRow(index)}
                    >
                      <Icon as={Trash2} boxSize="4" />
                    </IconButton>
                  </Flex>
                </Flex>
              );
            })}

            {/* Across the panel (owner, 2026-12-16), its words and edge in the primary tone — the tone this page's
                other add actions (Tambah) are drawn in. */}
            <Button
              size="md"
              variant="outline"
              colorPalette="primary"
              w="full"
              disabled={locked}
              data-testid={`accept-add-placement-${productId}`}
              onClick={addRow}
            >
              <Icon as={Plus} boxSize="4" />
              {t("restock.accept.addPlacement")}
            </Button>
          </>
        )}
      </Stack>
    </Box>
  );
}

function RackChips({ icon, title, testId, children }: { icon: ElementType; title: string; testId: string; children: ReactNode }) {
  return (
    <Stack gap="2" data-testid={testId}>
      <Flex align="center" gap="1.5" color="fg.muted">
        <Icon as={icon} boxSize="3.5" />
        <Text fontSize="xs" fontWeight="bold">
          {title}
        </Text>
      </Flex>
      <Flex align="center" gap="2" wrap="wrap">
        {children}
      </Flex>
    </Stack>
  );
}

function RackChip({
  rack,
  disabled,
  testId,
  onClick,
}: {
  /** `onHand` — what it already holds of the product; none, no count. */
  rack: { rackCode: string; onHand?: bigint };
  disabled: boolean;
  testId: string;
  onClick: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Button
      size="sm"
      variant="subtle"
      colorPalette="gray"
      gap="1.5"
      disabled={disabled}
      aria-label={
        rack.onHand === undefined
          ? rack.rackCode
          : t("restock.accept.hereCount", { count: rack.onHand.toString(), rack: rack.rackCode })
      }
      data-testid={testId}
      onClick={onClick}
    >
      {rack.rackCode}
      {/* Dark, never white (owner). */}
      {rack.onHand !== undefined && (
        <Badge colorPalette="gray" variant="solid" rounded="full" minW="5" justifyContent="center" data-testid={`${testId}-count`}>
          {rack.onHand.toString()}
        </Badge>
      )}
    </Button>
  );
}

// The line's put-away balance, in one badge — the first thing still wrong, or how many went onto placements.
function BalanceBadge({ productId, st }: { productId: bigint; st: LineState }) {
  const { t } = useTranslation();
  const blocked = (label: string) => (
    <Badge colorPalette="warning" data-testid={`accept-unbalanced-${productId}`}>
      {label}
    </Badge>
  );

  if (!st.counted) {
    return (
      <Badge colorPalette="gray" data-testid={`accept-uncounted-${productId}`}>
        {t("restock.accept.countFirst")}
      </Badge>
    );
  }

  if (st.good === 0n) {
    return (
      <Badge colorPalette="gray" data-testid={`accept-balanced-${productId}`}>
        {t("restock.accept.nothingToPlace")}
      </Badge>
    );
  }

  if (st.needsPlace) return blocked(t("restock.accept.choosePlacement"));
  if (st.duplicate) return blocked(t("restock.accept.duplicatePlacement"));
  if (st.toPlace > 0n) return blocked(t("restock.accept.toPlace", { count: st.toPlace.toString() }));
  if (st.toPlace < 0n) return blocked(t("restock.accept.tooMany", { count: (-st.toPlace).toString() }));

  return (
    <Badge colorPalette="success" data-testid={`accept-balanced-${productId}`}>
      {t("restock.accept.placed", { count: st.placed.toString() })}
    </Badge>
  );
}
