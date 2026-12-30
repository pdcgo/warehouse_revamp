import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, marker, markerWithSearch, routedPage } from "../../../../.storybook/pageStory";
import { asAdminTeam, orderLabelScenario, withOrderStatus } from "../../../../.storybook/sessionScenario";
import { dialogGivesTheFocusBack, openRowMenu, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { PickQueuePage } from "../index";
import { PACKED_HERE, resiOf } from "./kit";
import { confirmMove, moveConfirmDialog } from "./moveConfirmStory";
import { testsAt } from "../../../../.storybook/testViewport";

// THE WAREHOUSE'S ORDER LIST — A ROW'S ACTIONS, all of them in its ⋯ (a-rows-acts-are-all-in-its-menu-by-status): what does
// not change the status first, then, after a rule, Ubah Status's acts in its words, the way back last and red. An order
// has only what its status allows; a phone's card has no ⋯ — it is held to open the order, and tapped for the bar at the
// foot.
//
//   Gudang Pusat (11), tab Semua      the menu after View Detail
//   101 To confirm, a label file      Print Label · Edit Tags ── Move forward to Picking · Pick · Pick & Pack · Force Packed
//   102 To confirm, no file           No Receipt File (greyed) · Edit Tags ── the same
//   103 Picking                       Print Label · Edit Tags ── Pick · Pick & Pack · Validate · Force Packed · Move back
//   105 read Packing                  Print Label · Edit Tags ── Move forward to Packed · Validate · Pick & Pack · Move back
//   105 Packed                        Print Label · Edit Tags ── Move forward to Handed over · Move back to To confirm
//   106 Handed over                   Find Parcel · Edit Tags
//
// The Status cell's popup is StatusPopup.stories, the bulk card BulkBar.stories, Edit Tags TagEdit.stories.

const Routed = routedPage(
  [
    {
      path: "/warehouse-orders",
      element: (
        <>
          <PickQueuePage />
          <LocationProbe hidden />
        </>
      ),
    },
    marker("/warehouse-orders/print", "at-print-page"),
    markerWithSearch("/warehouse-orders/pick", "at-pick-page"),
    marker("/warehouse-orders/:orderId/detail", "at-order-page"),
  ],
  "/warehouse-orders?step=all",
);

const meta = {
  title: "Pages/Warehouse/Orders/List/RowActions",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    asTeam(11n)();
    // 101, 103, 105 and 106 carry a label file on their rows; 102 and 104 none.
    orderLabelScenario.labelled = [101n, 103n, 105n, 106n];
    toaster.remove();
  },
  globals: testsAt("desktop1440"),
  render: () => <Routed />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement, testId = "pick-queue-row-101") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(testId, {}, { timeout: 5000 });
  return canvas;
}

const menuId = (id: string) => `pick-queue-row-menu-${id}`;

/** A row's ⋯, opened. */
async function menuOf(canvasElement: HTMLElement, id: string) {
  const canvas = await loaded(canvasElement);
  return (await openRowMenu(canvas.getByTestId(`pick-queue-row-${id}`), menuId(id))).menu;
}

/** The colour reads as red — the error tone's foreground, whatever the exact shade. */
const isRed = (el: HTMLElement) => {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/\d+/g) ?? []).map(Number);
  return r > 150 && r > g * 1.5 && r > b * 1.5;
};

/**
 * EVERY ROW ENDS WITH ITS ⋯, AND NOTHING BESIDE IT — under a column headed Actions. A right-click opens nothing of ours.
 */
export const OnlyTheDots: Story = {
  name: "Desktop — only the ⋯, no button beside it",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect([...canvasElement.querySelectorAll("thead th")].at(-1)).toHaveTextContent(/^Actions$/);
    for (const id of ["101", "103", "105", "106"]) {
      const last = [...canvas.getByTestId(`pick-queue-row-${id}`).querySelectorAll("td")].at(-1)!;
      await expect([...last.querySelectorAll("button, a")].map((el) => el.getAttribute("data-testid"))).toEqual([`pick-queue-actions-${id}`]);
    }

    await userEvent.pointer({ keys: "[MouseRight]", target: canvas.getByTestId("pick-queue-row-105") });
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId(menuId("105"))).toBeNull();
  },
};

