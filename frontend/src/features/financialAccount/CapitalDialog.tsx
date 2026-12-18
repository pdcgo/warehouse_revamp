import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, Text, Textarea } from "@chakra-ui/react";

import { rpcError } from "../../api/clients";
import { toaster } from "../../components/feedback/Toaster";
import { DatePicker } from "../../components/datetime/DatePicker";
import { CurrencyInput } from "../../components/inputs/CurrencyInput";
import { RadioPills } from "../../components/inputs/RadioPills";
import { CapitalDirection, type FinancialAccount } from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { todayWibDateInput } from "../../lib/datetime";
import { formatRupiahNumber } from "../../lib/money";
import { FormDialog } from "./FormDialog";
import { useCapital } from "./queries";
import { useTeam } from "../team/TeamContext";

// Setor / Tarik Modal — the business owner's own money, put in or taken out (capital-joins-the-types; the
// action's name, `capital-reads-setor-tarik-modal`).
//
// The person picks a DIRECTION and types a positive amount; the sign is the server's to apply. Nobody
// types a minus into a money field here.
//
// ON A SELLING TEAM'S ACCOUNT the act is also Biaya's Setoran modal / Prive — one record, two doors
// (prive-and-deposit-on-pengeluaran-are-the-accounts-capital; the server records it there from the account row), and the
// dialog says so in one line. A warehouse team's Setor / Tarik Modal stays on the account page alone: no line.
//
// ⚠ GOING BELOW ZERO IS ALLOWED, and Tarik Modal says so before it happens rather than refusing — as the transfer
// dialog does (below-zero-is-warned-never-refused; acceptance financial_account/capital.md 15, #477): the balance
// after the act under the amount, and the transfer's own warning line once a withdrawal would take it under zero.
export function CapitalDialog({
  teamId,
  account,
  balance,
  open,
  onOpenChange,
}: {
  teamId: bigint;
  account: FinancialAccount;
  /** The account's balance now — for the "after" line and the below-zero warning. Undefined while it loads. */
  balance: number | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  // JAKARTA'S DAY, not the viewer's (a-table-date-is-short-and-every-time-is-wib) — the pre-fill and the ceiling are the
  // day the server files it under. A laptop on UTC is still on yesterday from 00:00 to 07:00 WIB; one in Makassar is on
  // tomorrow from 23:00 WIB, which the server refuses as the future.
  const today = todayWibDateInput();
  const capital = useCapital();
  const onBiaya = useTeam().current?.teamType === TeamType.SELLING;

  const [error, setError] = useState("");
  const [direction, setDirection] = useState(CapitalDirection.IN);
  const [amount, setAmount] = useState("");
  const [occurredOn, setOccurredOn] = useState(today);
  const [note, setNote] = useState("");

  const value = amount === "" ? 0 : Number(amount);
  const canSave = value > 0 && occurredOn !== "";
  // The sign is the server's to apply (capital-joins-the-types); the dialog only previews it.
  const after = balance === undefined ? undefined : direction === CapitalDirection.OUT ? balance - value : balance + value;
  // Only a WITHDRAWAL takes an account under zero — Setor never does, even on an account already below it.
  const belowZero = direction === CapitalDirection.OUT && after !== undefined && after < 0 && value > 0;

  function submit() {
    setError("");
    capital.mutate(
      { teamId, accountId: account.id, direction, amount: value, occurredOn, note },
      {
        onSuccess: () => {
          toaster.create({
            type: "success",
            title: t(direction === CapitalDirection.IN ? "financialAccounts.toast.capitalIn" : "financialAccounts.toast.capitalOut", {
              amount: formatRupiahNumber(value),
              name: account.name,
            }),
          });
          onOpenChange(false);
        },
        onError: (err) => setError(rpcError(err)),
      },
    );
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("financialAccounts.capital.title", { name: account.name })}
      error={error}
      busy={capital.isPending}
      canSave={canSave}
      testId="capital"
      onSubmit={submit}
    >
      <RadioPills
        value={String(direction)}
        onChange={(v) => setDirection(Number(v) as CapitalDirection)}
        ariaLabel={t("financialAccounts.capital.direction")}
        testId="capital-direction"
        options={[
          { value: String(CapitalDirection.IN), label: t("financialAccounts.capital.in"), testId: "capital-in" },
          { value: String(CapitalDirection.OUT), label: t("financialAccounts.capital.out"), testId: "capital-out" },
        ]}
      />
      {onBiaya && (
        <Text fontSize="xs" color="fg.muted" data-testid="capital-on-expenses-hint">
          {t("expenses.types.capitalOnExpenses")}
        </Text>
      )}

      <Field.Root required>
        <Field.Label>{t("financialAccounts.amount")}</Field.Label>
        <CurrencyInput value={amount} data-testid="capital-amount" onChange={setAmount} />
        <Field.HelperText>{t("financialAccounts.capital.help")}</Field.HelperText>
        {after !== undefined && (
          <Field.HelperText data-testid="capital-after">
            {t("financialAccounts.capital.after", { name: account.name, amount: formatRupiahNumber(after) })}
          </Field.HelperText>
        )}
      </Field.Root>

      {belowZero && (
        <Text fontSize="sm" color="fg.warning" data-testid="capital-below-zero">
          {t("financialAccounts.capital.belowZero", { name: account.name })}
        </Text>
      )}

      <Field.Root required>
        <Field.Label>{t("financialAccounts.movedOn")}</Field.Label>
        <DatePicker value={occurredOn} onChange={setOccurredOn} max={today} testId="capital-on" />
      </Field.Root>

      <Field.Root>
        <Field.Label>{t("financialAccounts.note")}</Field.Label>
        <Textarea
          value={note}
          rows={3}
          resize="vertical"
          placeholder={t("financialAccounts.capital.notePlaceholder")}
          data-testid="capital-note"
          onChange={(e) => setNote(e.target.value)}
        />
      </Field.Root>
    </FormDialog>
  );
}
