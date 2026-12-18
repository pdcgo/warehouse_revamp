import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Badge,
  Box,
  Button,
  CloseButton,
  Dialog,
  Drawer,
  Field,
  Flex,
  HStack,
  Icon,
  Portal,
  Select,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  createListCollection,
} from "@chakra-ui/react";
import { Package, PackageMinus, PackagePlus } from "lucide-react";

import { rpcError } from "../../api/clients";
import { PcsMark } from "../../components/badges/PcsMark";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { CharCount } from "../../components/inputs/CharCount";
import { QuantityInput } from "../../components/inputs/QuantityInput";
import { RackSelect } from "../../components/pickers/RackSelect";
import { ProductListItem } from "../../components/products/ProductListItem";
import { useIsMobile } from "../../layouts/shell";
import { SummaryCard } from "../orders/SummaryCard";
import { useProductsByIds } from "../products/queries";
import { useRackCodes } from "../racks/queries";
import { type CountLine, type LineDraft, type LineEffect, defaultFromRack, lineEffect } from "./rules";

export const description =
  "Koreksi Jumlah Terima / Correct Received Count: the receiving warehouse's Owner or Admin (or Root) types the real count of each line of an accepted restock or transfer; units out leave the batch as Missing (correction), units in go into the same batch; a rack for the units; a required reason; refusals inline, then the server's own; units only, no money; a confirm before it posts. A bottom sheet on a phone.";

/** The reason's limit — as Koreksi Harga's (a-limited-field-shows-its-count), and the request's `max_len`. */
export const REASON_MAX = 200;

export type CorrectionSubject = "restock" | "transfer";

/** A line as the page reads it — its batch and racks from the detail's `correction_facts` (the receiving warehouse's). */
export type CorrectableLine = CountLine;

/** One changed line as the write takes it (ReceivedCountLine): the count the form SHOWED, the real one, the rack. */
export interface CorrectedLineInput {
  itemId: bigint;
  expectedReceivedCount: bigint;
  receivedCount: bigint;
  placementId: bigint;
}

/** A refusal of the COUNT itself — the line's box is wrong, not its rack. */
const COUNT_REFUSALS = ["belowBroken", "overCeiling", "overBatch"];