/**
 * A SELESAI DIKEMAS ROW (105), *Order #105*: View Detail, Print Label and Edit Tags; after the rule Move forward to Handed
 * over and, red, Move back to To confirm — in Ubah Status's group, with no rule of its own.
 */
export const APackedRow: Story = {
  name: "Packed — print, then its two moves, back in red",
  play: async ({ canvasElement }) => {
    const menu = await menuOf(canvasElement, "105");
    await expect(within(menu).getByTestId("pick-queue-row-menu-105-title")).toHaveTextContent("Order #105");
    await expect(rowMenuOrder(menu)).toEqual([
      "pick-queue-row-menu-105-title",
      "pick-queue-detail-105",
      "pick-queue-print-105",
      "pick-queue-tags-105",
      "pick-queue-row-menu-105-group-rule",
      "pick-queue-move-105-handover",
      "pick-queue-move-105-toConfirm",
    ]);
    const item = (part: string) => within(menu).getByTestId(`pick-queue-${part}`);
    await expect(item("move-105-handover")).toHaveTextContent("Move forward to Handed over");
    await expect(item("move-105-toConfirm")).toHaveTextContent("Move back to To confirm");
    await expect(isRed(item("move-105-toConfirm"))).toBe(true);
    await expect(isRed(item("move-105-handover"))).toBe(false);

    // Back opens the page's reason dialog — beside the rows, so the order does not open.
    await pickRowMenuItem(menu, "pick-queue-move-105-toConfirm");
    await waitFor(() => expect(screen.getByTestId("step-back-reason")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("step-back-reason"));
    await new Promise((r) => setTimeout(r, 200));
    await expect(within(canvasElement).queryByTestId("at-order-page")).toBeNull();
  },
};

/**
 * A PENGAMBILAN ROW (103): after the rule the pick's ways, Validate and the way back
 * (picked-stands-between-confirmed-and-packed); Pick opens this order's pick over the list.
 */
export const APickingRow: Story = {
  name: "Picking — Pick, Pick & Pack, Validate, Force Packed, back",
  play: async ({ canvasElement }) => {
    const menu = await menuOf(canvasElement, "103");
    await expect(rowMenuOrder(menu)).toEqual([
      "pick-queue-row-menu-103-title",
      "pick-queue-detail-103",
      "pick-queue-print-103",
      "pick-queue-tags-103",
      "pick-queue-row-menu-103-group-rule",
      "pick-queue-open-103",
      "pick-queue-pick-pack-103",
      "pick-queue-validate-103",
      "pick-queue-force-103",
      "pick-queue-move-103-toConfirm",
    ]);
    await expect(within(menu).getByTestId("pick-queue-open-103")).toHaveTextContent(/^Pick$/);
    await expect(within(menu).getByTestId("pick-queue-pick-pack-103")).toHaveTextContent("Pick & Pack");
    await expect(within(menu).getByTestId("pick-queue-validate-103")).toHaveTextContent("Validate");
    await expect(within(menu).getByTestId("pick-queue-force-103")).toHaveTextContent("Force Packed");

    await pickRowMenuItem(menu, "pick-queue-open-103");
    const pick = await screen.findByTestId("order-pick-dialog", {}, { timeout: 5000 });
    await expect(await within(pick).findByTestId("pick-order-row-103", {}, { timeout: 5000 })).toBeInTheDocument();
    await expect(within(canvasElement).queryByTestId("at-pick-page")).toBeNull();
  },
};

/** A PENGEMASAN ROW (105, read so): the goods are scanned already, so Selesai dikemas is a plain move, first of its acts. */
export const APackingRow: Story = {
  name: "Packing — packed is a plain move, or by Validate",
  beforeEach: withOrderStatus(105n, OrderStatus.PICKED),
  play: async ({ canvasElement }) => {
    const menu = await menuOf(canvasElement, "105");
    await expect(rowMenuOrder(menu)).toEqual([
      "pick-queue-row-menu-105-title",
      "pick-queue-detail-105",
      "pick-queue-print-105",
      "pick-queue-tags-105",
      "pick-queue-row-menu-105-group-rule",
      "pick-queue-move-105-packed",
      "pick-queue-validate-105",
      "pick-queue-pick-pack-105",
      "pick-queue-move-105-toConfirm",
    ]);
    await expect(within(menu).getByTestId("pick-queue-move-105-packed")).toHaveTextContent("Move forward to Packed");
  },
};

/**
 * A PERLU KONFIRMASI ROW WITH NO LABEL FILE (102): the greyed *No Receipt File* — picking it does nothing — and its moves: the
 * confirm, or past it by the pick's three.
 */
export const NoLabelFile: Story = {
  name: "To confirm — no label file is a greyed line",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const menu = await menuOf(canvasElement, "102");
    await expect(rowMenuOrder(menu)).toEqual([
      "pick-queue-row-menu-102-title",
      "pick-queue-detail-102",
      "pick-queue-print-102",
      "pick-queue-tags-102",
      "pick-queue-row-menu-102-group-rule",
      "pick-queue-move-102-confirm",
      "pick-queue-open-102",
      "pick-queue-pick-pack-102",
      "pick-queue-force-102",
    ]);
    await expect(within(menu).getByTestId("pick-queue-move-102-confirm")).toHaveTextContent("Move forward to Picking");

    const print = within(menu).getByTestId("pick-queue-print-102");
    await expect(print).toHaveTextContent("No Receipt File");
    await expect(print).toHaveAttribute("data-disabled");
    await userEvent.click(print, { pointerEventsCheck: 0 });
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("at-print-page")).toBeNull();
    await expect(canvas.queryByTestId("at-order-page")).toBeNull();
  },
};

