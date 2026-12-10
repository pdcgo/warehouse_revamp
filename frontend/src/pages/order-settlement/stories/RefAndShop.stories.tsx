import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { callsOf, holdRpc, type HeldRpc } from "../../../../.storybook/holdRpc";
import { orders } from "../../../../.storybook/fixtures";
import { asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { orderClient, shopClient } from "../../../api/clients";
import { toaster } from "../../../components/feedback/Toaster";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { ShopListStatus } from "../../../gen/warehouse/selling/v1/selling_pb";
import { SettlementListRoute } from "../SettlementListRoute";

// THE SETTLEMENT LIST READS EACH ORDER'S REF AND SHOP (the-settlement-list-reads-each-orders-ref-and-shop) — the live
// route over the stub (settlementListStub.ts), as Toko Melati's owner: settlement's page of accounts, then ONE selling
// read of the page's refs (OrderRefsByIds), and the shop names from the lists the shop filter already reads.
//
// The fixture orders the page lists (fixtures.ts `orders`, team 12, accounts opened): 101 SP-2409-8841 · Melati Official,
// 102 TK-88120347 · Melati Store, 104 LZ-4471902 · Melati Grosir, … and 107, placed with NO marketplace ref.

const TEAM_ID = 12n;

const Routed = routedPage(
  [{ path: "/settlement", element: <SettlementListRoute /> }, marker("/outbound/orders/:orderId", "at-order-detail")],
  "/settlement",
);

const meta = {
  title: "Pages/Selling/Settlement/List/Ref and shop",
  component: SettlementListRoute,
  parameters: {
    signedIn: true,
    // The page builds its own data router (pageStory.tsx), so the shared one stands down.
    dataRouter: true,
    // The 390px phone the list's blocks are drawn at — a story picks it with `globals.viewport`.
    viewport: { options: PHONE_VIEWPORTS },
  },
  beforeEach: [asTeam(TEAM_ID), asRole(Role.SELLING_OWNER)],
  render: () => <Routed />,
} satisfies Meta<typeof SettlementListRoute>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The page's rows have drawn — settlement answered. */
async function rowsDrawn(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("settlement-row-101")).toBeVisible(), { timeout: 5000 });
  return canvas;
}

// Spies that call through to the stub, put back after each story.
// Typed by what the stories use of them; `callsOf` reads their calls.
let refsSpy: { mockRestore: () => void } | undefined;
let shopsSpy: { mockRestore: () => void } | undefined;
let held: HeldRpc | undefined;

function spyOnTheReads() {
  refsSpy = spyOn(orderClient, "orderRefsByIds");
  shopsSpy = spyOn(shopClient, "shopList");
  return () => {
    refsSpy?.mockRestore();
    shopsSpy?.mockRestore();
    refsSpy = undefined;
    shopsSpy = undefined;
  };
}

/**
 * THE DESKTOP ROW: the order cell reads the order's marketplace ref and the Toko cell its shop's name — and the page
 * asked selling ONCE, for every order on it, while the shop names cost no request of their own: the only shop reads are
 * the shop filter's two (open, then closed).
 */
export const DesktopRowShowsTheRefAndTheShop: Story = {
  name: "Desktop · the row reads the ref and the shop",
  beforeEach: spyOnTheReads,
  play: async ({ canvasElement }) => {
    const canvas = await rowsDrawn(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("settlement-cell-ref-101")).toHaveTextContent("SP-2409-8841"), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("settlement-cell-shop-101")).toHaveTextContent("Melati Official");
    await expect(canvas.getByTestId("settlement-cell-ref-102")).toHaveTextContent("TK-88120347");
    await expect(canvas.getByTestId("settlement-cell-shop-102")).toHaveTextContent("Melati Store");
    await expect(canvas.getByTestId("settlement-cell-ref-104")).toHaveTextContent("LZ-4471902");
    await expect(canvas.getByTestId("settlement-cell-shop-104")).toHaveTextContent("Melati Grosir");

    // ONE ref read for the page — every row's order id, in the list's order — never one per row.
    const rowIds = canvas
      .getAllByTestId(/^settlement-row-\d+$/)
      .map((row) => BigInt(row.getAttribute("data-testid")!.replace("settlement-row-", "")));
    await expect(rowIds.length).toBeGreaterThan(1);
    const refCalls = callsOf(refsSpy) as [{ teamId: bigint; orderIds: bigint[] }][];
    await expect(refCalls).toHaveLength(1);
    await expect(refCalls[0]![0].teamId).toBe(TEAM_ID);
    await expect(refCalls[0]![0].orderIds).toEqual(rowIds);

    // The shop names come from the shop filter's own lists: two shop reads (open, closed), as before — none added.
    const shopCalls = callsOf(shopsSpy) as [{ filter?: { status?: ShopListStatus } }][];
    await expect(shopCalls.map(([req]) => req.filter?.status).sort()).toEqual(
      [ShopListStatus.OPEN, ShopListStatus.CLOSED].sort(),
    );
  },
};

