import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Box, Button, Field, HStack, Icon, Input, Stack, Text, Textarea } from "@chakra-ui/react";
import { Gift } from "lucide-react";

import { rpcError } from "../../../api/clients";
import { DialogSheet } from "../../../components/chrome/DialogSheet";
import { ListSkeleton } from "../../../components/feedback/ListSkeleton";
import { toaster } from "../../../components/feedback/Toaster";
import { CharCount } from "../../../components/inputs/CharCount";
import { QuantityInput } from "../../../components/inputs/QuantityInput";
import { RackIdentityCard } from "../../../features/racks/RackIdentityCard";
import { useRackContents, useRackSample } from "../../../features/racks/queries";
import type { Rack, RackStockLine } from "../../../gen/warehouse/inventory/v1/rack_pb";
import { useIsMobile } from "../../../layouts/shell";
import { ShelfLine } from "./ShelfLine";

const units = (raw: string | undefined) => {
  const n = Number(raw ?? "");
  return Number.isInteger(n) && n > 0 ? n : 0;
};

// RecordSampleDialog records a sample: a person asked at the warehouse, and staff took the goods off THIS rack and
// handed them over (docs/business/inventory/transaction_decision.md, placement_decision.md):
//
//   a-sample-is-handed-over-at-the-warehouse      goods going OUT, by hand — no order, no courier.
//   a-sample-names-the-rack-it-was-taken-from     the page's rack, never chosen here.
//   a-sample-is-recorded-on-rack-detail           this dialog, beside Move Goods.
//   a-handed-over-sample-is-final                 nothing here undoes it — the dialog says so before it is sent.
//
//   a-sample-is-a-stock-out-at-batch-value        no money moves and nobody on the owning team is asked to agree, so
//                                                 there is no "agreed by" field — the team sees the sample instead.
export function RecordSampleDialog({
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

  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [recipient, setRecipient] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setQuantities({});
    setRecipient("");
    setNote("");
    setError("");
  }, [open]);

  // The sample refreshes the page itself: useRackSample invalidates `racks`, so the header, the shelf and the history
  // read again before the dialog closes (#120 — the page has no reload of its own to bump).
  const sample = useRackSample();

  const nameOf = (line: RackStockLine) =>
    products.get(line.productId.toString())?.name ??
    t("racks.detail.productUnknown", { id: line.productId.toString() });

  const plan = useMemo(() => {
    const out: { productId: bigint; quantity: bigint }[] = [];
    let total = 0;

    for (const line of lines) {
      const n = units(quantities[line.productId.toString()]);
      if (n === 0 || line.counting) continue;

      total += n;
      out.push({ productId: line.productId, quantity: BigInt(n) });
    }

    return { lines: out, total };
  }, [lines, quantities]);

  const recipientMissing = recipient.trim() === "";
  const canSubmit = plan.total > 0 && !recipientMissing && !sample.isPending;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;

    setError("");
    const given = plan.total;

    sample.mutate(
      {
        teamId: warehouseId,
        rackId: rack.id,
        lines: plan.lines,
        recipient: recipient.trim(),
        description: note.trim(),
      },
      {
        onSuccess: () => {
          toaster.create({ type: "success", title: t("racks.sample.done", { count: given, code: rack.code }) });
          onOpenChange(false);
        },
        onError: (err) => setError(rpcError(err)),
      },
    );
  }

  const goods = contents.isPending ? (
    <ListSkeleton rows={3} testId="sample-loading" />
  ) : contents.isError ? (
    <Text color="error.fg" data-testid="sample-contents-error">
      {rpcError(contents.error)}
    </Text>
  ) : lines.length === 0 ? (
    <Text color="fg.muted" data-testid="sample-empty">
      {t("racks.sample.empty")}
    </Text>
  ) : (
    <Stack gap="field">
      {lines.map((line) => {
        const product = products.get(line.productId.toString());
        const pid = line.productId.toString();

        return (
          <ShelfLine
            key={pid}
            line={line}
            product={product}
            name={nameOf(line)}
            teamName={product ? teamNames.get(product.teamId.toString()) : undefined}
            testId="sample"
            beside={
              <QuantityInput
                boxed
                size="sm"
                value={quantities[pid] ?? ""}
                onChange={(quantity) => setQuantities((prev) => ({ ...prev, [pid]: quantity }))}
                min={0}
                max={Number(line.onHand)}
                aria-label={t("racks.sample.quantity", { name: nameOf(line) })}
                testId={`sample-qty-${pid}`}
              />
            }
          />
        );
      })}
    </Stack>
  );
  const half = isMobile ? "1" : undefined;

  return (
    <DialogSheet
      sheet={isMobile}
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={t("racks.sample.title")}
      contentTestId="record-sample-dialog"
      closeOnInteractOutside={false}
      // A phone starts on Batal: its keyboard would cover the sheet.
      initialFocusEl={isMobile ? () => cancel.current : undefined}
      body={
        <form id={formId} onSubmit={submit}>
          <Stack gap="card">
            <RackIdentityCard rack={rack} testId="sample-identity" />

            {error && (
              <Alert.Root status="error" data-testid="sample-error">
                <Alert.Indicator />
                <Alert.Content>
                  <Alert.Title>{t("racks.sample.refused")}</Alert.Title>
                  <Alert.Description>{error}</Alert.Description>
                </Alert.Content>
              </Alert.Root>
            )}

            {/* FINAL, said before it is sent: a sample is never rolled back (a-handed-over-sample-is-final). */}
            <Text fontSize="sm" color="fg.muted" data-testid="sample-final">
              {t("racks.sample.intro")}
            </Text>

            {goods}

            <Field.Root required invalid={plan.total > 0 && recipientMissing}>
              <Field.Label>{t("racks.sample.recipient")}</Field.Label>
              <Input
                value={recipient}
                maxLength={200}
                placeholder={t("racks.sample.recipientPlaceholder")}
                data-testid="sample-recipient"
                onChange={(e) => setRecipient(e.target.value)}
              />
              <Field.HelperText>{t("racks.sample.recipientHelp")}</Field.HelperText>
              <CharCount value={recipient} max={200} testId="sample-recipient-count" />
            </Field.Root>

            <Field.Root>
              <Field.Label>{t("racks.move.note")}</Field.Label>
              {/* A note is a two-row box, its count against the limit (a-limited-field-shows-its-count). */}
              <Textarea
                rows={2}
                value={note}
                maxLength={500}
                placeholder={t("racks.sample.notePlaceholder")}
                data-testid="sample-note"
                onChange={(e) => setNote(e.target.value)}
              />
              <CharCount value={note} max={500} testId="sample-note-count" />
            </Field.Root>
          </Stack>
        </form>
      }
      footer={
        // How much is about to go, over the buttons — in sight however long the rack's list is.
        <Stack gap="2" w="full" direction={{ base: "column", md: "row" }} align={{ md: "center" }}>
          <Box flex="1" minW="0">
            {plan.total > 0 && (
              <Text fontSize="sm" color="fg.muted" data-testid="sample-summary">
                {t("racks.sample.summary", { units: plan.total, products: plan.lines.length })}
              </Text>
            )}
          </Box>
          <HStack gap="2">
            <Button ref={cancel} variant="outline" flex={half} data-testid="sample-cancel" onClick={() => onOpenChange(false)}>
              {t("racks.move.cancel")}
            </Button>
            <Button
              type="submit"
              form={formId}
              colorPalette="brand"
              flex={half}
              disabled={!canSubmit}
              loading={sample.isPending}
              data-testid="sample-submit"
            >
              <Icon as={Gift} boxSize="4" />
              {t("racks.sample.submit")}
            </Button>
          </HStack>
        </Stack>
      }
    />
  );
}
