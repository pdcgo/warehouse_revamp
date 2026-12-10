import type { Meta, StoryObj } from "@storybook/react-vite";
import { HStack, Table } from "@chakra-ui/react";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { openRowSheet, pickRowMenuItem, rightClickOpensNothing, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import type { OrderStageId } from "../../../features/orders/stages";
import { OrderRowMenu } from "./OrderRowActions";

// THE PESANAN ROW ON THE OWNER'S ROW RULE (backlog #208, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click)
// — one row of the list, its parts drawn as SellerOrders draws them: the status's ONE button at the right end (a short
// label, the full name in its tooltip), everything else in the menu of the row's ⋯ (a phone's ⋯ sheet), the destructive
// acts last, red, after a rule. #11's rows of the per-status table (rowActions.ts) still hold, now in the menu:
//
//   | story                                   | the rule it pins                                                           |
//   | --------------------------------------- | -------------------------------------------------------------------------- |
//   | HandedOverShipsFromItsButton            | Sudah diserahkan → *Kirim* (tooltip *Jadikan Dikirim*), asks first in the   |
//   |                                         | main tone, moves on yes; the row does not open; the menu holds Jadikan      |
//   |                                         | Dikirim too, Retur Barang last                                              |
//   | CompleteAsksFirstAndBatalSendsNothing   | Dikirim → *Selesai* asks first, [Dikirim] → [Selesai]; Batal moves nothing, |
//   |                                         | the menu's Selesaikan Order asks the same, yes moves it                     |
//   | AShippedOrderCanBeMarkedAProblem        | Dikirim → *Selesai*; menu: Complete · Mark as Problem · ─ · Return · Lost;  |
//   |                                         | Mark as Problem asks first, [Dikirim] → [Bermasalah]                       |
//   | AProblemOrderReturnsOrIsLost            | Bermasalah → NO button; Resolve Dispute · ─ · Return Goods · Mark as Lost; |
//   |                                         | Resolve Dispute asks first, [Bermasalah] → [Selesai]                       |
//   | MarkAsLostFromAProblemConfirms          | Lost is destructive: confirm first, then the move                          |
//   | ReturnGoodsFromAProblemConfirms         | Return is destructive: confirm first, then the move                        |
//   | TheWarehouseEndIsOfferedOnlyTheReturn   | the warehouse reading a problem order may force the return, nothing else   |
//   | ShippedOffersLost                       | shipped → Mark as Lost, confirmed (every-allowed-move-has-a-button)        |
//   | CompletedOffersReturn                   | completed → Return Goods, confirmed; no button                             |
//   | PendingOffersTheResiThenTheCancel       | Menunggu → no button; Edit Resi · ─ · Cancel Order (risky last)            |
//   | AnEndedOrderOpensNoMenu                 | Lost: no button, no ⋯, and the row still opens the order                    |
//   | OnADesktopTheDotsOpenTheSameMenu        | the desktop ⋯ (`order-actions-<id>`) opens the menu under it; a right-click |
//   |                                         | on the row opens nothing of ours (owner "B")                               |
//   | OnAPhoneTheDotsOpenTheSameItems         | the phone: the button + a ⋯ opening the same items as a bottom sheet       |
//
// Order 106 is Toko Melati's (12), shipped from Gudang Pusat (11); the stub's OrderStatusChange moves it whatever the
// stage asked, so each story names the stage the row is keyed on.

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
  return (
    <Table.Root size="sm">
      <Table.Body>
        <OrderRowMenu
          teamId={teamId}
          order={{ id: 106n, shopId: 0n, orderExternalRefId: "TK-106", teamId: 12n }}
          stage={stage}
          warehouseId={11n}
          shopFixable={false}
          phone={phone}
        >
          {(row) => (
            <Table.Row data-testid="order-row-106" cursor="pointer" onClick={onOpen}>
              <Table.Cell>TK-106</Table.Cell>
              <Table.Cell>{row.shopCell("Toko Melati")}</Table.Cell>
              <Table.Cell textAlign="end">
                <HStack gap="1" justify="end">
                  {row.step}
                  {row.dots}
                </HStack>
              </Table.Cell>
            </Table.Row>
          )}
        </OrderRowMenu>
      </Table.Body>
    </Table.Root>
  );
}

const meta = {
  title: "Pages/Selling/Outbound/Orders/List/RowActions",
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

export const HandedOverShipsFromItsButton: Story = {
  name: "Sudah diserahkan: the Kirim button, Jadikan Dikirim in the menu too",
  args: { stage: "shipping" },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByTestId("order-step-106");
    await expect(button).toHaveTextContent("Ship");
    await expect(button.querySelector("svg")).not.toBeNull();

    // The full name is the tooltip.
    await userEvent.hover(button);
    const tip = await screen.findByTestId("order-step-106-tip", {}, { timeout: 3000 });
    await waitFor(() => expect(tip).toBeVisible(), { timeout: 5000 });
    await expect(tip).toHaveTextContent("Mark as Shipped");
    await userEvent.unhover(button);

    // The same act is in the menu under its full name; the destructive return after the rule.
    const menu = await openMenu(canvasElement);
    await expect(order(menu)).toEqual([`${MENU}-title`, "order-ship-106", `${MENU}-rule`, "order-returnGoods-106"]);
    await expect(within(menu).getByTestId(`${MENU}-title`)).toHaveTextContent("Order TK-106");
    await expect(within(menu).getByTestId("order-ship-106")).toHaveTextContent("Mark as Shipped");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId(MENU)).toBeNull(), { timeout: 5000 });

    // The button asks first (jadikan-dikirim-and-selesaikan-order-confirm-first): the act's own words, the order, and its
    // statuses from → to as the seller's badges — in the main tone, not red. It moves on yes and never opens the order;
    // nor did the ⋯.
    await userEvent.click(canvas.getByTestId("order-step-106"));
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
    await expect((await screen.findAllByText("Order moved to Shipped")).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByTestId("order-move-confirm")).toBeNull(), { timeout: 5000 });
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};

