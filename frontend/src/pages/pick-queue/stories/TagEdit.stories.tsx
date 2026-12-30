import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, routedPage } from "../../../../.storybook/pageStory";
import { DESKTOP, TAG, TAG_VIEWPORTS, orderTagScenario } from "../../../../.storybook/orderTagScenario";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { orderClient } from "../../../api/clients";
import { openRowMenu, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { comboboxListTakesAClick, comboboxPickSettled, layerHears } from "../../../components/chrome/layerStory";
import { userEvent } from "../../../lib/userEventStory";
import { WarehouseOrderDetailPage } from "../../warehouse-order-detail";
import { PickQueuePage } from "../index";

// THE WAREHOUSE'S ORDER LIST — AN ORDER'S TAGS EDITED FROM ITS ROW (backlog #233, ubah-tag-is-in-every-tagged-lists-row-
// menu). The warehouse that ships an order tags it as the selling team does (orders-have-their-own-tag-list): for every
// role but a monitor, on every step, the row's Tag cell (a-tag-cell-offers-a-plus-and-opens-its-editor) and its ⋯ › *Edit
// Tags* (`pick-queue-tags-<id>`) open the shared row-tag shell (RowTagsPopup, the custom-shipment lists' and Pesanan's): a
// dialog as the menu's other edits open, titled *Tags · #<id>* (the row's name as its menu's title says it), × and *Done*,
// holding the order pages' Tag box (OrderTagsBox `compact`). The answer is set into the list's cached page, so the row's
// chip changes in place before the list re-reads (held here to prove it), and into the order page's cache when it was opened
// before. Mounted by the page beside the rows, it gives the focus back to the row's ⋯. A phone's card has no ⋯: its tags
// are edited on the order's own page.
//
// The scene: Gudang Pusat (11) ships Toko Melati's 101 (Kemasan Ulang — its own — + Kirim Pagi + VIP), 102 (none), 104
// (VIP), 105 (Kemasan Ulang) and Toko Kenanga's 110 (Bonus Stiker).

const routes = [
  {
    path: "/warehouse-orders",
    element: (
      <>
        <PickQueuePage />
        <LocationProbe hidden />
      </>
    ),
  },
  // A row's #id opens the order's own page (the-warehouse-order-has-its-own-page).
  { path: "/warehouse-orders/:orderId/detail", element: <WarehouseOrderDetailPage /> },
];

const AtAll = routedPage(routes, "/warehouse-orders?step=all");
const AtVip = routedPage(routes, `/warehouse-orders?step=all&tag=${TAG.vip}`);

const meta = {
  title: "Pages/Warehouse/Orders/List/TagEdit",
  component: PickQueuePage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: TAG_VIEWPORTS } },
  beforeEach: asTeam(11n),
  globals: DESKTOP,
  render: () => <AtAll />,
} satisfies Meta<typeof PickQueuePage>;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

/** The page once the order's row is drawn. */
async function loaded(canvasElement: HTMLElement, id = "101") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(`pick-queue-row-${id}`, {}, { timeout: 4000 });
  return canvas;
}

/** The row's tags by name — its chips, then the ones its `+N` names — none when the row draws no chips. */
function rowTags(canvas: Canvas, id: string): string[] {
  const chips = canvas.queryByTestId(`order-tags-${id}`);
  if (!chips) return [];
  const shown = [...chips.querySelectorAll("[data-tag-type]")].map((chip) => chip.textContent ?? "");
  const more = canvas.queryByTestId(`order-tags-${id}-more`);

  return more ? [...shown, ...(more.getAttribute("title") ?? "").split(", ")] : shown;
}

const chipNames = (el: HTMLElement) => [...el.querySelectorAll("[data-tag-type]")].map((chip) => chip.textContent);

const shownIds = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll<HTMLElement>("tr[data-row-id]")]
    .map((row) => row.dataset.rowId!)
    .sort();

/** The row's ⋯ → *Edit Tags* — the dialog, once it is live: in, holding the focus and hearing Esc and a click outside. */
async function openRowTags(canvas: Canvas, id: string): Promise<HTMLElement> {
  const { menu } = await openRowMenu(canvas.getByTestId(`pick-queue-row-${id}`), `pick-queue-row-menu-${id}`);
  await pickRowMenuItem(menu, `pick-queue-tags-${id}`);
  return tagDialog(id);
}

