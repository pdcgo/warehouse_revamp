import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, besideTheOpenSidebar } from "../../../../.storybook/pageStory";
import { asAdminTeam, asRole } from "../../../../.storybook/sessionScenario";
import { DESKTOP, PHONE, TAG, TAG_VIEWPORTS, customShipmentTagScenario } from "../../../../.storybook/customShipmentTagScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { sellingAt, warehouseAt } from "../../../features/customShipment/storyKit";
import { fitsTheScreen } from "../../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../../lib/userEventStory";

// BOTH CUSTOM-SHIPMENT LISTS — THEIR TAGS (backlog #193, on #192's backend). Custom shipments have a tag list of their own
// (custom-shipments-have-their-own-tag-list) on the order tags' accepted design (the-order-tags-prototype-is-accepted):
// the parcel's tags as chips in a Tags column right before the dates — two chips + `+N`, at most two lines, the system's
// first, purple with a lock — a line of chips in each phone block, and a Tag filter last in the strip: SEVERAL tags, a
// parcel shown when it carries ANY of them, kept in the address and sent as the list's `tag_ids`. The stub's
// CustomShipmentService plays the tags (.storybook/customShipmentTagScenario.ts).
//
// The scene: Toko Melati's parcels — 801 carries Bungkus Ulang (the warehouse's) + Fragile + Sampel VIP, 802 an admin's
// *Cek Gudang*, 804 Sampel VIP, 805 Bungkus Ulang; Toko Kenanga's *Kirim Pagi* (on its 807) is on the one list too, though
// no Melati parcel carries it. Gudang Pusat ships every one but 806.

const Selling = sellingAt("/inventories/custom-shipments");
const Warehouse = warehouseAt("/inventories/custom-shipments");

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/List/Tags",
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

const asWarehouse = () => {
  asTeam(11n)();
  asRole(Role.WAREHOUSE_ADMIN)();
};

async function loaded(canvasElement: HTMLElement, first = "801") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(`custom-shipment-row-${first}`, {}, { timeout: 4000 });
  return canvas;
}

/** The filter controls — inline on a desktop, in the bottom sheet behind Filter on a phone. */
async function filterControls(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const open = canvas.queryByTestId("custom-shipment-filters-open");
  if (!open) return canvas;

  await userEvent.click(open);
  const sheet = await screen.findByTestId("custom-shipment-filters-sheet");
  await waitFor(() => expect(sheet).toBeVisible());
  return within(sheet);
}

/** The Tag filter opened — a click on its field; its options are inline. */
async function openTagFilter(canvasElement: HTMLElement) {
  const controls = await filterControls(canvasElement);
  const field = within(controls.getByTestId("custom-shipment-tag-filter")).getByRole("combobox");
  await userEvent.click(field);
  const first = await screen.findByTestId(`custom-shipment-tag-filter-option-${TAG.cekGudang}`, {}, { timeout: 3000 });
  await waitFor(() => expect(first).toBeVisible());
  return field;
}

const rowIds = (canvasElement: HTMLElement) =>
  [...within(canvasElement).getByTestId("custom-shipments-table").querySelectorAll("[data-testid^='custom-shipment-row-']")]
    .map((el) => el.getAttribute("data-testid")!)
    .filter((id) => /^custom-shipment-row-\d+$/.test(id))
    .map((id) => id.replace("custom-shipment-row-", ""))
    .sort();

const headers = (canvasElement: HTMLElement) =>
  within(within(canvasElement).getByTestId("custom-shipments-table"))
    .getAllByRole("columnheader")
    .map((el) => el.textContent);

const chipNames = (el: HTMLElement) => [...el.querySelectorAll("[data-tag-type]")].map((chip) => chip.textContent);

/**
 * CHIPS ON EVERY ROW — a Tags column after Courier, right before Created: 801's first two chips by name and a `+1` naming
 * Sampel VIP on hover; 802's admin-made *Cek Gudang* purple with a lock; a custom tag plain; a parcel with none draws
 * nothing. The two chips sit on one line (a cell is at most two).
 */
