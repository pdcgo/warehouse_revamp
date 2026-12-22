import { useState } from "react";
import type { ElementType, MouseEvent, ReactElement, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, HStack, Icon, IconButton, Menu, Portal, Span, chakra } from "@chakra-ui/react";
import {
  ArchiveRestore,
  ArrowLeftRight,
  Archive,
  HandCoins,
  MoreHorizontal,
  Pencil,
  Scale,
  SearchCheck,
} from "lucide-react";

import { rpcError } from "../../api/clients";
import { RowMenu, RowMenuButton, RowMenuDots, useClosingMenuLetsGoOfTheFocus } from "../../components/chrome/RowMenu";
import type { RowMenuItem } from "../../components/chrome/RowMenu";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { type FinancialAccount, FinancialAccountStatus } from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { formatRupiahNumber } from "../../lib/money";
import { AccountFormDialog } from "./AccountFormDialog";
import { CapitalDialog } from "./CapitalDialog";
import { IdentifyDialog } from "./IdentifyDialog";
import { ReconcileDialog } from "./ReconcileDialog";
import { TransferDialog } from "./TransferDialog";
import { useArchiveAccount, useRestoreAccount } from "./queries";
import { isUnknown } from "./vocab";

type DialogName = "edit" | "transfer" | "capital" | "reconcile" | "identify" | "archive";

// What can be DONE to one account, and the dialogs that do it — shared by the accounts list (a row, a phone block) and
// the account's page. The account's page draws `AccountActions`; the list draws the same acts through the shared row
// menu (`AccountRowMenu` on a desktop row, `AccountRowDots` on a phone block — #216, below).
//
// WITH `buttons` THE TWO MOST USED ARE ON THE ROW (owner, `transfer-and-reconcile-sit-on-the-row`) and the menu
// holds only the rest — never both, so a menu item is never a second copy of the button beside it:
//
//   active     [Transfer] [Rekonsiliasi]           ⋯ Capital · Edit · Archive
//   unknown    [Transfer out]                       ⋯ Set account · Archive  (`the-unknown-row-warns-and-sets-from-the-menu`)
//   archived   [Restore]                            — no menu, nothing else to do
//
// Shown only to admin and up — the caller decides, since a member sees the page but moves nothing
// (seeing-is-team-wide-moving-is-admin-and-up).
//
// What each state offers:
//
//   archived   Restore — nothing moves in an archived account by hand
//   unknown    Which account is this? · Transfer out · Archive — no reconcile (no statement to read)
//   active     Transfer · Reconcile · Capital · Edit · Archive
//
// No mark / unmark operational: any active account pays (any-active-account-pays), so nothing marks one.
//
// Transfer and Capital need `canTransfer` as well: the warehouse Admin keeps the accounts and reconciles them, and
// leaves moving money to the Owner (the-warehouse-admin-equals-the-owner-except-money).
//
// Archive is OFFERED only at zero, and the item says why when it is not
// (an-account-is-archived-only-at-zero). The server refuses it anyway.
//
// Each dialog MOUNTS ON OPEN, so it opens with a clean form every time rather than last time's typing.
export function AccountActions({
  teamId,
  account,
  balance,
  shopNames = [],
  buttons = false,
  canTransfer,
}: {
  teamId: bigint;
  account: FinancialAccount;
  balance: number | undefined;
  shopNames?: string[];
  /** The two most used as buttons, the rest in the menu — the list's rows and the account's page. */
  buttons?: boolean;
  /** Transfer and Capital are offered — `canTransferMoney` of the caller's role. */
  canTransfer: boolean;
}) {
  const acts = useAccountActs({ teamId, account, balance, shopNames });
  const { t, id, archived, unknown, atZero, setDialog, doRestore } = acts;

  const item = (value: string, icon: typeof Pencil, label: string, onSelect: () => void, extra: { disabled?: boolean; hint?: string; danger?: boolean } = {}) => (
    <Menu.Item
      value={value}
      disabled={extra.disabled}
      color={extra.danger ? "fg.error" : undefined}
      data-testid={`account-${value}-${id}`}
      // A disabled item's DOM click still fires — the menu only skips SELECTING it — so it gets no handler.
      onClick={extra.disabled ? undefined : onSelect}
    >
      <Icon as={icon} boxSize="4" />
      <Span flex="1">{label}</Span>
      {extra.hint && (
        <Span fontSize="xs" color="fg.muted">
          {extra.hint}
        </Span>
      )}
    </Menu.Item>
  );

  const archiveItem = item("archive", Archive, t("financialAccounts.actions.archive"), () => setDialog("archive"), {
    disabled: !atZero,
    hint: atZero ? undefined : t("financialAccounts.actions.archiveOnlyAtZero"),
    danger: true,
  });

  // Closing, the ⋯ menu lets go of the focus — a dialog an item opens gives it back to the ⋯ (#246).
  const letGo = useClosingMenuLetsGoOfTheFocus();

  return (
    <HStack gap="1" justify="end" onClick={(e) => e.stopPropagation()}>
      {buttons && <RowButtons acts={acts} canTransfer={canTransfer} />}

      {!(buttons && archived) && (
        <Menu.Root onOpenChange={letGo.onOpenChange}>
          <Menu.Trigger asChild>
            <IconButton size="xs" variant="ghost" aria-label={t("financialAccounts.actions.label")} data-testid={`account-actions-${id}`}>
              <Icon as={MoreHorizontal} boxSize="4" />
            </IconButton>
          </Menu.Trigger>
          <Portal>
            <Menu.Positioner>
              <Menu.Content ref={letGo.contentRef} minW="16rem">
                {archived ? (
                  item("restore", ArchiveRestore, t("financialAccounts.actions.restore"), doRestore)
                ) : unknown ? (
                  <>
                    {item("identify", SearchCheck, t("financialAccounts.actions.identify"), () => setDialog("identify"))}
                    {!buttons && canTransfer && item("transfer", ArrowLeftRight, t("financialAccounts.actions.transferOut"), () => setDialog("transfer"))}
                    {archiveItem}
                  </>
                ) : (
                  <>
                    {!buttons && canTransfer && item("transfer", ArrowLeftRight, t("financialAccounts.actions.transfer"), () => setDialog("transfer"))}
                    {!buttons && item("reconcile", Scale, t("financialAccounts.actions.reconcile"), () => setDialog("reconcile"))}
                    {canTransfer && item("capital", HandCoins, t("financialAccounts.actions.capital"), () => setDialog("capital"))}
                    {item("edit", Pencil, t("financialAccounts.actions.edit"), () => setDialog("edit"))}
                    {archiveItem}
                  </>
                )}
              </Menu.Content>
            </Menu.Positioner>
          </Portal>
        </Menu.Root>
      )}

      {acts.dialogs}
    </HStack>
  );
}

