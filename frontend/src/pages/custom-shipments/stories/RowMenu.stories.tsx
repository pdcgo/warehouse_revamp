import type { Meta, StoryContext, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { customShipmentScenario } from "../../../../.storybook/customShipmentScenario";
import {
  dialogGivesTheFocusBack,
  openRowSheet,
  pickRowMenuItem,
  rightClickRow,
  rowMenuOrder,
} from "../../../components/chrome/rowMenuStory";
import { PHONE, SELLING_META, WAREHOUSE_META, sellingAt, warehouseAt } from "../../../features/customShipment/storyKit";
import { DESKTOP, SELLING_META as INBOUND_SELLING_META, sellingAt as inboundSellingAt } from "../../../features/restockResolution/storyKit";
import { fitsTheScreen } from "../../../features/warehouseTransfer/storyPhone";
import { holdCard, holdForActs } from "../../../lib/holdStory";
import { userEvent } from "../../../lib/userEventStory";
import { loaded } from "./kit";

// BOTH CUSTOM-SHIPMENT LISTS — A ROW'S ACTS ARE ITS MENU (backlog #207,
// a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click). None of a parcel's acts on these lists is the
// team's next step, so no row keeps a button: on a desktop the ⋯ at the row's right end (the Aksi column, back since the
// owner's *"three dot in right is better than right click"*, 2026-12-01) opens its menu, and a RIGHT-CLICK on the row
// opens the same menu at the pointer as a shortcut (no ✎ in the Tag cell). On a phone the same items open as a bottom sheet:
// the team's card is HELD (it draws no ⋯), the warehouse's block has its ⋯.
//
//   the team's list      Ubah Tag · Ubah Ongkir (until the handover) · ── · Batalkan (until picked, red)
//   its inbound rows     Ubah Tag · Ubah Resi · Ubah Harga · ── · Tandai Hilang (red) — by the parcel's step
//   the warehouse queue  Ubah Tag
//   a monitor            nothing — no menu, no ⋯
//
// The menu itself (the pointer, Esc, selected text, the keyboard): components/chrome/RowMenu.stories.tsx; Ubah Tag's
// editor: TagEdit.stories.tsx.

const Selling = sellingAt("/inventories/custom-shipments");
const Warehouse = warehouseAt("/inventories/custom-shipments");
const SellingWithInbound = inboundSellingAt("/inventories/custom-shipments");

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/List/RowMenu",
  component: Selling,
  ...SELLING_META,
  globals: DESKTOP,
  render: () => <Selling />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The colour reads as red — the error tone's foreground, whatever the exact shade. */
const isRed = (el: HTMLElement) => {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(el).color.match(/\d+/g) ?? []).map(Number);
  return r > 150 && r > g * 1.5 && r > b * 1.5;
};

const headers = (canvasElement: HTMLElement) => [...canvasElement.querySelectorAll("thead th")].map((th) => th.textContent?.trim());

/**
 * THE TEAM'S ROW — a right-click on 802 opens *Parcel #802* at the pointer: Ubah Tag, Ubah Ongkir. The parcel does not
 * open. Every row ends with its ⋯ in the Actions column (after Created); no Tag cell carries a ✎.
 */
export const SellingRightClick: Story = {
  name: "Selling — the ⋯ opens the row's menu, a right-click nothing",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(headers(canvasElement).slice(-2)).toEqual(["Created", "Actions"]);
    const last = [...canvas.getByTestId("custom-shipment-row-802").querySelectorAll("td")].at(-1)!;
    await expect(last.contains(canvas.getByTestId("custom-shipment-actions-802"))).toBe(true);
    await expect(canvasElement.querySelectorAll("[data-testid^='custom-shipment-list-tag-edit-']")).toHaveLength(0);

    const { menu, x, y } = await rightClickRow(canvas.getByTestId("custom-shipment-row-802"), "custom-shipment-row-menu-802");
    await expect(within(menu).getByTestId("custom-shipment-row-menu-802-title")).toHaveTextContent("Parcel #802");
    await expect(rowMenuOrder(menu)).toEqual([
      "custom-shipment-row-menu-802-title",
      "custom-shipment-action-edit-tags-802",
      "custom-shipment-action-edit-cost-802",
    ]);
    // Under the ⋯: the menu's top-right at the ⋯'s bottom-right (a right-click opened nothing — the helper pins it).
    await waitFor(() => {
      const box = menu.getBoundingClientRect();
      expect(Math.abs(box.right - x)).toBeLessThanOrEqual(8);
      expect(box.top - y).toBeGreaterThanOrEqual(-1);
      expect(box.top - y).toBeLessThanOrEqual(12);
    });
    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();
  },
};