/** A SUDAH DISERAHKAN ROW (106): its label is no longer printed, the parcel is looked for in the pile — and no move is left. */
export const AHandedOverRow: Story = {
  name: "Handed over — Find Parcel, no print and no move",
  play: async ({ canvasElement }) => {
    const menu = await menuOf(canvasElement, "106");
    await expect(rowMenuOrder(menu)).toEqual([
      "pick-queue-row-menu-106-title",
      "pick-queue-detail-106",
      "pick-queue-find-106",
      "pick-queue-tags-106",
    ]);
    await pickRowMenuItem(menu, "pick-queue-find-106");
    await waitFor(() => expect(screen.getByTestId("find-parcel-dialog")).toBeVisible(), { timeout: 5000 });
    await expect(within(canvasElement).queryByTestId("at-order-page")).toBeNull();
  },
};

/** VIEW DETAIL opens the order's own page, as its #id does. */
export const ViewDetailOpensTheOrder: Story = {
  name: "View Detail opens the order's page",
  play: async ({ canvasElement }) => {
    await pickRowMenuItem(await menuOf(canvasElement, "105"), "pick-queue-detail-105");
    await within(canvasElement).findByTestId("at-order-page", {}, { timeout: 4000 });
  },
};

/** PRINT LABEL opens the print page with that order. */
export const PrintLabelOpensThePrintPage: Story = {
  name: "Print Label opens the print page",
  play: async ({ canvasElement }) => {
    await pickRowMenuItem(await menuOf(canvasElement, "101"), "pick-queue-print-101");
    await within(canvasElement).findByTestId("at-print-page", {}, { timeout: 4000 });
  },
};

