import type { Meta, StoryContext, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asAdminTeam, asPlatformOnly, asRole } from "../../../../.storybook/sessionScenario";
import { DESKTOP, NEXT_TAG_ID, PHONE, TAG, TAG_VIEWPORTS, customShipmentTagScenario } from "../../../../.storybook/customShipmentTagScenario";
import { callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { customShipmentClient } from "../../../api/clients";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { sellingAt, warehouseAt } from "../../../features/customShipment/storyKit";
import { SELLING_META as INBOUND_SELLING_META, sellingAt as inboundSellingAt } from "../../../features/restockResolution/storyKit";
import { fitsTheScreen } from "../../../features/warehouseTransfer/storyPhone";
import { layerTakesTheFocus, menuHearsOutside, pickRowMenuItem, rightClickRow } from "../../../components/chrome/rowMenuStory";
import { comboboxListTakesAClick, comboboxPickSettled, layerHears } from "../../../components/chrome/layerStory";
import { holdCard } from "../../../lib/holdStory";
import { userEvent } from "../../../lib/userEventStory";

// BOTH CUSTOM-SHIPMENT LISTS — A ROW'S TAGS EDITED FROM THE ROW (backlog #202,
// custom-shipment-tags-are-edited-in-the-row-too). For anyone who may tag the parcel (every role but a monitor, both
// sides, every status — inbound rows on the selling list too) the row's menu offers *Ubah Tag* (the ⋯ on a desktop row, a
// held card on a phone — no ✎ in the cell), and a click on the Tag cell opens the same; it is the parcel page's own Tag box in a dialog —
// a popup of the size and place of the menu's *Ubah Ongkir* (#230; it was a popover under the row's Tag cell) — and a
// bottom sheet on a phone: add from the list, *Buat tag*, × on a tag; Root / the
// Administrator also *Buat tag sistem* and × on a system tag (Kelola tag stays on the parcel's page). The answer is set
// into the list's cached page, so the row changes in place before the list re-reads — each story holds that re-read
// (holdRpc) to prove it — and into the parcel page's cache when it was opened before. Neither the menu nor the dialog
// opens the parcel. The chips and the filter: Tags.stories.tsx; the menu itself: RowMenu.stories.tsx.
//
// The scene (customShipmentTagScenario.ts): Toko Melati's 801 carries Bungkus Ulang + Fragile + Sampel VIP, 802 an
// admin's *Cek Gudang*, 804 Sampel VIP, 805 Bungkus Ulang, 803 none; Toko Kenanga's 807 *Kirim Pagi*. Gudang Pusat ships
// every one but 806.

const Selling = sellingAt("/inventories/custom-shipments");
const Warehouse = warehouseAt("/inventories/custom-shipments");
const AtSampelVip = sellingAt(`/inventories/custom-shipments?tag=${TAG.sampelVip}`);
const SellingWithInbound = inboundSellingAt("/inventories/custom-shipments");

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/List/TagEdit",
  component: Selling,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: TAG_VIEWPORTS } },
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
  globals: DESKTOP,
  render: () => <Selling />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

const asWarehouse = () => {
  asTeam(11n)();
  asRole(Role.WAREHOUSE_ADMIN)();
};

const asRoot = () => {
  asPlatformOnly(Role.ROOT, [])();
  asTeam(12n)();
};

async function loaded(canvasElement: HTMLElement, first = "custom-shipment-row-801") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(first, {}, { timeout: 4000 });
  return canvas;
}

const chipNames = (el: HTMLElement) => [...el.querySelectorAll("[data-tag-type]")].map((chip) => chip.textContent);

/** The row's chips by name — the first alone on a desktop (the rest a `+N`, named on hover), none when it draws no chips. */
const rowChips = (canvas: Canvas, id: string) => {
  const chips = canvas.queryByTestId(`custom-shipment-list-tags-${id}`);
  return chips ? chipNames(chips) : [];
};

const rowIds = (canvasElement: HTMLElement) =>
  [...within(canvasElement).getByTestId("custom-shipments-table").querySelectorAll("[data-testid^='custom-shipment-row-']")]
    .map((el) => el.getAttribute("data-testid")!)
    .filter((id) => /^custom-shipment-row-\d+$/.test(id))
    .map((id) => id.replace("custom-shipment-row-", ""))
    .sort();

