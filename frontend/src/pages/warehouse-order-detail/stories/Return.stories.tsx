import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { returnAcceptScenario, withOrdersInReturn } from "../../../../.storybook/sessionScenario";
import { At101, At103, WAREHOUSE_ORDER_DETAIL_META, loaded, withReturnRows } from "./kit";

// RETUR — WHAT CAME BACK, ON THE ORDER'S OWN PAGE (owner: *"buat, klik di tabel buka detail, terima cuma dari button"*,
// the-warehouse-order-page-has-a-retur-section). The section reads the return with the five cards of Terima Retur and a
// restock's page, then its dates. Order 101 — Toko Melati's three lines, 4 pcs:
//
//   waiting   claimed back on 2 Dec — the cards "—", not counted yet; Terima Retur is the header's button only
//   accepted  accepted on 4 Dec by Budi — the cards "—", not read yet, marked ⚠ (no read gives the count back)
//   not one   103 has no Retur section and no nav item for one
//
// The same page at the return's own address — what Retur's rows open — is its own entry, Pages/Warehouse/ReturnDetail
// (a-return-has-its-own-address).

const meta = {
  title: "Pages/Warehouse/Outbound/Orders/Detail/Return",
  ...WAREHOUSE_ORDER_DETAIL_META,
  component: At101,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A WAITING RETURN — Retur under Barang, in the nav too; the five cards with Produk and the pieces ordered, the rest "—"
 * until Terima Retur counts them; since when it has waited. No button in the section: Terima Retur is the header's.
 */
export const AWaitingReturn: Story = {
  name: "A waiting return",
  beforeEach: () => {
    asTeam(11n)();
    withOrdersInReturn(101n)();
    withReturnRows(false)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const panel = within(await canvas.findByTestId("warehouse-order-return-panel"));

    const nav = canvas.getByTestId("section-nav");
    await expect([...nav.querySelectorAll<HTMLElement>("[data-section]")].map((el) => el.dataset.section)).toEqual([
      "items",
      "return",
      "info",
      "notes",
      "tags",
      "shipping",
      "timeline",
    ]);

    await expect(panel.getByTestId("warehouse-order-return")).toHaveAttribute("data-state", "waiting");
    await expect(panel.getByTestId("warehouse-order-return-stat-products-value")).toHaveTextContent("3");
    await expect(panel.getByTestId("warehouse-order-return-stat-products")).toHaveTextContent("4 pcs ordered");
    for (const card of ["received", "good", "broken", "missing"]) {
      await expect(panel.getByTestId(`warehouse-order-return-stat-${card}-value`)).toHaveTextContent("—");
      await expect(panel.getByTestId(`warehouse-order-return-stat-${card}`)).toHaveTextContent("Not counted yet");
    }
    await expect(panel.getByTestId("warehouse-order-return-waiting")).toHaveTextContent("Dec 2, 2026");

    // Terima Retur is a button — the header's — never the section.
    await expect(panel.queryAllByRole("button")).toHaveLength(0);
    await expect(canvas.getByTestId("warehouse-order-accept-return")).toBeVisible();
    // Nothing to mark while it waits.
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
  },
};

/**
 * AN ACCEPTED RETURN — when and by whom; its cards "—", *not read yet*, and the section marked ⚠: what the accept
 * recorded is not read back yet (pending `returnCount`, missing), said once in the strip under the title.
 */
export const AnAcceptedReturn: Story = {
  name: "An accepted return",
  beforeEach: () => {
    asTeam(11n)();
    returnAcceptScenario.accepted = [101n];
    withReturnRows(true)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const panel = within(await canvas.findByTestId("warehouse-order-return-panel"));

    await expect(panel.getByTestId("warehouse-order-return")).toHaveAttribute("data-state", "accepted");
    await expect(panel.getByTestId("warehouse-order-return-stat-products-value")).toHaveTextContent("3");
    await expect(panel.getByTestId("warehouse-order-return-stat-received-value")).toHaveTextContent("—");
    await expect(panel.getByTestId("warehouse-order-return-stat-received")).toHaveTextContent("Not read yet");
    await expect(panel.getByTestId("warehouse-order-return-stat-received")).not.toHaveTextContent("Not counted yet");
    await expect(panel.getByTestId("warehouse-order-return-accepted-at")).toHaveTextContent("Dec 4, 2026");
    await expect(await panel.findByTestId("warehouse-order-return-accepted-by")).toHaveTextContent("Budi Santoso");

    // Marked on the section, said once at the top.
    await expect(panel.getByTestId("not-implemented-returnCount")).toBeInTheDocument();
    await expect(canvas.getByTestId("not-implemented-summary")).toBeInTheDocument();
    // Accepted — nothing left to accept.
    await expect(canvas.queryByTestId("warehouse-order-accept-return")).toBeNull();
  },
};

/** NOT A RETURN — no Retur section, no nav item, no mark. */
export const NotAReturnHasNoRetur: Story = {
  name: "Not a return has no Retur",
  render: () => <At103 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("warehouse-order-return-panel")).toBeNull();
    const nav = canvas.getByTestId("section-nav");
    await expect(nav.querySelector('[data-section="return"]')).toBeNull();
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
  },
};
