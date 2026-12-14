import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { FOLDED_AS_OF } from "../../../../.storybook/fixtures";
import { LAST_MONTH } from "../../../components/datetime/DateRangePicker";
import { formatUnixDateTimeShort } from "../../../lib/datetime";
import { addDays, jakartaWindowOf } from "../../../lib/jakartaDay";
import { SettlementReportPage } from "../index";

// THE SETTLEMENT REPORT'S `frontend` ACCEPTANCE GIVEN — docs/acceptances/settlement/report.md 2, as selling:owner (the
// report draws the same for selling:admin), over the stub's one settlement book (`.storybook/fixtures.ts`
// settlementBook, folded by settlementAnalyticStub.ts with settlement_service's rules). report.md 6 (a range over a year)
// is SettlementReportPage.stories.tsx's ARangeOverAYearIsNotLoaded.

const meta = {
  title: "Pages/Selling/Settlement/Report/Acceptance",
  component: SettlementReportPage,
  parameters: { signedIn: true },
  beforeEach: asTeam(12n),
} satisfies Meta<typeof SettlementReportPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * report 2 — `selling:owner` wants to see how much of the sales reached us, opens Settlement ▸ Report → each day shown as
 * a row over time (the default window's days, newest first, one after another — a quiet day too) · as-of date and time
 * shown.
 */
export const Report2EachDayARowAndTheAsOfTime: Story = {
  name: "2 · each day a row, and the as-of time",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const { to } = jakartaWindowOf(LAST_MONTH);

    await waitFor(() => expect(canvas.getByTestId(`report-series-row-${to}`)).toBeVisible(), { timeout: 4000 });
    const table = canvas.getByTestId("report-series-table");
    const rows = within(table)
      .getAllByRole("row")
      .slice(1)
      .map((row) => row.getAttribute("data-testid"));

    await expect(rows.length).toBeGreaterThan(7);
    rows.forEach((row, i) => {
      expect(row).toBe(`report-series-row-${addDays(to, -i)}`);
    });

    await waitFor(() => expect(canvas.getByTestId("report-as-of")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("report-as-of")).toHaveTextContent(`As of ${formatUnixDateTimeShort(FOLDED_AS_OF)} WIB`);
  },
};
