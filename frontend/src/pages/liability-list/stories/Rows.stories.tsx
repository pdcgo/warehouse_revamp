import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { marker, routedPage, asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { liabilityListCalls, liabilityPairScenario } from "../../../../.storybook/liabilityScenario";
import { daysAgo } from "../../../../.storybook/fixtures";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { LiabilityListPage } from "../index";

// THE PAIR LIST'S ROWS, as docs/acceptances/balance/position.md's `frontend` givens draw them — each story names its
// acceptance id. Toko Melati (12, selling — the seed's Selling 1) reads its own list: Gudang Pusat (11) is Warehouse 1,
// Toko Kenanga (13) is Selling 2.
const Routed = routedPage(
  [
    { path: "/liability", element: <LiabilityListPage /> },
    marker("/liability/:counterpartyId", "at-pair-detail"),
  ],
  "/liability",
);

const meta = {
  title: "Pages/Every Team/Liability/List/Rows",
  component: LiabilityListPage,
  render: () => <Routed />,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta<typeof LiabilityListPage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("liability-table")).toBeInTheDocument(), { timeout: 3000 });
  return canvas;
}

/**
 * position.md 6 — `selling:owner`: we owe Gudang Pusat Rp 50.000 and it asked us to pay → "asks you to pay" on its
 * row.
 */
export const TheCreditorsAskIsOnItsRow: Story = {
  name: "6 · The creditor's ask is on its row",
  beforeEach: () => {
    liabilityPairScenario.positionsOf["12"] = [
      { counterpartyId: 11n, balance: -50_000, oldestUnsettledAtUnix: daysAgo(5), awaitingConfirmation: 0 },
    ];
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(await canvas.findByTestId("liability-request-11")).toHaveTextContent("Asks you to pay");
  },
};

/**
 * position.md 8 — `selling:owner`: we set a limit of Rp 0 on Toko Kenanga, which owes us a product fee → its row
 * marked frozen, next order refused.
 */
export const AZeroLimitMarksTheRowFrozen: Story = {
  name: "8 · A zero limit marks the row frozen",
  beforeEach: () => {
    liabilityPairScenario.positionsOf["12"] = [
      { counterpartyId: 13n, balance: 24_000, oldestUnsettledAtUnix: daysAgo(3), awaitingConfirmation: 0 },
    ];
    liabilityPairScenario.termsOf["12"] = [{ teamId: 12n, counterpartyId: 13n, creditLimit: 0, reason: "" }];
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(await canvas.findByTestId("liability-frozen-13")).toHaveTextContent(
      "Frozen — their next order is refused",
    );
  },
};

/**
 * position.md 5 — `selling:owner`: one payment from Toko Kenanga (13) awaits our confirmation → its row says "1 to
 * accept"; Gudang Pusat's (11), with none, says nothing of the kind. (The count itself is the server's —
 * `_5_AwaitingYourConfirmationOne`; this is the row drawing it.)
 */
export const ThePayersRowSaysItHasOneToAccept: Story = {
  name: "5 · The payer's row says it has one to accept",
  beforeEach: () => {
    liabilityPairScenario.positionsOf["12"] = [
      { counterpartyId: 13n, balance: 50_000, oldestUnsettledAtUnix: daysAgo(4), awaitingConfirmation: 1 },
      { counterpartyId: 11n, balance: -30_000, oldestUnsettledAtUnix: daysAgo(6), awaitingConfirmation: 0 },
    ];
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(await canvas.findByTestId("liability-row-13")).toHaveTextContent("1 to accept");
    await expect(canvas.getByTestId("liability-row-11")).not.toHaveTextContent("to accept");
  },
};

/** position.md 5, on a phone — the pair's block carries the same "1 to accept" badge under its name. */
export const ThePayersBlockSaysItHasOneToAcceptOnAPhone: Story = {
  name: "5 · On a phone, the payer's block says it has one to accept",
  globals: { viewport: { value: "mobile2" } },
  beforeEach: () => {
    liabilityPairScenario.positionsOf["12"] = [
      { counterpartyId: 13n, balance: 50_000, oldestUnsettledAtUnix: daysAgo(4), awaitingConfirmation: 1 },
      { counterpartyId: 11n, balance: -30_000, oldestUnsettledAtUnix: daysAgo(6), awaitingConfirmation: 0 },
    ];
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("liability-table")).toHaveAttribute("data-layout", "blocks");

    await expect(await canvas.findByTestId("liability-row-13")).toHaveTextContent("1 to accept");
    await expect(canvas.getByTestId("liability-row-11")).not.toHaveTextContent("to accept");
  },
};

/**
 * The list's default — position.md 13's filter, *unsettled only*, is ON until it is turned off
 * (`useUrlState("unsettled", true)`): the square pair with Toko Anggrek (15) is not listed, and every request asks the
 * server for unsettled pairs only. Turned off, the square pair is listed — the stub holds it, so its absence was the
 * filter's.
 */
export const UnsettledOnlyIsOnByDefault: Story = {
  name: "Unsettled only is on by default, and hides the square pair",
  beforeEach: () => {
    liabilityPairScenario.positionsOf["12"] = [
      { counterpartyId: 13n, balance: 24_000, oldestUnsettledAtUnix: daysAgo(3), awaitingConfirmation: 0 },
      { counterpartyId: 11n, balance: -50_000, oldestUnsettledAtUnix: daysAgo(5), awaitingConfirmation: 0 },
      { counterpartyId: 15n, balance: 0, oldestUnsettledAtUnix: 0n, awaitingConfirmation: 0 },
    ];
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await canvas.findByTestId("liability-row-13");
    await expect(canvas.getByTestId("liability-row-11")).toBeInTheDocument();
    await expect(canvas.queryByTestId("liability-row-15")).toBeNull();

    const toggle = canvas.getByTestId("liability-unsettled-only");
    await expect(toggle).toHaveAttribute("data-state", "checked");

    // What the server was asked — the default is the REQUEST's, not only the box's.
    await expect(liabilityListCalls.positions.length).toBeGreaterThan(0);
    for (const filter of liabilityListCalls.positions) {
      await expect(filter?.unsettledOnly).toBe(true);
    }

    await userEvent.click(toggle);
    await waitFor(() => expect(canvas.getByTestId("liability-row-15")).toBeInTheDocument(), { timeout: 3000 });
    await expect(toggle).not.toHaveAttribute("data-state", "checked");
    await expect(liabilityListCalls.positions.at(-1)?.unsettledOnly).toBeFalsy();
  },
};

/** The same default on a phone, where *unsettled only* is a row of the filter sheet: ticked when the sheet opens. */
export const UnsettledOnlyIsOnByDefaultOnAPhone: Story = {
  name: "On a phone, the sheet's unsettled only is ticked by default",
  globals: { viewport: { value: "mobile2" } },
  beforeEach: () => {
    liabilityPairScenario.positionsOf["12"] = [
      { counterpartyId: 13n, balance: 24_000, oldestUnsettledAtUnix: daysAgo(3), awaitingConfirmation: 0 },
      { counterpartyId: 15n, balance: 0, oldestUnsettledAtUnix: 0n, awaitingConfirmation: 0 },
    ];
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await canvas.findByTestId("liability-row-13");
    await expect(canvas.queryByTestId("liability-row-15")).toBeNull();

    await userEvent.click(canvas.getByTestId("liability-filters-open"));
    const sheet = await screen.findByTestId("liability-filters-sheet");
    await waitFor(() => expect(sheet).toBeVisible(), { timeout: 5000 });
    await expect(within(sheet).getByTestId("liability-unsettled-only")).toHaveAttribute("data-state", "checked");
  },
};
