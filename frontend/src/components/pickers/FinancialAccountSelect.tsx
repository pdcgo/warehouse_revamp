import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Badge, HStack, Select, Span, createListCollection } from "@chakra-ui/react";

import {
  type FinancialAccountProvider,
  FinancialAccountStatus,
} from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { ProviderBadge } from "../../features/financialAccount/badges";
import { useFinancialAccountOptions } from "../../features/financialAccount/queries";
import { isUnknown } from "../../features/financialAccount/vocab";

export interface FinancialAccountSelectProps {
  /** The team whose accounts to offer — an account is team-scoped, so this is required. */
  teamId: bigint;
  /** Selected account id (0n = none). */
  value?: bigint;
  onChange?: (accountId: bigint) => void;
  /** Accounts that may not be picked here — a transfer's *to* leaves out its *from*. */
  excludeIds?: bigint[];
  /** Pick the only option when there is exactly one — the restock form's pre-fill. */
  autoPickSingle?: boolean;
  placeholder?: string;
  /**
   * What the trigger says when there is nothing to pick — the restock form's short *No account yet*, its account box
   * saying under it who can fix that (the-account-box-points-to-the-accounts-page). Default: the picker's own line for
   * the case.
   */
  emptyText?: string;
  /**
   * While there is nothing to pick, read the accounts again when the person comes back to the tab — the restock form's
   * helper opens Financial Accounts in a new tab (a-helper-link-opens-a-new-tab).
   */
  rereadOnReturn?: boolean;
  /**
   * An × on a picked account that sets it back to none (`0n`) — a list's FILTER by the account that paid
   * (every-filter-clears-from-its-own-x). A form's required Paid from leaves it off.
   */
  clearable?: boolean;
  /**
   * The ARCHIVED accounts too, after the active ones and marked *Arsip* — a list's FILTER by the account that paid
   * (Biaya's *Dibayar dari*, the-expenses-list-takes-the-list-shape: an old expense may be paid from an account archived
   * since). Every form leaves it off: an archived account pays nothing.
   */
  includeArchived?: boolean;
  disabled?: boolean;
  testId?: string;
}

type AccountItem = { label: string; value: string; provider: FinancialAccountProvider; tail: string; archived: boolean };

// The last four of a number — enough to tell BCA Operasional's 7890 from BCA Gaji's 7891 at a glance,
// without printing a whole account number into every dropdown.
const tailOf = (accountNumber: string) => (accountNumber.length > 4 ? `•••${accountNumber.slice(-4)}` : accountNumber);

// FinancialAccountSelect — WHICH of the team's accounts. For recording a fact: which account paid, which
// one money moved to (docs/business/financial_account).
//
// ⚠ IT SHOWS NO BALANCE. A person picking the account that paid is saying what happened, and a number
// beside each option invites "pick the one with money in it" — which is a different, wrong answer.
// Balances are on the accounts page.
//
// Offers ACTIVE accounts only (an archived account is out of every form's picker — `includeArchived` adds them for a
// list's filter), and NEVER an `unknown` one:
// it is nobody's Paid from and no transfer's destination until its bank is named
// (a-shop-with-no-account-gets-an-unknown-one). Every *Paid from* offers all of them — no account is marked for paying
// (any-active-account-pays).
export const description =
  "Picks one of the team's active accounts — name, provider and the number's last four, never a balance. Leaves out unknown accounts; can pre-pick a single option. `clearable` puts an × on a picked account for a list's filter; clearing emits 0.";

export function FinancialAccountSelect({
  teamId,
  value,
  onChange,
  excludeIds = [],
  autoPickSingle = false,
  placeholder,
  emptyText: emptyTextProp,
  rereadOnReturn = false,
  clearable = false,
  includeArchived = false,
  disabled,
  testId = "financial-account-select",
}: FinancialAccountSelectProps) {
  const { t } = useTranslation();
  const query = useFinancialAccountOptions({ teamId, rereadOnReturn, includeArchived });

  const excluded = excludeIds.map(String).join(",");
  const accounts = useMemo(
    () => (query.data ?? []).filter((a) => !isUnknown(a) && !excluded.split(",").includes(a.id.toString())),
    [query.data, excluded],
  );

  // The restock form's pre-fill: ONE account is the answer, so asking would be ceremony.
  // Only once the list has resolved, and never over a value somebody already chose.
  useEffect(() => {
    if (autoPickSingle && query.isSuccess && accounts.length === 1 && (!value || value === 0n)) {
      onChange?.(accounts[0]!.id);
    }
  }, [autoPickSingle, query.isSuccess, accounts, value, onChange]);

  const collection = useMemo(
    () =>
      createListCollection<AccountItem>({
        items: accounts.map((a) => ({
          label: a.name,
          value: a.id.toString(),
          provider: a.provider,
          tail: tailOf(a.accountNumber),
          archived: a.status === FinancialAccountStatus.ARCHIVED,
        })),
      }),
    [accounts],
  );

  // NOTHING TO PICK says so — an empty dropdown reads as a broken control. A form whose fix is someone else's (the
  // restock form) passes its own words and says beside it who can fix that.
  const emptyText = emptyTextProp ?? t("financialAccounts.select.empty");

  return (
    <Select.Root
      collection={collection}
      disabled={disabled}
      value={value && value > 0n ? [value.toString()] : []}
      onValueChange={(e) => {
        const picked = e.value[0];
        onChange?.(picked ? BigInt(picked) : 0n);
      }}
    >
      <Select.HiddenSelect />

      <Select.Control>
        <Select.Trigger data-testid={testId}>
          <Select.ValueText
            placeholder={
              query.isError
                ? t("financialAccounts.select.unavailable")
                : query.isSuccess && accounts.length === 0
                  ? emptyText
                  : (placeholder ?? t("financialAccounts.select.placeholder"))
            }
          />
        </Select.Trigger>
        <Select.IndicatorGroup>
          {clearable && <Select.ClearTrigger data-testid={`${testId}-clear`} />}
          <Select.Indicator />
        </Select.IndicatorGroup>
      </Select.Control>

      {/* No Portal: this picker lives inside modal Dialogs (Transfer, Which account is this?), where a
          portalled listbox renders outside the dialog's inert boundary and cannot be clicked —
          ShopSelect's reasoning. */}
      <Select.Positioner>
        <Select.Content>
          {collection.items.map((item) => (
            <Select.Item item={item} key={item.value} data-testid={`${testId}-option-${item.value}`}>
              <HStack gap="2">
                <Span>{item.label}</Span>
                <ProviderBadge provider={item.provider} />
                {item.tail && (
                  <Span color="fg.muted" fontSize="xs">
                    {item.tail}
                  </Span>
                )}
                {item.archived && (
                  <Badge colorPalette="gray" size="sm" data-testid={`${testId}-archived-${item.value}`}>
                    {t("financialAccounts.archived")}
                  </Badge>
                )}
              </HStack>
              <Select.ItemIndicator />
            </Select.Item>
          ))}
        </Select.Content>
      </Select.Positioner>
    </Select.Root>
  );
}