async function tagDialog(id: string): Promise<HTMLElement> {
  const popup = await screen.findByTestId(`order-list-tag-popup-${id}`, {}, { timeout: 3000 });
  await layerHears(popup);
  return popup;
}

/** Picks the tag from the add list once it is placed, and waits until the pick has settled (the list closed, the box's focus back). */
async function pickTag(popup: HTMLElement, tagId: bigint) {
  await userEvent.click(within(popup).getByTestId("order-tag-add-input"));
  const options = await screen.findByTestId("order-tag-add-options", {}, { timeout: 3000 });
  await waitFor(() => expect(options).toBeVisible());
  await comboboxListTakesAClick(options);
  const option = screen.getByTestId(`order-tag-add-option-${tagId}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
  await comboboxPickSettled(options);
}

/** Runs `act` with the list's re-read HELD — what the row shows meanwhile came from the write's answer. */
async function withTheListReReadHeld(act: (held: { reReads: () => number }) => Promise<void>) {
  const held = holdRpc(orderClient, "orderList");
  try {
    await act({ reReads: () => callsOf(orderClient.orderList).length });
  } finally {
    held.restore();
  }
}

/**
 * ADD FROM THE ROW — 102 carries no tag, its cell a ⊕. Its ⋯ (*Order #102*) carries *Edit Tags*; it opens a dialog titled *Tags · #102* holding the order pages' box (no hint, no Manage); VIP goes on (OrderTagAdd) and the row's chip
 * shows while the list's re-read is still out. *Done* closes it, the focus back on the row's ⋯; the order never opened.
 */
export const AddFromTheRow: Story = {
  name: "Desktop — ⋯ → Edit Tags → add, the chip shows in place",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "102");
    await expect(canvas.getByTestId("order-tags-add-102")).toBeVisible();

    const { menu } = await openRowMenu(canvas.getByTestId("pick-queue-row-102"), "pick-queue-row-menu-102");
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
    await expect(within(menu).getByTestId("pick-queue-tags-102")).toHaveTextContent("Edit Tags");
    await pickRowMenuItem(menu, "pick-queue-tags-102");

    const dialog = await screen.findByTestId("order-list-tag-popup-102", {}, { timeout: 3000 });
    await layerHears(dialog);
    await expect(dialog).toHaveAttribute("role", "dialog");
    await expect(within(dialog).getByText("Tags · #102")).toBeVisible();
    await expect(within(dialog).getByTestId("order-tags-box")).toHaveTextContent("No tags on this order yet.");
    await expect(within(dialog).queryByTestId("order-tags-hint")).toBeNull();
    await expect(within(dialog).queryByTestId("order-tag-manage")).toBeNull();

    await withTheListReReadHeld(async ({ reReads }) => {
      await pickTag(dialog, TAG.vip);
      await waitFor(() => expect(rowTags(canvas, "102")).toEqual(["VIP"]));
      await expect(within(dialog).getByTestId(`order-tag-${TAG.vip}`)).toBeVisible();
      await waitFor(() => expect(reReads()).toBeGreaterThan(0));
    });
    await expect(orderTagScenario.calls.at(-1)).toEqual({ rpc: "OrderTagAdd", orderId: 102n, tagId: TAG.vip });

    await userEvent.click(within(dialog).getByTestId("order-list-tag-done-102"));
    await waitFor(() => expect(screen.queryByTestId("order-list-tag-popup-102")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(canvas.getByTestId("pick-queue-actions-102")), { timeout: 3000 });
    await expect(canvas.queryByTestId("warehouse-order-page")).toBeNull();
  },
};

/**
 * THE TAG CELL OPENS IT TOO (a-tag-cell-offers-a-plus-and-opens-its-editor) — 102's ⊕, and 101's cell beside its chips; the
 * row is not ticked by either.
 */
export const TheCellOpensIt: Story = {
  name: "Desktop — the Tag cell opens it",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "102");
    await userEvent.click(canvas.getByTestId("order-tags-add-102"));
    const dialog = await tagDialog("102");
    await userEvent.click(within(dialog).getByTestId("order-list-tag-done-102"));
    await waitFor(() => expect(screen.queryByTestId("order-list-tag-popup-102")).toBeNull());

    await waitFor(() => expect(canvas.getByTestId("order-tags-cell-101")).toHaveStyle({ pointerEvents: "auto" }));
    await userEvent.click(canvas.getByTestId("order-tags-cell-101"));
    await tagDialog("101");
    await expect(canvas.queryByTestId("pick-queue-bulk-count")).toBeNull();
  },
};

/** × IN THE DIALOG — the warehouse's own Kemasan Ulang comes off 101: the row's first chip is Kirim Pagi, its `+1` VIP. */
export const RemoveFromTheRow: Story = {
  name: "Desktop — × in the dialog takes a tag off",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowTags(canvas, "101")).toEqual(["Kemasan Ulang", "Kirim Pagi", "VIP"]);
    const dialog = await openRowTags(canvas, "101");

    await withTheListReReadHeld(async () => {
      await userEvent.click(within(dialog).getByTestId(`order-tag-${TAG.kemasanUlang}-remove`));
      await waitFor(() => expect(rowTags(canvas, "101")).toEqual(["Kirim Pagi", "VIP"]));
    });
    await expect(orderTagScenario.calls.at(-1)).toEqual({ rpc: "OrderTagRemove", orderId: 101n, tagId: TAG.kemasanUlang });
  },
};

/** A MONITOR TAGS NOTHING — the admin team reading Gudang Pusat: no Edit Tags in 105's menu, no cell that opens, and an empty one where there is none. */
export const AMonitorHasNoEditTags: Story = {
  name: "Monitor — the chips, no Edit Tags",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(11n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "105");
    await expect(rowTags(canvas, "101")).toEqual(["Kemasan Ulang", "Kirim Pagi", "VIP"]);
    const { menu } = await openRowMenu(canvas.getByTestId("pick-queue-row-105"), "pick-queue-row-menu-105");
    await expect(rowMenuOrder(menu)).toEqual([
      "pick-queue-row-menu-105-title",
      "pick-queue-detail-105",
      "pick-queue-print-105",
    ]);
    await expect(screen.queryAllByTestId(/^pick-queue-tags-/)).toHaveLength(0);
    await expect(canvasElement.querySelectorAll('[data-opens="tags"]')).toHaveLength(0);
    await expect(canvas.getByTestId("order-tags-cell-102")).toBeEmptyDOMElement();
  },
};

/**
 * THE ORDER'S PAGE OPENS WITH THE ROW'S NEW TAG — 102's page (/warehouse-orders/:id/detail) was opened before (its answer
 * cached); back on the list, VIP goes on from the row; opened again, the page's Tag section shows it while the page's own
 * re-read is still out.
 */
export const TheOrdersPageFollows: Story = {
  name: "Desktop — the order's page opens with the row's new tag",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "102");
    await userEvent.click(canvas.getByTestId("pick-queue-open-detail-102"));
    await canvas.findByTestId("warehouse-order-tags-panel", {}, { timeout: 4000 });
    await userEvent.click(canvas.getAllByTestId("warehouse-order-back")[0]!);
    await loaded(canvasElement, "102");

    const dialog = await openRowTags(canvas, "102");
    await pickTag(dialog, TAG.vip);
    await waitFor(() => expect(rowTags(canvas, "102")).toEqual(["VIP"]));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("order-list-tag-popup-102")).toBeNull());

    const held = holdRpc(orderClient, "orderDetail");
    try {
      await waitFor(() => expect(canvas.getByTestId("pick-queue-row-102")).toHaveStyle({ pointerEvents: "auto" }));
      await userEvent.click(canvas.getByTestId("pick-queue-open-detail-102"));
      const card = await canvas.findByTestId("warehouse-order-tags-panel", {}, { timeout: 4000 });
      await waitFor(() => expect(chipNames(card)).toEqual(["VIP"]));
    } finally {
      held.restore();
    }
  },
};

/**
 * A TAG-FILTERED LIST (`?tag=11`, VIP: 101 and 104) — VIP comes off 104 from its row: at the list's re-read 104 leaves the
 * list, and the page's open dialog goes with it.
 */
export const AFilteredListDropsTheRow: Story = {
  name: "Tag filter — the row leaves at the re-read, its dialog with it",
  render: () => <AtVip />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(shownIds(canvasElement)).toEqual(["101", "104"]));

    const dialog = await openRowTags(canvas, "104");
    await userEvent.click(within(dialog).getByTestId(`order-tag-${TAG.vip}-remove`));
    await waitFor(() => expect(shownIds(canvasElement)).toEqual(["101"]), { timeout: 4000 });
    await waitFor(() => expect(screen.queryByTestId("order-list-tag-popup-104")).toBeNull());
  },
};