/** What one account's actions share — the dialog open now, the acts, and the dialogs, each MOUNTED ON OPEN. */
function useAccountActs({
  teamId,
  account,
  balance,
  shopNames,
}: {
  teamId: bigint;
  account: FinancialAccount;
  balance: number | undefined;
  shopNames: string[];
}) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<DialogName | null>(null);

  const archive = useArchiveAccount();
  const restore = useRestoreAccount();

  const archived = account.status === FinancialAccountStatus.ARCHIVED;
  const unknown = isUnknown(account);
  const atZero = balance === 0;
  const id = account.id.toString();

  const close = (o: boolean) => {
    if (!o) setDialog(null);
  };

  const fail = (err: unknown) =>
    toaster.create({ type: "error", title: t("financialAccounts.failed"), description: rpcError(err) });

  // No confirm: a restore puts an account back into the pickers, and archiving it again undoes that.
  function doRestore() {
    restore.mutate(
      { teamId, accountId: account.id },
      {
        onSuccess: () => toaster.create({ type: "success", title: t("financialAccounts.toast.restored", { name: account.name }) }),
        onError: fail,
      },
    );
  }

  async function doArchive() {
    try {
      await archive.mutateAsync({ teamId, accountId: account.id });
      toaster.create({ type: "success", title: t("financialAccounts.toast.archived", { name: account.name }) });
    } catch (err) {
      // Toasted, not rethrown — ConfirmDialog awaits this with no catch of its own.
      fail(err);
    }
  }

  const dialogs = (
    <>
      {dialog === "edit" && <AccountFormDialog teamId={teamId} account={account} open onOpenChange={close} />}
      {dialog === "transfer" && <TransferDialog teamId={teamId} from={account} balance={balance} open onOpenChange={close} />}
      {dialog === "capital" && <CapitalDialog teamId={teamId} account={account} balance={balance} open onOpenChange={close} />}
      {dialog === "reconcile" && <ReconcileDialog teamId={teamId} account={account} balance={balance} open onOpenChange={close} />}
      {dialog === "identify" && (
        <IdentifyDialog teamId={teamId} account={account} balance={balance} shopNames={shopNames} open onOpenChange={close} />
      )}
      {dialog === "archive" && (
        <ConfirmDialog
          open
          onOpenChange={close}
          title={t("financialAccounts.archiveDialog.title", { name: account.name })}
          message={t("financialAccounts.archiveDialog.message", { name: account.name, amount: formatRupiahNumber(0) })}
          confirmLabel={t("financialAccounts.actions.archive")}
          destructive
          onConfirm={doArchive}
        />
      )}
    </>
  );

  return { t, id, archived, unknown, atZero, setDialog, doRestore, dialogs };
}

