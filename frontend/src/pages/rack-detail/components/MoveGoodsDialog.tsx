import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, Field, HStack, Icon, IconButton, Span, Stack, Text, Textarea } from "@chakra-ui/react";
import { ArrowRightLeft, Split, Undo2, X } from "lucide-react";

import { rpcError } from "../../../api/clients";
import { DialogSheet } from "../../../components/chrome/DialogSheet";
import { ListSkeleton } from "../../../components/feedback/ListSkeleton";
import { toaster } from "../../../components/feedback/Toaster";
import { CharCount } from "../../../components/inputs/CharCount";
import { QuantityInput } from "../../../components/inputs/QuantityInput";
import { RackSelect } from "../../../components/pickers/RackSelect";
import { RackIdentityCard } from "../../../features/racks/RackIdentityCard";
import { useRackCodes, useRackContents, useRackMove } from "../../../features/racks/queries";
import type { Rack, RackStockLine } from "../../../gen/warehouse/inventory/v1/rack_pb";
import { useIsMobile } from "../../../layouts/shell";
import { ShelfLine } from "./ShelfLine";

// ONE DESTINATION OF ONE PRODUCT. A product starts with one leg; "Split to Another Rack" adds more
// (a-move-is-one-rack-to-one-or-more-racks). A leg that is not `custom` goes to the dialog's default rack.
interface Leg {
  key: number;
  quantity: string;
  custom: boolean;
  // A rack id as a string, "" = not chosen. Read only when `custom`.
  to: string;
}

const firstLeg = (): Leg => ({ key: 0, quantity: "", custom: false, to: "" });

const units = (leg: Leg) => {
  const n = Number(leg.quantity);
  return Number.isInteger(n) && n > 0 ? n : 0;
};

