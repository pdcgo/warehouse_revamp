import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { settlementScenario } from "../../../../.storybook/settlementScenario";
import { formatRupiah } from "../../../lib/money";
import { CANCELLED, FULL, ORDER_DETAIL_META, Routed, WAREHOUSE } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// ONE ORDER — the two totals, and the settlement ledger.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Orders/Detail/Money",
  ...ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * TWO TOTALS, TWO FACTS — and they disagree on purpose.
 *
 * `total_cost` is what the order cost US (goods + the warehouse's fee); `platform_total` is what the BUYER PAID THE
 * PLATFORM. Settlement opens every order's account from the platform figure and never from ours, so a fixture where
 * the two matched would make every downstream screen look correct by accident.
 *
 * ⚠ This is the number the settlement design is built on — see
 * `pages/order-settlement/components/OrderDetailPreview.tsx`, which asserts the same figure reaches
 * the settlement tab unchanged.
 */
export const PlatformTotalDiffersFromOurs: Story = {
  name: "Two totals",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("summary-tiles")).toBeInTheDocument());

    // Two facts on two tiles: what the platform paid, and what the order cost us (goods + fee). The
    // list shows the same pair (`the-row-shows-total-beli-and-total-mp`).
    await expect(Number(FULL.platformTotal)).not.toBe(FULL.totalCost);
    await expect(canvas.getByTestId("tile-mp")).toHaveTextContent("Rp 245.000");
    await expect(canvas.getByTestId("tile-system")).toHaveTextContent("Rp 150.500");

    // The tile is LABELLED, in the decided word (platform-is-the-word-for-the-outside-marketplace) — never the raw
    // key i18next prints for a key its catalog lacks, as it once did for `orderDetail.money.platformTotal`.
    await expect(canvas.getByTestId("tile-mp")).toHaveTextContent("Platform total");

    // …and no label anywhere on the page is a key: not the text, not a tooltip (the margin bar's title), not an
    // aria-label.
    const rawKey = /\b(orderDetail|orders|orderForm|common)\.[a-z][A-Za-z]+/;
    const labels = [
      canvasElement.textContent ?? "",
      ...Array.from(canvasElement.querySelectorAll("[title], [aria-label]")).map(
        (el) => `${el.getAttribute("title") ?? ""} ${el.getAttribute("aria-label") ?? ""}`,
      ),
    ];
    await expect(labels.filter((label) => rawKey.test(label))).toEqual([]);
  },
};

/**
 * THE SETTLEMENT LEDGER IN ITS REAL SEAT — a section of the order, as it was a tab of it.
 *
 * `order-detail-manages-the-ledger` put it here rather than on a screen of its own: the ledger is a
 * property OF an order, and the person adding a row is looking at that order.
 *
 * This pins the tab against the settlement design's own WORKED example, so the numbers on screen are
 * the ones the design was reviewed with — the buyer paid 120.000, part of it never arrived, and the
 * gap is the platform's take rather than a debt anybody will collect.
 */
export const SettlementLedger: Story = {
  name: "Settlement ledger",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("section-settlement")).toBeInTheDocument());

    // The panel loads from the real query hook through the stubbed transport — not a prop — so this
    // also proves the adapter maps the wire enums back to the shapes the panel was designed against.
    await waitFor(() => {
      expect(canvas.queryByTestId("settlement-absent")).not.toBeInTheDocument();
    });

    await waitFor(async () => {
      await expect(canvasElement).toHaveTextContent("120.000");
    });
  },
};

// 107 is CANCELLED and has no settlement account in the stub — the "never settled" case.
const AtCancelledOrder = Routed(`/orders/${CANCELLED.id}`);

/**
 * ⚠ NEVER SETTLED IS NOT SETTLED TO ZERO.
 *
 * The service answers NotFound for an order with no account, and the tab must SAY so. A zeroed panel
 * would read as a completed settlement nobody performed — the one reading that is worse than showing
 * nothing, because it looks like an answer.
 */