/** A phone's card held — its acts' sheet, live. */
async function heldSheet(card: HTMLElement, menuId: string): Promise<HTMLElement> {
  await holdCard(card);
  const sheet = await screen.findByTestId(menuId, {}, { timeout: 3000 });
  await waitFor(() => expect(sheet).toBeVisible(), { timeout: 5000 });
  await layerTakesTheFocus(sheet);
  await menuHearsOutside();
  return sheet;
}

/**
 * The row's menu → *Ubah Tag* (the row's ⋯ on a desktop; the card held on a phone) — its dialog (a sheet on a phone),
 * once it is live: in, holding the focus and hearing Esc and a click outside (layerHears). `inbound`: the selling
 * list's inbound reshipping row.
 */
async function openRowTagsPanel(canvas: Canvas, id: string, { inbound = false } = {}): Promise<HTMLElement> {
  const menuId = `custom-shipment-row-menu-${id}`;
  const row = canvas.getByTestId(inbound ? `custom-shipment-row-in-${id}` : `custom-shipment-row-${id}`);
  const menu = window.innerWidth < 768 ? await heldSheet(row, menuId) : (await rightClickRow(row, menuId)).menu;
  await pickRowMenuItem(menu, `custom-shipment-action-edit-tags-${id}`);
  const panel = await screen.findByTestId(`custom-shipment-list-tag-popover-${id}`, {}, { timeout: 3000 });
  await layerHears(panel);
  return panel;
}

const openRowTags = async (canvas: Canvas, id: string, options: { inbound?: boolean } = {}) =>
  within(await openRowTagsPanel(canvas, id, options));

/** An open dialog's box once its opening animation has settled — two reads 100 ms apart agree. */
async function settledBox(el: HTMLElement): Promise<DOMRect> {
  let last = "";
  let box = el.getBoundingClientRect();
  await waitFor(
    () => {
      box = el.getBoundingClientRect();
      const now = [box.left, box.top, box.width, box.height].map(Math.round).join(",");
      const still = now === last;
      last = now;
      expect(still).toBe(true);
    },
    { timeout: 3000, interval: 100 },
  );
  return box;
}

/** The dialog's backdrop — the page dimmed behind it. */
const backdropOf = () => document.querySelector<HTMLElement>('[data-scope="dialog"][data-part="backdrop"]');

/** The focus is back in the row (on its ⋯) — where the menu's other dialogs leave it once closed. */
const focusBackOnTheRow = (row: HTMLElement, after: string) =>
  waitFor(
    () => {
      const at = document.activeElement;
      expect(row.contains(at), `after ${after}: focus on ${at?.tagName} ${at?.getAttribute("data-testid") ?? at?.getAttribute("aria-label") ?? ""}`).toBe(true);
    },
    { timeout: 3000 },
  );

/** The add box opened (its options are portalled, read off `screen`), its list placed — typed into when `text` is given. */
async function addBox(popover: Canvas, text = "") {
  const input = popover.getByTestId("custom-shipment-tag-add-input");
  await userEvent.click(input);
  if (text) await userEvent.type(input, text, { delay: 40 });
  const options = await screen.findByTestId("custom-shipment-tag-add-options", {}, { timeout: 3000 });
  await waitFor(() => expect(options).toBeVisible());
  await comboboxListTakesAClick(options);
}

