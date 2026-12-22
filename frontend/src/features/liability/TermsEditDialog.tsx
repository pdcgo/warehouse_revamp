import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  CloseButton,
  Dialog,
  Field,
  Portal,
  RadioGroup,
  Stack,
  Text,
  Textarea,
} from "@chakra-ui/react";

import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { rpcError } from "../../api/clients";
import { useSetTerms } from "./queries";
import type { LiabilityTerms } from "../../gen/warehouse/liability/v1/liability_pb";
import { limitStateOf, type LimitState } from "./CreditMeter";

export interface CounterpartyOption {
  id: bigint;
  name: string;
}

interface TermsEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamId: bigint;
  /** Editing an existing row; absent when setting terms for a counterparty that has none. */
  editing?: LiabilityTerms;
  /** Only used when adding — the teams this creditor trades with that have no terms yet. */
  options: CounterpartyOption[];
  /**
   * PIN the counterparty and hide the picker.
   *
   * ⚠ THIS IS WHAT GIVES THE DEFAULT ROW A HOME (the-default-terms-row-is-a-dialog-on-the-list).
   * `counterparty_id = 0` is terms for every team without their own, and it is NOT A PAIR — so it can
   * never appear on `/liability/:counterpartyId`. The list opens this dialog with `0n` pinned.
   *
   * Without it a first-time default would fall back to `options[0]`, i.e. an actual team, and
   * somebody setting "the house rate" would quietly set one counterparty's instead.
   */
  fixedCounterpartyId?: bigint;
  /**
   * TRUE when the caller is ROOT or ADMIN — writing somebody else's terms.
   *
   * ⚠ This is what makes the reason REQUIRED, per
   * docs/business/balance/context_decision.md#a-limit-change-is-recorded: a creditor setting its own
   * terms owes nobody an explanation, somebody else changing them does. The server decides this for
   * real — the flag here only shapes the form, because a UI that let an override through with no
   * reason would be showing a field the write is going to reject.
   */
  overrideWriter: boolean;
}

