import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { productPlacesForStory } from "../../../../.storybook/batchStub";
import { rackShelf, rackStubScenario } from "../../../../.storybook/rackStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { inventoryClient } from "../../../api/clients";
import { comboboxListTakesAClick, comboboxPickSettled, escapeFrom, escapeList } from "../../../components/chrome/layerStory";
import { typeNumber } from "../../../components/inputs/numberInputStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { holdForActs } from "../../../lib/holdStory";
import { userEvent } from "../../../lib/userEventStory";
import { RACK_DETAIL_META, loaded, stock } from "./kit";

// RACK DETAIL — Adjust Stock on each product row (#364): a broken unit is recorded at a stock count or by a quick change on
// rack, product and batch detail (broken-is-recorded-by-a-count-or-a-quick-adjust), and the quick change is the Adjust
// Stock dialog itself (owner "A"). Each product row's ⋯ (a phone block's ⋯, as a bottom sheet) offers *Adjust Stock*,
// opening the dialog with THIS rack chosen and the only one offered, the row's product the one adjusted — as a batch's
// page opens it on its batch. Only for those StockAdjust lets correct a shelf: the warehouse Owner and Admin, Root and the
// Administrator; staff see no ⋯. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.
//
// A-01-1 (41) holds Kopi 71 ×12, Gula 73 ×5 and Beras 74 ×8 (rackStub.ts). Beras sits on A-01-1 and, here, 2 more on
// B-02-1 (productPlacesForStory), so the dialog's *Available* is 10 while A-01-1's own figure is 8. Beras's batches at
// Gudang Pusat are #7 and #9 (foundRequestFixtures.ts).

