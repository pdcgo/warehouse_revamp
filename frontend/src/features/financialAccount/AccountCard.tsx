import type { ReactNode } from "react";
import { Flex, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { Banknote, CreditCard, Landmark, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { FinancialAccount } from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { FinancialAccountType } from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { ProviderBadge } from "./badges";

/** An account's kind, as its tile's icon. */
const ACCOUNT_ICON: Partial<Record<FinancialAccountType, LucideIcon>> = {
  [FinancialAccountType.WALLET]: Wallet,
  [FinancialAccountType.BANK_ACCOUNT]: Landmark,
  [FinancialAccountType.CASH]: Banknote,
};

/**
 * AN ACCOUNT, AS ITS IDENTITY (owner, 2026-12-21, the-paying-account-is-an-identity) — its kind's icon in a tile, the
 * account's name, and under it its provider and the number's last four; what the account is to this record (a refund's
 * amount) at its right end.
 *
 *   ┌──────────────────────────────────────────┐
 *   │ [🏦]  BCA Operasional         Rp 65.000  │
 *   │       [BCA] •••7890                      │
 *   └──────────────────────────────────────────┘
 *
 * `ground` — the card's own ground: grey on a white section (the restock's Pembayaran), white inside a grey one (a
 * resolution's step).
 */
export function AccountCard({
  account,
  name,
  trailing,
  ground = "muted",
  testId,
  nameTestId,
  numberTestId,
}: {
  /** The account, once read — its kind, provider and number; undefined while it is not. */
  account?: FinancialAccount | null;
  /** The name drawn — the account's, else what stands in for it (*Akun #12*). */
  name: string;
  trailing?: ReactNode;
  ground?: "muted" | "bg";
  testId?: string;
  nameTestId?: string;
  numberTestId?: string;
}) {
  const number = account?.accountNumber ?? "";
  const tail = number.length > 4 ? `•••${number.slice(-4)}` : number;

  return (
    <Flex
      align="center"
      gap="3"
      bg={ground === "muted" ? "bg.muted" : "bg"}
      borderWidth="1px"
      borderColor="border"
      borderRadius="l2"
      px="3"
      py="2.5"
      minW="0"
      data-testid={testId}
    >
      <Flex
        boxSize="9"
        flexShrink={0}
        align="center"
        justify="center"
        borderRadius="l2"
        bg={ground === "muted" ? "bg.emphasized" : "bg.muted"}
        color="fg.muted"
      >
        <Icon as={(account && ACCOUNT_ICON[account.type]) || CreditCard} boxSize="4.5" aria-hidden />
      </Flex>
      <Stack gap="0.5" minW="0" flex="1">
        <Text fontWeight="bold" truncate data-testid={nameTestId}>
          {name}
        </Text>
        {account && (
          <HStack gap="1.5" minW="0">
            <ProviderBadge provider={account.provider} />
            {tail && (
              <Text as="span" fontSize="xs" color="fg.muted" fontFamily="mono" data-testid={numberTestId}>
                {tail}
              </Text>
            )}
          </HStack>
        )}
      </Stack>
      {trailing}
    </Flex>
  );
}