/** THE PHONE BLOCK: line 1 the order's ref, line 2 its shop — muted, under it. */
export const OnAPhoneLineOneIsTheRefLineTwoTheShop: Story = {
  name: "Phone · line 1 the ref, line 2 the shop",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const canvas = await rowsDrawn(canvasElement);
    const block = within(canvas.getByTestId("settlement-row-102"));

    const ref = block.getByTestId("settlement-block-ref-102");
    await waitFor(() => expect(ref).toHaveTextContent("TK-88120347"), { timeout: 5000 });

    const shop = block.getByTestId("settlement-block-shop-102");
    await expect(shop).toHaveTextContent("Melati Store");
    await expect(shop.getBoundingClientRect().top).toBeGreaterThanOrEqual(ref.getBoundingClientRect().bottom);
    // Muted: the shop line does not read like the ref above it.
    await expect(getComputedStyle(shop).color).not.toBe(getComputedStyle(ref).color);

    await expect(canvas.getByTestId("settlement-block-ref-104")).toHaveTextContent("LZ-4471902");
    await expect(canvas.getByTestId("settlement-block-shop-104")).toHaveTextContent("Melati Grosir");
  },
};

/**
 * AN ORDER WITH NO MARKETPLACE REF (107, placed before the ref was required) reads as the order list's row reads it —
 * its em-dash — on the desktop row and on the phone block, never its id once the refs have answered.
 */
export const AnOrderWithNoRefReadsAsTheOrderList: Story = {
  name: "No marketplace ref · the order list's em-dash",
  play: async ({ canvasElement }) => {
    const canvas = await rowsDrawn(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("settlement-cell-ref-101")).toHaveTextContent("SP-2409-8841"), {
      timeout: 5000,
    });

    const cell = canvas.getByTestId("settlement-cell-ref-107");
    await expect(within(cell).getByTestId("order-ref-none")).toHaveTextContent("—");
    await expect(cell).not.toHaveTextContent("107");
    await expect(canvas.getByTestId("settlement-cell-shop-107")).toHaveTextContent("Melati Official");
  },
};

export const AnOrderWithNoRefOnAPhone: Story = {
  name: "No marketplace ref · on a phone",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const canvas = await rowsDrawn(canvasElement);
    const line = canvas.getByTestId("settlement-block-ref-107");

    await waitFor(() => expect(within(line).getByTestId("order-ref-none")).toHaveTextContent("—"), { timeout: 5000 });
    await expect(line).not.toHaveTextContent("107");
    await expect(canvas.getByTestId("settlement-block-shop-107")).toHaveTextContent("Melati Official");
  },
};

/**
 * A SLOW REF READ: the rows draw at once with their order ids — and the shop names — and each takes its ref when the
 * read answers.
 */
export const AHeldRefReadShowsTheIdFirst: Story = {
  name: "Ref read held · the id first, then the ref",
  beforeEach: () => {
    held = holdRpc(orderClient, "orderRefsByIds");
    return () => {
      held?.restore();
      held = undefined;
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await rowsDrawn(canvasElement);

    // Held: the id, and the shop already named.
    await waitFor(() => expect(canvas.getByTestId("settlement-cell-shop-101")).toHaveTextContent("Melati Official"), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("settlement-cell-ref-101")).toHaveTextContent(/^101$/);
    await expect(canvas.getByTestId("settlement-cell-ref-107")).toHaveTextContent(/^107$/);

    held!.release();

    await waitFor(() => expect(canvas.getByTestId("settlement-cell-ref-101")).toHaveTextContent("SP-2409-8841"), {
      timeout: 5000,
    });
    await expect(within(canvas.getByTestId("settlement-cell-ref-107")).getByTestId("order-ref-none")).toBeVisible();
  },
};

/**
 * A FAILED REF READ keeps the ids: every row stays drawn with its order id and its shop's name — no blank line, and no
 * toast about it.
 */
export const AFailedRefReadKeepsTheId: Story = {
  name: "Ref read failed · the id stays",
  beforeEach: () => {
    toaster.remove();
    refsSpy = spyOn(orderClient, "orderRefsByIds").mockRejectedValue(
      new ConnectError("selling_service unavailable", Code.Unavailable),
    );
    return () => {
      refsSpy?.mockRestore();
      refsSpy = undefined;
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await rowsDrawn(canvasElement);

    // The read was asked and refused (Storybook's QueryClient retries nothing) — let the refusal land…
    await waitFor(() => expect(callsOf(refsSpy).length).toBeGreaterThanOrEqual(1), { timeout: 5000 });
    await new Promise((resolve) => setTimeout(resolve, 300));

    // …and the rows still read their ids, with their shops.
    await expect(canvas.getByTestId("settlement-cell-ref-101")).toHaveTextContent(/^101$/);
    await expect(canvas.getByTestId("settlement-cell-ref-102")).toHaveTextContent(/^102$/);
    await expect(canvas.getByTestId("settlement-cell-shop-101")).toHaveTextContent("Melati Official");
    await expect(canvas.getAllByTestId(/^settlement-row-\d+$/).length).toBeGreaterThan(1);
    await expect(document.querySelectorAll('[data-scope="toast"][data-part="root"]')).toHaveLength(0);
  },
};

/** A SHOP NOT AMONG THE TEAM'S SHOPS names nothing: its line stays empty, as before — the ref still shows. */
export const AShopMissingFromTheListLeavesTheLineEmpty: Story = {
  name: "Shop not in the team's list · empty line",
  beforeEach: () => {
    const order = orders.find((o) => o.id === 102n)!;
    const before = order.shopId;
    order.shopId = 999n;
    return () => {
      order.shopId = before;
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await rowsDrawn(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("settlement-cell-ref-102")).toHaveTextContent("TK-88120347"), {
      timeout: 5000,
    });
    await waitFor(() => expect(canvas.getByTestId("settlement-cell-shop-101")).toHaveTextContent("Melati Official"));
    await expect(canvas.getByTestId("settlement-cell-shop-102").textContent).toBe("");
  },
};
