import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Box,
  Button,
  Field,
  Flex,
  HStack,
  Icon,
  IconButton,
  SimpleGrid,
  Spacer,
  Stack,
  Textarea,
} from "@chakra-ui/react";
import { Plus, Trash2, Undo2, X } from "lucide-react";

import type { SupplierChannel } from "../../../gen/warehouse/supplier/v1/supplier_channel_pb";
import type { SupplierRecord } from "../../../features/suppliers/adapt";
import { ProductListItem } from "../../../components/products/ProductListItem";
import { CurrencyInput } from "../../../components/inputs/CurrencyInput";
import { QuantityInput } from "../../../components/inputs/QuantityInput";
import { useIsMobile } from "../../../layouts/shell";
import { type FormMode, type LineDraft, type Priced, needsNote, supplierOpen } from "../draft";
import { SupplierBox } from "../../../features/restock/SupplierBox";

/** A line's note — the contract's `max_len`. */
const MAX_LINE_NOTE = 200;

export interface LineCardProps {
  line: LineDraft;
  index: number;
  mode: FormMode;
  /** The caller's team — the supplier picker's scope. */
  teamId: bigint;
  suppliers: Record<string, SupplierRecord>;
  channels: Record<string, SupplierChannel>;
  /** The form has a supplier for all products (one-supplier-for-all-in-two-steps). */
  hasAllSupplier: boolean;
  /**
   * What the price box holds: a restock's line its TOTAL (the default, a-line-is-typed-as-its-total), a created batch's
   * line the price of ONE unit — *Harga satuan* (the-selling-owner-creates-a-batch, point 5 part 2).
   */
  priced?: Priced;
  /** Said under where it was bought, before its note — a created batch's open-loss notice (point 7). */
  notice?: ReactNode;
  onPatch: (patch: Partial<LineDraft>) => void;
  /** Back to the supplier for all products, from a line that picked its own. */
  onFollowAll: () => void;
  onRemove: () => void;
}

