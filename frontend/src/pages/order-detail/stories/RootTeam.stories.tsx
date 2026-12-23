import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asPlatformOnly, statusChangeScenario } from "../../../../.storybook/sessionScenario";
import { settlementScenario } from "../../../../.storybook/settlementScenario";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { FULL, ORDER_DETAIL_META, Routed, SELLER } from "./kit";

// THE ORDER PAGE, FROM THE ROOT TEAM (root-manages-every-teams-orders-from-the-root-team). Root and the Administrator
// open any team's order from the root team and manage it the way its selling team does: the selling team's actions in
// the header, Ganti toko beside the shop, the note box and the tag box — every write sent as the ORDER's selling team
// (the root team's own id finds no order), each an override badged *by Root team*. The warehouse's side of the order is
// not offered there. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.
//
// The scene: Root, a member of the root team only, on Toko Melati's order #106 (handed over, from Gudang Pusat).

const AtOrder = Routed("/orders/106");
// Order 101 — Toko Melati's, SETTLED: the stub bridges it to the settlement design's worked example (the buyer paid 120.000).
const AtSettledOrder = Routed(`/orders/${FULL.id}`);

const meta = {
  title: "Pages/Selling/Orders/Detail/RootTeam",
  ...ORDER_DETAIL_META,
  render: () => <AtOrder />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Root, a member of the root team only, standing in it — no toast left from an earlier story. */
function asRootTeam() {
  toaster.remove();
  asPlatformOnly(Role.ROOT, [])();
  asTeam(1n)();
}


/** What the root team is offered on another team's order: the selling team's, every one of them. */
export const RootTeamGetsTheSellingTeamsControls: Story = {
  name: "Root team: the selling team's controls",
  beforeEach: asRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The seller's move out of handover — Jadikan Dikirim — and the return either end may claim.
    await waitFor(() => expect(canvas.getByTestId("order-action-ship")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("order-action-returnGoods")).toBeInTheDocument();
    // Ganti toko beside the shop, the note box and the tag box: the root team acts as the order's selling team.
    await expect(canvas.getByTestId("order-change-shop")).toBeInTheDocument();
    await expect(canvas.getByTestId("notes-composer")).toBeInTheDocument();
    await expect(canvas.getByTestId("order-tag-add")).toBeInTheDocument();
  },
};

/** A move from the root team goes out as the order's selling team (12), never as the root team (1). */
export const RootTeamMovesAsTheOrdersTeam: Story = {
  name: "Root team: a move goes as the order's team",
  beforeEach: asRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-action-ship")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("order-action-ship"));
    // Jadikan Dikirim asks first (jadikan-dikirim-and-selesaikan-order-confirm-first): nothing is sent before the yes.
    await screen.findByTestId("order-move-confirm", {}, { timeout: 3000 });
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual({ teamId: SELLER.id, orderIds: [106n], to: OrderStatus.SHIPPED });
    await toastSays("Order moved to Shipped");
  },
};

/** A note from the root team is the selling team's note — the stub writes one only from one of the order's two ends. */
export const RootTeamWritesANoteAsTheOrdersTeam: Story = {
  name: "Root team: a note goes as the order's team",
  beforeEach: asRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const input = await canvas.findByTestId("notes-input", {}, { timeout: 5000 });
    await userEvent.click(input);
    await userEvent.paste("Root: cek alamat dulu");
    await userEvent.click(canvas.getByTestId("notes-add"));

    await waitFor(() => expect(canvas.getByTestId("order-note-text")).toHaveTextContent("Root: cek alamat dulu"), {
      timeout: 5000,
    });
  },
};

/** Inside the order's own selling team nothing changed: the same move, as that team. */
export const SellingTeamMovesAsItself: Story = {
  name: "Selling team: a move goes as itself",
  // The meta's own team: Toko Melati, the order's selling team.
  beforeEach: () => {
    toaster.remove();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-action-ship")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("order-action-ship"));
    // The order page's button asks the same confirm as the list's row: from → to as the seller's badges.
    const ask = await screen.findByTestId("order-move-confirm", {}, { timeout: 3000 });
    await expect(within(ask).getByTestId("order-move-confirm-message")).toHaveTextContent(
      /at Handed over will be changed to Shipped\./,
    );
    await expect(statusChangeScenario.calls).toHaveLength(0);
    await userEvent.click(screen.getByTestId("confirm-action"));

    await waitFor(() => expect(statusChangeScenario.calls).toHaveLength(1));
    await expect(statusChangeScenario.calls[0]).toEqual({ teamId: SELLER.id, orderIds: [106n], to: OrderStatus.SHIPPED });
  },
};

/**
 * THE SETTLEMENT, FROM THE ROOT TEAM (backlog #186): a settled order shows its ledger — never *Not settled yet* — because
 * the page asks as the order's selling team (12). The stub answers as settlement does: the root team's own id (1) is
 * another team's account, refused. Root posts as `root`, so the add-entry control is there.
 */
export const RootTeamReadsTheSettlementAsTheOrdersTeam: Story = {
  name: "Root team: the settlement is read as the order's team",
  beforeEach: asRootTeam,
  render: () => <AtSettledOrder />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const section = await canvas.findByTestId("section-settlement", {}, { timeout: 5000 });

    await waitFor(() => expect(within(section).getByTestId("order-ledger-panel")).toBeVisible(), { timeout: 5000 });
    await expect(section).toHaveTextContent("120.000");
    await expect(within(section).queryByTestId("settlement-absent")).toBeNull();
    await expect(within(section).queryByTestId("settlement-read-error")).toBeNull();
    await expect(within(section).getByTestId("add-entry")).toBeInTheDocument();

    // Every read went out as the order's selling team — none as the root team.
    await expect(settlementScenario.reads.length).toBeGreaterThan(0);
    await expect(settlementScenario.reads.every((read) => read.teamId === SELLER.id && read.orderId === FULL.id)).toBe(true);
  },
};

/** Inside the order's own selling team nothing changed: the ledger, read as that team. */
export const SellingTeamReadsTheSettlementAsItself: Story = {
  name: "Selling team: the settlement is read as itself",
  render: () => <AtSettledOrder />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const section = await canvas.findByTestId("section-settlement", {}, { timeout: 5000 });

    await waitFor(() => expect(within(section).getByTestId("order-ledger-panel")).toBeVisible(), { timeout: 5000 });
    await expect(section).toHaveTextContent("120.000");
    await expect(settlementScenario.reads.length).toBeGreaterThan(0);
    await expect(settlementScenario.reads.every((read) => read.teamId === SELLER.id)).toBe(true);
  },
};
