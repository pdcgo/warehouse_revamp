import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { Sidebar } from "../Sidebar";
import { AtExpenses, SELLING, SIDEBAR_META, WAREHOUSE, linkTo } from "./kit";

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

// THE ACCOUNTS (the-accounts-hold-what-moves-them) — one group: the accounts and their report; KEWAJIBAN is its own group
// ABOVE it (liability-is-its-own-menu-of-three — Pembayaran · Piutang & Hutang · Batas & Ketentuan), BIAYA a line of its
// own right AFTER it (biaya-is-a-menu-of-its-own), and settlement stays its own group after them.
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
    await expect(groups).toEqual([
      "nav-group-toggle-nav.liability",
      "nav-group-toggle-nav.financialAccounts",
      "nav-group-toggle-nav.settlement",
    ]);

    await userEvent.click(finance.getByTestId("nav-group-toggle-nav.financialAccounts"));
    await waitFor(() => expect(finance.getByRole("link", { name: "Accounts" })).toBeVisible());
    const accounts = within(finance.getByTestId("nav-group-nav.financialAccounts"));
    await expect(accounts.getByRole("link", { name: "Accounts" })).toHaveAttribute("href", "/financial-accounts");
    await expect(accounts.getByRole("link", { name: "Account Report" })).toHaveAttribute("href", "/financial-accounts/report");
    // Biaya and Kewajiban are no lines of this group any more (nav.test pins the group's children).
    await expect(accounts.queryByRole("link", { name: "Expenses" })).toBeNull();
    await expect(accounts.queryByRole("link", { name: "Liability" })).toBeNull();

    // Kewajiban, its three pages in the owner's order.
    await userEvent.click(finance.getByTestId("nav-group-toggle-nav.liability"));
    await waitFor(() => expect(finance.getByRole("link", { name: "Payments" })).toBeVisible());
    const liability = Array.from(canvasElement.querySelectorAll('a[href^="/liability"]')).map((a) => a.getAttribute("href"));
    await expect(liability).toEqual(["/liability/payments", "/liability", "/liability/limits"]);
    await expect(finance.getByRole("link", { name: "Receivable & Payable" })).toHaveAttribute("href", "/liability");
    await expect(finance.getByRole("link", { name: "Limits & Terms" })).toHaveAttribute("href", "/liability/limits");
  },
};

/** Keuangan's entries in the order drawn — a group by its label, a line by its address. */
const keuangan = (canvasElement: HTMLElement) => {
  const section = canvasElement.querySelector("[data-testid='nav-section-nav.sectionFinance']")!;
  return Array.from(section.querySelectorAll("[data-testid^='nav-group-toggle-'], :scope > a")).map(
    (el) => el.getAttribute("data-testid")?.replace("nav-group-toggle-", "") ?? el.getAttribute("href"),
  );
};

// BIAYA IS A MENU LINE OF ITS OWN (owner, his own instruction — biaya-is-a-menu-of-its-own): a line of Keuangan right after
// Akun Keuangan, seen with every group SHUT — no click to reach it. A selling team's manager: then Penyelesaian.
export const BiayaIsALineOfItsOwn: Story = {
  name: "Biaya is a line of its own",
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const finance = within(await canvas.findByTestId("nav-section-nav.sectionFinance"));

    await waitFor(() => expect(finance.getByRole("link", { name: "Expenses" })).toBeVisible());
    await expect(finance.getByRole("link", { name: "Expenses" })).toHaveAttribute("href", "/expenses");
    await expect(keuangan(canvasElement)).toEqual([
      "/financial-report",
      "nav.liability",
      "nav.financialAccounts",
      "/expenses",
      "nav.settlement",
    ]);
  },
};

// …a warehouse's manager: the same place, then its daily Laporan.
export const AWarehouseManagersBiayaIsALineOfItsOwn: Story = {
  name: "Warehouse manager's Biaya is a line of its own",
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const finance = within(await canvas.findByTestId("nav-section-nav.sectionFinance"));

    await waitFor(() => expect(finance.getByRole("link", { name: "Expenses" })).toBeVisible());
    await expect(keuangan(canvasElement)).toEqual([
      "/financial-report",
      "nav.liability",
      "nav.financialAccounts",
      "/expenses",
      "/statement",
    ]);
  },
};

// …and on its page the line is lit, and NO group opens for it: the sidebar opens only the group owning the active route.
export const BiayaLightsNoGroup: Story = {
  name: "Biaya lights no group",
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
  render: () => <AtExpenses />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const finance = within(await canvas.findByTestId("nav-section-nav.sectionFinance"));

    const line = finance.getByRole("link", { name: "Expenses" });
    await waitFor(() => expect(line).toHaveAttribute("aria-current", "page"));
    await expect(line).toBeVisible();
    // The accounts group stays shut — its children hidden — and so does every other group.
    await expect(linkTo(canvasElement, "/financial-accounts")).not.toBeVisible();
    await expect(linkTo(canvasElement, "/liability/payments")).not.toBeVisible();
    await expect(linkTo(canvasElement, "/inventories/restock")).not.toBeVisible();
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
    await expect(finance.queryByTestId("nav-group-toggle-nav.liability")).toBeNull();
    await expect(canvasElement.querySelector('a[href^="/liability"]')).toBeNull();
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