export const SellingChips: Story = {
  name: "Selling — chips on every row, before the dates",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const cols = headers(canvasElement);
    await expect(cols.indexOf("Tags")).toBe(cols.indexOf("Courier") + 1);
    await expect(cols[cols.indexOf("Tags") + 1]).toBe("Created");

    const chips801 = canvas.getByTestId("custom-shipment-list-tags-801");
    await expect(chipNames(chips801)).toEqual(["Bungkus Ulang", "Fragile"]);
    await expect(canvas.getByTestId("custom-shipment-list-tags-801-more")).toHaveTextContent("+1");
    await expect(canvas.getByTestId("custom-shipment-list-tags-801-more")).toHaveAttribute("title", "Sampel VIP");
    await expect(canvas.getByTestId(`custom-shipment-list-tags-801-${TAG.fragile}`)).toHaveAttribute("data-tag-type", "custom");
    await expect(canvas.queryByTestId(`custom-shipment-list-tags-801-${TAG.fragile}-lock`)).toBeNull();

    await expect(canvas.getByTestId(`custom-shipment-list-tags-802-${TAG.cekGudang}`)).toHaveAttribute("data-tag-type", "system");
    await expect(canvas.getByTestId(`custom-shipment-list-tags-802-${TAG.cekGudang}-lock`)).toBeInTheDocument();
    await expect(canvas.getByTestId(`custom-shipment-list-tags-804-${TAG.sampelVip}`)).toHaveTextContent("Sampel VIP");
    // An empty cell draws no chips, and no ✎ either — the row's menu tags the parcel (#207, TagEdit.stories.tsx).
    await expect(canvas.queryByTestId("custom-shipment-list-tags-803")).toBeNull();
    await expect(canvas.getByTestId("custom-shipment-list-tags-cell-803").textContent).toBe("");
    await expect(canvasElement.querySelectorAll("[data-testid^='custom-shipment-list-tag-edit-']")).toHaveLength(0);

    const [a, b] = [...chips801.querySelectorAll("[data-tag-type]")] as HTMLElement[];
    await expect(Math.abs(a!.getBoundingClientRect().top - b!.getBoundingClientRect().top)).toBeLessThan(4);
  },
};

/**
 * ANY OF THE PICKED — the Tag filter, last in the strip after the warehouse's, takes Sampel VIP and then *Cek Gudang*: the
 * parcels carrying either are left (801, 804; then 802 too). Kept in the address (`?tag=11,1`), sent as the list's
 * `tag_ids`, counted by the strip's Hapus Filter; the picks sit as chips in the field.
 */
export const SellingFilter: Story = {
  name: "Selling — filter, several tags, any of them",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const strip = [...canvasElement.querySelectorAll("[data-testid$='-filter']")].map((el) => el.getAttribute("data-testid"));
    await expect(strip.indexOf("custom-shipment-tag-filter")).toBe(strip.indexOf("custom-shipment-warehouse-filter") + 1);

    await openTagFilter(canvasElement);
    await userEvent.click(screen.getByTestId(`custom-shipment-tag-filter-option-${TAG.sampelVip}`));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["801", "804"]));

    await userEvent.click(screen.getByTestId(`custom-shipment-tag-filter-option-${TAG.cekGudang}`));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["801", "802", "804"]));
    await expect(customShipmentTagScenario.listTagIds.at(-1)).toEqual([TAG.sampelVip, TAG.cekGudang]);

    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(`tag=${TAG.sampelVip}%2C${TAG.cekGudang}`));
    await expect(canvas.getByTestId(`custom-shipment-tag-filter-pick-${TAG.sampelVip}`)).toHaveTextContent("Sampel VIP");
    await expect(canvas.getByTestId(`custom-shipment-tag-filter-pick-${TAG.cekGudang}`)).toHaveTextContent("Cek Gudang");
    await expect(canvas.getByTestId("custom-shipment-filters-clear")).toBeVisible();
  },
};

