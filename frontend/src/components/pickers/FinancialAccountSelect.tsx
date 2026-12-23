import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Combobox, Flex, HStack, Icon, Span, Stack, useListCollection } from "@chakra-ui/react";
import type { TFunction } from "i18next";

import {
  type FinancialAccountProvider,
  FinancialAccountStatus,
  type FinancialAccountType,
} from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { accountIcon } from "../../features/financialAccount/AccountCard";
import { ProviderBadge } from "../../features/financialAccount/badges";
import { useFinancialAccountOptions } from "../../features/financialAccount/queries";
import { PROVIDER_KEY, isUnknown } from "../../features/financialAccount/vocab";
import { useIsMobile } from "../../layouts/shell";
import { searchOnlyWhatIsTyped } from "../../lib/comboboxSearch";
import { ComboboxTextOnFill } from "./ComboboxTextOnFill";
import { SelectSheet } from "./SelectSheet";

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
  /**
   * Given, a PHONE gets a drawer from the bottom under this title instead of the dropdown (SelectSheet — owner,
   * 2026-12-22, on the restock form). Omitted, a phone keeps the dropdown.
   */
  sheetTitle?: string;
  testId?: string;
}

type AccountItem = {
  label: string;
  value: string;
  type: FinancialAccountType;
  provider: FinancialAccountProvider;
  tail: string;
  archived: boolean;
};

// The last four of a number — enough to tell BCA Operasional's 7890 from BCA Gaji's 7891 at a glance,
// without printing a whole account number into every dropdown.
const tailOf = (accountNumber: string) => (accountNumber.length > 4 ? `•••${accountNumber.slice(-4)}` : accountNumber);