// MoveGoodsDialog moves goods off THIS rack onto one or more racks of the same warehouse — staff reorganizing space
// (docs/business/inventory/placement_decision.md):
//
//   a-move-is-one-rack-to-one-or-more-racks   a default rack fills every line; any line may change it; a product
//                                             may be split over several racks — never back onto this one.
//   a-move-is-all-or-nothing                  one write for every line: refused whole, and the error names the
//                                             product. A product being counted is locked at 0.
//   the-move-dialog-shows-stock-count-only-for-now   each line's ceiling is its stock count, with no waiting note.
//   a-move-writes-one-transaction-per-owning-team    invisible here — the server splits by owner.
//
// Every product starts at 0 and "Move Everything" fills them, rather than every product starting full: a stray
// click on Move then moves nothing instead of the whole rack.
//
//   Ke rak *   [ B-02-1                ▾ ]                    the default
//   ┌ [img] Kopi Arabika 250g        12 di rak ini ┐
//   │ [ B-02-1        ▾ ] (  −  5  +  )            │          the default's code in quiet ink; picking one changes this
//   │ [ A-01-2        ▾ ] (  −  7  +  ) ×          │          line alone, and ↶ puts it back
//   └ ⑂ Bagi ke Rak Lain                           ┘
//
// What still stands in the way, or what is about to move, is one line over the buttons — always in sight, however long the
// rack's list is.
export function MoveGoodsDialog({
  warehouseId,
  rack,
  teamNames,
  open,
  onOpenChange,
}: {
  warehouseId: bigint;
  rack: Rack;
  teamNames: Map<string, string>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const formId = useId();
  const cancel = useRef<HTMLButtonElement>(null);

  const contents = useRackContents({ warehouseId, rackId: rack.id, enabled: open });
  const lines = contents.data?.lines ?? [];
  const products = contents.data?.products ?? new Map();

  const codesQuery = useRackCodes({ warehouseId, enabled: open });
  const codes = codesQuery.data ?? {};

  const [defaultTo, setDefaultTo] = useState("");
  const [legs, setLegs] = useState<Record<string, Leg[]>>({});
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  // A fresh dialog every time it opens: a move half-typed and cancelled is not a draft to come back to.
  useEffect(() => {
    if (!open) return;
    setDefaultTo("");
    setLegs({});
    setNote("");
    setError("");
  }, [open]);

  // The move refreshes the page itself: useRackMove invalidates `racks`, so the header, the shelf and the history read
  // again before the dialog closes (#120 — the page has no reload of its own to bump).
  const move = useRackMove();

  const legsOf = (productId: bigint) => legs[productId.toString()] ?? [firstLeg()];
  const setLegsOf = (productId: bigint, next: Leg[]) =>
    setLegs((prev) => ({ ...prev, [productId.toString()]: next }));

  const nameOf = (line: RackStockLine) =>
    products.get(line.productId.toString())?.name ??
    t("racks.detail.productUnknown", { id: line.productId.toString() });

  const resolvedTo = (leg: Leg) => (leg.custom ? leg.to : defaultTo);
  const codeOf = (rackId: string) => codes[rackId] ?? `#${rackId}`;

  // Everything the Move button waits on, worked out once, in the order a person would fix it.
  const plan = useMemo(() => {
    const out: { productId: bigint; quantity: bigint; toRackId: bigint }[] = [];
    const problems: string[] = [];
    const destinations = new Set<string>();
    let total = 0;
    let productCount = 0;

    for (const line of lines) {
      const productLegs = legs[line.productId.toString()] ?? [firstLeg()];
      const sum = productLegs.reduce((acc, leg) => acc + units(leg), 0);
      if (sum === 0) continue;

      productCount++;
      total += sum;

      if (line.counting) {
        problems.push(t("racks.move.problem.counting", { name: nameOf(line) }));
        continue;
      }

      if (BigInt(sum) > line.onHand) {
        problems.push(t("racks.move.problem.tooMany", { name: nameOf(line), count: Number(line.onHand) }));
      }

      const seen = new Set<string>();
      for (const leg of productLegs) {
        if (units(leg) === 0) continue;

        const to = resolvedTo(leg);
        if (to === "") {
          // The default is missing once, however many lines wait for it.
          problems.push(leg.custom ? t("racks.move.problem.noRack", { name: nameOf(line) }) : t("racks.move.problem.noDefault"));
          continue;
        }
        if (seen.has(to)) {
          problems.push(t("racks.move.problem.twice", { name: nameOf(line), code: codeOf(to) }));
          continue;
        }

        seen.add(to);
        destinations.add(to);
        out.push({ productId: line.productId, quantity: BigInt(units(leg)), toRackId: BigInt(to) });
      }
    }

    return { lines: out, problems: [...new Set(problems)], total, productCount, rackCount: destinations.size };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, legs, defaultTo, products, codes, t]);

  const canSubmit = plan.total > 0 && plan.problems.length === 0 && !move.isPending;

  function moveEverything() {
    const next: Record<string, Leg[]> = { ...legs };

    for (const line of lines) {
      if (line.counting) continue;

      const productLegs = legsOf(line.productId);
      const others = productLegs.slice(1).reduce((acc, leg) => acc + units(leg), 0);
      const rest = Math.max(0, Number(line.onHand) - others);
      next[line.productId.toString()] = [{ ...productLegs[0]!, quantity: String(rest) }, ...productLegs.slice(1)];
    }

    setLegs(next);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;

    setError("");
    const moved = plan.total;

    move.mutate(
      { teamId: warehouseId, fromRackId: rack.id, lines: plan.lines, description: note.trim() },
      {
        onSuccess: () => {
          toaster.create({ type: "success", title: t("racks.move.done", { count: moved, code: rack.code }) });
          onOpenChange(false);
        },
        // ALL OR NOTHING: a refusal means nothing moved, and the message names the product to fix.
        onError: (err) => setError(rpcError(err)),
      },
    );
  }

  const legRow = (line: RackStockLine, productLegs: Leg[], leg: Leg, i: number) => {
    const pid = line.productId.toString();
    const others = productLegs.reduce((acc, l) => (l.key === leg.key ? acc : acc + units(l)), 0);
    const update = (patch: Partial<Leg>) =>
      setLegsOf(
        line.productId,
        productLegs.map((l) => (l.key === leg.key ? { ...l, ...patch } : l)),
      );
    // The first line can go back to the default; a split line has none to go back to, only away.
    const end =
      i > 0
        ? {
            icon: X,
            label: t("racks.move.remove"),
            testId: `move-remove-${pid}-${i}`,
            onClick: () => setLegsOf(line.productId, productLegs.filter((l) => l.key !== leg.key)),
          }
        : leg.custom
          ? {
              icon: Undo2,
              label: t("racks.move.useDefault"),
              testId: `move-use-default-${pid}-${i}`,
              onClick: () => update({ custom: false, to: "" }),
            }
          : null;

    return (
      <HStack key={leg.key} gap="2" data-testid={`move-leg-${pid}-${i}`}>
        <Box flex="1" minW="0">
          <RackSelect
            warehouseId={warehouseId}
            value={leg.custom ? leg.to : ""}
            onChange={(to) => update({ custom: true, to })}
            placeholder={leg.custom ? undefined : defaultTo ? codeOf(defaultTo) : t("racks.move.noDefault")}
            allowUnplaced={false}
            excludeRackId={rack.id}
            sheetTitle={t("racks.move.defaultTo")}
            testId={`move-to-${pid}-${i}`}
          />
        </Box>
        <QuantityInput
          boxed
          size="sm"
          value={leg.quantity}
          onChange={(quantity) => update({ quantity })}
          min={0}
          max={Math.max(0, Number(line.onHand) - others)}
          aria-label={t("racks.move.quantity", { name: nameOf(line) })}
          testId={`move-qty-${pid}-${i}`}
        />
        {end ? (
          <IconButton
            size="sm"
            variant="ghost"
            flexShrink={0}
            aria-label={end.label}
            title={end.label}
            data-testid={end.testId}
            onClick={end.onClick}
          >
            <Icon as={end.icon} boxSize="4" />
          </IconButton>
        ) : (
          // Its room, so the counts of a split product stand in one column.
          productLegs.length > 1 && <Box w="9" flexShrink={0} />
        )}
      </HStack>
    );
  };

  const split = (line: RackStockLine, productLegs: Leg[]) =>
    setLegsOf(line.productId, [
      ...productLegs,
      { key: Math.max(...productLegs.map((l) => l.key)) + 1, quantity: "", custom: true, to: "" },
    ]);

  const goods = contents.isPending ? (
    <ListSkeleton rows={3} testId="move-loading" />
  ) : contents.isError ? (
    <Text color="error.fg" data-testid="move-contents-error">
      {rpcError(contents.error)}
    </Text>
  ) : lines.length === 0 ? (
    <Text color="fg.muted" data-testid="move-empty">
      {t("racks.move.empty")}
    </Text>
  ) : (
    <Stack gap="field">
      {lines.map((line) => {
        const product = products.get(line.productId.toString());
        const productLegs = legsOf(line.productId);

        return (
          <ShelfLine
            key={line.productId.toString()}
            line={line}
            product={product}
            name={nameOf(line)}
            teamName={product ? teamNames.get(product.teamId.toString()) : undefined}
            testId="move"
          >
            <Stack gap="2">
              {productLegs.map((leg, i) => legRow(line, productLegs, leg, i))}
              <Button
                size="xs"
                variant="ghost"
                alignSelf="flex-start"
                ms="-2"
                data-testid={`move-split-${line.productId}`}
                onClick={() => split(line, productLegs)}
              >
                <Icon as={Split} boxSize="3" />
                {t("racks.move.split")}
              </Button>
            </Stack>
          </ShelfLine>
        );
      })}
    </Stack>
  );

  const more = plan.problems.length - 1;
  const status =
    plan.total === 0 ? null : plan.problems.length > 0 ? (
      <Text fontSize="sm" color="error.fg" data-testid="move-problem">
        {plan.problems[0]}
        {more > 0 && <Span color="fg.muted"> {t("racks.move.problem.more", { count: more })}</Span>}
      </Text>
    ) : (
      <Text fontSize="sm" color="fg.muted" data-testid="move-summary">
        {t("racks.move.summary", { units: plan.total, products: plan.productCount, racks: plan.rackCount })}
      </Text>
    );
  const half = isMobile ? "1" : undefined;

  return (
    <DialogSheet
      sheet={isMobile}
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={t("racks.move.title")}
      contentTestId="move-goods-dialog"
      closeOnInteractOutside={false}
      // Its first field would open lit in the main tone, which reads as an error on a phone.
      initialFocusEl={isMobile ? () => cancel.current : undefined}
      body={
        <form id={formId} onSubmit={submit}>
          <Stack gap="card">
            <RackIdentityCard rack={rack} testId="move-identity" />

            {error && (
              <Alert.Root status="error" data-testid="move-error">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{t("racks.move.refused")}</Alert.Title>
                  <Alert.Description>{error}</Alert.Description>
                </Alert.Content>
              </Alert.Root>
            )}

            <Field.Root required>
              <Field.Label>{t("racks.move.defaultTo")}</Field.Label>
              <RackSelect
                warehouseId={warehouseId}
                value={defaultTo}
                onChange={setDefaultTo}
                allowUnplaced={false}
                excludeRackId={rack.id}
                sheetTitle={t("racks.move.defaultTo")}
                testId="move-default-to"
              />
              <Field.HelperText>{t("racks.move.defaultToHelp")}</Field.HelperText>
            </Field.Root>

            <Stack gap="2">
              <HStack justify="space-between">
                <Text fontWeight="bold" fontSize="sm">
                  {t("racks.move.products")}
                </Text>
                <Button
                  size="xs"
                  variant="outline"
                  data-testid="move-everything"
                  disabled={lines.length === 0}
                  onClick={moveEverything}
                >
                  {t("racks.move.everything")}
                </Button>
              </HStack>
              {goods}
            </Stack>

            <Field.Root>
              <Field.Label>{t("racks.move.note")}</Field.Label>
              {/* Four rows — why a whole shelf moved takes more words than one product's change; its count against the limit
                  (a-limited-field-shows-its-count). */}
              <Textarea
                rows={4}
                value={note}
                maxLength={500}
                placeholder={t("racks.move.notePlaceholder")}
                data-testid="move-note"
                onChange={(e) => setNote(e.target.value)}
              />
              <CharCount value={note} max={500} testId="move-note-count" />
            </Field.Root>
          </Stack>
        </form>
      }
      footer={
        <Stack gap="2" w="full" direction={{ base: "column", md: "row" }} align={{ md: "center" }}>
          <Box flex="1" minW="0">
            {status}
          </Box>
          <HStack gap="2">
            <Button ref={cancel} variant="outline" flex={half} data-testid="move-cancel" onClick={() => onOpenChange(false)}>
              {t("racks.move.cancel")}
            </Button>
            <Button
              type="submit"
              form={formId}
              colorPalette="brand"
              flex={half}
              disabled={!canSubmit}
              loading={move.isPending}
              data-testid="move-submit"
            >
              <Icon as={ArrowRightLeft} boxSize="4" />
              {t("racks.move.submit")}
            </Button>
          </HStack>
        </Stack>
      }
    />
  );
}