/**
 * THE FILTER OFFERS THE PARCELS' OWN LIST — every team's custom shipment tags (Toko Kenanga's *Kirim Pagi*, *Retur
 * Supplier* on no Melati parcel), the system's first and locked; no order or restock tag (*VIP*, *Barang kurang* —
 * other lists). Typing narrows.
 */
export const TheFilterOffersTheParcelsOwnList: Story = {
  name: "Filter — the parcels' own list, every team's",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const field = await openTagFilter(canvasElement);

    const offered = [...document.querySelectorAll("[data-testid^='custom-shipment-tag-filter-option-']")].map((el) =>
      el.getAttribute("data-testid")!.replace("custom-shipment-tag-filter-option-", ""),
    );
    await expect(offered).toEqual(
      [TAG.cekGudang, TAG.bungkusUlang, TAG.fragile, TAG.kirimPagi, TAG.returSupplier, TAG.sampelVip].map(String),
    );
    await expect(screen.getByTestId(`custom-shipment-tag-filter-option-${TAG.cekGudang}`).querySelector("[data-tag-type='system']")).not.toBeNull();
    await expect(screen.queryByText("Barang kurang")).toBeNull();
    await expect(screen.queryByText("Audit Admin")).toBeNull();

    await userEvent.type(field, "kir", { delay: 40 });
    await waitFor(() => expect(screen.queryByTestId(`custom-shipment-tag-filter-option-${TAG.sampelVip}`)).toBeNull());
    await expect(screen.getByTestId(`custom-shipment-tag-filter-option-${TAG.kirimPagi}`)).toBeVisible();
  },
};

/**
 * OPENED AT `?tag=` A TAG NO MELATI PARCEL CARRIES (Toko Kenanga's *Kirim Pagi*) — the field names it, nothing matches and
 * the empty hint says so; Hapus Filter takes the tag off with the rest.
 */
const AtKirimPagi = sellingAt(`/inventories/custom-shipments?tag=${TAG.kirimPagi}`);

export const OpensFilteredFromTheAddress: Story = {
  name: "Filter — opened from the address, then cleared",
  render: () => <AtKirimPagi />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("custom-shipments-empty", {}, { timeout: 4000 });
    await waitFor(() => expect(canvas.getByTestId(`custom-shipment-tag-filter-pick-${TAG.kirimPagi}`)).toHaveTextContent("Kirim Pagi"));
    await expect(customShipmentTagScenario.listTagIds.at(-1)).toEqual([TAG.kirimPagi]);

    await userEvent.click(canvas.getByTestId("custom-shipment-filters-clear"));
    await canvas.findByTestId("custom-shipment-row-801", {}, { timeout: 4000 });
    await waitFor(() => expect(canvas.getByTestId("location-search")).not.toHaveTextContent("tag="));
    await expect(customShipmentTagScenario.listTagIds.at(-1)).toEqual([]);
  },
};

/**
 * THE WAREHOUSE'S QUEUE — the same Tags column right before Created, after the freight; Toko Kenanga's 807 shows its *Kirim Pagi*; the Tag filter after the kind's narrows the queue
 * (Bungkus Ulang → 801, 805). Tags carry no money: the warehouse reads them whole.
 */
export const WarehouseChipsAndFilter: Story = {
  name: "Warehouse — chips before the dates, and the filter",
  beforeEach: asWarehouse,
  render: () => <Warehouse />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const cols = headers(canvasElement);
    await expect(cols.indexOf("Tags")).toBe(cols.indexOf("Freight") + 1);
    await expect(cols[cols.indexOf("Tags") + 1]).toBe("Created");
    await expect(chipNames(canvas.getByTestId("custom-shipment-list-tags-807"))).toEqual(["Kirim Pagi"]);

    const strip = [...canvasElement.querySelectorAll("[data-testid$='-filter']")].map((el) => el.getAttribute("data-testid"));
    await expect(strip.indexOf("custom-shipment-tag-filter")).toBe(strip.indexOf("custom-shipment-kind-filter") + 1);

    await openTagFilter(canvasElement);
    await userEvent.click(screen.getByTestId(`custom-shipment-tag-filter-option-${TAG.bungkusUlang}`));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["801", "805"]));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(`tag=${TAG.bungkusUlang}`));
  },
};

