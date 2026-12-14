import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { Sidebar } from "../Sidebar";
import { SELLING, SIDEBAR_META, WAREHOUSE } from "./kit";

// THE SIDEBAR — FINANCE: the money section, its two groups, and who is offered what in them.

const meta = {
  title: "Layouts/Desktop/Sidebar/Finance",
  ...SIDEBAR_META,
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

// SETTLEMENT IS ONE SUB-MENU (settlement-is-one-sub-menu) — the payouts, their report and their imports were three
// siblings each saying "Settlement"; under one heading the children say only which screen: List · Report · Import. The
// routes are the same.
export const SettlementIsOneSubMenu: Story = {
  name: "Settlement is one sub-menu",
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const finance = within(await canvas.findByTestId("nav-section-nav.sectionFinance"));

    await expect(finance.queryByRole("link", { name: "Settlement Report" })).toBeNull();
    await expect(finance.queryByRole("link", { name: "Settlement Imports" })).toBeNull();
    await userEvent.click(finance.getByTestId("nav-group-toggle-nav.settlement"));
    await waitFor(() => expect(finance.getByRole("link", { name: "List" })).toBeVisible());
    await expect(finance.getByRole("link", { name: "List" })).toHaveAttribute("href", "/settlement");
    await expect(finance.getByRole("link", { name: "Report" })).toHaveAttribute("href", "/settlement/report");
    await expect(finance.getByRole("link", { name: "Import" })).toHaveAttribute("href", "/settlement/imports");
  },
};

// …and a CS, who only imports, gets that one link flat under its full name — a group of one is a heading over a link.
export const ACsGetsTheImportFlat: Story = {
  name: "CS gets the import flat",
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const finance = within(await canvas.findByTestId("nav-section-nav.sectionFinance"));

    await expect(finance.getByRole("link", { name: "Settlement Imports" })).toHaveAttribute("href", "/settlement/imports");
    await expect(finance.queryByTestId("nav-group-toggle-nav.settlement")).toBeNull();
  },
};

// THE ACCOUNTS HOLD WHAT MOVES THEM (the-accounts-hold-what-moves-them) — one group: the accounts, their report, and the
// two flows that move them, Biaya and Kewajiban; settlement stays its own group after it.
export const TheAccountsHoldWhatMovesThem: Story = {
  name: "Accounts hold what moves them",
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const finance = within(await canvas.findByTestId("nav-section-nav.sectionFinance"));

    const groups = Array.from(
      canvas.getByTestId("nav-section-nav.sectionFinance").querySelectorAll("[data-testid^='nav-group-toggle-']"),
    ).map((g) => g.getAttribute("data-testid"));
    await expect(groups).toEqual(["nav-group-toggle-nav.financialAccounts", "nav-group-toggle-nav.settlement"]);

    await userEvent.click(finance.getByTestId("nav-group-toggle-nav.financialAccounts"));
    await waitFor(() => expect(finance.getByRole("link", { name: "Accounts" })).toBeVisible());
    await expect(finance.getByRole("link", { name: "Accounts" })).toHaveAttribute("href", "/financial-accounts");
    await expect(finance.getByRole("link", { name: "Account Report" })).toHaveAttribute("href", "/financial-accounts/report");
    await expect(finance.getByRole("link", { name: "Expenses" })).toHaveAttribute("href", "/expenses");
    await expect(finance.getByRole("link", { name: "Liability" })).toHaveAttribute("href", "/liability");
  },
};

// …and someone who is not a manager sees the accounts and their report alone — Biaya and Kewajiban keep their gate.
export const AMemberSeesTheAccountsAlone: Story = {
  name: "Member sees the accounts alone",
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const finance = within(await canvas.findByTestId("nav-section-nav.sectionFinance"));

    await userEvent.click(finance.getByTestId("nav-group-toggle-nav.financialAccounts"));
    await waitFor(() => expect(finance.getByRole("link", { name: "Accounts" })).toBeVisible());
    await expect(finance.getByRole("link", { name: "Account Report" })).toBeVisible();
    await expect(finance.queryByRole("link", { name: "Expenses" })).toBeNull();
    await expect(finance.queryByRole("link", { name: "Liability" })).toBeNull();
  },
};

/**
 * docs/acceptances/balance/position.md 9 — `warehouse:staff` wants to see what is owed → cannot see liability: a
 * warehouse's staff finds the accounts and their report, and no Liability (Kewajiban) — as a selling CS does
 * (`A Member Sees The Accounts Alone` above, the given's `selling:cs`).
 */
export const AWarehouseStaffSeesNoLiability: Story = {
  name: "Warehouse staff sees no liability",
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const finance = within(await canvas.findByTestId("nav-section-nav.sectionFinance"));

    await userEvent.click(finance.getByTestId("nav-group-toggle-nav.financialAccounts"));
    await waitFor(() => expect(finance.getByRole("link", { name: "Accounts" })).toBeVisible());
    // By its address, not its name: a warehouse's Liability carries its waiting count in its name ("Liability 1").
    await expect(canvasElement.querySelector('a[href="/liability"]')).toBeNull();
  },
};