/** UBAH ONGKIR FROM THE MENU opens today's dialog (the account and the cost); Cancel closes it — the parcel never opened. */
export const SellingEditCost: Story = {
  name: "Selling — Ubah Ongkir opens its dialog",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { menu } = await rightClickRow(canvas.getByTestId("custom-shipment-row-802"), "custom-shipment-row-menu-802");
    await pickRowMenuItem(menu, "custom-shipment-action-edit-cost-802");

    const amount = await screen.findByTestId("custom-shipment-cost-amount", {}, { timeout: 3000 });
    await waitFor(() => expect(amount).toBeVisible(), { timeout: 5000 });
    await expect(screen.getByRole("alertdialog")).toHaveTextContent("#802");
    await userEvent.click(screen.getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("custom-shipment-cost-amount")).toBeNull());
    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();
    await expect(customShipmentScenario.calls.filter((c) => c.rpc === "CustomShipmentCostSet")).toHaveLength(0);
  },
};

/** BATALKAN — last on 801's menu, after a rule, in red; it opens the cancel's confirm (the write: *a row cancels from its menu*, below). */
export const SellingCancelIsLastAndRed: Story = {
  name: "Selling — Batalkan last, red, after a rule",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { menu } = await rightClickRow(canvas.getByTestId("custom-shipment-row-801"), "custom-shipment-row-menu-801");
    await expect(rowMenuOrder(menu)).toEqual([
      "custom-shipment-row-menu-801-title",
      "custom-shipment-action-edit-tags-801",
      "custom-shipment-action-edit-cost-801",
      "custom-shipment-row-menu-801-rule",
      "custom-shipment-action-cancel-801",
    ]);
    await expect(isRed(within(menu).getByTestId("custom-shipment-action-cancel-801"))).toBe(true);
    await expect(isRed(within(menu).getByTestId("custom-shipment-action-edit-tags-801"))).toBe(false);

    await pickRowMenuItem(menu, "custom-shipment-action-cancel-801");
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();
  },
};

// THE ROW'S ⋯ OFFERS WHAT THE STEP ALLOWS (sellingActions), after Ubah Tag: a requested parcel — Edit Shipping Cost, whoever
// pays, then Cancel, last after a rule; a picked one — Edit Shipping Cost (no cancel once the goods are in the basket); a
// handed-over one — Ubah Tag alone.
export const EachRowOffersWhatItsStepAllows: Story = {
  name: "Selling — each row offers what its step allows",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const order = async (id: string) => {
      const { menu } = await rightClickRow(canvas.getByTestId(`custom-shipment-row-${id}`), `custom-shipment-row-menu-${id}`);
      const ids = rowMenuOrder(menu);
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByTestId(`custom-shipment-row-menu-${id}`)).toBeNull());
      return ids;
    };

    await expect(await order("801")).toEqual([
      "custom-shipment-row-menu-801-title",
      "custom-shipment-action-edit-tags-801",
      "custom-shipment-action-edit-cost-801",
      "custom-shipment-row-menu-801-rule",
      "custom-shipment-action-cancel-801",
    ]);
    await expect(await order("802")).toEqual([
      "custom-shipment-row-menu-802-title",
      "custom-shipment-action-edit-tags-802",
      "custom-shipment-action-edit-cost-802",
    ]);
    await expect(await order("804")).toEqual(["custom-shipment-row-menu-804-title", "custom-shipment-action-edit-tags-804"]);
  },
};

// A CANCEL FROM THE ROW'S MENU — the server's write, and the list re-reads: 801 moves to Cancelled where it stands.
export const ARowCancelsFromItsMenu: Story = {
  name: "Selling — a row cancels from its menu",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const { menu } = await rightClickRow(canvas.getByTestId("custom-shipment-row-801"), "custom-shipment-row-menu-801");
    await pickRowMenuItem(menu, "custom-shipment-action-cancel-801");
    await userEvent.click(await screen.findByTestId("confirm-action"));

    await waitFor(() =>
      expect(within(canvas.getByTestId("custom-shipment-row-801")).getByTestId("custom-shipment-status-cancelled")).toBeVisible(),
    );
    await expect(customShipmentScenario.calls.filter((c) => c.rpc === "CustomShipmentCancel").map((c) => c.req)).toEqual([
      expect.objectContaining({ teamId: 12n, id: 801n }),
    ]);
  },
};

