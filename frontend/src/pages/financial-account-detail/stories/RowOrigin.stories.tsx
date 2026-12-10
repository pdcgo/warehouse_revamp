import type { Meta, StoryObj } from "@storybook/react-vite";
import { create } from "@bufbuild/protobuf";
import { timestampFromDate } from "@bufbuild/protobuf/wkt";
import { expect, within } from "storybook/test";

import { expectedBalance } from "../../../../.storybook/financialAccountFixtures";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import {
  FinancialAccountChangeType as T,
  FinancialAccountLogSchema,
} from "../../../gen/warehouse/financial_account/v1/financial_account_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatUnixDate, todayWibDateInput } from "../../../lib/datetime";
import { AccountLogTable } from "../components/AccountLogTable";
import { ACCOUNT_DETAIL_META, loaded } from "./kit";

// ACCOUNT DETAIL — WHERE A ROW CAME FROM AND WHEN, as the given's `selling:owner`: a row typed by a person says *by
// hand* and who, a row a listener posted (a withdrawal from an imported settlement) says *automatic*, where from and who
// (one-way-in-per-type, a-statement-row-says-how-it-came-where-from-and-who); and a row dated the day the money moved
// says when it was recorded when that was another day (the-log-keeps-the-day-the-money-moved) — acceptance
// financial_account/account.md 46 and 48. Every kind of row: Account/How it came.

const meta = {
  title: "Pages/Every Team/Accounts/Detail/Row origin",
  ...ACCOUNT_DETAIL_META,
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * account.md 46 — `selling:owner` wants to read an account's rows (a transfer in Account 1 created by hand, a withdrawal
 * in Account 1 created from import settlement) → the transfer row says by hand, with who made it; the withdrawal row
 * says automatic — and, since a-statement-row-says-how-it-came-where-from-and-who, where from (*File import*) and who
 * imported it. BCA Operasional's rows 1422 (Ani's transfer to ShopeePay) and 1409 (Melati Official's withdrawal, from
 * the statement file Ani uploaded). The story keeps its name: the e2e spec's notes point at it.
 */
export const ATransferIsByHandAWithdrawalAutomatic: Story = {
  name: "account 43 · transfer by hand, withdrawal automatic",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1301"]!);

    await expect(canvas.getByTestId("account-log-row-1422")).toHaveTextContent("Transfer");
    await expect(canvas.getByTestId("account-log-way-1422")).toHaveTextContent("By hand · Ani Rahayu");
    await expect(canvas.getByTestId("account-log-how-1422")).toHaveAttribute("data-how", "manual");

    await expect(canvas.getByTestId("account-log-row-1409")).toHaveTextContent("Withdrawal");
    await expect(canvas.getByTestId("account-log-way-1409")).toHaveTextContent("Automatic · File import · Ani Rahayu");
    await expect(canvas.getByTestId("account-log-how-1409")).toHaveAttribute("data-how", "automatic");
    await expect(canvas.getByTestId("account-log-way-1409")).not.toHaveTextContent("By hand");
  },
};

// Jakarta's today and yesterday, at 10:00 WIB.
const today = todayWibDateInput();
const yesterdayDate = new Date(`${today}T10:00:00+07:00`);
yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
const at = (date: Date) => timestampFromDate(date);
const todayAt = new Date(`${today}T10:00:00+07:00`);

const movedYesterday = create(FinancialAccountLogSchema, {
  id: 4401n,
  teamId: 12n,
  accountId: 1301n,
  changeType: T.TRANSFER,
  change: -50_000,
  balanceAfter: 950_000,
  description: "To ShopeePay Melati — top-up",
  actorId: 61n,
  occurredAt: at(yesterdayDate),
  createdAt: at(todayAt),
});

/** account.md 48 — `selling:owner` wants to read an account's rows (a transfer in Account 1 created today, money moved yesterday) → the row dated yesterday, saying it was recorded today. */
export const ARowMovedYesterdayRecordedToday: Story = {
  name: "account 44 · dated yesterday, recorded today",
  render: () => <AccountLogTable logs={[movedYesterday]} actorName={() => "Ani Rahayu"} describe={(text: string) => text} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const yesterday = formatUnixDate(movedYesterday.occurredAt!.seconds);
    const recordedToday = formatUnixDate(movedYesterday.createdAt!.seconds);
    await expect(yesterday).not.toBe(recordedToday);

    const row = canvas.getByTestId(`account-log-row-${movedYesterday.id}`);
    // Dated the day the money moved…
    await expect(within(row).getAllByRole("cell")[0]!).toHaveTextContent(yesterday);
    // …saying it was recorded today.
    await expect(canvas.getByTestId(`account-log-recorded-${movedYesterday.id}`)).toHaveTextContent(`recorded ${recordedToday}`);
  },
};