const meta = {
  title: "Pages/Warehouse/Inventories/Racks/Detail/Adjust",
  ...RACK_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The Owner on A-01-1, Beras placed on A-01-1 (8) and B-02-1 (2). */
const asOwner = () => {
  asRole(Role.WAREHOUSE_OWNER)();
  productPlacesForStory({ "74": [[41n, 8n], [43n, 2n]] });
};

/** Opens Beras's row menu on a desktop and picks Adjust Stock. */
async function adjustBeras(canvas: ReturnType<typeof within>) {
  await userEvent.click(await canvas.findByTestId("rack-row-actions-74"));
  const menu = await screen.findByTestId("rack-row-menu-74");
  await userEvent.click(within(menu).getByTestId("rack-action-adjust-74"));
  await waitFor(() => expect(screen.getByTestId("adjust-dialog")).toBeVisible());
}

// THE OWNER: each row's ⋯ opens its menu — the product named at the top, *Adjust Stock* its item — and the item opens
// the dialog on THIS rack with the row's product: A-01-1 chosen and the only rack offered, Beras at the top with its 10
// units here, a recount opening at A-01-1's 8 (nothing changed until a figure is typed). The product's places are read
// once, by the dialog — the page reads only its shelf.
export const TheOwnerAdjustsFromARow: Story = {
  name: "The Owner adjusts from a row",
  beforeEach: () => {
    asOwner();
    const spy = spyOn(inventoryClient, "productPlaces");

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // Nothing of the dialog is read while it is closed.
    await expect((inventoryClient.productPlaces as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(0);

    await userEvent.click(await canvas.findByTestId("rack-row-actions-74"));
    const menu = await screen.findByTestId("rack-row-menu-74");
    await expect(within(menu).getByTestId("rack-row-menu-74-title")).toHaveTextContent("Product SKU-BERAS-5K");
    const item = within(menu).getByTestId("rack-action-adjust-74");
    await expect(item).toHaveTextContent("Adjust Stock");
    await userEvent.click(item);

    const dialog = await screen.findByTestId("adjust-dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    const subject = within(screen.getByTestId("adjust-subject"));
    await expect(subject.getByText("Beras Pandan Wangi 5kg")).toBeVisible();
    await waitFor(() => expect(subject.getByTestId("adjust-available")).toHaveTextContent("10 units"));

    // This rack, chosen already — and the only one offered.
    const trigger = screen.getByTestId("rack-select");
    await waitFor(() => expect(trigger).toHaveTextContent("A-01-1"));
    const root = trigger.closest<HTMLElement>('[data-scope="select"][data-part="root"]')!;
    await userEvent.click(trigger);
    await waitFor(() => expect(within(root).getByTestId("rack-select-option-41")).toBeVisible());
    await expect(within(root).queryByTestId("rack-select-option-42")).toBeNull();
    await expect(within(root).queryByTestId("rack-select-option-43")).toBeNull();
    // The list hears the Esc once its own layer has armed; an Esc before that is the dialog's, which closes (#408).
    await escapeList(trigger, within(root).getByTestId("rack-select-option-41"));

    // A recount opens at what A-01-1 holds: 8 before, 8 counted, unchanged.
    await expect(screen.getByTestId("adjust-amount")).toHaveValue("8");
    await expect(screen.getByTestId("adjust-delta-before")).toHaveTextContent(/^8$/);
    await expect(screen.getByTestId("adjust-delta-diff")).toHaveTextContent(/^Unchanged\s*0$/);
    await expect(screen.getByTestId("submit-adjust")).toBeEnabled();

    await expect((inventoryClient.productPlaces as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(1);
  },
};

// THE ADMIN has it too, on every product row the catalogue names.
export const TheAdminHasItToo: Story = {
  name: "The Admin has it too",
  beforeEach: () => {
    asRole(Role.WAREHOUSE_ADMIN)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const productId of [71n, 73n, 74n]) {
      await userEvent.click(await canvas.findByTestId(`rack-row-actions-${productId}`));
      const menu = await screen.findByTestId(`rack-row-menu-${productId}`);
      await expect(within(menu).getByTestId(`rack-action-adjust-${productId}`)).toHaveTextContent("Adjust Stock");
      // The menu hears Esc a frame after it takes the focus; an Esc before that leaves it open (#408).
      await escapeFrom(menu);
      await waitFor(() => expect(screen.queryByTestId(`rack-row-menu-${productId}`)).toBeNull());
    }
  },
};

// STAFF ARE OFFERED NO ADJUST — StockAdjust refuses them; they record a broken unit at a count
// (broken-is-recorded-by-a-count-or-a-quick-adjust). No ⋯ on any row, and no Actions column.
export const StaffSeeNoMenu: Story = {
  name: "Staff see no menu",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(stock(canvas).getByTestId("rack-stock-onhand-74")).toHaveTextContent("8"));
    await expect(canvasElement.querySelector('[data-testid^="rack-row-actions-"]')).toBeNull();
    const headers = within(canvas.getByTestId("rack-detail-stock")).getAllByRole("columnheader");
    await expect(headers.map((h) => h.textContent)).toEqual(["Product", "Team", "On this rack", "Unit cost", "Value"]);
  },
};

// A DAMAGED POST LOWERS THE ROW — 2 of Beras's batch #9 broken on A-01-1: the shelf, the rack's figures and its history
// read again, once each, in place (as after a move, #120): Beras down to 6, the rack to 23 units, the history naming the
// adjustment.
export const ADamagedPostLowersTheRow: Story = {
  name: "A Damaged post lowers the row",
  beforeEach: asOwner,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("rack-history-table")).toBeInTheDocument());

    await adjustBeras(canvas);
    await userEvent.click(screen.getByTestId("adjust-reason-option-damaged"));
    await waitFor(() => expect(screen.getByTestId("adjust-reason-option-damaged")).toHaveAttribute("data-state", "checked"));

    // Damaged names its batch, picked by its own number (a-batch-is-picked-by-its-own-number).
    const batch = await screen.findByTestId("adjust-batch");
    await userEvent.click(batch);
    await userEvent.type(batch, "9", { delay: 30 });
    const option = await screen.findByTestId("adjust-batch-option-9");
    await waitFor(() => expect(option).toBeVisible());
    // Picked once the list takes the click, then until the pick has settled: zag refocuses the batch's search a frame
    // after the pick, and a count typed before then went to it (red under the late-frame probe, #588). The count a key
    // at a time, the box settled.
    const list = option.closest<HTMLElement>('[data-scope="combobox"][data-part="content"]')!;
    await comboboxListTakesAClick(list);
    await userEvent.click(option);
    await comboboxPickSettled(list);
    await typeNumber(screen.getByTestId("adjust-amount"), "2");
    await fillIn(screen.getByTestId("adjust-reason"), "Dropped from the top shelf");

    // The preview: A-01-1's 8, Damaged −2, down to 6.
    await expect(screen.getByTestId("adjust-delta-before")).toHaveTextContent(/^8$/);
    await expect(screen.getByTestId("adjust-delta-diff")).toHaveTextContent(/^Decreased\s*−2$/);
    await expect(screen.getByTestId("adjust-delta-total")).toHaveTextContent(/^6$/);

    // From the click on: what the post makes the page read.
    rackStubScenario.reads = [];
    await userEvent.click(screen.getByTestId("submit-adjust"));
    await waitFor(() => expect(screen.queryByTestId("adjust-dialog")).toBeNull());
    await expect(rackShelf(41n, 74n)).toBe(6n);

    await waitFor(() => expect(stock(canvas).getByTestId("rack-stock-onhand-74")).toHaveTextContent("6"));
    await expect(stock(canvas).getByTestId("rack-line-value-74")).toHaveTextContent("Rp 390.000");
    await expect(canvas.getByTestId("rack-summary-count")).toHaveTextContent(/^23$/);
    await waitFor(() => expect(canvas.getByTestId("rack-history-row-9100")).toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 300));

    const asked = rackStubScenario.reads.map((read) => (read.method === "rackStock" ? `rackStock:${read.limit}` : read.method));
    await expect(asked.sort()).toEqual(["rackDetail", "rackHistory", "rackStock:20"]);
  },
};

// ON A PHONE a held card opens the same item as a bottom sheet, and the dialog is the phone's sheet — on this rack.
export const OnAPhone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile1" } },
  beforeEach: asOwner,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("rack-goods-hold-hint")).toBeVisible();
    const card = await stock(canvas).findByTestId("rack-stock-row-74");
    await waitFor(() => expect(card).toHaveTextContent("Beras"));
    const sheet = await holdForActs(card, "rack-row-menu-74");
    await expect(within(sheet).getByTestId("rack-row-menu-74-title")).toHaveTextContent("Product SKU-BERAS-5K");
    await userEvent.click(within(sheet).getByTestId("rack-action-adjust-74"));

    const dialog = await screen.findByTestId("adjust-dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await waitFor(() => expect(screen.getByTestId("rack-select")).toHaveTextContent("A-01-1"));
    await expect(screen.getByTestId("adjust-layout")).toHaveAttribute("data-layout", "stacked");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
