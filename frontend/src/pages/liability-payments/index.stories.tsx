import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { openRowSheet } from "../../components/chrome/rowMenuStory";
import { LiabilityPaymentsPage } from "./index";
import { AtPayments, ROWS_META, listedAt, rowIds } from "./stories/kit";

// KEWAJIBAN ▸ PEMBAYARAN (/liability/payments) — the payments with EVERY team, tabs *My Payment* / *Other Team Payment*
// (owner, liability-is-its-own-menu-of-three; the prototype accepted as drawn, owner "A"), each split by status, with
// *Buat Pembayaran* and a payment's popup (each-payment-tab-splits-by-status, a-payment-opens-in-a-popup — the #452 mock
// accepted as drawn, owner "A"). Default and Mobile lead; the parts are in ./stories/ (Rows, Status Tabs, Create Payment,
// Payment Popup — stories-are-grouped-by-the-part-of-the-screen). The stub serves the fixtures' three payments between
// Gudang Pusat (11) and Toko Melati (12) — 601 Gudang Pusat → Melati accepted, 602 Melati → Gudang Pusat PENDING (the
// sidebar's 1), 603 refused — plus the kit's payments with the other teams.

const meta = {
  title: "Pages/Every Team/Liability/Payments",
  component: LiabilityPaymentsPage,
  render: () => <AtPayments />,
  ...ROWS_META,
} satisfies Meta<typeof LiabilityPaymentsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A WAREHOUSE, ONE PAYMENT WAITING: the page opens on *Other Team Payment* — every team's payments to it, newest first,
 * the Team column naming who paid — and the waiting one carries its step, *Accept*, beside its ⋯.
 */
export const AWarehouseOpensOnWhatWaits: Story = {
  name: "Default",
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    await expect(canvas.getByTestId("liability-payments-tab-other")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("liability-payments-tab-other-count")).toHaveTextContent("1");
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["706", "705", "603", "602"]));
    await waitFor(() => expect(canvas.getByTestId("liability-payments-team-602")).toHaveTextContent("Toko Melati"));
    await expect(canvas.getByTestId("liability-payments-team-705")).toHaveTextContent("Toko Kenanga");
    await expect(canvas.getByTestId("liability-payments-status-602")).toHaveTextContent("Pending");
    await expect(canvas.getByTestId("liability-payments-step-602")).toBeVisible();
    await expect(canvas.getByTestId("liability-payments-reason-603")).toBeVisible();
    // A decided payment has nothing left to do — no step, no ⋯.
    await expect(canvas.queryByTestId("liability-payments-actions-705")).toBeNull();
    await expect(canvas.queryByTestId("liability-payments-step-705")).toBeNull();
    await expect(canvas.getByTestId("liability-payments-awaiting")).toBeVisible();
    // Semua is open under it.
    await expect(canvas.getByTestId("liability-payments-status-all")).toHaveAttribute("aria-selected", "true");
  },
};

/** A PHONE: each payment a block — amount and status, the team, when and the note, who recorded it — Accept and ⋯ at its foot. */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await listedAt(canvasElement, 602);

    await expect(canvas.getByTestId("liability-payments-list")).toHaveAttribute("data-layout", "blocks");
    await expect(canvas.getByTestId("liability-payments-step-602")).toBeVisible();
    const dots = canvas.getByTestId("liability-payments-actions-602");
    await expect(dots).toBeVisible();
    const sheet = await openRowSheet(dots, "liability-payments-row-menu-602");
    await expect(within(sheet).getByTestId("liability-payments-reject-602")).toBeVisible();
  },
};