// A story that asserts a toast is NOT there yet starts with none: the toaster outlives the story before it.
const noToasts = () => {
  toaster.remove();
};

export const CompleteAsksFirstAndBatalSendsNothing: Story = {
  name: "Dikirim: Selesai asks first, Batal moves nothing",
  beforeEach: noToasts,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    // The row's button: the confirm names [Dikirim] → [Selesai]; Batal closes it and sends nothing.
    await userEvent.click(canvas.getByTestId("order-step-106"));
    const ask = await screen.findByTestId("order-move-confirm", {}, { timeout: 3000 });
    await expect(within(ask).getByTestId("order-move-confirm-message")).toHaveTextContent(
      "Order TK-106 at Shipped will be changed to Completed.",
    );
    await expect(screen.getByTestId("confirm-action")).toHaveTextContent("Complete Order");
    await userEvent.click(screen.getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("order-move-confirm")).toBeNull(), { timeout: 5000 });
    await expect(screen.queryByText("Order moved to Completed")).toBeNull();

    // The menu's Selesaikan Order asks the same; yes moves it.
    const menu = await openMenu(canvasElement);
    await pickRowMenuItem(menu, "order-complete-106");
    await screen.findByTestId("order-move-confirm", {}, { timeout: 3000 });
    await expect(screen.queryByText("Order moved to Completed")).toBeNull();
    await userEvent.click(screen.getByTestId("confirm-action"));
    await expect((await screen.findAllByText("Order moved to Completed")).length).toBeGreaterThan(0);
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};

export const AShippedOrderCanBeMarkedAProblem: Story = {
  name: "Dikirim: the Selesai button, the rest in the menu",
  beforeEach: noToasts,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("order-step-106")).toHaveTextContent("Complete");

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
    await expect((await screen.findAllByText("Order moved to Problem")).length).toBeGreaterThan(0);
  },
};

export const AProblemOrderReturnsOrIsLost: Story = {
  name: "Bermasalah: no button, three ways out in the menu",
  args: { stage: "problem" },
  beforeEach: noToasts,
  play: async ({ canvasElement }) => {
    // A dispute ends three ways, none the usual one — no button (owner "A").
    await expect(within(canvasElement).queryByTestId("order-step-106")).toBeNull();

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
    await expect((await screen.findAllByText("Order moved to Completed")).length).toBeGreaterThan(0);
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
    await expect((await screen.findAllByText("Order moved to Lost")).length).toBeGreaterThan(0);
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
    await expect((await screen.findAllByText("Order moved to Return")).length).toBeGreaterThan(0);
  },
};

// a-forced-return-follows-the-status-move: the warehouse may force `problem → return`; the dispute and the write-off are
// customer service's, so they are absent — not greyed. A lone risky item has no rule above it.
export const TheWarehouseEndIsOfferedOnlyTheReturn: Story = {
  args: { teamId: 11n, stage: "problem" },
  beforeEach: asTeam(11n),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("order-step-106")).toBeNull();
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
    await expect((await screen.findAllByText("Order moved to Lost")).length).toBeGreaterThan(0);
  },
};

// every-allowed-move-has-a-button: the buyer sends a delivered order back. Its only action, and it confirms first.
export const CompletedOffersReturn: Story = {
  args: { stage: "completed" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("order-step-106")).toBeNull();
    const menu = await openMenu(canvasElement);
    await expect(order(menu)).toEqual([`${MENU}-title`, "order-returnGoods-106"]);
    await pickRowMenuItem(menu, "order-returnGoods-106");

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(screen.getByText(/Return the goods on order #106\?/)).toBeInTheDocument();
    await userEvent.click(confirm);

    // A toast from an earlier story may still be on screen — at least one says so.
    await expect((await screen.findAllByText("Order moved to Return")).length).toBeGreaterThan(0);
  },
};

export const PendingOffersTheResiThenTheCancel: Story = {
  name: "Menunggu: no button; Edit Resi, then Cancel Order last",
  args: { stage: "pending" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("order-step-106")).toBeNull();
    const menu = await openMenu(canvasElement);

    await expect(order(menu)).toEqual([`${MENU}-title`, "order-editReceipt-106", `${MENU}-rule`, "order-cancel-106"]);
    // *Lihat Detail* left the menu — the row's click opens the order.
    await expect(within(menu).queryByTestId("order-detail-106")).toBeNull();
  },
};

export const AnEndedOrderOpensNoMenu: Story = {
  name: "Lost: no button, no menu of ours",
  args: { stage: "lost" },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("order-step-106")).toBeNull();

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

export const OnAPhoneTheDotsOpenTheSameItems: Story = {
  name: "Phone: the button and a ⋯ opening the same items as a sheet",
  args: { phone: true },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("order-step-106")).toHaveTextContent("Complete");

    const sheet = await openRowSheet(canvas.getByTestId("order-actions-106"), MENU);
    await expect(order(sheet)).toEqual([
      `${MENU}-title`,
      "order-complete-106",
      "order-markProblem-106",
      `${MENU}-rule`,
      "order-returnGoods-106",
      "order-markLost-106",
    ]);
    await expect(within(sheet).getByTestId(`${MENU}-title`)).toHaveTextContent("Order TK-106");
    // A tap on the ⋯ or in the sheet never opens the order.
    await expect(args.onOpen).not.toHaveBeenCalled();
  },
};