// ONE LINE OF A RESTOCK: one product, its count and total, where it was bought, and the selling team's note on it.
//
//   count + TOTAL     typed as the invoice prints them; the per-piece price is derived (a-line-is-typed-as-its-total).
//   bought from       any team's supplier, and optionally one of its stores, from the Connect Supplier Channel popup
//                     (a-line-connects-to-any-teams-supplier-from-a-popup, a-line-may-name-a-supplier-without-a-channel).
//   note              the selling team's — "extra stock" (extra-units-are-added-by-the-selling-teams-edit).
//
// While the box is at the door (arrived) the count, total and note stay open (the-lines-stay-editable-until-accepted).
// A STORED line keeps its supplier and cannot be removed — it becomes `missing` at accept
// (lines-can-be-added-not-removed-while-arrived). A line added in this edit carries an "Added" badge, needs a note, and
// may name where it was bought (a-line-added-after-arrival-names-its-supplier).
//
// A ROW OF THE PRODUK CARD, not a card of its own (never a card inside a card) — the card draws a rule between lines.
//
// WITH A SUPPLIER FOR ALL PRODUCTS (one-supplier-for-all-in-two-steps) a line either FOLLOWS it — marked "Ikut semua",
// Ganti makes it its own — or has picked its own, and "Ikut Semua" takes it back. Without one, ✕ clears the line.
export function LineCard({
  line,
  index,
  mode,
  teamId,
  suppliers,
  channels,
  hasAllSupplier,
  priced = "total",
  notice,
  onPatch,
  onFollowAll,
  onRemove,
}: LineCardProps) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const arrived = mode === "arrived";
  const supplierLocked = !supplierOpen(mode, line);
  const follows = hasAllSupplier && line.followsAll;
  const removable = !(arrived && line.stored);
  const noteMissing = needsNote(mode, line);
  const id = `restock-line-${index}`;

  // THE NOTE WAITS BEHIND A TEXT BUTTON (owner, 2026-12-22) — open from the start only when it holds something or must
  // (a line added at the door needs one); opened by the button, it takes the focus and stays open.
  const noteRequired = arrived && !line.stored;
  const [noteOpened, setNoteOpened] = useState(false);
  const noteShown = noteOpened || line.note !== "" || noteRequired;
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const [focusNote, setFocusNote] = useState(false);

  useEffect(() => {
    if (!focusNote) return;
    noteRef.current?.focus();
    setFocusNote(false);
  }, [focusNote]);

  const removeButton = removable ? (
    <IconButton
      type="button"
      size="xs"
      variant="ghost"
      colorPalette="error"
      aria-label={t("restock.form.removeProduct")}
      data-testid={`restock-remove-${index}`}
      onClick={onRemove}
    >
      <Icon as={Trash2} boxSize="4" />
    </IconButton>
  ) : null;

  const numbers = (
    <>
      {/* Both REQUIRED (owner: *"jumlah dan total produk juga wajib"*, the-count-and-total-are-required). */}
      {/* THE COUNT AS TERIMA DRAWS IT (owner, 2026-12-22) — one box, the − and the + inside it at its two ends
          (a-count-at-the-door-is-a-box-across-the-form), a size down to sit level with the total beside it. */}
      <Field.Root required w={isMobile ? "full" : "36"}>
        <Field.Label>
          {t("restock.form.count")}
          <Field.RequiredIndicator />
        </Field.Label>
        <QuantityInput
          fill
          size="sm"
          min={1}
          value={line.count}
          testId={`restock-qty-${index}`}
          aria-label={t("restock.form.count")}
          onChange={(count) => onPatch({ count })}
        />
      </Field.Root>

      {priced === "unit" ? (
        // A CREATED BATCH'S LINE IS TYPED AS ONE UNIT'S PRICE (the-selling-owner-creates-a-batch, point 5 part 2) — the
        // batch's `price_unit`; there is no invoice to copy a total from. Required as the restock's total is.
        <Field.Root required w={isMobile ? "full" : "32"}>
          <Field.Label>
            {t("restock.form.unitPrice")}
            <Field.RequiredIndicator data-testid={`restock-unit-price-required-${index}`} />
          </Field.Label>
          <CurrencyInput
            value={line.unitPrice}
            data-testid={`restock-unit-price-${index}`}
            onChange={(unitPrice) => onPatch({ unitPrice })}
          />
        </Field.Root>
      ) : (
        <Field.Root required w={isMobile ? "full" : "32"}>
          <Field.Label>
            {t("restock.form.lineTotal")}
            <Field.RequiredIndicator data-testid={`restock-total-required-${index}`} />
          </Field.Label>
          <CurrencyInput
            value={line.total}
            data-testid={`restock-total-price-${index}`}
            onChange={(total) => onPatch({ total })}
          />
        </Field.Root>
      )}
    </>
  );

  return (
    <Box data-testid={id}>
      <Stack gap="card">
        <ProductListItem
          product={{
            id: line.productId,
            productCode: line.productCode,
            name: line.name,
            defaultImageUrl: line.imageUrl,
            defaultImageThumbnailUrl: line.thumbnailUrl,
          }}
          // The SKU copies on a click (owner, 2026-12-22).
          productCodeCopyable
          action={
            isMobile ? (
              removeButton
            ) : (
              <Flex gap="card" align="start" justify="end">
                {arrived && !line.stored && (
                  <Badge colorPalette="info" variant="subtle" alignSelf="center" data-testid={`${id}-added`}>
                    {t("restock.form.addedLine")}
                  </Badge>
                )}
                {numbers}
                <Box pt="6">{removeButton}</Box>
              </Flex>
            )
          }
        />

        {isMobile && (
          <Stack gap="card">
            {arrived && !line.stored && (
              <Badge colorPalette="info" variant="subtle" alignSelf="flex-start" data-testid={`${id}-added`}>
                {t("restock.form.addedLine")}
              </Badge>
            )}
            <SimpleGrid columns={2} gap="card">
              {numbers}
            </SimpleGrid>
          </Stack>
        )}

        {/* WHERE IT WAS BOUGHT, THEN ITS NOTE UNDER IT (owner, 2026-12-22) — one column, not side by side. */}
        <Stack gap="card">
          {/* ── Where it was bought ─────────────────────────────────────────────────────────────── */}
          <Stack gap="1.5" minW="0" data-testid={`${id}-supplier`}>
            {/* A supplier is OPTIONAL (owner 2026-11-27, the-supplier-popup-points-to-create-supplier-when-none-exists;
                restock.md given 15) — the label carries no required mark. */}
            <Field.Root>
              <Field.Label>{t("restock.form.boughtFrom")}</Field.Label>
            </Field.Root>

            {/* THE SAME BOX AS THE CARD'S SUPPLIER PART (owner: *"hubungkan supplier per produk desainnya kurang"*,
                a-product-picks-its-supplier-from-the-same-box) — a field to choose in, not a sentence beside a button. */}
            <SupplierBox
              teamId={teamId}
              value={{ supplierId: line.supplierId, supplierChannelId: line.supplierChannelId }}
              suppliers={suppliers}
              channels={channels}
              // A pick of its own — the line stops following the supplier for all products.
              onPick={(pick) => onPatch({ ...pick, followsAll: false })}
              locked={supplierLocked}
              noneText={supplierLocked ? t("restock.lineSupplier.none") : t("restock.form.allSupplierNone")}
              after={
                follows && (
                  <Badge size="sm" variant="subtle" colorPalette="info" flexShrink={0} data-testid={`${id}-supplier-follows`}>
                    {t("restock.form.followsAll")}
                  </Badge>
                )
              }
              actions={
                <>
                  {hasAllSupplier && !follows && (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      data-testid={`${id}-supplier-follow`}
                      onClick={onFollowAll}
                    >
                      <Icon as={Undo2} boxSize="4" />
                      {t("restock.form.followAll")}
                    </Button>
                  )}
                  {!hasAllSupplier && line.supplierId > 0n && (
                    <IconButton
                      type="button"
                      size="xs"
                      variant="ghost"
                      aria-label={t("restock.form.clearSupplier")}
                      data-testid={`${id}-supplier-clear`}
                      onClick={() => onPatch({ supplierId: 0n, supplierChannelId: 0n })}
                    >
                      <Icon as={X} boxSize="4" />
                    </IconButton>
                  )}
                </>
              }
              testId={`${id}-supplier`}
              shownTestId={`${id}-supplier-shown`}
              pickerTestId={`${id}-picker`}
              changeTestId={`${id}-picker`}
            />
          </Stack>

          {/* ── What happens to it first — a created batch's open-loss notice (point 7) ───────────────── */}
          {notice}

          {/* ── The selling team's note on the line — Catatan produk ─────────────────────────────── */}
          {!noteShown ? (
            <Button
              type="button"
              size="xs"
              variant="plain"
              color="brand.fg"
              px="0"
              alignSelf="flex-start"
              data-testid={`${id}-note-open`}
              onClick={() => {
                setNoteOpened(true);
                setFocusNote(true);
              }}
            >
              <Icon as={Plus} boxSize="4" />
              {t("restock.form.addLineNote")}
            </Button>
          ) : (
            <Field.Root invalid={noteMissing} required={noteRequired}>
              {/* ADDED, AND TAKEN OFF AGAIN (owner, 2026-12-22) — Hapus at the label's end empties the note and puts the
                  text button back; a note the line must carry has none. */}
              <Flex align="center" gap="2" w="full">
                <Field.Label>
                  <HStack gap="1">
                    {t("restock.form.lineNote")}
                    <Field.RequiredIndicator />
                  </HStack>
                </Field.Label>
                <Spacer />
                {!noteRequired && (
                  <Button
                    type="button"
                    size="xs"
                    variant="plain"
                    color="fg.muted"
                    px="0"
                    data-testid={`${id}-note-remove`}
                    onClick={() => {
                      onPatch({ note: "" });
                      setNoteOpened(false);
                    }}
                  >
                    <Icon as={X} boxSize="4" />
                    {t("restock.form.removeLineNote")}
                  </Button>
                )}
              </Flex>
              {/* A TEXTAREA, TWO ROWS TO START (owner: *"catatan produk jadi textarea tingginya default 2"*,
                  a-line-note-is-two-rows) — a note on a product is a sentence, not a code. */}
              <Textarea
                ref={noteRef}
                rows={2}
                value={line.note}
                maxLength={MAX_LINE_NOTE}
                placeholder={t("restock.form.lineNotePlaceholder")}
                data-testid={`${id}-note`}
                onChange={(e) => onPatch({ note: e.target.value })}
              />
              <Flex w="full" gap="card" justify="space-between" align="start">
                {noteMissing ? <Field.ErrorText>{t("restock.form.lineNoteRequired")}</Field.ErrorText> : <span />}
                {/* How much of the limit is used (a-limited-field-shows-its-count). */}
                <Field.HelperText alignSelf="end" flexShrink={0} data-testid={`${id}-note-count`}>
                  {line.note.length}/{MAX_LINE_NOTE}
                </Field.HelperText>
              </Flex>
            </Field.Root>
          )}
        </Stack>
      </Stack>
    </Box>
  );
}