export const SettlementNotRecordedYet: Story = {
  name: "Not settled yet",
  render: () => <AtCancelledOrder />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("section-settlement")).toBeInTheDocument());

    await waitFor(() => {
      expect(canvas.getByTestId("settlement-absent")).toBeInTheDocument();
    });
  },
};

/**
 * ⚠ A REFUSAL IS NOT "NOT SETTLED" (backlog #186). A read settlement refuses — another team's account, permission_denied —
 * says it could not be read, with the server's reason; only NotFound reads as never settled. Before, the refusal drew
 * *Not settled yet* over an order that had a ledger.
 */
export const SettlementReadRefusedShowsTheError: Story = {
  name: "A refused read shows the error",
  beforeEach: () => {
    settlementScenario.refuseRead = true;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const section = await canvas.findByTestId("section-settlement", {}, { timeout: 5000 });

    await waitFor(() => expect(within(section).getByTestId("settlement-read-error")).toBeVisible(), { timeout: 5000 });
    await expect(within(section).getByTestId("settlement-read-error")).toHaveTextContent("The settlement could not be read");
    await expect(within(section).getByTestId("settlement-read-error-reason")).toHaveTextContent(
      "this order's settlement belongs to another team",
    );
    await expect(within(section).queryByTestId("settlement-absent")).toBeNull();
    await expect(within(section).queryByTestId("order-ledger-panel")).toBeNull();
  },
};

/**
 * THE WAREHOUSE'S ORDER PAGE HAS NO SETTLEMENT TAB (the-warehouse-order-page-has-no-settlement-tab): the seller's money
 * after the fact is not the building's business, and its read was refused anyway. Info and Timeline only, and no
 * settlement read goes out at all.
 */
export const WarehouseHasNoSettlementTab: Story = {
  name: "Warehouse: no Settlement tab, no settlement read",
  beforeEach: asTeam(WAREHOUSE.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The page has loaded: its two tabs are there…
    await waitFor(() => expect(canvas.getByTestId("order-detail-tab-info")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("order-detail-tab-timeline")).toBeVisible();
    // …and the third is gone, with nothing of the ledger anywhere on the page.
    await expect(canvas.queryByTestId("order-detail-tab-settlement")).toBeNull();
    await expect(canvas.queryByTestId("settlement-absent")).toBeNull();
    await expect(canvas.queryByTestId("settlement-read-error")).toBeNull();
    await expect(settlementScenario.reads).toHaveLength(0);
  },
};

/**
 * THE WAREHOUSE'S INFO TAB SHOWS NONE OF THE SELLER'S MONEY (a-warehouse-sees-no-seller-money, 🔄 2026-12-21 — the old
 * warehouse page too): the lines read SKU, name and quantity, with no Cost price and no Line total, and under them only
 * Other costs — the warehouse's own fee. No Product total, no System total, no platform total. The stub answers the
 * seller's figures here, so this pins the screen's half; the server's half leaves them unset for a warehouse.
 */
export const WarehouseInfoShowsNoSellerMoney: Story = {
  name: "Warehouse: Info shows its fee, none of the seller's money",
  beforeEach: asTeam(WAREHOUSE.id),
  globals: testsAt("desktop1440"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const fee = await canvas.findByTestId("order-detail-fee", {}, { timeout: 5000 });

    await expect(fee).toHaveTextContent(formatRupiah(FULL.warehouseFee!));
    await expect(canvas.queryByTestId("order-detail-goods-cost")).toBeNull();
    await expect(canvas.queryByTestId("order-detail-total")).toBeNull();
    await expect(canvas.queryByTestId("order-detail-marketplace-total")).toBeNull();

    // The lines: SKU, name, quantity — three columns, no figure of the seller's.
    const table = canvas.getByTestId("order-detail-items");
    await expect(table.querySelectorAll("thead th")).toHaveLength(3);
    await expect(table).not.toHaveTextContent("Cost price");
    await expect(table).not.toHaveTextContent("Line total");
    await expect(table).not.toHaveTextContent("Rp");
    for (const item of FULL.items) {
      await expect(within(table).getByTestId(`order-item-${item.productCode}`)).toHaveTextContent(String(item.quantity));
    }
  },
};
