import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, Stack, Text } from "@chakra-ui/react";

import { rpcError } from "../../api/clients";
import { HelperLink } from "../../components/feedback/HelperLink";
import { toaster } from "../../components/feedback/Toaster";
import { FinancialAccountSelect } from "../../components/pickers/FinancialAccountSelect";
import { FormDialog } from "./FormDialog";
import { nothingToPick, useAccountOfShop, useFinancialAccountOptions, useShopSet } from "./queries";
import { ShopAccountLine } from "./ShopAccountLine";
import { isUnknown } from "./vocab";

const ACCOUNTS_PAGE = "/financial-accounts";

// THE AKUN TOKO DIALOG — a shop's withdrawal account set from the SHOP's side
// (the-withdrawal-account-is-set-from-the-shop-side): the Shops list's row menu *Atur Akun Toko* and the shop page's
// Akun Toko card (*Hubungkan Akun* / *Ganti Akun*) open this one centred dialog. It writes the same link the account
// page's *Arahkan* writes — FinancialAccountShopSet through `useShopSet`, one account per shop (a-shop-has-one-account) —
// so it lives beside that page's dialog in features/financialAccount, used by two pages (shops, shop-detail).
//
//   Akun Toko Melati Official                                         ✕
//   Akun *
//   [ BCA Gaji  BCA  •••7891                                       ▾ ]
//   Melati Official saat ini menarik ke BCA Operasional — akan pindah ke BCA Gaji.
//                                                          [Batal] [Simpan]
//
// The picker offers the team's ACTIVE accounts — never an archived one, never an `unknown` one (any-active-account-pays;
// FinancialAccountSelect leaves both out). Under it, once an account is picked, the account page's own line
// (ShopAccountLine) over the shop's current account (`useAccountOfShop`, the read that page's dialog makes): a first
// link, a move off the old account, or already there — Save stays off for that last one.
//
// A TEAM WITH NO ACTIVE ACCOUNT has nothing to pick: the dialog says so and links to Akun Keuangan in a NEW TAB
// (a-helper-link-opens-a-new-tab, as the restock form's account box does); the picker reads its accounts again when the
// person comes back, so the account just opened there can be picked at once. Only the owner and admin open this dialog
// (canSetShopAccount), and they are the ones who open accounts — so the link is always theirs.
export function ShopAccountDialog({
  teamId,
  shop,
  onClose,
}: {
  teamId: bigint;
  shop: { id: bigint; name: string };
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const shopSet = useShopSet();

  const [accountId, setAccountId] = useState(0n);
  const [error, setError] = useState("");

  // The picker's own read — the same cache entry, so nothing more is asked here.
  const options = useFinancialAccountOptions({ teamId, rereadOnReturn: true });
  const current = useAccountOfShop(teamId, shop.id);

  const none = options.isSuccess && nothingToPick(options.data);
  const picked = options.data?.find((a) => a.id === accountId && !isUnknown(a));
  const already = picked !== undefined && current.data?.id === picked.id;
  // An unknown current account is named after its shop — this one (a-shop-with-no-account-gets-an-unknown-one).
  const nameOf = (id: bigint) => (id === shop.id ? shop.name : undefined);

  function submit() {
    if (!picked) return;

    setError("");
    shopSet.mutate(
      { teamId, shopId: shop.id, accountId: picked.id },
      {
        onSuccess: () => {
          toaster.create({
            type: "success",
            title: t("financialAccounts.toast.shopSet", { shop: shop.name, name: picked.name }),
          });
          onClose();
        },
        onError: (err) => setError(rpcError(err)),
      },
    );
  }

  return (
    <FormDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("shops.withdrawal.dialogTitle", { shop: shop.name })}
      error={error}
      busy={shopSet.isPending}
      canSave={picked !== undefined && current.isSuccess && !already}
      testId="shop-account"
      onSubmit={submit}
    >
      <Field.Root required>
        <Field.Label>{t("shops.withdrawal.account")}</Field.Label>
        <FinancialAccountSelect teamId={teamId} value={accountId} onChange={setAccountId} rereadOnReturn testId="shop-account-select" />
      </Field.Root>

      {none ? (
        <Stack gap="1" align="start" data-testid="shop-account-none">
          <Text fontSize="sm" color="warning.fg" data-testid="shop-account-none-text">
            {t("shops.withdrawal.noActiveAccount")}
          </Text>
          <HelperLink href={ACCOUNTS_PAGE} label={t("shops.withdrawal.openAccounts")} testId="shop-account-open-accounts" />
        </Stack>
      ) : (
        picked &&
        current.isSuccess && (
          <ShopAccountLine shop={shop.name} current={current.data} to={picked} nameOf={nameOf} testId="shop-account-current" />
        )
      )}
    </FormDialog>
  );
}
