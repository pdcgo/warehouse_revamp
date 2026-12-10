import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { dayKey } from "../../../../.storybook/fixtures";
import { FinancialAccountChangeType as T } from "../../../gen/warehouse/financial_account/v1/financial_account_pb";
import {
  FinancialAccountProvider as P,
  FinancialAccountStatus,
  FinancialAccountType,
} from "../../../gen/warehouse/financial_account/v1/financial_account_pb";
import { openAccountForStory, postLogForStory } from "../../../../.storybook/financialAccountStub";
import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { AnalyticPage } from "../index";

// docs/acceptances/analytic/finance_metric.md — its `frontend` given. Toko Melati (12) opens Account 1 and, this month,
// pays an expense, a restock and a team payment from it, as the server would post them (financialAccountStub's
// postLogForStory); Change types grouped by change type, narrowed to Account 1, reads one row per type.

const TYPES = "metrics/financial_accounts/types";
const ACCOUNT_1 = 9_301n;
const TODAY = dayKey(0);
const MONTH_START = `${TODAY.slice(0, 8)}01`;

const TypesByChangeType = routedPage(
  [{ path: "/analytic", element: <AnalyticPage /> }],
  `/analytic?g=change_type&m=${TYPES}&acc=${ACCOUNT_1}&r=${MONTH_START}..${TODAY}&s=${TYPES}:amount:desc`,
);

const meta = {
  title: "Pages/Every Team/Analytic/Acceptance/Finance metric",
  component: TypesByChangeType,
  parameters: { dataRouter: true, signedIn: true },
  beforeEach: [asTeam(12n)],
} satisfies Meta<typeof TypesByChangeType>;

export default meta;
type Story = StoryObj<typeof meta>;

/** "−Rp 200.000" → −200000 — money as id-ID writes it, the minus a "−". */
const rp = (text: string | null) => {
  const t = text ?? "";
  const n = Number(t.replace(/[^\d]/g, ""));
  return /[−-]/.test(t) ? -n : n;
};

/**
 * finance_metric 15 — `selling:owner` wants to see statistics (group: change type · add type: change types · expense
 * Rp 200.000, restock Rp 300.000 and team payment Rp 500.000 from Account 1 this month), add analytic metric → one row
 * per change type with its amount.
 */
export const OneRowPerChangeTypeWithItsAmount: Story = {
  name: "15 · One row per change type with its amount",
  beforeEach: () => {
    openAccountForStory({
      id: ACCOUNT_1, teamId: 12n, type: FinancialAccountType.BANK_ACCOUNT, provider: P.BCA,
      status: FinancialAccountStatus.ACTIVE, accountNumber: "9301000001", name: "Account 1", holderName: "Toko Melati",
      description: "", operational: true, shopIds: [],
    });
    postLogForStory(ACCOUNT_1, T.EXPENSE, -200_000, "Expense", TODAY);
    postLogForStory(ACCOUNT_1, T.RESTOCK, -300_000, "Restock #1", TODAY);
    postLogForStory(ACCOUNT_1, T.TEAM_PAYMENT, -500_000, "Team payment #1", TODAY);
  },
  render: () => <TypesByChangeType />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Each row: its change type's name and its amount.
    const rows = () =>
      Object.fromEntries(
        canvas.getAllByTestId(/^analytic-row-/).map((row) => [
          row.querySelector("td")?.textContent ?? "",
          rp(within(row).getByTestId(/^analytic-cell-\d+-amount$/).textContent),
        ]),
      );

    await waitFor(
      () => expect(rows()).toEqual({ Expense: -200_000, Restock: -300_000, "Team payment": -500_000 }),
      { timeout: 6000 },
    );
  },
};