/** A MONITOR (the admin team, reading Toko Melati) sees the chips and filters by them — the list has no write of its own. */
export const AMonitorReadsAndFilters: Story = {
  name: "Monitor — reads the chips, filters",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(12n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(chipNames(canvas.getByTestId("custom-shipment-list-tags-801"))).toEqual(["Bungkus Ulang", "Fragile"]);
    await expect(canvas.queryByTestId("open-create-custom-shipment")).toBeNull();

    await openTagFilter(canvasElement);
    await userEvent.click(screen.getByTestId(`custom-shipment-tag-filter-option-${TAG.cekGudang}`));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["802"]));
  },
};

/**
 * ON A PHONE — each block draws a line of chips under its status (all three of 801's, wrapping across the block); the Tag
 * filter sits in the Filter sheet with the others; nothing runs past the screen's edge.
 */
export const SellingOnAPhone: Story = {
  name: "Phone — a line of chips per block, the filter in the sheet",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(390);
    await expect(canvas.getByTestId("custom-shipments-table")).toHaveAttribute("data-layout", "phone");
    await expect(chipNames(canvas.getByTestId("custom-shipment-list-tags-801"))).toEqual(["Bungkus Ulang", "Fragile", "Sampel VIP"]);
    await expect(canvas.queryByTestId("custom-shipment-list-tags-803")).toBeNull();
    await fitsTheScreen(canvasElement);

    await openTagFilter(canvasElement);
    await userEvent.click(screen.getByTestId(`custom-shipment-tag-filter-option-${TAG.sampelVip}`));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["801", "804"]));
  },
};

/** THE WAREHOUSE ON A PHONE — the queue's blocks carry their chips too (807's *Kirim Pagi*); nothing runs off. */
export const WarehouseOnAPhone: Story = {
  name: "Phone — the warehouse's blocks",
  globals: PHONE,
  beforeEach: asWarehouse,
  render: () => <Warehouse />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(chipNames(canvas.getByTestId("custom-shipment-list-tags-807"))).toEqual(["Kirim Pagi"]);
    await expect(chipNames(canvas.getByTestId("custom-shipment-list-tags-802"))).toEqual(["Cek Gudang"]);
    await fitsTheScreen(canvasElement);
  },
};

/** The list's table box and the table in it — the table must not be wider than the box it scrolls in. */
function tableFits(canvasElement: HTMLElement) {
  const table = within(canvasElement).getByTestId("custom-shipments-table");
  const box = table.parentElement!;

  return { table: table.scrollWidth, box: box.clientWidth };
}

/**
 * BESIDE THE OPEN SIDEBAR AT 1440 — the selling list with its Tags column fits its box (as the order lists were measured:
 * the-order-tags-prototype-is-accepted, *width*); 801's two chips and `+1` hold one line.
 */
export const SellingFitsBesideTheOpenSidebar: Story = {
  name: "1440 beside the open sidebar — the selling list fits",
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await expect(window.innerWidth).toBe(1440);
    const { table, box } = tableFits(canvasElement);
    await expect(table).toBeLessThanOrEqual(box);
  },
};

/**
 * The warehouse's queue at 1440 beside the open sidebar fits its box: From, Kind, Status and Freight are columns of their
 * own, and the recipient is not in the warehouse's table (the-warehouses-table-has-no-recipient) — it is on the parcel's
 * page.
 */
export const WarehouseFitsBesideTheOpenSidebar: Story = {
  name: "1440 beside the open sidebar — the warehouse's queue fits",
  decorators: [besideTheOpenSidebar],
  beforeEach: asWarehouse,
  render: () => <Warehouse />,
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const { table, box } = tableFits(canvasElement);
    await expect(table).toBeLessThanOrEqual(box);
    await expect(within(canvasElement).queryByTestId("custom-shipment-recipient-801")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
