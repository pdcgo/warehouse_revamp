import { useTranslation } from "react-i18next";
import { Flex, Icon, Text } from "@chakra-ui/react";
import { CircleAlert } from "lucide-react";

import { HelperLink } from "../../../components/feedback/HelperLink";
import { canWrite, useTeam } from "../../../features/team/TeamContext";
import { withTeamPick } from "../../../features/team/rootTeamReach";
import { nothingToPick, useFinancialAccountOptions } from "../../../features/financialAccount/queries";
import { canMoveAccountMoney } from "../../../lib/roles";

/** What the account box says is missing — and who can fix it. */
export type AccountHelpCase = "none" | "ask";

const ACCOUNTS_PAGE = "/financial-accounts";

// THE ACCOUNT BOX POINTS TO THE ACCOUNTS PAGE (the-account-box-points-to-the-accounts-page) — with no account there is
// nothing *Paid from* can pick, and the restock cannot be raised (a-restock-names-its-paying-account). So the box says
// what is missing, to the person who can fix it:
//
//   the owner and admin   no account yet → *create one* · Open Financial Accounts ↗
//   (canMoveAccountMoney)
//   CS                    no account yet → *ask your owner or admin* — no link: making an account is admin and up
//                                          (seeing-is-team-wide-moving-is-admin-and-up)
//
// Any active account pays (any-active-account-pays), so "none marked operational" is no case any more: the picker's own
// list is the whole answer, and this asks nothing of its own.
//
// The link opens a NEW TAB (a-helper-link-opens-a-new-tab), and the picker reads its accounts again on the way back, so
// the account just made can be picked with every line still typed.
export function useAccountHelp(teamId: bigint): AccountHelpCase | null {
  const { current } = useTeam();
  const manages = canWrite(current) && canMoveAccountMoney(current?.role);

  // The picker's own read — the same cache entry, so nothing more is asked here.
  const accounts = useFinancialAccountOptions({ teamId });
  const nothing = accounts.isSuccess && nothingToPick(accounts.data);

  if (!nothing) return null;

  return manages ? "none" : "ask";
}

/**
 * The account box's line under the picker — what is missing, and the link to fix it for those who can. `linkTeam` is
 * the root team's pick (a-root-restock-picks-the-selling-team): the link then opens THAT team's accounts, in the root
 * team's money scope (`?team=12`), not the root team's own; 0n (every other team) leaves the link as it was.
 */
export function AccountHelp({ teamId, linkTeam = 0n }: { teamId: bigint; linkTeam?: bigint }) {
  const { t } = useTranslation();
  const helpCase = useAccountHelp(teamId);

  if (helpCase === null) return null;

  // One literal key per case — keys.test.ts can only see a key written out.
  const said = helpCase === "none" ? t("restock.form.accountNoneYet") : t("restock.form.accountAskOwner");

  return (
    <Flex
      align="center"
      gap="1.5"
      wrap="wrap"
      rowGap="0.5"
      data-testid="restock-finance-account-missing"
      data-case={helpCase}
    >
      <Icon as={CircleAlert} boxSize="3.5" color="warning.fg" flexShrink={0} />
      <Text fontSize="xs" color="warning.fg" data-testid="restock-finance-account-missing-text">
        {said}
      </Text>
      {helpCase !== "ask" && (
        <HelperLink
          href={withTeamPick(ACCOUNTS_PAGE, linkTeam)}
          label={t("restock.form.openAccounts")}
          testId="restock-finance-account-open"
        />
      )}
    </Flex>
  );
}
