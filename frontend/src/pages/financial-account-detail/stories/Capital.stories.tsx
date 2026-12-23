import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { account, expectedBalance } from "../../../../.storybook/financialAccountFixtures";
import { moveTheClock } from "../../../../.storybook/heldClock";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { layerHears } from "../../../components/chrome/layerStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { ACCOUNT_DETAIL_META, AtBcaGaji, AtShopeePay, BCA_GAJI, BCA_OPS, loaded, rp } from "./kit";

// ACCOUNT DETAIL — ADD / WITHDRAW CAPITAL as the given's `selling:owner`: the day the money moved is never after today
// (the-log-keeps-the-day-the-money-moved) — acceptance financial_account/capital.md 7. The clock is held mid-month in
// Jakarta (.storybook/heldClock.ts), so tomorrow sits in the calendar's open month on any day the story runs.
//
// TARIK MODAL WARNS BEFORE AN ACCOUNT GOES BELOW ZERO, and never refuses (below-zero-is-warned-never-refused;
// capital.md 15, #477) — the transfer dialog's pattern and wording: the balance after the act under the amount
// (`capital-after`), and `capital-below-zero` once a withdrawal would take it under zero. The plays read copy through
// i18n, so the same story draws the Indonesian pictures (`&globals=locale:id`).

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

const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);
const SHOPEEPAY = account("ShopeePay Melati");

/** Opens Setor / Tarik Modal from the account page's ⋯ — the dialog, once its layer hears clicks (layerHears). */
async function openCapital(canvas: Awaited<ReturnType<typeof loaded>>, accountId: bigint) {
  await userEvent.click(canvas.getByTestId(`account-actions-${accountId}`));
  const item = await screen.findByTestId(`account-capital-${accountId}`);
  await waitFor(() => expect(item).toBeVisible());
  await userEvent.click(item);
  const amount = await screen.findByTestId("capital-amount");
  await waitFor(() => expect(amount).toBeVisible());
  await layerHears(amount);

  return within(screen.getByTestId("capital"));
}

/** Tarik modal, then the amount. */
async function withdraw(dialog: ReturnType<typeof within>, amount: string) {
  await userEvent.click(dialog.getByTestId("capital-out"));
  await userEvent.type(dialog.getByTestId("capital-amount"), amount, { delay: 10 });
}

/** The after line reads `<name> after: <amount>` — the transfer's own words. */
const afterLine = (name: string, amount: number) => tr("financialAccounts.capital.after", { name, amount: rp(amount) });

/**
 * capital.md 15 — `selling:owner` wants to record the owner's capital (Account 1 Rp 1.000.000 · withdraw Rp 1.500.000)
 * → warned before saving that Account 1 will be below zero. BCA Gaji holds Rp 600.000; Tarik Rp 1.000.000 takes it to
 * −Rp 400.000. Warned, never refused: Save stays on. Ends with the dialog open — the warning's picture.
 */
export const TarikPastZeroIsWarned: Story = {
  name: "capital 15 · Tarik past zero is warned",
  render: () => <AtBcaGaji />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1302"]!);
    const dialog = await openCapital(canvas, BCA_GAJI.id);

    // Setor is the default — the after line reads the balance as it stands, and nothing warns.
    await expect(dialog.getByTestId("capital-after")).toHaveTextContent(afterLine(BCA_GAJI.name, 600_000));
    await expect(dialog.queryByTestId("capital-below-zero")).toBeNull();

    await withdraw(dialog, "1000000");

    await waitFor(() => expect(dialog.getByTestId("capital-after")).toHaveTextContent(afterLine(BCA_GAJI.name, -400_000)));
    const warning = dialog.getByTestId("capital-below-zero");
    await expect(warning).toBeVisible();
    await expect(warning).toHaveTextContent(tr("financialAccounts.capital.belowZero", { name: BCA_GAJI.name }));
    // Under the amount field, above the day the money moved.
    const below = (a: HTMLElement, b: HTMLElement) => a.getBoundingClientRect().bottom <= b.getBoundingClientRect().top;
    await expect(below(dialog.getByTestId("capital-amount"), warning)).toBe(true);
    await expect(below(warning, dialog.getByTestId("capital-on"))).toBe(true);
    await expect(dialog.getByTestId("capital-save")).toBeEnabled();
  },
};

/** capital.md 15's second then — saved, Account 1 −Rp 400.000 marked below zero: the warning never stops the save. */
export const TarikPastZeroStillSaves: Story = {
  name: "capital 15 · warned, saved, marked below zero",
  render: () => <AtBcaGaji />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1302"]!);
    const dialog = await openCapital(canvas, BCA_GAJI.id);
    await withdraw(dialog, "1000000");
    await waitFor(() => expect(dialog.getByTestId("capital-below-zero")).toBeVisible());

    await userEvent.click(dialog.getByTestId("capital-save"));

    await waitFor(() => expect(screen.queryByTestId("capital")).toBeNull());
    await waitFor(() => expect(canvas.getByTestId("account-detail-balance")).toHaveTextContent(rp(-400_000)));
    await expect(canvas.getByTestId("account-detail-balance-below-zero")).toBeVisible();
    await expect(canvas.getByTestId("account-detail-below-zero")).toBeVisible();
  },
};

/** At zero is not below it: Tarik the whole Rp 600.000 — the after line reads Rp 0, and nothing warns. */
export const TarikToZeroIsNotWarned: Story = {
  name: "Tarik to exactly zero · no warning",
  render: () => <AtBcaGaji />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1302"]!);
    const dialog = await openCapital(canvas, BCA_GAJI.id);
    await withdraw(dialog, "600000");

    await waitFor(() => expect(dialog.getByTestId("capital-after")).toHaveTextContent(afterLine(BCA_GAJI.name, 0)));
    await expect(dialog.queryByTestId("capital-below-zero")).toBeNull();
    await expect(dialog.getByTestId("capital-save")).toBeEnabled();
  },
};

/**
 * Only a WITHDRAWAL warns. ShopeePay Melati is already at −Rp 150.000: Setor Rp 100.000 leaves it at −Rp 50.000 —
 * still below, but this act is not what took it there, so no warning (the account's own mark says it). Tarik the same
 * Rp 100.000 and the warning comes; back to Setor and it goes.
 */
export const SetorIsNeverWarned: Story = {
  name: "Setor · no warning, even below zero",
  render: () => <AtShopeePay />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, expectedBalance["1303"]!);
    const dialog = await openCapital(canvas, SHOPEEPAY.id);
    await userEvent.type(dialog.getByTestId("capital-amount"), "100000", { delay: 10 });

    await waitFor(() => expect(dialog.getByTestId("capital-after")).toHaveTextContent(afterLine(SHOPEEPAY.name, -50_000)));
    await expect(dialog.queryByTestId("capital-below-zero")).toBeNull();

    await userEvent.click(dialog.getByTestId("capital-out"));
    await waitFor(() => expect(dialog.getByTestId("capital-after")).toHaveTextContent(afterLine(SHOPEEPAY.name, -250_000)));
    await waitFor(() => expect(dialog.getByTestId("capital-below-zero")).toBeVisible());

    await userEvent.click(dialog.getByTestId("capital-in"));
    await waitFor(() => expect(dialog.queryByTestId("capital-below-zero")).toBeNull());
    await expect(dialog.getByTestId("capital-after")).toHaveTextContent(afterLine(SHOPEEPAY.name, -50_000));
  },
};