// Narrowed by the account's name, its bank or wallet, or the number's last digits — the dropdown and the drawer alike.
function accountMatches(item: AccountItem, needle: string, t: TFunction) {
  const provider = PROVIDER_KEY[item.provider] ? t(PROVIDER_KEY[item.provider]!) : "";

  return (
    item.label.toLowerCase().includes(needle) ||
    provider.toLowerCase().includes(needle) ||
    item.tail.toLowerCase().includes(needle)
  );
}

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
  "Picks one of the team's active accounts, searched in the field (a Combobox: by name, bank or wallet, or the last digits) — name, provider and the number's last four, never a balance. Leaves out unknown accounts; can pre-pick a single option. `clearable` puts an × on a picked account for a list's filter; clearing emits 0.";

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
  sheetTitle,
  testId = "financial-account-select",
}: FinancialAccountSelectProps) {
  const { t } = useTranslation();
  const phone = useIsMobile();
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

  const items: AccountItem[] = useMemo(
    () =>
      accounts.map((a) => ({
        label: a.name,
        value: a.id.toString(),
        type: a.type,
        provider: a.provider,
        tail: tailOf(a.accountNumber),
        archived: a.status === FinancialAccountStatus.ARCHIVED,
      })),
    [accounts],
  );

  // A SEARCH SELECT (owner, 2026-12-22, on the restock form — a team's accounts grow with the business): the list loads
  // whole and is narrowed in the field, by the account's name, its bank or wallet, or the number's last digits.
  const { collection, filter, set } = useListCollection<AccountItem>({
    initialItems: [],
    itemToString: (item) => item.label,
    itemToValue: (item) => item.value,
    filter: (_itemText, filterText, item) => {
      const needle = filterText.trim().toLowerCase();
      return !needle || accountMatches(item, needle, t);
    },
  });

  // Filled once the list has landed — and the field's text read again then (ComboboxTextOnFill), or a value set while
  // the accounts were still in flight would stay blank.
  const [filled, setFilled] = useState<string | null>(null);

  useEffect(() => {
    if (!query.isSuccess) return;
    set(items);
    setFilled(String(items.length));
  }, [items, query.isSuccess, set]);

  // NOTHING TO PICK says so — an empty dropdown reads as a broken control. A form whose fix is someone else's (the
  // restock form) passes its own words and says beside it who can fix that.
  const emptyText = emptyTextProp ?? t("financialAccounts.select.empty");
  const fieldPlaceholder = query.isError
    ? t("financialAccounts.select.unavailable")
    : query.isSuccess && accounts.length === 0
      ? emptyText
      : (placeholder ?? t("financialAccounts.select.placeholder"));

  if (phone && sheetTitle !== undefined) {
    return (
      <SelectSheet<AccountItem>
        title={sheetTitle}
        items={query.isSuccess ? items : undefined}
        valueOf={(item) => item.value}
        matches={(item, needle) => accountMatches(item, needle, t)}
        renderOption={(item) => <AccountOption item={item} testId={testId} />}
        // The field's face: its kind's icon and the name, on one line — a field stays a field.
        renderValue={(item) => (
          <HStack gap="2" minW="0">
            <Icon as={accountIcon(item.type)} boxSize="4" color="fg.muted" flexShrink={0} aria-hidden />
            <Span lineClamp={1}>{item.label}</Span>
          </HStack>
        )}
        value={value && value > 0n ? value.toString() : null}
        onPick={(item) => onChange?.(BigInt(item.value))}
        onClear={clearable ? () => onChange?.(0n) : undefined}
        placeholder={fieldPlaceholder}
        searchPlaceholder={t("financialAccounts.select.search")}
        emptyText={emptyText}
        noMatchText={t("financialAccounts.select.noneFound")}
        errorText={query.isError ? t("financialAccounts.select.unavailable") : undefined}
        disabled={disabled}
        testId={testId}
        optionTestId={(item) => `${testId}-option-${item.value}`}
      />
    );
  }

  return (
    <Combobox.Root
      collection={collection}
      disabled={disabled}
      {...searchOnlyWhatIsTyped(filter)}
      selectionBehavior="replace"
      openOnClick
      value={value && value > 0n ? [value.toString()] : []}
      onValueChange={(e) => {
        const picked = e.value[0];
        onChange?.(picked ? BigInt(picked) : 0n);
      }}
    >
      <ComboboxTextOnFill filled={filled} />
      <Combobox.Control>
        <Combobox.Input
          data-testid={testId}
          placeholder={fieldPlaceholder}
        />
        <Combobox.IndicatorGroup>
          {clearable && <Combobox.ClearTrigger data-testid={`${testId}-clear`} />}
          <Combobox.Trigger />
        </Combobox.IndicatorGroup>
      </Combobox.Control>

      {/* No Portal: this picker lives inside modal Dialogs (Transfer, Which account is this?), where a
          portalled listbox renders outside the dialog's inert boundary and cannot be clicked —
          ShopSelect's reasoning. */}
      <Combobox.Positioner>
        <Combobox.Content>
          <Combobox.Empty data-testid={`${testId}-none-found`}>{t("financialAccounts.select.noneFound")}</Combobox.Empty>
          {collection.items.map((item) => (
            <Combobox.Item item={item} key={item.value} data-testid={`${testId}-option-${item.value}`}>
              <AccountOption item={item} testId={testId} />
              <Combobox.ItemIndicator />
            </Combobox.Item>
          ))}
        </Combobox.Content>
      </Combobox.Positioner>
    </Combobox.Root>
  );
}

/**
 * An account as an option — ITS KIND'S ICON FIRST (a wallet, a bank, cash, as the account card draws it), then THE NAME ON
 * ITS OWN LINE, its provider and number under it (owner, 2026-12-22). The dropdown's rows and the drawer's alike.
 */
function AccountOption({ item, testId }: { item: AccountItem; testId: string }) {
  const { t } = useTranslation();

  return (
    <Flex align="center" gap="2.5" minW="0">
      <Flex boxSize="8" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted" color="fg.muted" data-testid={`${testId}-kind-${item.value}`}>
        <Icon as={accountIcon(item.type)} boxSize="4" aria-hidden />
      </Flex>
      <Stack gap="0.5" minW="0">
        <Span lineClamp={1}>{item.label}</Span>
        <HStack gap="2">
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
      </Stack>
    </Flex>
  );
}