/** A MOVE FORWARD runs once its confirm, naming the order, says yes; the order stays closed. */
export const AMoveForwardAsksFirst: Story = {
  name: "A move forward asks first, the order stays closed",
  play: async ({ canvasElement }) => {
    await pickRowMenuItem(await menuOf(canvasElement, "105"), "pick-queue-move-105-handover");
    const dialog = await moveConfirmDialog();
    await expect(within(dialog).getByTestId("pick-queue-move-confirm-order")).toHaveTextContent(resiOf(PACKED_HERE));
    await expect(within(dialog).getByTestId("confirm-action")).toHaveTextContent("Move forward to Handed over");
    await confirmMove();
    await toastSays(/Moved to Handed over/);
    await expect(within(canvasElement).queryByTestId("at-order-page")).toBeNull();
  },
};

/**
 * A MONITOR (the admin team reading Gudang Pusat) moves and tags nothing: 105's menu is what reads, with no second group;
 * 103's adds *Pick Order*, which it opens to read.
 */
export const AMonitorKeepsOnlyWhatReads: Story = {
  name: "Monitor — only what reads",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(11n)();
  },
  play: async ({ canvasElement }) => {
    const packed = await menuOf(canvasElement, "105");
    await expect(rowMenuOrder(packed)).toEqual(["pick-queue-row-menu-105-title", "pick-queue-detail-105", "pick-queue-print-105"]);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId(menuId("105"))).toBeNull());

    const packing = await menuOf(canvasElement, "103");
    await expect(rowMenuOrder(packing)).toEqual([
      "pick-queue-row-menu-103-title",
      "pick-queue-detail-103",
      "pick-queue-print-103",
      "pick-queue-open-103",
    ]);
    await expect(within(packing).getByTestId("pick-queue-open-103")).toHaveTextContent("Pick Order");
  },
};

/**
 * THE ROW LAST WORKED ON IS OUTLINED (the active line) — from its ⋯ opening, through its menu and the dialog opened from
 * it, until a click outside the row.
 */
export const TheRowLastWorkedOnIsOutlined: Story = {
  name: "The active line — outlined until a click outside it",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const row = canvas.getByTestId("pick-queue-row-105");
    await expect(canvasElement.querySelector("tr[data-active]")).toBeNull();

    const menu = await menuOf(canvasElement, "105");
    await expect(row).toHaveAttribute("data-active", "true");
    // Its dialog opened and closed again: still marked, so the eye finds the row.
    await pickRowMenuItem(menu, "pick-queue-move-105-handover");
    const dialog = await moveConfirmDialog();
    await userEvent.click(within(dialog).getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("pick-queue-move-confirm")).toBeNull());
    await expect(row).toHaveAttribute("data-active", "true");

    // Another row's ⋯ takes the mark; a click outside lets it go.
    const other = await menuOf(canvasElement, "106");
    await expect(canvas.getByTestId("pick-queue-row-106")).toHaveAttribute("data-active", "true");
    await expect(row).not.toHaveAttribute("data-active");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(other).not.toBeInTheDocument());
    await userEvent.click(canvas.getByTestId("warehouse-orders-header"));
    await waitFor(() => expect(canvasElement.querySelector("tr[data-active]")).toBeNull());
  },
};

/** ON A PHONE no card has a ⋯ — it is held to open the order (Rows › a phone's card); nothing runs past the screen's edge. */
export const OnAPhone: Story = {
  name: "Phone — a card has no ⋯",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    await loaded(canvasElement, "pick-queue-block-101");
    await expect(window.innerWidth).toBe(390);
    await expect(canvasElement.querySelectorAll('[data-testid^="pick-queue-actions-"]')).toHaveLength(0);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
    for (const block of canvasElement.querySelectorAll<HTMLElement>("[data-testid^='pick-queue-block-']")) {
      await expect(block.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    }
  },
};

/**
 * BACK'S DIALOG GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240): 105's ⋯ → Move back, then Esc, three times over;
 * the focus is back on the ⋯ each time, never on the page.
 */
export const BackGivesTheFocusBack: Story = {
  name: "Move back gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "pick-queue-row-105");
    await dialogGivesTheFocusBack(canvas.getByTestId("pick-queue-row-105"), menuId("105"), "pick-queue-move-105-toConfirm");
  },
};
