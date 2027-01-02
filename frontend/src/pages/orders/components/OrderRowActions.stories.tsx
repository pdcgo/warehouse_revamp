import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Table } from "@chakra-ui/react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import type { OrderStageId } from "../../../features/orders/stages";
import { holdForActs } from "../../../lib/holdStory";
import { useHold } from "../../../lib/useHold";
import { userEvent } from "../../../lib/userEventStory";
import { OrderRowMenu } from "./OrderRowActions";

// WHAT A PESANAN ROW OFFERS, all of it behind its ⋯ — no button beside it on any status
// (an-order-rows-acts-are-all-behind-its-dots) — and, on a phone, behind the card held. One row of the list, its parts drawn
// as SellerOrders draws them; the destructive acts last, red, after a rule. The per-status table is rowActions.ts:
//
//   | story                                   | the rule it pins                                                           |
//   | --------------------------------------- | -------------------------------------------------------------------------- |
//   | HandedOverShipsFromItsMenu              | Sudah diserahkan → Jadikan Dikirim asks first in the main tone, moves on    |
//   |                                         | yes; the row does not open; Retur Barang last                               |
//   | CompleteAsksFirstAndBatalSendsNothing   | Dikirim → Selesaikan Order asks first, [Dikirim] → [Selesai]; Batal moves   |
//   |                                         | nothing, yes moves it                                                       |
//   | AShippedOrderCanBeMarkedAProblem        | Dikirim: Complete · Mark as Problem · ─ · Return · Lost; Mark as Problem    |
//   |                                         | asks first, [Dikirim] → [Bermasalah]                                       |
//   | AProblemOrderReturnsOrIsLost            | Bermasalah: Resolve Dispute · ─ · Return Goods · Mark as Lost; Resolve      |
//   |                                         | Dispute asks first, [Bermasalah] → [Selesai]                               |
//   | MarkAsLostFromAProblemConfirms          | Lost is destructive: confirm first, then the move                          |
//   | ReturnGoodsFromAProblemConfirms         | Return is destructive: confirm first, then the move                        |
//   | TheWarehouseEndIsOfferedOnlyTheReturn   | the warehouse reading a problem order may force the return, nothing else   |
//   | ShippedOffersLost                       | shipped → Mark as Lost, confirmed (every-allowed-move-has-a-button)        |
//   | CompletedOffersReturn                   | completed → Return Goods, confirmed                                        |
//   | PendingOffersTheResiThenTheCancel       | Perlu konfirmasi: Edit Resi · ─ · Cancel Order (risky last)                |
//   | AnEndedOrderOpensNoMenu                 | Lost: no ⋯, and the row still opens the order                              |
//   | OnADesktopTheDotsOpenTheSameMenu        | the desktop ⋯ (`order-actions-<id>`) opens the menu under it; a right-click |
//   |                                         | on the row opens nothing of ours (owner "B")                               |
//   | OnAPhoneAHoldOpensTheSameItems          | the phone: no ⋯; the card held opens the same items as a bottom sheet      |
//
// Order 106 is Toko Melati's (12), shipped from Gudang Pusat (11); the stub's OrderStatusChange moves it whatever the
// stage asked, so each story names the stage the row is keyed on.

/** A phone's card, as SellerOrderPhoneBlock wires it: a tap opens the order, a hold its acts. */
function HeldCard({ onOpen, onHold }: { onOpen: () => void; onHold?: () => void }) {
  return (
    <Box borderWidth="1px" p="4" data-testid="order-row-106" {...useHold(onHold)} onClick={onOpen}>
      TK-106
    </Box>
  );
}

function OneRow({
  teamId,
  stage,
  phone,
  onOpen,
}: {
  teamId: bigint;
  stage: OrderStageId;
  phone: boolean;
  /** The row's own click — the order would open. */
  onOpen: () => void;
}) {
  const menu = {
    teamId,
    order: { id: 106n, orderExternalRefId: "TK-106", teamId: 12n },
    stage,
    warehouseId: 11n,
    shopFixable: false,
  };

  if (phone) {
    return (
      <OrderRowMenu {...menu} phone>
        {(row) => <HeldCard onOpen={onOpen} onHold={row.onHold} />}
      </OrderRowMenu>
    );
  }

  return (
    <Table.Root size="sm">
      <Table.Body>
        <OrderRowMenu {...menu} phone={false}>
          {(row) => (
            <Table.Row data-testid="order-row-106" cursor="pointer" onClick={onOpen}>
              <Table.Cell>TK-106</Table.Cell>
              <Table.Cell>Toko Melati</Table.Cell>
              <Table.Cell textAlign="end">{row.dots}</Table.Cell>
            </Table.Row>
          )}
        </OrderRowMenu>
      </Table.Body>
    </Table.Root>
  );
}