// KOREKSI JUMLAH TERIMA (the-warehouse-corrects-a-wrong-stock-in-alone, a-stock-in-correction-keeps-the-batch-price,
// a-wrong-stock-in-is-a-received-count-correction) — the receiving warehouse says how many the box REALLY held, line by
// line, and why. Applied at once, no approval; never rolled back, so Simpan asks first (as Koreksi Harga does).
//
// DRAWN FROM THE OWNER'S LIST (2026-12-16, the-received-count-form-sums-the-change-above-the-restock,
// a-received-count-line-reads-product-batch-then-the-count):
//
//   Koreksi Jumlah Terima                                                         ×
//   Mengoreksi jumlah unit pada batch yang telah diterima, mungkin karena salah ketik atau salah hitung.
//   [Unit diterima 18 pcs ] [Unit lebih 0 pcs     ] [Unit kurang −2 pcs  ]      ← the change, its figures in tone —
//   ─────────────────────────────────────────────────────────────────────────── in the header: it does not scroll
//   [▤ SCP5544332211 ⧉ · SiCepat                                    Diterima]    ← the restock, as Ubah Tag shows it
//   ┌──────────────────────────────────────────────────────────────────────────┐
//   │ [img] Teh Melati 100g                                         Batch #5032 │
//   │       SKU-TEH-100 ⧉                                         [Sisa stok 17]│
//   │ Dipesan (20) Diterima (20) Rusak (0) Kurang (0)   Koreksi diterima (− 18 +)│
//   │ ┌ ⊟ Kurang (koreksi) [2 pcs] ────────────────────────────────────────────┐ │
//   │ │ Stok yang dikurangi akan diambil dari rak                 [A-01-2 ▾]  │ │
//   │ └────────────────────────────────────────────────────────────────────────┘ │
//   └──────────────────────────────────────────────────────────────────────────┘   ← red, a short word under the box,
//   Alasan *  [                                                     ]  0/200          when the count cannot be
//                                                      [Batal] [Simpan Koreksi]
//
// UNITS ONLY — the batch's price is the selling team's money (a-warehouse-sees-no-seller-money); the units it moves are
// the warehouse's to say. Each refusal sits under its line, as typed (rules.ts); what only the server can judge (a stale
// form, a rack a running count holds) comes back as its own words, at the foot of the form.
//
// THE FORM IS A SNAPSHOT: the lines as they read when it opened. Each changed line is sent with that count as
// `expected_received_count`, so a line someone else corrected meanwhile is refused as stale, never overwritten unseen.
export function CorrectReceivedCountDialog({
  subject,
  warehouseId,
  subtitle,
  identity,
  lines,
  linesError,
  open,
  onOpenChange,
  onSubmit,
}: {
  subject: CorrectionSubject;
  /** The receiving warehouse — whose racks, and whose products' pictures. */
  warehouseId: bigint;
  /** What is being corrected, in words — shown when there is no `identity` (a transfer). */
  subtitle: string;
  /** What is being corrected, as a card — a restock's, as Ubah Tag shows it (RestockIdentityCard). */
  identity?: ReactNode;
  /** Undefined while they are being read — the form is open on what it corrects, its lines to come (a list row's). */
  lines: CorrectableLine[] | undefined;
  /** Why they could not be read, in the server's words — in place of the form. */
  linesError?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Posts the correction — the restock's or the transfer's RPC. Throws the server's refusal. */
  onSubmit: (lines: CorrectedLineInput[], reason: string) => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const codes = useRackCodes({ warehouseId, enabled: open });
  // The products' pictures — the detail page has read them already (the same key), so the form opens with them.
  const covers = useProductsByIds({
    teamId: open ? warehouseId : undefined,
    productIds: useMemo(() => (lines ?? []).map((l) => l.productId), [lines]),
  });
  const contentRef = useRef<HTMLDivElement>(null);
  // The focus goes to the first line's count, as it did before the identity card's copy button came first in the form.
  const firstCount = () => contentRef.current?.querySelector<HTMLInputElement>("input[data-testid$='-real']") ?? null;
  // Before the lines are read there is no count: the dialog itself holds the focus, never the page behind it.
  const firstFocus = () => firstCount() ?? contentRef.current;

  const fresh = (from: CountLine[]) =>
    Object.fromEntries(
      from.map((l) => [l.lineId.toString(), { real: l.received.toString(), fromRack: defaultFromRack(l), toRack: "" }]),
    ) as Record<string, LineDraft>;

  const [countLines, setCountLines] = useState<CountLine[]>(lines ?? []);
  const [drafts, setDrafts] = useState<Record<string, LineDraft>>(() => fresh(lines ?? []));
  const [reason, setReason] = useState("");
  const [reasonTouched, setReasonTouched] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [refusal, setRefusal] = useState("");

  // A fresh form each time it opens — the lines as they read NOW, never the last attempt's half-typed counts. Opened
  // before its lines were read, it starts when they come, once.
  const known = lines !== undefined;
  const ready = open && known;
  const [wasReady, setWasReady] = useState(ready);
  if (wasReady !== ready) {
    setWasReady(ready);
    if (ready) {
      setCountLines(lines);
      setDrafts(fresh(lines));
      setReason("");
      setReasonTouched(false);
      setRefusal("");
    }
  }

  // LINES THAT CAME AFTER IT OPENED take the focus as they would have had they been there: the first count, ready to be
  // typed over.
  const late = useRef(false);
  useEffect(() => {
    if (open && !ready) late.current = true;
    if (!ready || !late.current) return;
    late.current = false;
    const input = firstCount();
    input?.focus({ preventScroll: true });
    input?.select();
  }, [open, ready]);

  const draftOf = (l: CountLine): LineDraft =>
    drafts[l.lineId.toString()] ?? { real: l.received.toString(), fromRack: defaultFromRack(l), toRack: "" };
  const effects = countLines.map((l) => ({ line: l, effect: lineEffect(l, draftOf(l)) }));
  const changed = effects.filter((e) => e.effect.out !== 0n);
  const refused = effects.some((e) => e.effect.refusal.kind !== "none");
  const reasonMissing = reason.trim() === "";
  const canSave = changed.length > 0 && !refused && !reasonMissing;

  // THE CHANGE, SUMMED (the-received-count-form-sums-the-change-above-the-restock) — only what a line could post: a count
  // that is refused moves nothing, so it is not in the sums.
  const countable = changed.filter((e) => !COUNT_REFUSALS.includes(e.effect.refusal.kind));
  const more = countable.reduce((sum, e) => (e.effect.out < 0n ? sum - e.effect.out : sum), 0n);
  const less = countable.reduce((sum, e) => (e.effect.out > 0n ? sum + e.effect.out : sum), 0n);
  const before = countLines.reduce((sum, l) => sum + l.received, 0n);

  const set = (l: CountLine, patch: Partial<LineDraft>) => {
    setRefusal("");
    setDrafts((prev) => ({ ...prev, [l.lineId.toString()]: { ...draftOf(l), ...patch } }));
  };
  const code = (rackId: bigint) => codes.data?.[rackId.toString()] ?? `#${rackId}`;
  const close = () => onOpenChange(false);

  // Only the CHANGED lines go (a line left as it was is not sent), each with the count this form showed.
  async function confirm() {
    const list: CorrectedLineInput[] = changed.map(({ line, effect }) => {
      const draft = draftOf(line);

      return {
        itemId: line.lineId,
        expectedReceivedCount: line.received,
        receivedCount: effect.real,
        placementId: BigInt(effect.out > 0n ? draft.fromRack : draft.toRack),
      };
    });

    try {
      await onSubmit(list, reason.trim());
    } catch (err) {
      // The server's own words, in the form — the confirm closes, the form stays as typed.
      setRefusal(rpcError(err));
      return;
    }

    toaster.create({ type: "success", title: t("receivedCount.saved") });
    close();
  }

  // SHORT, UNDER WHAT IS WRONG (owner) — the count's
  // under its box, the rack's under the rack. A rack not picked yet is not a mistake: Simpan waits for it, nothing reddens.
  const refusalText = (e: LineEffect): string => {
    const r = e.refusal;
    switch (r.kind) {
      case "belowBroken":
        return t("receivedCount.error.belowBroken", { count: Number(r.broken) });
      case "overCeiling":
        return subject === "restock"
          ? t("receivedCount.error.overOrdered", { count: Number(r.ceiling) })
          : t("receivedCount.error.overSent", { count: Number(r.ceiling) });
      case "overBatch":
        return r.holds === 0n
          ? t("receivedCount.error.overBatchEmpty")
          : t("receivedCount.error.overBatch", { count: Number(r.holds) });
      case "overRack":
        return t("receivedCount.error.overRack", { code: code(r.rackId), count: Number(r.holds) });
      default:
        return "";
    }
  };

  const lineBlock = ({ line, effect }: { line: CountLine; effect: LineEffect }) => {
    const id = line.lineId.toString();
    const draft = draftOf(line);
    const error = refusalText(effect);
    // The count itself is wrong (not the rack): the rack's card would describe an act that cannot happen.
    const countRefused = COUNT_REFUSALS.includes(effect.refusal.kind);
    const rackRefused = effect.refusal.kind === "overRack";
    const cover = covers.data?.get(line.productId.toString());
    const missing = line.ceiling > line.received ? line.ceiling - line.received : 0n;

    const errorLine = (
      <Field.ErrorText mt="0" textAlign={isMobile ? undefined : "end"} data-testid={`rc-line-${id}-error`}>
        {error}
      </Field.ErrorText>
    );

    return (
      // A LINE THAT CANNOT BE SAVED IS RED (owner).
      <Box
        key={id}
        borderWidth="1px"
        borderColor={countRefused || rackRefused ? "border.error" : "border"}
        borderRadius="l2"
        p="card"
        data-testid={`rc-line-${id}`}
        data-invalid={countRefused || rackRefused || undefined}
      >
        <Stack gap="card">
          {/* THE PRODUCT, AND THE BATCH IT BECAME AT ITS RIGHT — the picture, the SKU copyable; under the batch what it
              still holds here, the ceiling of units out (a-stock-in-correction-keeps-the-batch-price). A line that came
              in with no good unit has no batch yet: units in start one at the line's price. */}
          <Flex justify="space-between" align="start" gap="card">
            <Box minW="0" flex="1">
              <ProductListItem
                product={{
                  id: line.productId,
                  productCode: line.productCode,
                  name: line.name,
                  defaultImageUrl: cover?.defaultImageUrl,
                  defaultImageThumbnailUrl: cover?.defaultImageThumbnailUrl,
                }}
                productCodeCopyable
              />
            </Box>
            <Stack gap="1" align="flex-end" flexShrink={0} data-testid={`rc-line-${id}-batch`}>
              {line.batchId === 0n ? (
                <Text fontSize="sm" color="fg.muted">
                  {t("receivedCount.noBatch")}
                </Text>
              ) : (
                <>
                  <Text fontSize="sm" fontWeight="bold" whiteSpace="nowrap">
                    {t("receivedCount.batch", { id: line.batchId.toString() })}
                  </Text>
                  <Badge
                    colorPalette={line.batchHolds === 0n ? "error" : "gray"}
                    variant="subtle"
                    whiteSpace="nowrap"
                    data-testid={`rc-line-${id}-holds`}
                  >
                    {t("receivedCount.holds", { count: Number(line.batchHolds) })}
                  </Badge>
                </>
              )}
            </Stack>
          </Flex>

          {/* WHAT THE LINE SAYS, THEN THE COUNT AT ITS RIGHT — each figure in its tone on a grey pill (owner); the box
              is Terima's (a-count-at-the-door-is-a-box-across-the-form). */}
          <Flex justify="space-between" align="flex-start" gap="card" wrap="wrap">
            {/* As tall as the sm box beside it (36px), so the two read on one line. */}
            <Flex minH="9" align="center" gap="2" columnGap="3" wrap="wrap" data-testid={`rc-line-${id}-facts`}>
              <Fact
                label={subject === "restock" ? t("receivedCount.fact.ordered") : t("receivedCount.fact.sent")}
                value={line.ceiling}
                tone="primary"
                testId={`rc-line-${id}-ceiling`}
              />
              <Fact label={t("receivedCount.fact.received")} value={line.received} tone="success" testId={`rc-line-${id}-received`} />
              <Fact label={t("receivedCount.fact.broken")} value={line.broken} tone="error" testId={`rc-line-${id}-broken`} />
              <Fact label={t("receivedCount.fact.missing")} value={missing} tone="warning" testId={`rc-line-${id}-missing`} />
            </Flex>
            <Field.Root
              invalid={countRefused}
              w={isMobile ? "full" : "auto"}
              ms={isMobile ? undefined : "auto"}
              alignItems={isMobile ? "stretch" : "flex-end"}
              gap="1"
            >
              <Flex
                align={isMobile ? "stretch" : "center"}
                direction={isMobile ? "column" : "row"}
                gap={isMobile ? "1.5" : "2"}
                w={isMobile ? "full" : undefined}
              >
                {/* sm, the label and the box (owner, 2026-12-16). */}
                <Field.Label mb="0" fontSize="xs" whiteSpace="nowrap">
                  {t("receivedCount.real")}
                </Field.Label>
                <QuantityInput
                  value={draft.real}
                  onChange={(v) => set(line, { real: v })}
                  min={0}
                  size="sm"
                  fill={isMobile}
                  boxed={!isMobile}
                  aria-label={t("receivedCount.realOf", { name: line.name })}
                  testId={`rc-line-${id}-real`}
                />
              </Flex>
              {countRefused && errorLine}
            </Field.Root>
          </Flex>

          {/* WHERE THE UNITS GO, A CARD UNDER THE LINE (owner) — units out off a rack holding
              the product (a-shelf-never-goes-below-zero); units in onto a rack (there-is-no-unplaced-pile), the same card. */}
          {effect.out !== 0n && !countRefused && (
            <Box borderWidth="1px" borderColor="border" borderRadius="l2" p="3" data-testid={`rc-line-${id}-move`}>
              <Flex
                justify="space-between"
                align={isMobile ? "stretch" : "center"}
                direction={isMobile ? "column" : "row"}
                gap="card"
              >
                <Stack gap="1" minW="0">
                  <Flex align="center" gap="1.5" wrap="wrap" data-testid={`rc-line-${id}-effect`}>
                    <Icon
                      as={effect.out > 0n ? PackageMinus : PackagePlus}
                      boxSize="4"
                      color={effect.out > 0n ? "error.fg" : "success.fg"}
                    />
                    <Text fontSize="sm" fontWeight="bold">
                      {effect.out > 0n
                        ? t("receivedCount.move.out")
                        : line.batchId === 0n
                          ? t("receivedCount.move.inNew")
                          : t("receivedCount.move.in", { id: line.batchId.toString() })}
                    </Text>
                    <PcsMark tone={effect.out > 0n ? "error" : "success"} testId={`rc-line-${id}-effect-pcs`}>
                      {t("receivedCount.move.pcs", { count: Number(effect.out > 0n ? effect.out : -effect.out) })}
                    </PcsMark>
                  </Flex>
                  <Text fontSize="xs" color="fg.muted">
                    {effect.out > 0n ? t("receivedCount.move.outHint") : t("receivedCount.move.inHint")}
                  </Text>
                </Stack>
                <Field.Root w={isMobile ? "full" : "56"} flexShrink={0} invalid={rackRefused} gap="1">
                  {effect.out > 0n ? (
                    <ShelfSelect
                      shelves={line.shelves}
                      value={draft.fromRack}
                      onChange={(v) => set(line, { fromRack: v })}
                      label={(rackId, units) => t("receivedCount.rackOption", { code: code(rackId), count: Number(units) })}
                      placeholder={t("receivedCount.rackPlaceholder")}
                      ariaLabel={t("receivedCount.fromRack")}
                      testId={`rc-line-${id}-from`}
                    />
                  ) : (
                    // The real units go ONTO a rack — there is no unplaced pile (there-is-no-unplaced-pile).
                    <RackSelect
                      warehouseId={warehouseId}
                      value={draft.toRack}
                      onChange={(v) => set(line, { toRack: v })}
                      allowUnplaced={false}
                      placeholder={t("receivedCount.rackPlaceholder")}
                      testId={`rc-line-${id}-to`}
                    />
                  )}
                  {rackRefused && errorLine}
                </Field.Root>
              </Flex>
            </Box>
          )}
        </Stack>
      </Box>
    );
  };

  // THE CHANGE FIRST (owner) — the summary cards of every strip, three of them: the received count it comes to, what
  // goes in, what comes
  // out; a figure in its tone once there is one (a-box-cards-figure-is-coloured-when-there-is-one). ON A PHONE TWO LINES
  // EACH — the name and the figure, no line under it (the-received-count-summary-is-two-lines-on-a-phone): three cards
  // share 390px, and the words under each wrapped to three lines.
  const lineOf = (line: string) => (isMobile ? undefined : line);
  const summary = (
    <SimpleGrid columns={3} gap="3" data-testid="rc-summary">
      <SummaryCard
        large
        compact
        icon={Package}
        label={t("receivedCount.summary.units")}
        value={known ? (before + more - less).toString() : "—"}
        unit={t("receivedCount.summary.pcs")}
        line={lineOf(known ? t("receivedCount.summary.before", { count: Number(before) }) : "\u00a0")}
        testId="rc-summary-units"
      />
      <SummaryCard
        large
        compact
        icon={PackagePlus}
        label={t("receivedCount.summary.more")}
        value={more > 0n ? `+${more}` : "0"}
        unit={t("receivedCount.summary.pcs")}
        valueTone={more > 0n ? "success" : undefined}
        line={lineOf(t("receivedCount.summary.moreLine"))}
        testId="rc-summary-more"
      />
      <SummaryCard
        large
        compact
        icon={PackageMinus}
        label={t("receivedCount.summary.less")}
        value={less > 0n ? `−${less}` : "0"}
        unit={t("receivedCount.summary.pcs")}
        valueTone={less > 0n ? "error" : undefined}
        line={lineOf(t("receivedCount.summary.lessLine"))}
        testId="rc-summary-less"
      />
    </SimpleGrid>
  );

  const body = (
    <Stack gap="field">
      {/* WHAT IS BEING CORRECTED — a restock's card as Ubah Tag shows it (owner);
          a transfer's name in words. */}
      {identity ?? (
        <Text fontSize="sm" color="fg.muted" data-testid="rc-subtitle">
          {subtitle}
        </Text>
      )}

      {linesError !== undefined ? (
        <Text fontSize="sm" color="error.fg" data-testid="rc-lines-error">
          {linesError}
        </Text>
      ) : known ? (
        <Stack gap="3" data-testid="rc-lines">
          {effects.map(lineBlock)}
        </Stack>
      ) : (
        <ListSkeleton rows={2} testId="rc-lines-loading" />
      )}

      {known && (
        <Field.Root required invalid={reasonTouched && reasonMissing}>
          <Field.Label>{t("receivedCount.reason")}</Field.Label>
          <Textarea
            rows={2}
            value={reason}
            maxLength={REASON_MAX}
            placeholder={t("receivedCount.reasonPlaceholder")}
            data-testid="rc-reason"
            onChange={(e) => setReason(e.target.value)}
            onBlur={() => setReasonTouched(true)}
          />
          <HStack justify="space-between" align="start" gap="2" w="full">
            {reasonTouched && reasonMissing ? (
              <Field.ErrorText data-testid="rc-reason-error">{t("receivedCount.error.reasonRequired")}</Field.ErrorText>
            ) : (
              // Who reads it — the selling team, in the history (the-warehouse-corrects-a-wrong-stock-in-alone).
              <Field.HelperText>{t("receivedCount.reasonHelper")}</Field.HelperText>
            )}
            <CharCount value={reason} max={REASON_MAX} testId="rc-reason-count" />
          </HStack>
        </Field.Root>
      )}

      {refusal !== "" && (
        // WHAT ONLY THE SERVER COULD JUDGE — a stale line, a rack a running count holds — in its own words.
        <Alert.Root status="error" data-testid="rc-error">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t("receivedCount.failed")}</Alert.Title>
            <Alert.Description>{refusal}</Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}

      {/* NO "nothing changed yet" note and NO note on the units already gone (owner, 2026-12-16) — Simpan waits while
          nothing changed. */}
    </Stack>
  );

  // ONE SIMPLE LINE UNDER THE TITLE (owner), THEN THE SUMMARY — both in the header, so the summary
  // stays in view while the lines scroll under it (owner, 2026-12-16). A little smaller
  // (`compact`), and 12px to what scrolls under it, not 24: the header's foot 12px, the body's top none.
  const head = (title: ReactNode) => (
    <Stack gap="card" w="full">
      <Stack gap="1">
        {title}
        <Text fontSize="sm" color="fg.muted" data-testid="rc-intro">
          {t("receivedCount.intro")}
        </Text>
      </Stack>
      {summary}
    </Stack>
  );

  // Batal and Simpan — on a phone two equal halves of the width, under the thumb.
  const halves = isMobile ? "1" : undefined;
  const buttons = (
    <HStack gap="2" justify="end" w={isMobile ? "full" : undefined}>
      <Button variant="outline" flex={halves} data-testid="rc-cancel" onClick={close}>
        {t("common.cancel")}
      </Button>
      <Button colorPalette="brand" flex={halves} disabled={!canSave} data-testid="rc-save" onClick={() => setConfirming(true)}>
        {t("receivedCount.save")}
      </Button>
    </HStack>
  );

  // ASKED FIRST — it is never rolled back (a-rollback-only-undoes-a-take); what it will do, in units.
  const confirmDialog = (
    <ConfirmDialog
      open={confirming}
      onOpenChange={setConfirming}
      destructive={false}
      title={t("receivedCount.confirm.title")}
      message={t("receivedCount.confirm.message", {
        lines: changed
          .map(({ line, effect }) =>
            t("receivedCount.confirm.line", { name: line.name, from: line.received.toString(), to: effect.real.toString() }),
          )
          .join("; "),
      })}
      confirmLabel={t("receivedCount.save")}
      dismissLabel={t("receivedCount.confirm.dismiss")}
      onConfirm={confirm}
    />
  );

  if (isMobile) {
    return (
      <>
        <Drawer.Root
          open={open}
          onOpenChange={(e) => onOpenChange(e.open)}
          placement="bottom"
          closeOnInteractOutside={false}
          initialFocusEl={firstFocus}
        >
          <Portal>
            <Drawer.Backdrop />
            <Drawer.Positioner>
              <Drawer.Content ref={contentRef} roundedTop="l3" maxH="90dvh" data-testid="rc-sheet">
                <Drawer.Header pb="3">{head(<Drawer.Title>{t("receivedCount.title")}</Drawer.Title>)}</Drawer.Header>
                <Drawer.Body pt="0" data-testid="rc-dialog">
                  {body}
                </Drawer.Body>
                <Drawer.Footer>{buttons}</Drawer.Footer>
                <Drawer.CloseTrigger asChild>
                  <CloseButton size="sm" />
                </Drawer.CloseTrigger>
              </Drawer.Content>
            </Drawer.Positioner>
          </Portal>
        </Drawer.Root>
        {confirmDialog}
      </>
    );
  }

  return (
    <>
      <Dialog.Root
        open={open}
        onOpenChange={(e) => onOpenChange(e.open)}
        closeOnInteractOutside={false}
        // xl, not lg: the line's four figures and the count's box share one row (a-received-count-line-reads-product-batch-
        // then-the-count) — at lg the box wrapped under them.
        size="xl"
        scrollBehavior="inside"
        initialFocusEl={firstFocus}
      >
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content ref={contentRef} data-testid="rc-dialog">
              <Dialog.Header pb="3">{head(<Dialog.Title>{t("receivedCount.title")}</Dialog.Title>)}</Dialog.Header>
              <Dialog.Body pt="0" data-testid="rc-body">
                {body}
              </Dialog.Body>
              <Dialog.Footer>{buttons}</Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Dialog.CloseTrigger>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
      {confirmDialog}
    </>
  );
}

/**
 * One figure of the line — its name, then the number in its tone on a grey pill; a 0 stays grey. sm (owner,
 * 2026-12-16): the name 12px, the pill Chakra's `sm` badge (20px, its number 12px bold).
 */
function Fact({
  label,
  value,
  tone,
  testId,
}: {
  label: string;
  value: bigint;
  tone: "primary" | "success" | "error" | "warning";
  testId: string;
}) {
  const toned = value > 0n ? tone : undefined;

  return (
    <Flex align="center" gap="1" data-testid={testId}>
      <Text fontSize="xs" color="fg.muted">
        {label}
      </Text>
      <Badge
        colorPalette="gray"
        variant="subtle"
        size="sm"
        rounded="full"
        minW="5"
        h="5"
        px="1.5"
        justifyContent="center"
        fontSize="xs"
        fontWeight="bold"
        color={toned ? `${toned}.fg` : "fg.muted"}
        data-tone={toned}
        data-testid={`${testId}-value`}
      >
        {value.toString()}
      </Badge>
    </Flex>
  );
}

/** The racks holding the line's product here, with how many each holds — where units out come off (a-shelf-never-goes-below-zero). */
function ShelfSelect({
  shelves,
  value,
  onChange,
  label,
  placeholder,
  ariaLabel,
  testId,
}: {
  shelves: { rackId: bigint; units: bigint }[];
  value: string;
  onChange: (value: string) => void;
  label: (rackId: bigint, units: bigint) => string;
  placeholder: string;
  ariaLabel: string;
  testId: string;
}) {
  const collection = useMemo(
    () => createListCollection({ items: shelves.map((s) => ({ label: label(s.rackId, s.units), value: s.rackId.toString() })) }),
    [shelves, label],
  );

  return (
    <Select.Root
      collection={collection}
      value={value === "" ? [] : [value]}
      onValueChange={(e) => {
        const picked = e.value[0];
        if (picked !== undefined) onChange(picked);
      }}
    >
      <Select.HiddenSelect />
      <Select.Control>
        <Select.Trigger data-testid={testId} aria-label={ariaLabel}>
          <Select.ValueText placeholder={placeholder} />
        </Select.Trigger>
        <Select.IndicatorGroup>
          <Select.Indicator />
        </Select.IndicatorGroup>
      </Select.Control>
      {/* Inline, not portalled — inside the modal, as RackSelect. */}
      <Select.Positioner>
        <Select.Content>
          {collection.items.map((item) => (
            <Select.Item item={item} key={item.value} data-testid={`${testId}-option-${item.value}`}>
              <Box flex="1">
                <Select.ItemText>{item.label}</Select.ItemText>
              </Box>
              <Select.ItemIndicator />
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Positioner>
    </Select.Root>
  );
}