type AccountActs = ReturnType<typeof useAccountActs>;

/**
 * THE ROW'S BUTTONS — the frequent pair, never also in the menu (`transfer-and-reconcile-sit-on-the-row`): active
 * [Transfer] [Cocokkan Saldo] · Lainnya [Transfer Keluar] · archived [Pulihkan]. Transfer needs `canTransfer`.
 */
function RowButtons({ acts, canTransfer }: { acts: AccountActs; canTransfer: boolean }) {
  const { t, id, archived, unknown, setDialog, doRestore } = acts;

  return (
    <>
      {archived && (
        <Button size="xs" variant="outline" data-testid={`account-restore-button-${id}`} onClick={doRestore}>
          <Icon as={ArchiveRestore} boxSize="4" />
          {t("financialAccounts.actions.restore")}
        </Button>
      )}
      {!archived && unknown && canTransfer && (
        <Button size="xs" variant="outline" data-testid={`account-transfer-button-${id}`} onClick={() => setDialog("transfer")}>
          <Icon as={ArrowLeftRight} boxSize="4" />
          {t("financialAccounts.actions.transferOut")}
        </Button>
      )}
      {!archived && !unknown && (
        <>
          {canTransfer && (
            <Button size="xs" variant="outline" data-testid={`account-transfer-button-${id}`} onClick={() => setDialog("transfer")}>
              <Icon as={ArrowLeftRight} boxSize="4" />
              {t("financialAccounts.actions.transfer")}
            </Button>
          )}
          <Button size="xs" variant="outline" data-testid={`account-reconcile-button-${id}`} onClick={() => setDialog("reconcile")}>
            <Icon as={Scale} boxSize="4" />
            {t("financialAccounts.actions.reconcile")}
          </Button>
        </>
      )}
    </>
  );
}

// THE ACCOUNTS LIST'S ROW (#216) — on the every-screen row rule
// (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click) with the reading its 🔄 note gives an account,
// which has no status steps: the frequent pair stays on the row (`transfer-and-reconcile-sit-on-the-row`), never also
// in the menu, and the row's ⋯ (`RowMenuDots`, a dropdown under it) holds the rest:
//
//   active     [Transfer] [Cocokkan Saldo] ⋯   Setor / Tarik Modal · Ubah ─ Arsipkan
//   Lainnya    [Transfer Keluar]           ⋯   Tentukan Rekening ─ Arsipkan
//   archived   [Pulihkan]                      no ⋯ — nothing else to do
//
// Arsipkan last, red, after a rule; greyed with *hanya saat nol* on a line under it while the balance is not zero
// (an-account-is-archived-only-at-zero). A phone block has no buttons, so its ⋯ — a bottom sheet — keeps every action, as
// it did before (a-phone-reads-an-account-as-a-block). A right-click on the row opens nothing of ours.

