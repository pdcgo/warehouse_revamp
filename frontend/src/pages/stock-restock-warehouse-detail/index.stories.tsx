import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { STOCK_WAREHOUSE } from "../../../.storybook/stockFixtures";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { StockRestockWarehouseDetailPage } from "./index";

// ⚠ stock_thoni — one restock as Gudang Pusat (11) sees it (docs/business/stock_thoni/restock_flow.md), in the look of
// the warehouse's restock page (tampilan-ikut-layar-yang-ada). 601 ongoing, 602 arrived, 603 received.

const at = (txId: number) =>
  routedPage(
    [
      { path: "/stock/restock/:txId", element: <StockRestockWarehouseDetailPage /> },
      marker("/stock/restock/:txId/placement", "at-placement"),
      marker("/stock/restock", "at-restocks"),
    ],
    `/stock/restock/${txId}`,
  );

const Ongoing = at(601);
const Arrived = at(602);
const Approved = at(603);
const Elsewhere = at(605);

const meta = {
  title: "Pages/Stock/Restock Warehouse Detail",
  component: Ongoing,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(STOCK_WAREHOUSE)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
} satisfies Meta<typeof Ongoing>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("restock-detail-title", {}, { timeout: 4000 });
  return canvas;
}

// ── The screen ──────────────────────────────────────────────────────────────────────────────────

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // The receipt leads — what finds the box at the door; the order id is the team's purchase term.
    await expect(canvas.getByTestId("restock-detail-title")).toHaveTextContent("JNE0012345678");
    // No receipt photo on #601 — nothing to open.
    await expect(canvas.queryByTestId("restock-detail-receipt-photo-open")).toBeNull();
    await expect(canvas.getByTestId("restock-detail-from")).toHaveTextContent("Toko Anggrek");
  },
};

export const Mobile: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(within(canvas.getByTestId("restock-detail-items")).queryAllByRole("columnheader")).toHaveLength(0);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

export const Received: Story = { render: () => <Approved /> };

// ── The rules ───────────────────────────────────────────────────────────────────────────────────

// Tandai Tiba only while on its way — and never Place before it has arrived.
export const ArriveOnlyWhileOngoing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("restock-action-arrive-601")).toBeVisible();
    await expect(canvas.queryByTestId("restock-action-place-601")).toBeNull();
    // The team's act is not the warehouse's.
    await expect(canvas.queryByTestId("restock-action-cancel-601")).toBeNull();
  },
};

export const MarkArrivedWithAnExtraFee: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-action-arrive-601"));

    const fee = await screen.findByTestId("stock-arrive-fee");
    await waitFor(() => expect(fee).toBeVisible());
    await userEvent.type(fee, "7000", { delay: 40 });
    await userEvent.click(screen.getByTestId("stock-arrive-confirm"));

    await waitFor(() => expect(canvas.getByTestId("restock-detail-status")).toHaveTextContent("Arrived"));
    await expect(canvas.getByTestId("restock-detail-extra-fee")).toHaveTextContent("7.000");
    await expect(canvas.getByTestId("restock-action-place-601")).toBeVisible();
  },
};

// Penempatan only once arrived — it opens its own page.
export const PlaceOnlyOnceArrived: Story = {
  render: () => <Arrived />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("restock-action-arrive-602")).toBeNull();
    await userEvent.click(canvas.getByTestId("restock-action-place-602"));
    await canvas.findByTestId("at-placement");
  },
};

// The warehouse reads the box, never its price: no Pembayaran, no prices, no frozen cost — but where each line went.
export const NeverShowsTheGoodsValue: Story = {
  render: () => <Approved />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await canvas.findByTestId("restock-detail-placement-6031");
    await expect(canvas.queryByTestId("restock-detail-payment")).toBeNull();
    await expect(canvas.queryByTestId("restock-detail-landed-6031")).toBeNull();
    await expect(canvas.getByTestId("restock-detail-page")).not.toHaveTextContent("1.000.000");
    await expect(canvas.getByTestId("restock-detail-placement-6032")).toHaveTextContent("Lost 1");
    // A record: nothing left to do at the door.
    await expect(canvas.queryByTestId("restock-action-place-603")).toBeNull();
  },
};

// Another warehouse's restock is not this one's to read.
export const AnotherWarehousesRestockIsNotFound: Story = {
  render: () => <Elsewhere />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId("restock-detail-error", {}, { timeout: 4000 });
  },
};

// Foto resi: the selling team shared it with this warehouse at create, so the warehouse opens it too — #602 has one.
export const TheWarehouseOpensTheReceiptPhoto: Story = {
  render: () => <Arrived />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("restock-detail-receipt-photo-open")).toBeVisible();
  },
};
