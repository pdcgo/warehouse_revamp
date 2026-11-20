import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { STOCK_TEAM } from "../../../.storybook/stockFixtures";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { StockRestockSellingDetailPage } from "./index";

// ⚠ stock_thoni — one restock as Toko Anggrek (15) sees it (docs/business/stock_thoni/restock_flow.md), in the look of
// the restock page (tampilan-ikut-layar-yang-ada). 601 ongoing, 602 arrived, 603 received (placed on racks).

const at = (txId: number) =>
  routedPage(
    [
      { path: "/stock/restock/:txId", element: <StockRestockSellingDetailPage /> },
      marker("/stock/restock", "at-restocks"),
    ],
    `/stock/restock/${txId}`,
  );

// Built once each, at module scope — a router made inline would reset its history on every render.
const Ongoing = at(601);
const Arrived = at(602);
const Approved = at(603);

const meta = {
  title: "Pages/Stock/Restock Selling Detail",
  component: Ongoing,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(STOCK_TEAM)();
    asRole(Role.SELLING_CS)();
  },
} satisfies Meta<typeof Ongoing>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("restock-detail-title", {}, { timeout: 4000 });
  return canvas;
}

const digits = (el: HTMLElement) => Number((el.textContent ?? "").replace(/\D/g, ""));

// ── The screen ──────────────────────────────────────────────────────────────────────────────────

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // The order id is the title, the receipt under it.
    await expect(canvas.getByTestId("restock-detail-title")).toHaveTextContent("INV/2026/11/0042");
    await expect(canvas.getByTestId("restock-detail-receipt")).toHaveTextContent("JNE0012345678");
    // No receipt photo on #601 — the fact says so, and offers nothing to open.
    await expect(canvas.getByTestId("restock-detail-receipt-photo")).toBeVisible();
    await expect(canvas.queryByTestId("restock-detail-receipt-photo-open")).toBeNull();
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

// Pembayaran: goods + shipping = what the account paid — 1.500.000 + 900.000 + 60.000.
export const PaymentIsGoodsPlusShipping: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(digits(canvas.getByTestId("restock-detail-total"))).toBe(2_460_000);
  },
};

// Catat Pembatalan — the team cancels while it is on its way, and the page says it is cancelled.
export const CancelsWhileOngoing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-action-cancel-601"));

    const confirm = await screen.findByRole("button", { name: "Cancel Restock" });
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    await waitFor(() => expect(canvas.getByTestId("restock-detail-status")).toHaveTextContent("Cancelled"));
    await expect(canvas.queryByTestId("restock-action-cancel-601")).toBeNull();
  },
};

// Once arrived it is the warehouse's — no cancel, and no warehouse act either.
export const NoCancelOnceArrived: Story = {
  render: () => <Arrived />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("restock-detail-status")).toHaveTextContent("Arrived");
    await expect(canvas.queryByTestId("restock-action-cancel-602")).toBeNull();
    await expect(canvas.queryByTestId("restock-action-arrive-602")).toBeNull();
    await expect(canvas.queryByTestId("restock-action-place-602")).toBeNull();
  },
};

// Once received: where each line went — 98 good and 2 broken for the first — and the cost per unit frozen at the
// placement, ⌊1.000.000 ÷ 100⌋ + ⌊30.000 ÷ 130⌋ = 10.230.
export const ReceivedShowsPlacementAndFrozenCost: Story = {
  render: () => <Approved />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const cell = await canvas.findByTestId("restock-detail-placement-6031");
    await expect(cell).toHaveTextContent("Good 98");
    await expect(cell).toHaveTextContent("Broken 2");
    await expect(canvas.getByTestId("restock-detail-landed-6031")).toHaveTextContent("10.230");

    await userEvent.click(cell);
    const dialog = await screen.findByTestId("restock-detail-placement-6031-dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(within(dialog).getAllByTestId(/^restock-placed-6031-/)).toHaveLength(3);
    await expect(dialog).toHaveTextContent("A-01");
  },
};

// Before the placement the column says nothing was placed — never a 0.
export const NotPlacedYetIsADash: Story = {
  render: () => <Arrived />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(await canvas.findByTestId("restock-detail-placement-6021")).toHaveTextContent("—");
  },
};

// A line names the supplier's store it was bought from (restock_flow.md: `supplier_channel_id`) — #602's first line came
// from Tekstil Nusantara's Shopee store, its second was bought offline.
export const ALineShowsItsStore: Story = {
  render: () => <Arrived />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("restock-detail-supplier-6021")).toHaveTextContent("Tekstil Nusantara ID"));
    await expect(canvas.getByTestId("restock-detail-supplier-6022")).toHaveTextContent("No store");
  },
};

// Foto nota kurir: the extra fee's proof, offered when the warehouse attached one — #602 did, minted on click.
export const TheCourierNotePhotoIsOfferedWhenSet: Story = {
  render: () => <Arrived />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("restock-detail-extra-fee-proof")).toBeVisible();
  },
};

// Foto resi: offered when the restock has one — #602 does, as a link minted on click.
export const TheReceiptPhotoIsOfferedWhenSet: Story = {
  render: () => <Arrived />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("restock-detail-receipt-photo-open")).toBeVisible();
  },
};