const meta = {
  title: "Pages/Selling/Orders/List/RowActions",
  component: OneRow,
  parameters: { signedIn: true },
  beforeEach: asTeam(12n),
  args: { teamId: 12n, stage: "shipped", phone: false, onOpen: fn() },
} satisfies Meta<typeof OneRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const MENU = "order-menu-106";

async function openMenu(canvasElement: HTMLElement) {
  const menu = await openRowSheet(within(canvasElement).getByTestId("order-actions-106"), MENU);

  return menu;
}

/** The items the menu holds, in order — its title first, the rule where it stands. */
const order = (menu: HTMLElement) => rowMenuOrder(menu);

export const HandedOverShipsFromItsMenu: Story = {
  name: "Sudah diserahkan: Jadikan Dikirim in the menu",
  args: { stage: "shipping" },
  play: async ({ canvasElement, args }) => {
    // No button beside the ⋯.
    await expect(within(canvasElement).getAllByRole("button")).toEqual([within(canvasElement).getByTestId("order-actions-106")]);

    const menu = await openMenu(canvasElement);
    await expect(order(menu)).toEqual([`${MENU}-title`, "order-ship-106", `${MENU}-rule`, "order-returnGoods-106"]);
    await expect(within(menu).getByTestId(`${MENU}-title`)).toHaveTextContent("Order TK-106");
    await expect(within(menu).getByTestId("order-ship-106")).toHaveTextContent("Mark as Shipped");

    // It asks first (jadikan-dikirim-and-selesaikan-order-confirm-first): the act's own words, the order, and its
    // statuses from → to as the seller's badges — in the main tone, not red. It moves on yes and never opens the order;
    // nor did the ⋯.
    await pickRowMenuItem(menu, "order-ship-106");
    const ask = await screen.findByTestId("order-move-confirm", {}, { timeout: 3000 });
    await expect(screen.getByRole("alertdialog")).toHaveTextContent("Mark as Shipped");
    await expect(within(ask).getByTestId("order-move-confirm-message")).toHaveTextContent(
      "Order TK-106 at Handed over will be changed to Shipped.",
    );
    await expect(within(ask).getByTestId("order-move-confirm-from")).toHaveTextContent("Handed over");
    await expect(within(ask).getByTestId("order-move-confirm-to")).toHaveTextContent("Shipped");
    const yes = screen.getByTestId("confirm-action");
    await expect(yes).toHaveTextContent("Mark as Shipped");
    // The main tone: the yes is the brand's solid, never the error red a destructive confirm uses.
    const solid = (el: Element, name: string) => getComputedStyle(el).getPropertyValue(name).trim();
    await expect(solid(yes, "--chakra-colors-color-palette-solid")).toBe(
      solid(document.documentElement, "--chakra-colors-brand-solid"),
    );
    await expect(solid(yes, "--chakra-colors-color-palette-solid")).not.toBe(
      solid(document.documentElement, "--chakra-colors-error-solid"),
    );
    await expect(screen.queryByText("Order moved to Shipped")).toBeNull();

    await userEvent.click(yes);
    await toastSays("Order moved to Shipped");
    await waitFor(() => expect(screen.queryByTestId("order-move-confirm")).toBeNull(), { timeout: 5000 });
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};

// A story that asserts a toast is NOT there yet starts with none: the toaster outlives the story before it.
const noToasts = () => {
  toaster.remove();
};

export const CompleteAsksFirstAndBatalSendsNothing: Story = {
  name: "Dikirim: Selesaikan Order asks first, Batal moves nothing",
  beforeEach: noToasts,
  play: async ({ canvasElement, args }) => {
    // The confirm names [Dikirim] → [Selesai]; Batal closes it and sends nothing.
    await pickRowMenuItem(await openMenu(canvasElement), "order-complete-106");
    const ask = await screen.findByTestId("order-move-confirm", {}, { timeout: 3000 });
    await expect(within(ask).getByTestId("order-move-confirm-message")).toHaveTextContent(
      "Order TK-106 at Shipped will be changed to Completed.",
    );
    await expect(screen.getByTestId("confirm-action")).toHaveTextContent("Complete Order");
    await userEvent.click(screen.getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("order-move-confirm")).toBeNull(), { timeout: 5000 });
    await expect(screen.queryByText("Order moved to Completed")).toBeNull();

    // Asked again, yes moves it.
    await pickRowMenuItem(await openMenu(canvasElement), "order-complete-106");
    await screen.findByTestId("order-move-confirm", {}, { timeout: 3000 });
    await expect(screen.queryByText("Order moved to Completed")).toBeNull();
    await userEvent.click(screen.getByTestId("confirm-action"));
    await toastSays("Order moved to Completed");
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};

export const AShippedOrderCanBeMarkedAProblem: Story = {
  name: "Dikirim: what its menu offers",
  beforeEach: noToasts,
  play: async ({ canvasElement }) => {
    const menu = await openMenu(canvasElement);
    await expect(order(menu)).toEqual([
      `${MENU}-title`,
      "order-complete-106",
      "order-markProblem-106",
      `${MENU}-rule`,
      "order-returnGoods-106",
      "order-markLost-106",
    ]);
    const problem = within(menu).getByTestId("order-markProblem-106");
    await expect(problem).toHaveTextContent("Mark as Problem");
    // Every menu item carries its icon.
    await expect(problem.querySelector("svg")).not.toBeNull();

    // A waystation, not an end — still a move, so it asks first in the main tone; it moves on yes.
    await pickRowMenuItem(menu, "order-markProblem-106");
    const ask = await screen.findByTestId("order-move-confirm", {}, { timeout: 3000 });
    await expect(within(ask).getByTestId("order-move-confirm-message")).toHaveTextContent(
      "Order TK-106 at Shipped will be changed to Problem.",
    );
    await expect(screen.getByTestId("confirm-action")).toHaveTextContent("Mark as Problem");
    await expect(screen.queryByText("Order moved to Problem")).toBeNull();
    await userEvent.click(screen.getByTestId("confirm-action"));
    await toastSays("Order moved to Problem");
  },
};

export const AProblemOrderReturnsOrIsLost: Story = {
  name: "Bermasalah: three ways out",
  args: { stage: "problem" },
  beforeEach: noToasts,
  play: async ({ canvasElement }) => {
    const menu = await openMenu(canvasElement);
    await expect(order(menu)).toEqual([
      `${MENU}-title`,
      "order-resolveDispute-106",
      `${MENU}-rule`,
      "order-returnGoods-106",
      "order-markLost-106",
    ]);
    for (const id of ["order-resolveDispute-106", "order-returnGoods-106", "order-markLost-106"]) {
      await expect(within(menu).getByTestId(id).querySelector("svg")).not.toBeNull();
    }

    // Resolve Dispute asks first in the main tone — [Bermasalah] → [Selesai]; it moves on yes.
    await pickRowMenuItem(menu, "order-resolveDispute-106");
    const ask = await screen.findByTestId("order-move-confirm", {}, { timeout: 3000 });
    await expect(within(ask).getByTestId("order-move-confirm-message")).toHaveTextContent(
      "Order TK-106 at Problem will be changed to Completed.",
    );
    await expect(screen.getByTestId("confirm-action")).toHaveTextContent("Resolve Dispute");
    await expect(screen.queryByText("Order moved to Completed")).toBeNull();
    await userEvent.click(screen.getByTestId("confirm-action"));
    await toastSays("Order moved to Completed");
  },
};

export const MarkAsLostFromAProblemConfirms: Story = {
  args: { stage: "problem" },
  play: async ({ canvasElement, args }) => {
    const menu = await openMenu(canvasElement);
    await pickRowMenuItem(menu, "order-markLost-106");

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(screen.getByText(/Mark order #106 as lost\?/)).toBeInTheDocument();
    await userEvent.click(confirm);

    // A toast from an earlier story may still be on screen — at least one says so.
    await toastSays("Order moved to Lost");
    // The dialog stands beside the row: its clicks never opened the order.
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};

export const ReturnGoodsFromAProblemConfirms: Story = {
  args: { stage: "problem" },
  play: async ({ canvasElement }) => {
    const menu = await openMenu(canvasElement);
    await pickRowMenuItem(menu, "order-returnGoods-106");

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    // A toast from an earlier story may still be on screen — at least one says so.
    await toastSays("Order moved to Return");
  },
};

// a-forced-return-follows-the-status-move: the warehouse may force `problem → return`; the dispute and the write-off are
// customer service's, so they are absent — not greyed. A lone risky item has no rule above it.
export const TheWarehouseEndIsOfferedOnlyTheReturn: Story = {
  args: { teamId: 11n, stage: "problem" },
  beforeEach: asTeam(11n),
  play: async ({ canvasElement }) => {
    const menu = await openMenu(canvasElement);

    await expect(order(menu)).toEqual([`${MENU}-title`, "order-returnGoods-106"]);
  },
};

// every-allowed-move-has-a-button: the courier lost a shipped parcel before delivery — written off directly, without passing
// through `problem`. Destructive, so it confirms first.
export const ShippedOffersLost: Story = {
  play: async ({ canvasElement }) => {
    const menu = await openMenu(canvasElement);
    const lost = within(menu).getByTestId("order-markLost-106");
    await expect(lost).toHaveTextContent("Mark as Lost");
    await expect(lost.querySelector("svg")).not.toBeNull();
    await pickRowMenuItem(menu, "order-markLost-106");

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(screen.getByText(/Mark order #106 as lost\?/)).toBeInTheDocument();
    await userEvent.click(confirm);

    // A toast from an earlier story may still be on screen — at least one says so.
    await toastSays("Order moved to Lost");
  },
};

// every-allowed-move-has-a-button: the buyer sends a delivered order back. Its only action, and it confirms first.
export const CompletedOffersReturn: Story = {
  args: { stage: "completed" },
  play: async ({ canvasElement }) => {
    const menu = await openMenu(canvasElement);
    await expect(order(menu)).toEqual([`${MENU}-title`, "order-returnGoods-106"]);
    await pickRowMenuItem(menu, "order-returnGoods-106");

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(screen.getByText(/Return the goods on order #106\?/)).toBeInTheDocument();
    await userEvent.click(confirm);

    // A toast from an earlier story may still be on screen — at least one says so.
    await toastSays("Order moved to Return");
  },
};

export const PendingOffersTheResiThenTheCancel: Story = {
  name: "Perlu konfirmasi: Edit Resi, then Cancel Order last",
  args: { stage: "pending" },
  play: async ({ canvasElement }) => {
    const menu = await openMenu(canvasElement);

    await expect(order(menu)).toEqual([`${MENU}-title`, "order-editReceipt-106", `${MENU}-rule`, "order-cancel-106"]);
    // *Lihat Detail* left the menu — the row's click opens the order.
    await expect(within(menu).queryByTestId("order-detail-106")).toBeNull();
  },
};

export const AnEndedOrderOpensNoMenu: Story = {
  name: "Lost: no menu of ours",
  args: { stage: "lost" },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByTestId("order-row-106");
    await expect(canvas.queryByTestId("order-actions-106")).toBeNull();
    // A row with no item is handed back untouched — no focus stop, and a right-click opens nothing of ours.
    await userEvent.pointer({ keys: "[MouseRight]", target: row.querySelector("td")! });
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId(MENU)).toBeNull();
    await expect(args.onOpen).not.toHaveBeenCalled();

    // The row's own click still opens the order.
    await userEvent.click(row.querySelector("td")!);
    await expect(args.onOpen).toHaveBeenCalledTimes(1);
  },
};

export const OnADesktopTheDotsOpenTheSameMenu: Story = {
  name: "Desktop: the ⋯ opens the menu under it, a right-click nothing",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const dots = canvas.getByTestId("order-actions-106");
    await expect(dots).toHaveAccessibleName("Actions");

    // Under the ⋯ (owner: *"three dot in right is better than right click"*), the menu's items in the owner's order.
    await userEvent.click(dots);
    const menu = await screen.findByTestId(MENU, {}, { timeout: 3000 });
    await waitFor(() => expect(menu).toBeVisible(), { timeout: 5000 });
    const fromDots = order(menu);
    await expect(fromDots).toEqual([
      `${MENU}-title`,
      "order-complete-106",
      "order-markProblem-106",
      `${MENU}-rule`,
      "order-returnGoods-106",
      "order-markLost-106",
    ]);
    // The popover is visible a moment before it is placed (still at top 0) — read its position until it settles.
    await waitFor(
      () => expect(menu.getBoundingClientRect().top).toBeGreaterThanOrEqual(dots.getBoundingClientRect().bottom - 1),
      { timeout: 5000 },
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId(MENU)).toBeNull(), { timeout: 5000 });

    await rightClickOpensNothing(canvas.getByTestId("order-row-106"), MENU);
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};

export const OnAPhoneAHoldOpensTheSameItems: Story = {
  name: "Phone: the card held opens the same items as a sheet",
  args: { phone: true },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("order-actions-106")).toBeNull();

    const sheet = await holdForActs(canvas.getByTestId("order-row-106"), MENU);
    await expect(order(sheet)).toEqual([
      `${MENU}-title`,
      "order-complete-106",
      "order-markProblem-106",
      `${MENU}-rule`,
      "order-returnGoods-106",
      "order-markLost-106",
    ]);
    await expect(within(sheet).getByTestId(`${MENU}-title`)).toHaveTextContent("Order TK-106");
    // The hold, and a tap in the sheet, never open the order.
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};
