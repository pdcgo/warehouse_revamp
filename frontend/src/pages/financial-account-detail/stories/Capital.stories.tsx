import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { expectedBalance } from "../../../../.storybook/financialAccountFixtures";
import { moveTheClock } from "../../../../.storybook/heldClock";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { ACCOUNT_DETAIL_META, BCA_OPS, loaded } from "./kit";

// ACCOUNT DETAIL — ADD / WITHDRAW CAPITAL as the given's `selling:owner`: the day the money moved is never after today
// (the-log-keeps-the-day-the-money-moved) — acceptance financial_account/capital.md 7. The clock is held mid-month in
// Jakarta (.storybook/heldClock.ts), so tomorrow sits in the calendar's open month on any day the story runs.

const meta = {
  title: "Pages/Every Team/Accounts/Detail/Capital",
  ...ACCOUNT_DETAIL_META,
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// 10:00 WIB on 14 Nov 2026 — today 2026-11-14, tomorrow 2026-11-15, one month.
const HELD = { at: "2026-11-14T03:00:00Z", today: "2026-11-14", tomorrow: "2026-11-15" };

/** capital.md 7 — `selling:owner` wants to record the owner's capital (add Rp 20.000.000 into Account 1, day tomorrow) → cannot pick a day after today. */
export const CapitalCannotBeDatedTomorrow: Story = {
  name: "capital 7 · no day after today",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1301"]!);
    const restore = moveTheClock(HELD.at);

    try {
      await userEvent.click(canvas.getByTestId(`account-actions-${BCA_OPS.id}`));
      const capital = await screen.findByTestId(`account-capital-${BCA_OPS.id}`);
      await waitFor(() => expect(capital).toBeVisible());
      await userEvent.click(capital);
      await userEvent.type(await screen.findByTestId("capital-amount"), "20000000", { delay: 10 });

      await userEvent.click(screen.getByTestId("capital-on"));
      const content = await screen.findByTestId("capital-on-content");
      await waitFor(() => expect(content).toBeVisible());

      const cell = (day: string) => content.querySelector<HTMLElement>(`[data-part="table-cell-trigger"][data-value="${day}"]`)!;
      const disabled = (el: HTMLElement) => el.hasAttribute("data-disabled") || el.getAttribute("aria-disabled") === "true";

      // Today can be picked; tomorrow cannot.
      await expect(cell(HELD.today)).not.toBeNull();
      await expect(disabled(cell(HELD.today))).toBe(false);
      await expect(cell(HELD.tomorrow)).not.toBeNull();
      await expect(disabled(cell(HELD.tomorrow))).toBe(true);
    } finally {
      restore();
    }
  },
};