// TermsEditDialog sets one pair's terms (#189).
//
// ⚠ THE LIMIT IS A THREE-WAY CHOICE, NOT A NUMBER FIELD, and that is the entire point of this
// dialog. `unlimited`, `frozen` and a ceiling are three different acts, and a single money input
// cannot express the first: a blank field would coerce to 0, which means the OPPOSITE of what the
// person leaving it blank intended. So the choice is explicit and the amount only appears once a
// ceiling is chosen.
export function TermsEditDialog({
  open,
  onOpenChange,
  teamId,
  editing,
  options,
  fixedCounterpartyId,
  overrideWriter,
}: TermsEditDialogProps) {
  const { t } = useTranslation();
  const setTerms = useSetTerms();

  const isEdit = !!editing;
  // The counterparty is shown rather than chosen when we are editing an existing row OR when the
  // caller has pinned one. Both mean the same thing to the form: there is nothing to pick.
  const pinned = fixedCounterpartyId !== undefined;

  const [counterpartyId, setCounterpartyId] = useState<string>("0");
  const [limitMode, setLimitMode] = useState<LimitState>("unlimited");
  const [limit, setLimit] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Reset from the row every time the dialog opens, so a cancelled edit never leaks into the next
  // one. Keyed on `open` as well as the row: reopening the SAME row after a cancel must also reset.
  // NOT on `options`: the page hands a fresh array on every render, and a re-render while the dialog is open (a refetch)
  // would wipe the team just picked.
  useEffect(() => {
    if (!open) return;

    setError(null);
    setReason("");

    if (editing) {
      setCounterpartyId(editing.counterpartyId.toString());
      setLimitMode(limitStateOf(editing.creditLimit));
      setLimit(editing.creditLimit && editing.creditLimit > 0 ? String(editing.creditLimit) : "");
      return;
    }

    // THE PICKER STARTS EMPTY: the team is the person's pick, never the list's first row — and 0 is no longer one of its
    // choices (the default row has its own dialog, pinned at 0), so an unpicked form cannot be saved.
    setCounterpartyId(fixedCounterpartyId?.toString() ?? "0");
    setLimitMode("unlimited");
    setLimit("");
  }, [open, editing, fixedCounterpartyId]);

  const busy = setTerms.isPending;
  const needsReason = overrideWriter;
  const picking = !isEdit && !pinned;
  const ready =
    (!picking || BigInt(counterpartyId) > 0n) &&
    (!needsReason || reason.trim().length > 0) &&
    (limitMode !== "capped" || limit.trim().length > 0);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setError(null);

    // The three states, mapped to the wire exactly once. `undefined` is UNLIMITED and `0n` is
    // FROZEN — never let a blank input decide which.
    const creditLimit =
      limitMode === "unlimited" ? undefined : limitMode === "frozen" ? 0 : Number(limit || "0");

    try {
      await setTerms.mutateAsync({
        teamId,
        counterpartyId: BigInt(counterpartyId),
        // No fee rides along any more: the warehouse's fee is warehouse_service's, frozen on each order
        // (the-flat-rate-is-dropped-last, step 5).
        // No markup rides along any more: the column is gone, and the product fee is the order lines' frozen totals,
        // priced at each product's own `cross_markup_bps` (the-ledger-charges-the-frozen-line-total).
        creditLimit,
        reason: reason.trim(),
      });
      onOpenChange(false);
    } catch (err) {
      setError(rpcError(err));
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} placement="center">
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content>
            <form onSubmit={submit}>
              <Dialog.Header>
                {/* Title Case, per the dialog rule in CLAUDE.md. */}
                <Dialog.Title>{isEdit ? t("terms.editTitle") : t("terms.setTitle")}</Dialog.Title>
              </Dialog.Header>

              <Dialog.Body>
                <Stack gap="field">
                  <Field.Root required>
                    <Field.Label>{t("terms.counterparty")}</Field.Label>
                    {isEdit || pinned ? (
                      <Text data-testid="terms-counterparty-fixed">
                        {/* The team's NAME — the caller passes it in `options` — and the id only when nothing named it. */}
                        {BigInt(counterpartyId) === 0n
                          ? t("terms.defaultRow")
                          : (options.find((o) => o.id.toString() === counterpartyId)?.name ??
                            t("terms.teamFallback", { id: counterpartyId }))}
                      </Text>
                    ) : (
                      // THE SHARED TEAM PICKER (the-liability-popups-pick-a-team-with-team-select): exactly the teams
                      // the page passes — those without a limit of their own — searchable by name or code, each with
                      // its type badge. Inline, not portalled: a portalled list sits outside the modal and cannot be
                      // clicked. The default row is not one of them: it has its own dialog, pinned at 0.
                      <TeamSelect
                        testId="terms-counterparty"
                        onlyTeamIds={options.map((o) => o.id)}
                        value={BigInt(counterpartyId)}
                        onChange={(id) => setCounterpartyId(id.toString())}
                        disabled={busy}
                        portalled={false}
                        placeholder={t("terms.counterpartyPlaceholder")}
                      />
                    )}
                  </Field.Root>

                  <Field.Root required>
                    <Field.Label>{t("terms.creditLimit")}</Field.Label>
                    <RadioGroup.Root
                      value={limitMode}
                      onValueChange={(e) => setLimitMode((e.value ?? "unlimited") as LimitState)}
                    >
                      <Stack gap="2">
                        <RadioGroup.Item value="unlimited" data-testid="terms-limit-unlimited">
                          <RadioGroup.ItemHiddenInput />
                          <RadioGroup.ItemIndicator />
                          <RadioGroup.ItemText>{t("terms.limitUnlimited")}</RadioGroup.ItemText>
                        </RadioGroup.Item>
                        <RadioGroup.Item value="capped" data-testid="terms-limit-capped">
                          <RadioGroup.ItemHiddenInput />
                          <RadioGroup.ItemIndicator />
                          <RadioGroup.ItemText>{t("terms.limitCapped")}</RadioGroup.ItemText>
                        </RadioGroup.Item>
                        <RadioGroup.Item value="frozen" data-testid="terms-limit-frozen">
                          <RadioGroup.ItemHiddenInput />
                          <RadioGroup.ItemIndicator />
                          <RadioGroup.ItemText>{t("terms.limitFrozen")}</RadioGroup.ItemText>
                        </RadioGroup.Item>
                      </Stack>
                    </RadioGroup.Root>

                    {limitMode === "capped" && (
                      <CurrencyInput
                        value={limit}
                        onChange={setLimit}
                        disabled={busy}
                        data-testid="terms-limit-amount"
                      />
                    )}

                    <Field.HelperText>{t("terms.limitHelp")}</Field.HelperText>
                  </Field.Root>

                  {/* ⛔ THE CROSS-PRODUCT MARKUP IS NOT A TERM (owner): it is a property of the
                      PRODUCT, not of a credit relationship — `products.cross_markup_bps` in
                      product_service, frozen on each order line by the take. Setting it here made a
                      rate that varies per product look like one rate per counterparty, and the terms
                      no longer carry one at all (the-ledger-charges-the-frozen-line-total). */}

                  <Field.Root required={needsReason}>
                    <Field.Label>{t("terms.reason")}</Field.Label>
                    <Textarea
                      value={reason}
                      disabled={busy}
                      placeholder={t("terms.reasonPlaceholder")}
                      data-testid="terms-reason"
                      onChange={(e) => setReason(e.target.value)}
                    />
                    <Field.HelperText>
                      {needsReason ? t("terms.reasonRequired") : t("terms.reasonOptional")}
                    </Field.HelperText>
                  </Field.Root>

                  {error && (
                    <Dialog.Description color="error.fg" data-testid="terms-form-error">
                      {error}
                    </Dialog.Description>
                  )}
                </Stack>
              </Dialog.Body>

              <Dialog.Footer>
                <Dialog.ActionTrigger asChild>
                  <Button variant="outline" disabled={busy}>
                    {t("common.cancel")}
                  </Button>
                </Dialog.ActionTrigger>
                <Button
                  type="submit"
                  colorPalette="brand"
                  loading={busy}
                  disabled={!ready}
                  data-testid="terms-submit"
                >
                  {t("terms.save")}
                </Button>
              </Dialog.Footer>
            </form>

            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
