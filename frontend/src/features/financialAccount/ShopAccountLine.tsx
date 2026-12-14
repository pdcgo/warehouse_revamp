import { useTranslation } from "react-i18next";
import { Text } from "@chakra-ui/react";

import type { FinancialAccount } from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { shopLinkMove } from "./shopAccount";
import { accountName } from "./vocab";

// THE LINE UNDER A SHOP ⇄ ACCOUNT PICK — what Save does to the shop's withdrawal link, said before it is pressed: its
// first account, a move off the account it names now (the warning role: a shop names ONE account,
// a-shop-has-one-account, so a move takes it off the old one), or nothing to do. One line for both doors to
// FinancialAccountShopSet — the account page's *Arahkan* (ShopLinks) and the shop side's Akun Toko dialog
// (ShopAccountDialog, the-withdrawal-account-is-set-from-the-shop-side) — so the two never word a move differently.
export function ShopAccountLine({
  shop,
  current,
  to,
  nameOf,
  testId,
}: {
  /** The shop's name. */
  shop: string;
  /** The account the shop withdraws into now — `useAccountOfShop`'s answer; null = none. */
  current: FinancialAccount | null;
  /** The account Save points it at. */
  to: { id: bigint; name: string };
  /** A shop's name by id — an unknown current account reads as its shop's name, as the accounts screens write it. */
  nameOf: (id: bigint) => string | undefined;
  testId: string;
}) {
  const { t } = useTranslation();
  const move = shopLinkMove(current, to.id);

  return (
    <Text fontSize="sm" color={move === "moves" ? "fg.warning" : "fg.muted"} data-testid={testId}>
      {move === "already"
        ? t("financialAccounts.shops.already", { shop })
        : move === "moves" && current
          ? t("financialAccounts.shops.moves", { shop, from: accountName(current, nameOf), to: to.name })
          : t("financialAccounts.shops.first", { shop })}
    </Text>
  );
}
