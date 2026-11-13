import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, marker, pickTeam, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { STOCK_WAREHOUSE } from "../../../.storybook/stockFixtures";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { StockRestockWarehousePage } from "./index";

// ⚠ stock_thoni — the restocks coming to Gudang Pusat (11) (docs/business/stock_thoni/restock_flow.md), in the look of
// the inbound restock list (tampilan-ikut-layar-yang-ada): Toko Anggrek's 601 ongoing, 602 arrived (extra fee 5.000),
// 603 received, 604 cancelled, and Toko Melati's 606 ongoing. 605 goes to Gudang Cabang — never here.

const Routed = routedPage(
  [
    { path: "/stock/restock", element: <StockRestockWarehousePage /> },
    marker("/stock/restock/:txId", "at-restock-detail"),
    marker("/stock/restock/:txId/placement", "at-placement"),
  ],
  "/stock/restock",
);

const meta = {
  title: "Pages/Stock/Restock Warehouse",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(STOCK_WAREHOUSE)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
} satisfies Meta<typeof Routed>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("restock-row-601", {}, { timeout: 4000 });
  return canvas;
}

const rowIds = (canvas: ReturnType<typeof within>) =>
  canvas.getAllByTestId(/^restock-row-\d+$/).map((el: HTMLElement) => el.dataset.testid!.replace("restock-row-", ""));

// ── The screen ──────────────────────────────────────────────────────────────────────────────────

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // What comes to THIS warehouse, from every team — 605 goes to another warehouse and is not here.
    await expect(rowIds(canvas).sort()).toEqual(["601", "602", "603", "604", "606"]);
    await expect(canvas.queryByTestId("restock-row-605")).toBeNull();
  },
};

export const Mobile: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(within(canvas.getByTestId("restock-list-table")).queryAllByRole("columnheader")).toHaveLength(0);
    await expect(canvas.getByTestId("restock-action-arrive-601")).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// ── The rules ───────────────────────────────────────────────────────────────────────────────────

// The warehouse never sees what the goods cost — only the extra fee it noted at the door.
export const NeverShowsTheGoodsValue: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryAllByTestId(/^restock-value-/)).toHaveLength(0);
    await expect(canvas.getByTestId("restock-list-table")).not.toHaveTextContent("2.460.000");
    await expect(canvas.getByTestId("restock-extra-fee-602")).toHaveTextContent("5.000");
  },
};

// Tandai Tiba only while on its way; Penempatan only once arrived; a record offers nothing.
export const ActsFollowTheStatus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("restock-action-arrive-601")).toBeVisible();
    await expect(canvas.queryByTestId("restock-action-place-601")).toBeNull();
    await expect(canvas.getByTestId("restock-action-place-602")).toBeVisible();
    await expect(canvas.queryByTestId("restock-action-arrive-602")).toBeNull();
    await expect(canvas.queryByTestId("restock-action-arrive-603")).toBeNull();
    await expect(canvas.queryByTestId("restock-action-place-603")).toBeNull();
    await expect(canvas.queryByTestId("restock-action-arrive-604")).toBeNull();
  },
};

// Mark Arrived with an extra courier fee: the row moves to Arrived, the fee on it, Place offered next.
export const MarkArrivedWithAnExtraFee: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-action-arrive-601"));

    const fee = await screen.findByTestId("stock-arrive-fee");
    await waitFor(() => expect(fee).toBeVisible());
    await userEvent.type(fee, "7000", { delay: 40 });
    await userEvent.click(screen.getByTestId("stock-arrive-confirm"));

    await waitFor(() => expect(canvas.getByTestId("restock-status-601")).toHaveTextContent("Arrived"));
    await expect(canvas.getByTestId("restock-extra-fee-601")).toHaveTextContent("7.000");
    await expect(canvas.getByTestId("restock-action-place-601")).toBeVisible();
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
  },
};

export const PlaceOpensThePlacement: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-action-place-602"));
    await canvas.findByTestId("at-placement");
  },
};

// The From filter is the server's — Toko Melati's one restock.
export const FromATeam: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await pickTeam(canvas.getByTestId("restock-inbound-from"), "SL-01");
    await waitFor(() => expect(rowIds(canvas)).toEqual(["606"]));
  },
};

export const StatusTabFilters: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-tab-ongoing"));
    await waitFor(() => expect(rowIds(canvas).sort()).toEqual(["601", "606"]));
  },
};