/** The list's menu items in order — with `buttons`, what the row's buttons hold is left out (never twice). */
function accountRowItems(acts: AccountActs, canTransfer: boolean, buttons: boolean): RowMenuItem[] {
  const { t, id, archived, unknown, atZero, setDialog, doRestore } = acts;
  const of = (value: string, icon: ElementType, label: string, onSelect: () => void, extra: Partial<RowMenuItem> = {}): RowMenuItem => ({
    id: value,
    icon,
    label,
    testId: `account-${value}-${id}`,
    onSelect,
    ...extra,
  });

  if (archived) return buttons ? [] : [of("restore", ArchiveRestore, t("financialAccounts.actions.restore"), doRestore)];

  const archive = of("archive", Archive, t("financialAccounts.actions.archive"), () => setDialog("archive"), {
    danger: true,
    disabled: !atZero,
    hint: atZero ? undefined : t("financialAccounts.actions.archiveOnlyAtZero"),
  });
  const items: (RowMenuItem | false)[] = unknown
    ? [
        of("identify", SearchCheck, t("financialAccounts.actions.identify"), () => setDialog("identify")),
        !buttons && canTransfer && of("transfer", ArrowLeftRight, t("financialAccounts.actions.transferOut"), () => setDialog("transfer")),
        archive,
      ]
    : [
        !buttons && canTransfer && of("transfer", ArrowLeftRight, t("financialAccounts.actions.transfer"), () => setDialog("transfer")),
        !buttons && of("reconcile", Scale, t("financialAccounts.actions.reconcile"), () => setDialog("reconcile")),
        canTransfer && of("capital", HandCoins, t("financialAccounts.actions.capital"), () => setDialog("capital")),
        of("edit", Pencil, t("financialAccounts.actions.edit"), () => setDialog("edit")),
        archive,
      ];

  return items.filter((item): item is RowMenuItem => Boolean(item));
}

interface RowProps {
  teamId: bigint;
  /** The account as the list shows it — a Lainnya account already named by its shop (the menu's first line). */
  account: FinancialAccount;
  balance: number | undefined;
  shopNames?: string[];
  /** Transfer and Capital are offered — `canTransferMoney` of the caller's role. */
  canTransfer: boolean;
}

const stop = (e: MouseEvent) => e.stopPropagation();

/**
 * A DESKTOP ROW of the accounts list: `children` draws the row, given what its last cell holds — the row's buttons and
 * its ⋯ (`account-actions-<id>`, as before), the menu `account-row-menu-<id>`. The dialogs are mounted beside the row,
 * so a click in one never opens the account.
 */
export function AccountRowMenu({
  teamId,
  account,
  balance,
  shopNames = [],
  canTransfer,
  children,
}: RowProps & {
  /** The row — one element — given its actions cell's content. */
  children: (actions: ReactNode) => ReactElement;
}) {
  const acts = useAccountActs({ teamId, account, balance, shopNames });
  const items = accountRowItems(acts, canTransfer, true);

  return (
    <>
      <RowMenu title={account.name} items={items} testId={`account-row-menu-${acts.id}`}>
        {children(
          // The buttons stop their clicks: a click on one never opens the account.
          <HStack gap="1" justify="end" onClick={stop}>
            <RowButtons acts={acts} canTransfer={canTransfer} />
            <RowMenuDots label={acts.t("financialAccounts.actions.label")} testId={`account-actions-${acts.id}`} />
          </HStack>,
        )}
      </RowMenu>
      {acts.dialogs}
    </>
  );
}

/** A PHONE BLOCK's ⋯ (`account-actions-<id>`, as before): every action, as a bottom sheet (`account-row-menu-<id>`). */
export function AccountRowDots({ teamId, account, balance, shopNames = [], canTransfer }: RowProps) {
  const acts = useAccountActs({ teamId, account, balance, shopNames });
  const items = accountRowItems(acts, canTransfer, false);

  return (
    <>
      <RowMenuButton
        title={account.name}
        items={items}
        label={acts.t("financialAccounts.actions.label")}
        testId={`account-actions-${acts.id}`}
        menuTestId={`account-row-menu-${acts.id}`}
      />
      {/* The dialogs — portalled, but a click in one bubbles through React's tree to the block: it stops here. */}
      <chakra.span display="contents" onClick={stop}>
        {acts.dialogs}
      </chakra.span>
    </>
  );
}