/** THE WAREHOUSE'S QUEUE — a row's menu holds Ubah Tag alone (the team's acts are the team's), from its ⋯ or a right-click. */
export const WarehouseRightClick: Story = {
  name: "Warehouse — the row's menu holds Ubah Tag",
  beforeEach: WAREHOUSE_META.beforeEach,
  render: () => <Warehouse />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(headers(canvasElement).at(-1)).toBe("Actions");
    const dots = await openRowSheet(canvas.getByTestId("custom-shipment-actions-807"), "custom-shipment-row-menu-807");
    await expect(rowMenuOrder(dots)).toEqual(["custom-shipment-row-menu-807-title", "custom-shipment-action-edit-tags-807"]);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("custom-shipment-row-menu-807")).toBeNull());
    const { menu } = await rightClickRow(canvas.getByTestId("custom-shipment-row-807"), "custom-shipment-row-menu-807");
    await expect(rowMenuOrder(menu)).toEqual(["custom-shipment-row-menu-807-title", "custom-shipment-action-edit-tags-807"]);
    await expect(canvas.queryByTestId("custom-shipment-warehouse-page")).toBeNull();
  },
};

/**
 * AN INBOUND ROW (#901, on its way) — no button left on the row (its Aksi cell went with the column); its menu: Ubah Tag,
 * Ubah Resi, Ubah Harga, then Tandai Hilang last in red after a rule. Ubah Resi opens today's dialog; the parcel's page
 * never opened. #902 (arrived): Ubah Tag, Ubah Harga.
 */
export const InboundRightClick: Story = {
  name: "Selling — a reshipping row's menu",
  beforeEach: (context: StoryContext) => INBOUND_SELLING_META.beforeEach(context),
  render: () => <SellingWithInbound />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "custom-shipment-row-in-901");
    const row = canvas.getByTestId("custom-shipment-row-in-901");
    await expect(row.querySelectorAll("[data-testid^='inbound-action-']")).toHaveLength(0);
    await expect(row.querySelectorAll("td")).toHaveLength(headers(canvasElement).length);
    // Its ⋯ ends the row, in the list's Actions column, under its old id.
    await expect([...row.querySelectorAll("td")].at(-1)!.contains(within(row).getByTestId("inbound-actions-901"))).toBe(true);

    const { menu } = await rightClickRow(row, "custom-shipment-row-menu-901");
    await expect(rowMenuOrder(menu)).toEqual([
      "custom-shipment-row-menu-901-title",
      "custom-shipment-action-edit-tags-901",
      "inbound-action-edit-resi-901",
      "inbound-action-edit-prices-901",
      "custom-shipment-row-menu-901-rule",
      "inbound-action-mark-lost-901",
    ]);
    await expect(isRed(within(menu).getByTestId("inbound-action-mark-lost-901"))).toBe(true);
    await pickRowMenuItem(menu, "inbound-action-edit-resi-901");
    const input = await screen.findByTestId("inbound-resi-input", {}, { timeout: 3000 });
    await waitFor(() => expect(input).toBeVisible(), { timeout: 5000 });
    await userEvent.click(screen.getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("inbound-resi-input")).toBeNull());
    await expect(canvas.queryByTestId("inbound-detail-page")).toBeNull();

    const arrived = await rightClickRow(canvas.getByTestId("custom-shipment-row-in-902"), "custom-shipment-row-menu-902");
    await expect(rowMenuOrder(arrived.menu)).toEqual([
      "custom-shipment-row-menu-902-title",
      "custom-shipment-action-edit-tags-902",
      "inbound-action-edit-prices-902",
    ]);
  },
};

/**
 * ON A PHONE — a HELD card opens the row's menu as a bottom sheet named *Parcel #801*: Ubah Tag, Ubah Ongkir, a rule,
 * Batalkan in red; Batalkan opens its confirm; the parcel never opened.
 */
