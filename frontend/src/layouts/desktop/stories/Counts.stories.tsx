import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { foundRequestsNoneWaiting } from "../../../../.storybook/foundRequestStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { Sidebar } from "../Sidebar";
import { SELLING, SIDEBAR_META, WAREHOUSE, linkTo } from "./kit";

// THE SIDEBAR — COUNTS: the number on Kewajiban and on Found Stock — who sees it, where it rides, never a 0.

const meta = {
  title: "Layouts/Desktop/Sidebar/Counts",
  ...SIDEBAR_META,
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

// THE COUNT ON KEWAJIBAN — payments waiting for this team to confirm. Gudang Pusat has one: Toko Melati's transfer
// of 2.000.000, recorded and not yet confirmed (fixtures, liabilityPayments 602). No found stock waits here, so
// Kewajiban's is the only count.
export const LiabilityCountsWhatAwaitsConfirmation: Story = {
  name: "Liability awaiting",
  beforeEach: () => {
    foundRequestsNoneWaiting();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Kewajiban sits in the accounts group (the-accounts-hold-what-moves-them): shut, the GROUP carries the count…
    const groupCount = await canvas.findByTestId("nav-group-count-nav.financialAccounts", {}, { timeout: 4000 });
    await expect(groupCount).toHaveTextContent("1");
    await expect(groupCount).toBeVisible();

    // …open, Kewajiban says it itself and the group's goes.
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.financialAccounts"));
    await waitFor(() => expect(canvas.getByTestId("nav-count-/liability")).toBeVisible());
    await expect(canvas.getByTestId("nav-count-/liability")).toHaveTextContent("1");
    await expect(canvas.queryByTestId("nav-group-count-nav.financialAccounts")).toBeNull();
    // Nothing else counts — a 0 is never drawn.
    await expect(canvasElement.querySelectorAll("[data-testid^='nav-count-']")).toHaveLength(1);
  },
};

// THE COUNT ON FOUND STOCK (owner, `found-stock-sits-after-stock-opname-with-its-count`) — the warehouse's found requests
// waiting for approval. Gudang Pusat has three (foundRequestFixtures.ts: #301, #302, #303). Found Stock sits right after
// Stok Opname in Penyesuaian & Audit (opname-and-found-stock-are-adjustment-and-audit); shut, that group carries the
// count, as the accounts group carries Kewajiban's.
export const FoundStockCountsWhatWaits: Story = {
  name: "Found stock waiting",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const groupCount = await canvas.findByTestId("nav-group-count-nav.adjustmentAudit", {}, { timeout: 4000 });
    await expect(groupCount).toHaveTextContent("3");

    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.adjustmentAudit"));
    await waitFor(() => expect(canvas.getByTestId("nav-count-/adjustment/found-stock")).toBeVisible());
    await expect(canvas.getByTestId("nav-count-/adjustment/found-stock")).toHaveTextContent("3");
    await expect(canvas.queryByTestId("nav-group-count-nav.adjustmentAudit")).toBeNull();

    // Right after Stock Opname.
    const links = [...canvas.getByTestId("nav-group-nav.adjustmentAudit").querySelectorAll("a")].map((a) => a.getAttribute("href"));
    await expect(links).toEqual(["/adjustment/opname/sessions", "/adjustment/found-stock"]);
    await expect(linkTo(canvasElement, "/adjustment/found-stock")).toHaveTextContent("Found Stock");
  },
};

// Asked again on every navigation — the sidebar never remounts. The three are decided elsewhere; the next screen's
// sidebar says so, and a 0 is never drawn.
export const TheFoundCountIsAskedAgainOnNavigation: Story = {
  name: "Asked again on navigation",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("nav-group-count-nav.adjustmentAudit", {}, { timeout: 4000 })).toHaveTextContent("3");

    foundRequestsNoneWaiting();
    await userEvent.click(canvas.getByRole("link", { name: "Analytic" }));

    await waitFor(() => expect(canvas.queryByTestId("nav-group-count-nav.adjustmentAudit")).toBeNull());
  },
};

// Nothing waiting: Found Stock is offered with no number — never a 0.
export const NothingWaitingCarriesNoFoundCount: Story = {
  name: "Nothing waiting, no number",
  beforeEach: () => {
    foundRequestsNoneWaiting();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("nav-group-toggle-nav.adjustmentAudit"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Found Stock" })).toBeVisible());
    // Kewajiban's count still arrives — so the reads have answered — and Found Stock's never does.
    await canvas.findByTestId("nav-group-count-nav.financialAccounts", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("nav-count-/adjustment/found-stock")).toBeNull();
    await expect(canvas.queryByTestId("nav-group-count-nav.adjustmentAudit")).toBeNull();
  },
};

// STAFF see Found Stock — their own reports — with NO number: the warehouse-wide figure is the deciders', and staff
// approve nothing (the-reporter-may-withdraw-their-found).
export const StaffSeeFoundStockWithoutACount: Story = {
  name: "Staff see no count",
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("nav-group-toggle-nav.adjustmentAudit"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Found Stock" })).toBeVisible());
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("nav-count-/adjustment/found-stock")).toBeNull();
    await expect(canvas.queryByTestId("nav-group-count-nav.adjustmentAudit")).toBeNull();
  },
};

// A selling team has no Found Stock — a found at the shelf is the warehouse's.
export const ASellingTeamHasNoFoundStock: Story = {
  name: "Selling team has no found stock",
  beforeEach: asTeam(SELLING.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByRole("link", { name: "Shops" })).toBeInTheDocument());
    await expect(linkTo(canvasElement, "/adjustment/found-stock")).toBeNull();
  },
};