/** Picks the tag from the add list, and waits until the pick has settled (the list closed, the box's focus back). */
async function pickTag(popover: Canvas, tagId: bigint) {
  await addBox(popover);
  const option = screen.getByTestId(`custom-shipment-tag-add-option-${tagId}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
  await comboboxPickSettled(screen.getByTestId("custom-shipment-tag-add-options"));
}

/**
 * Runs `act` with the list's re-read HELD — what the row shows meanwhile came from the write's answer set into the
 * list's cached page, not from a fresh read. Returns once the re-read has gone out (the invalidation) and is released.
 */
async function withTheListReReadHeld(act: (held: { reReads: () => number }) => Promise<void>) {
  const held = holdRpc(customShipmentClient, "customShipmentList");
  try {
    await act({ reReads: () => callsOf(customShipmentClient.customShipmentList).length });
  } finally {
    held.restore();
  }
}

/** The same for the parcel's own read (the selling page's, the pick page's and an inbound parcel's — one RPC). */
async function withTheParcelReadHeld(act: () => Promise<void>) {
  const held = holdRpc(customShipmentClient, "customShipmentDetail");
  try {
    await act();
  } finally {
    held.restore();
  }
}

/**
 * ADD FROM THE ROW — 803 carries no tag: its cell is empty (no ✎ since #207). The row's menu offers *Edit Tags*; it opens
 * the parcel page's box (its empty line, the add box; no hint, no Kelola tag) under *Tags · #803*, in a dialog — a popup
 * centred across the screen over a backdrop (#230; it was a popover under the Tag cell); picking Fragile puts it on
 * (CustomShipmentTagAdd, Toko Melati, 803) and the chip shows in the row AND the dialog while the list's re-read is still
 * out; the list stays.
 */
export const SellingAddsFromTheRow: Story = {
  name: "Selling — add from the row, the chip shows in place",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("custom-shipment-list-tags-803")).toBeNull();
    await expect(canvas.getByTestId("custom-shipment-list-tags-cell-803").textContent).toBe("");
    await expect(canvasElement.querySelectorAll("[data-testid^='custom-shipment-list-tag-edit-']")).toHaveLength(0);

    const { menu } = await rightClickRow(canvas.getByTestId("custom-shipment-row-803"), "custom-shipment-row-menu-803");
    await expect(within(menu).getByTestId("custom-shipment-action-edit-tags-803")).toHaveTextContent("Edit Tags");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("custom-shipment-row-menu-803")).toBeNull());

    const popover = await openRowTags(canvas, "803");
    // A dialog, centred across the screen, over a backdrop — not a popover under the Tag cell.
    const dialog = screen.getByTestId("custom-shipment-list-tag-popover-803");
    await expect(dialog).toHaveAttribute("role", "dialog");
    await expect(screen.getByRole("dialog")).toBe(dialog);
    const box = await settledBox(dialog);
    await expect(Math.abs(box.left + box.width / 2 - window.innerWidth / 2)).toBeLessThanOrEqual(1);
    await waitFor(() => expect(backdropOf()).toBeVisible());
    await expect(popover.getByText("Tags · #803")).toBeVisible();
    await expect(popover.getByTestId("custom-shipment-tags-box")).toHaveTextContent("No tags on this parcel yet.");
    await expect(popover.queryByTestId("custom-shipment-tags-hint")).toBeNull();
    await expect(popover.queryByTestId("custom-shipment-tag-manage")).toBeNull();

    await withTheListReReadHeld(async ({ reReads }) => {
      await pickTag(popover, TAG.fragile);
      await waitFor(() => expect(rowChips(canvas, "803")).toEqual(["Fragile"]));
      await expect(popover.getByTestId(`custom-shipment-tag-${TAG.fragile}`)).toBeVisible();
      await waitFor(() => expect(reReads()).toBeGreaterThan(0));
    });

    await expect(customShipmentTagScenario.calls.at(-1)).toEqual({ rpc: "CustomShipmentTagAdd", teamId: 12n, parcelId: 803n, tagId: TAG.fragile });
    await waitFor(() => expect(rowChips(canvas, "803")).toEqual(["Fragile"]));
    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();
  },
};

/** What the row's `+N` names on hover — "" while the row has none. */
const rowMore = (canvas: Canvas, id: string) => canvas.queryByTestId(`custom-shipment-list-tags-${id}-more`)?.getAttribute("title") ?? "";

/** BUAT TAG FROM THE ROW — a name nobody has used is made (CustomShipmentTagCreate) and put on 805 at once. */
export const SellingCreatesFromTheRow: Story = {
  name: "Selling — Buat tag from the row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const popover = await openRowTags(canvas, "805");

    await withTheListReReadHeld(async () => {
      await addBox(popover, "Kirim Sore");
      await userEvent.click(screen.getByTestId("custom-shipment-tag-add-create-custom"));
      await waitFor(() => expect(rowMore(canvas, "805")).toBe("Kirim Sore"));
      await expect(rowChips(canvas, "805")).toEqual(["Bungkus Ulang"]);
    });

    await expect(customShipmentTagScenario.calls).toEqual([
      { rpc: "CustomShipmentTagCreate", name: "Kirim Sore" },
      { rpc: "CustomShipmentTagAdd", teamId: 12n, parcelId: 805n, tagId: NEXT_TAG_ID },
    ]);
    await expect(popover.getByTestId(`custom-shipment-tag-${NEXT_TAG_ID}`)).toHaveTextContent("Kirim Sore");
  },
};

/** × IN THE DIALOG — Fragile comes off 801 (CustomShipmentTagRemove): the row's `+2` is a `+1`. */
export const SellingRemovesFromTheRow: Story = {
  name: "Selling — × in the dialog takes a tag off",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("custom-shipment-list-tags-801-more")).toHaveTextContent("+2");
    const popover = await openRowTags(canvas, "801");
    await expect(chipNames(popover.getByTestId("custom-shipment-tags"))).toEqual(["Bungkus Ulang", "Fragile", "Sampel VIP"]);

    await withTheListReReadHeld(async () => {
      await userEvent.click(popover.getByTestId(`custom-shipment-tag-${TAG.fragile}-remove`));
      await waitFor(() => expect(rowMore(canvas, "801")).toBe("Sampel VIP"));
      await expect(rowChips(canvas, "801")).toEqual(["Bungkus Ulang"]);
    });

    await expect(customShipmentTagScenario.calls.at(-1)).toEqual({ rpc: "CustomShipmentTagRemove", teamId: 12n, parcelId: 801n, tagId: TAG.fragile });
  },
};

/**
 * NEITHER THE MENU NOR THE DIALOG OPENS THE PARCEL — not the ⋯, not *Edit Tags*, not a click in the dialog or its add
 * list; Escape and the dialog's × close it. A click on the Tag cell opens the same dialog
 * (a-tag-cell-offers-a-plus-and-opens-its-editor); a click anywhere else on the row opens the parcel.
 */
export const TheTriggerDoesNotOpenTheParcel: Story = {
  name: "Selling — the menu and the dialog never open the parcel",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const popover = await openRowTags(canvas, "801");
    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();
    // A right-click inside the dialog (portalled, yet inside the row for React) is the browser's — not the row's menu.
    await expect(fireEvent.contextMenu(popover.getByText("Tags · #801"), { button: 2 })).toBe(true);
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId("custom-shipment-row-menu-801")).toBeNull();
    await userEvent.click(popover.getByText("Tags · #801"));
    await addBox(popover);
    await userEvent.click(screen.getByTestId("custom-shipment-tag-add-options"));
    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();

    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("custom-shipment-list-tag-popover-801")).toBeNull());

    // The row's ⋯ opens the menu again (a right-click opens nothing of ours — owner "B", 2026-12-01).
    await userEvent.click(canvas.getByTestId("custom-shipment-actions-801"));
    const menu = await screen.findByTestId("custom-shipment-row-menu-801", {}, { timeout: 3000 });
    await pickRowMenuItem(menu, "custom-shipment-action-edit-tags-801");
    const again = await screen.findByTestId("custom-shipment-list-tag-popover-801", {}, { timeout: 3000 });
    await layerHears(again);
    await userEvent.click(within(again).getByTestId("custom-shipment-list-tag-close-801"));
    await waitFor(() => expect(screen.queryByTestId("custom-shipment-list-tag-popover-801")).toBeNull());
    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();
    await expect(canvas.getByTestId("custom-shipments-selling")).toBeVisible();

    await userEvent.click(canvas.getByTestId("custom-shipment-list-tags-cell-801"));
    const fromTheCell = await screen.findByTestId("custom-shipment-list-tag-popover-801", {}, { timeout: 3000 });
    await layerHears(fromTheCell);
    await userEvent.click(within(fromTheCell).getByTestId("custom-shipment-list-tag-close-801"));
    await waitFor(() => expect(screen.queryByTestId("custom-shipment-list-tag-popover-801")).toBeNull());
    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();

    await userEvent.click(canvas.getByTestId("custom-shipment-recipient-801"));
    await canvas.findByTestId("custom-shipment-detail-page", {}, { timeout: 4000 });
  },
};

/**
 * A POPUP, AS UBAH ONGKIR'S (#230 — the owner: *"edit tag use popup, not like tooltip"*, *"not like popover"*). At 1440,
 * 802's *Edit Tags* opens a dialog (role dialog, modal) of the very size and place of the same menu's *Edit Cost* dialog —
 * centred across the screen, over a backdrop — titled *Tags · #802*, the box inside, × and *Done*. Esc, *Done*, × and a
 * click on the dimmed page each close it, and the focus is back on the row (its ⋯) — where *Edit Cost* leaves it. Nothing
 * of it opens the parcel or writes a tag.
 */
export const DesktopDialogLikeEditCost: Story = {
  name: "Desktop — a dialog as Ubah Ongkir's; Esc, Done, × and the backdrop close it",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(1440);
    const row = canvas.getByTestId("custom-shipment-row-802");

    // The look to match: the menu's Edit Cost dialog — its box, and where closing it leaves the focus.
    const { menu } = await rightClickRow(row, "custom-shipment-row-menu-802");
    await pickRowMenuItem(menu, "custom-shipment-action-edit-cost-802");
    const cost = await screen.findByRole("alertdialog", {}, { timeout: 3000 });
    const costBox = await settledBox(cost);
    await layerHears(cost);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await focusBackOnTheRow(row, "Edit Cost");

    const dialog = await openRowTagsPanel(canvas, "802");
    await expect(dialog).toHaveAttribute("role", "dialog");
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    const box = await settledBox(dialog);
    await expect(Math.abs(box.left + box.width / 2 - window.innerWidth / 2)).toBeLessThanOrEqual(1);
    await expect(Math.abs(box.left - costBox.left)).toBeLessThanOrEqual(1);
    await expect(Math.abs(box.width - costBox.width)).toBeLessThanOrEqual(1);
    // Both in the middle of the screen (a-dialog-opens-in-the-middle): their centres, not their tops, line up.
    await expect(Math.abs(box.top + box.height / 2 - (costBox.top + costBox.height / 2))).toBeLessThanOrEqual(1);
    await waitFor(() => expect(backdropOf()).toBeVisible());
    await expect(within(dialog).getByText("Tags · #802")).toBeVisible();
    await expect(within(dialog).getByTestId("custom-shipment-tags-box")).toHaveTextContent("Cek Gudang");
    await expect(within(dialog).getByTestId("custom-shipment-list-tag-close-802")).toBeVisible();
    await expect(within(dialog).getByTestId("custom-shipment-list-tag-done-802")).toHaveTextContent("Done");
    // Its focus in the add box, as the popover's was.
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByTestId("custom-shipment-tag-add-input")));

    const closes = async (how: string) => {
      await waitFor(() => expect(screen.queryByTestId("custom-shipment-list-tag-popover-802")).toBeNull());
      await waitFor(() => expect(backdropOf()).toBeNull());
      await focusBackOnTheRow(row, how);
    };

    await userEvent.keyboard("{Escape}");
    await closes("Esc");

    await userEvent.click(within(await openRowTagsPanel(canvas, "802")).getByTestId("custom-shipment-list-tag-done-802"));
    await closes("Done");

    await userEvent.click(within(await openRowTagsPanel(canvas, "802")).getByTestId("custom-shipment-list-tag-close-802"));
    await closes("×");

    // A click on the dimmed page, at the screen's top-left corner — outside the dialog, over the list.
    const again = await openRowTagsPanel(canvas, "802");
    await settledBox(again);
    const corner = document.elementFromPoint(8, 8) as HTMLElement;
    await expect(again.contains(corner)).toBe(false);
    await expect(canvasElement.contains(corner)).toBe(false);
    await userEvent.click(corner);
    await closes("the backdrop");

    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();
    await expect(canvas.getByTestId("custom-shipments-selling")).toBeVisible();
    await expect(customShipmentTagScenario.calls).toEqual([]);
  },
};

/**
 * THE ADD LIST OPENS WHOLE (#230) — at 1440×900, 801's dialog (three tags on) opens its add list under the add box:
 * inside the screen, and every option drawn on top — the point at its middle is the option itself, never the dialog's
 * edge, its foot or the backdrop (the list hangs from the add box, over the dialog's foot when it is longer).
 */
export const DesktopAddListOpensWhole: Story = {
  name: "Desktop — the dialog's add list opens whole under the add box",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect([window.innerWidth, window.innerHeight]).toEqual([1440, 900]);
    const dialog = await openRowTagsPanel(canvas, "801");
    await settledBox(dialog);
    await addBox(within(dialog));

    const input = within(dialog).getByTestId("custom-shipment-tag-add-input").getBoundingClientRect();
    const list = screen.getByTestId("custom-shipment-tag-add-options");
    const options = [...list.querySelectorAll<HTMLElement>("[data-testid^='custom-shipment-tag-add-']")];
    await expect(options.length).toBeGreaterThan(0);
    await waitFor(() => {
      const box = list.getBoundingClientRect();
      expect(box.top).toBeGreaterThanOrEqual(input.bottom - 1);
      expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(window.innerWidth);
      expect(list.scrollHeight).toBeLessThanOrEqual(list.clientHeight + 1);
      for (const option of options) {
        const r = option.getBoundingClientRect();
        expect(option.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))).toBe(true);
      }
    });
  },
};

/**
 * THE PARCEL PAGE OPENS WITH THE ROW'S TAG — 803's page was opened before (its answer cached); back on the list, Sampel
 * VIP goes on from the row; opened again, the page shows it while its own re-read is still out.
 */
export const SellingPageOpensWithTheRowsTag: Story = {
  name: "Selling — the parcel page opens with the row's new tag",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("custom-shipment-row-803"));
    await canvas.findByTestId("custom-shipment-tags-box", {}, { timeout: 4000 });
    await userEvent.click(canvas.getAllByTestId("custom-shipment-back")[0]!);
    await loaded(canvasElement);

    await pickTag(await openRowTags(canvas, "803"), TAG.sampelVip);
    await waitFor(() => expect(rowChips(canvas, "803")).toEqual(["Sampel VIP"]));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("custom-shipment-list-tag-popover-803")).toBeNull());

    await withTheParcelReadHeld(async () => {
      await waitFor(() => expect(canvas.getByTestId("custom-shipment-row-803")).toHaveStyle({ pointerEvents: "auto" }));
      await userEvent.click(canvas.getByTestId("custom-shipment-row-803"));
      const box = await canvas.findByTestId("custom-shipment-tags-box", {}, { timeout: 4000 });
      await waitFor(() => expect(chipNames(box)).toEqual(["Sampel VIP"]));
    });
  },
};

/**
 * THE WAREHOUSE'S QUEUE — Gudang Pusat's admin tags Toko Kenanga's 807 from its row (Bungkus Ulang, the team named is the
 * warehouse's): the chip shows in place; the parcel's page, opened before, opens again with it.
 */
export const WarehouseTagsFromTheRow: Story = {
  name: "Warehouse — tag from the queue's row; the parcel page follows",
  beforeEach: asWarehouse,
  render: () => <Warehouse />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("custom-shipment-row-807"));
    await canvas.findByTestId("custom-shipment-warehouse-page", {}, { timeout: 4000 });
    await userEvent.click(canvas.getAllByTestId("custom-shipment-back")[0]!);
    await loaded(canvasElement);

    const popover = await openRowTags(canvas, "807");
    await withTheListReReadHeld(async () => {
      await pickTag(popover, TAG.bungkusUlang);
      // The warehouse's Tag column is the narrow one: the first chip, then how many more.
      await waitFor(() => expect(rowChips(canvas, "807")).toEqual(["Bungkus Ulang"]));
      await expect(canvas.getByTestId("custom-shipment-list-tags-807")).toHaveTextContent("+1");
    });
    await expect(customShipmentTagScenario.calls.at(-1)).toEqual({ rpc: "CustomShipmentTagAdd", teamId: 11n, parcelId: 807n, tagId: TAG.bungkusUlang });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("custom-shipment-list-tag-popover-807")).toBeNull());

    await withTheParcelReadHeld(async () => {
      await waitFor(() => expect(canvas.getByTestId("custom-shipment-row-807")).toHaveStyle({ pointerEvents: "auto" }));
      await userEvent.click(canvas.getByTestId("custom-shipment-row-807"));
      const card = await canvas.findByTestId("custom-shipment-tags-box", {}, { timeout: 4000 });
      await waitFor(() => expect(chipNames(card)).toEqual(["Bungkus Ulang", "Kirim Pagi"]));
    });
  },
};

/**
 * ROOT FROM THE ROW — *Cek Gudang* carries its × for Root: it comes off 802 (CustomShipmentSystemTagRemove); a new name
 * offers *Buat tag sistem*, made and put on through the admins' RPCs; no Kelola tag in the dialog.
 */
export const RootSystemTagFromTheRow: Story = {
  name: "Root — Buat tag sistem and × on a system tag, from the row",
  beforeEach: asRoot,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const popover = await openRowTags(canvas, "802");
    await expect(popover.queryByTestId("custom-shipment-tag-manage")).toBeNull();

    await withTheListReReadHeld(async () => {
      await userEvent.click(popover.getByTestId(`custom-shipment-tag-${TAG.cekGudang}-remove`));
      await waitFor(() => expect(rowChips(canvas, "802")).toEqual([]));
    });
    await expect(customShipmentTagScenario.calls.at(-1)).toEqual({
      rpc: "CustomShipmentSystemTagRemove",
      teamId: 12n,
      parcelId: 802n,
      tagId: TAG.cekGudang,
    });

    await addBox(popover, "Periksa Ulang");
    await userEvent.click(screen.getByTestId("custom-shipment-tag-add-create-system"));
    await waitFor(() => expect(rowChips(canvas, "802")).toEqual(["Periksa Ulang"]));
    await expect(canvas.getByTestId(`custom-shipment-list-tags-802-${NEXT_TAG_ID}`)).toHaveAttribute("data-tag-type", "system");
    await expect(customShipmentTagScenario.calls.slice(-2)).toEqual([
      { rpc: "CustomShipmentTagSystemCreate", name: "Periksa Ulang" },
      { rpc: "CustomShipmentSystemTagAdd", teamId: 12n, parcelId: 802n, tagId: NEXT_TAG_ID },
    ]);
  },
};

/**
 * A MONITOR (the admin team reading Toko Melati) — the chips as before, no ✎ on any row; an empty cell stays empty; with
 * no Ubah Tag and none of the team's acts, a right-click opens nothing of ours (the browser's own menu shows).
 */
export const AMonitorHasNoTrigger: Story = {
  name: "Monitor — the chips, no menu",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(12n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowChips(canvas, "801")).toEqual(["Bungkus Ulang"]);
    await expect(rowMore(canvas, "801")).toBe("Fragile, Sampel VIP");
    await expect(canvasElement.querySelectorAll("[data-testid^='custom-shipment-list-tag-edit-']")).toHaveLength(0);
    await expect(canvas.getByTestId("custom-shipment-list-tags-cell-803")).toBeEmptyDOMElement();

    const cell = canvas.getByTestId("custom-shipment-row-801").querySelector("td")!;
    await expect(fireEvent.contextMenu(cell, { button: 2 })).toBe(true);
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId("custom-shipment-row-menu-801")).toBeNull();
  },
};

/**
 * A TAG-FILTERED LIST (`?tag=11`, Sampel VIP: 801 and 804) — Sampel VIP comes off 804 from its row: at the list's re-read
 * 804 no longer carries the picked tag and leaves the list, its open dialog with it.
 */
export const AFilteredListDropsTheRow: Story = {
  name: "Tag filter — the row leaves at the re-read, its dialog with it",
  render: () => <AtSampelVip />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["801", "804"]));

    const popover = await openRowTags(canvas, "804");
    await userEvent.click(popover.getByTestId(`custom-shipment-tag-${TAG.sampelVip}-remove`));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["801"]), { timeout: 4000 });
    await waitFor(() => expect(screen.queryByTestId("custom-shipment-list-tag-popover-804")).toBeNull());
    await expect(customShipmentTagScenario.listTagIds.at(-1)).toEqual([TAG.sampelVip]);
  },
};

/**
 * AN INBOUND RESHIPPING ROW (#901 on the selling list, *Retur Supplier*) — its Tag cell tags it as an outbound row's
 * does: Fragile goes on in place; its page, opened before, opens again with it.
 */
export const InboundRowTagsFromTheRow: Story = {
  name: "Selling — a reshipping row tags from its cell; its page follows",
  beforeEach: (context: StoryContext) => INBOUND_SELLING_META.beforeEach(context),
  render: () => <SellingWithInbound />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "custom-shipment-row-in-901");
    await expect(rowChips(canvas, "901")).toEqual(["Retur Supplier"]);
    await userEvent.click(canvas.getByTestId("custom-shipment-row-in-901"));
    await canvas.findByTestId("inbound-detail-page", {}, { timeout: 4000 });
    await userEvent.click(canvas.getAllByTestId("inbound-back")[0]!);
    await loaded(canvasElement, "custom-shipment-row-in-901");

    const popover = await openRowTags(canvas, "901", { inbound: true });
    await withTheListReReadHeld(async () => {
      await pickTag(popover, TAG.fragile);
      await waitFor(() => expect(rowChips(canvas, "901")).toEqual(["Fragile"]));
      await expect(rowMore(canvas, "901")).toBe("Retur Supplier");
    });
    await expect(customShipmentTagScenario.calls.at(-1)).toEqual({ rpc: "CustomShipmentTagAdd", teamId: 12n, parcelId: 901n, tagId: TAG.fragile });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("custom-shipment-list-tag-popover-901")).toBeNull());

    await withTheParcelReadHeld(async () => {
      await waitFor(() => expect(canvas.getByTestId("custom-shipment-row-in-901")).toHaveStyle({ pointerEvents: "auto" }));
      await userEvent.click(canvas.getByTestId("custom-shipment-row-in-901"));
      const box = await canvas.findByTestId("custom-shipment-tags-box", {}, { timeout: 4000 });
      await waitFor(() => expect(chipNames(box)).toEqual(["Fragile", "Retur Supplier"]));
    });
  },
};

/**
 * ON A PHONE — 803's card draws no chip line and no ✎; held, it opens the row's menu as a sheet, whose *Edit Tags* opens a
 * bottom sheet (the Filter sheet's) holding the same box — the menu's sheet gone; Fragile goes on and the block's line
 * shows it; Selesai closes the sheet; the parcel never opened.
 */
export const PhoneTagsFromABlock: Story = {
  name: "Phone — held, then Edit Tags opens a sheet",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(390);
    await expect(canvas.queryByTestId("custom-shipment-list-tags-803")).toBeNull();
    await expect(canvasElement.querySelectorAll("[data-testid^='custom-shipment-list-tag-edit-']")).toHaveLength(0);

    const sheet = await openRowTags(canvas, "803");
    await waitFor(() => expect(screen.queryByTestId("custom-shipment-row-menu-803")).toBeNull());
    await expect(sheet.getByText("Tags · #803")).toBeVisible();
    await withTheListReReadHeld(async () => {
      await pickTag(sheet, TAG.fragile);
      await waitFor(() => expect(rowChips(canvas, "803")).toEqual(["Fragile"]));
    });
    await expect(sheet.getByTestId(`custom-shipment-tag-${TAG.fragile}`)).toBeVisible();

    await userEvent.click(sheet.getByTestId("custom-shipment-list-tag-done-803"));
    await waitFor(() => expect(screen.queryByTestId("custom-shipment-list-tag-popover-803")).toBeNull());
    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();
    await fitsTheScreen(canvasElement);
  },
};