export const PhoneSellingSheet: Story = {
  name: "Phone — a held card opens its acts",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(390);
    const sheet = await holdForActs(canvas.getByTestId("custom-shipment-row-801"), "custom-shipment-row-menu-801");
    await expect(within(sheet).getByTestId("custom-shipment-row-menu-801-title")).toHaveTextContent("Parcel #801");
    await expect(rowMenuOrder(sheet)).toEqual([
      "custom-shipment-row-menu-801-title",
      "custom-shipment-action-edit-tags-801",
      "custom-shipment-action-edit-cost-801",
      "custom-shipment-row-menu-801-rule",
      "custom-shipment-action-cancel-801",
    ]);
    await expect(isRed(within(sheet).getByTestId("custom-shipment-action-cancel-801"))).toBe(true);

    await pickRowMenuItem(sheet, "custom-shipment-action-cancel-801");
    await waitFor(() => expect(screen.getByTestId("confirm-action")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();
    await userEvent.click(screen.getByTestId("confirm-dismiss"));
    await waitFor(() => expect(screen.queryByTestId("confirm-action")).toBeNull());
    // A click in the dialog stopped at the card — it never opened the parcel either.
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();
    await fitsTheScreen(canvasElement);
  },
};

/** ON A PHONE, THE WAREHOUSE'S BLOCK gets a ⋯ too — its sheet holds Ubah Tag alone. */
export const PhoneWarehouseSheet: Story = {
  name: "Phone — the warehouse's ⋯ holds Ubah Tag",
  globals: PHONE,
  beforeEach: WAREHOUSE_META.beforeEach,
  render: () => <Warehouse />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const sheet = await openRowSheet(canvas.getByTestId("custom-shipment-actions-807"), "custom-shipment-row-menu-807");
    await expect(rowMenuOrder(sheet)).toEqual(["custom-shipment-row-menu-807-title", "custom-shipment-action-edit-tags-807"]);
    await expect(canvas.queryByTestId("custom-shipment-warehouse-page")).toBeNull();
  },
};

/** ON A PHONE, AN INBOUND CARD held opens the same items as the desktop row's menu. */
export const PhoneInboundSheet: Story = {
  name: "Phone — a reshipping card held",
  globals: PHONE,
  beforeEach: (context: StoryContext) => INBOUND_SELLING_META.beforeEach(context),
  render: () => <SellingWithInbound />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "custom-shipment-row-in-901");
    const block = canvas.getByTestId("custom-shipment-row-in-901");
    await expect(block.querySelectorAll("[data-testid^='inbound-action-']")).toHaveLength(0);
    const sheet = await holdForActs(block, "custom-shipment-row-menu-901");
    await expect(rowMenuOrder(sheet)).toEqual([
      "custom-shipment-row-menu-901-title",
      "custom-shipment-action-edit-tags-901",
      "inbound-action-edit-resi-901",
      "inbound-action-edit-prices-901",
      "custom-shipment-row-menu-901-rule",
      "inbound-action-mark-lost-901",
    ]);
    await expect(canvas.queryByTestId("inbound-detail-page")).toBeNull();
  },
};

/** A MONITOR ON A PHONE (the admin team reading Toko Melati) — nothing it may do: a hold opens no sheet, and no line offers one. */
export const MonitorPhoneHasNoDots: Story = {
  name: "Monitor — a held card opens nothing",
  globals: PHONE,
  beforeEach: () => {
    asAdminTeam()();
    asTeam(12n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("custom-shipments-table")).toHaveAttribute("data-layout", "phone");
    await expect(canvas.queryByTestId("custom-shipments-hold-hint")).toBeNull();
    await holdCard(canvas.getByTestId("custom-shipment-row-801"));
    await expect(screen.queryByTestId("custom-shipment-row-menu-801")).toBeNull();
  },
};

/**
 * UBAH ONGKIR GIVES THE FOCUS BACK TO THE ⋯ — every time (#234). 802's ⋯ → *Edit Cost*, then Esc, three times over with
 * the pointer left where the item was: each time the focus is back on the row's ⋯ once the dialog has gone, never on the
 * page. (The closing menu's own queued refocus could take the focus back into the menu as the dialog opened; the dialog
 * then returned it to the menu, gone by then — the TagEdit story's *after Edit Cost: focus on BODY* flake. Fixed once in
 * RowMenu since #240: the closing menu lets go of the focus.)
 */
export const EditCostGivesTheFocusBack: Story = {
  name: "Desktop — Ubah Ongkir gives the focus back to the ⋯, again and again",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("custom-shipment-row-802"), "custom-shipment-row-menu-802", "custom-shipment-action-edit-cost-802");
    await expect(canvas.queryByTestId("custom-shipment-detail-page")).toBeNull();
  },
};

/**
 * AN INBOUND ROW'S UBAH RESI GIVES THE FOCUS BACK TO ITS ⋯ — every time (#240): 901's ⋯ → Ubah Resi, then Esc, three
 * times over with the pointer left where the item was; the focus is back on the inbound row's ⋯ each time.
 */
export const InboundEditResiGivesTheFocusBack: Story = {
  name: "Selling — a reshipping row's Ubah Resi gives the focus back to the ⋯",
  beforeEach: (context: StoryContext) => INBOUND_SELLING_META.beforeEach(context),
  render: () => <SellingWithInbound />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "custom-shipment-row-in-901");
    await dialogGivesTheFocusBack(canvas.getByTestId("custom-shipment-row-in-901"), "custom-shipment-row-menu-901", "inbound-action-edit-resi-901");
  },
};
