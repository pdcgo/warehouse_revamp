import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, screen, waitFor, within } from "storybook/test";

import { orderShopFixScenario } from "../../../.storybook/orderShopStub";
import { LocationProbe, asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { DESKTOP, PHONE, TAG_VIEWPORTS } from "../../../.storybook/orderTagScenario";
import { asAdminTeam, asPlatformOnly, withOrderStatus } from "../../../.storybook/sessionScenario";
import { addShopForStory, setShopWriter } from "../../../.storybook/shopStub";
import { layerHears } from "../../components/chrome/layerStory";
import {
  dialogGivesTheFocusBack,
  layerTakesTheFocus,
  menuHearsOutside,
  nextFrame,
  openRowSheet,
  pickRowMenuItem,
  rowMenuOrder,
} from "../../components/chrome/rowMenuStory";
import { toaster } from "../../components/feedback/Toaster";
import { toastSays } from "../../components/feedback/toastStory";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../lib/userEventStory";
import { OrdersPage } from "./index";

// THE SELLER'S ORDER LIST — UBAH TOKO FROM THE ROW (backlog #204, an-orders-shop-is-fixed-from-the-list-row; since #208 from
// the row's MENU, a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click: no ✎ in the Toko cell). *Ubah Toko*
// is an item of the row's ⋯ menu (a phone's ⋯ sheet) wherever the order page offers it (the order's selling
// team, a writer, in every status since #211 — `mayFixOrderShop`); it opens the order page's own editor
// (features/orders/ChangeShopEditor) in a popover under the row's Toko cell — a bottom sheet on a phone, as #202's row tag
// edit: pick the shop, *Lanjut*, the confirm naming both, *Ubah Toko* — the same OrderShopUpdate
// (.storybook/orderShopStub.ts), after which the list re-reads and the row reads the new shop.
//
// The scene: Toko Melati (12). 106 (SP-2409-8877, Melati Official on Shopee) and 108 (TK-88120411, Melati Store, the
// team's only Tokopedia shop) are shipping; 101/102 pending, 103/104/109 processed, 105 packed, 107 cancelled. Each story
// that picks adds a second Shopee shop, as the order page's ShopFix stories do.
//
// The first stories only read (the screenshots come from them); the two `Writes:` stories at the end send the fix.

const SELLER = 12n;
const SECOND_SHOPEE = { id: 26n, teamId: SELLER, name: "Melati Shopee Kedua", shopCode: "MEL-SH2", marketplace: Marketplace.SHOPEE };
const ONLY_61 = { id: 27n, teamId: SELLER, name: "Melati Shopee Grosir", shopCode: "MEL-SH3", marketplace: Marketplace.SHOPEE };

const FIXABLE_ROWS = [106n, 108n];
const CANCELLED_ROW = 107n;

const routes = [
  {
    path: "/orders",
    element: (
      <>
        <OrdersPage />
        <LocationProbe hidden />
      </>
    ),
  },
  marker("/orders/:orderId", "at-order-detail"),
];

const Routed = routedPage(routes, "/orders");

const meta = {
  title: "Pages/Selling/Orders/List/ShopFix",
  component: OrdersPage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: TAG_VIEWPORTS } },
  beforeEach: () => {
    toaster.remove();
    asTeam(SELLER)();
  },
  globals: DESKTOP,
  render: () => <Routed />,
} satisfies Meta<typeof OrdersPage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("order-row-106", {}, { timeout: 4000 });
  return canvas;
}

/** `orderId`'s row menu — its ⋯: a dropdown on a desktop, a bottom sheet on a phone. */
async function openMenu(canvasElement: HTMLElement, orderId: bigint, phone = false) {
  const canvas = await loaded(canvasElement);
  const menuId = `order-menu-${orderId}`;
  void phone; // the same ⋯ on both shells — a dropdown or a sheet

  return openRowSheet(canvas.getByTestId(`order-actions-${orderId}`), menuId);
}

/**
 * *Ubah Toko* picked from `orderId`'s row menu, and its popover (or sheet) once it is on screen, its shop has loaded and
 * it hears what comes next — it holds the focus and its dismissable layer has armed (`layerHears`): another row's ⋯ or
 * an Esc before that is not heard, and it stays open (#382). The phone's sheet held no focus until #385.
 */
async function openFix(canvasElement: HTMLElement, orderId: bigint, phone = false) {
  const canvas = await loaded(canvasElement);
  const menu = await openMenu(canvasElement, orderId, phone);
  await pickRowMenuItem(menu, `order-changeShop-${orderId}`);
  const box = await screen.findByTestId(`order-row-change-shop-popover-${orderId}`, {}, { timeout: 3000 });
  await waitFor(() => expect(box).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(within(box).getByTestId("change-shop-current")).toBeInTheDocument(), { timeout: 4000 });
  await layerHears(box);
  return { canvas, box, popover: within(box) };
}

/**
 * The open sheet (or popover) once its picker has its shops — the picker draws its field afresh the moment they land
 * (ShopSelect's `key`), the options then in the DOM, still closed — and it STILL holds the focus: a field the focus had
 * started on was thrown away with it, and the focus fell to the page or to the row's ⋯ behind the sheet (#385).
 */
async function stillHoldsTheFocus(sheet: HTMLElement) {
  await waitFor(() => expect(within(sheet).getAllByTestId(/^shop-select-option-/).length).toBeGreaterThan(0), { timeout: 4000 });
  await menuHearsOutside();
  const at = document.activeElement;
  await expect(sheet.contains(at), `focus on ${at?.tagName} ${at?.getAttribute("data-testid") ?? ""}`).toBe(true);
}

/** The picker opened inside the popover, and `shopId` picked from it — its options are inline, inside the popover
 * (the page's shop filter draws the same option ids, so never `screen`). */
async function pick(popover: ReturnType<typeof within>, shopId: bigint) {
  await userEvent.click(popover.getByTestId("shop-select"));
  const option = await popover.findByTestId(`shop-select-option-${shopId}`);
  await waitFor(() => expect(option).toBeVisible(), { timeout: 5000 });
  await userEvent.click(option);
  await waitFor(() => expect(popover.getByTestId("change-shop-next")).toBeEnabled());
}

const closeMenu = async (menuId: string) => {
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByTestId(menuId)).toBeNull(), { timeout: 5000 });
};

/**
 * UBAH TOKO IS WHERE THE ORDER PAGE OFFERS IT — `mayFixOrderShop`, since #211 in every status (the owner's "C" on
 * an-orders-shop-is-fixed-and-counted-on-the-day): the shipping rows', a pending, a packed and the cancelled row's menus
 * all lead with it (a correction, before the moves). No ✎ in any Toko cell (#208), and the shop is drawn on every row.
 * The list asks no shop read of its own for it (the popover's reads start only when it opens).
 */
export const ShippedRowsCarryThePencil: Story = {
  name: "Every row offers Ubah Toko in the menu, no pencil anywhere",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // The ✎ went (#208): no cell carries it.
    await expect(canvas.queryByTestId(/^order-row-change-shop-\d+$/)).toBeNull();

    for (const id of [...FIXABLE_ROWS, 101n, 105n, CANCELLED_ROW]) {
      const menu = await openMenu(canvasElement, id);
      const changeShop = within(menu).getByTestId(`order-changeShop-${id}`);
      await expect(changeShop).toHaveTextContent("Change Shop");
      await expect(changeShop.querySelector("svg")).not.toBeNull();
      // First after the title: a correction comes before the moves.
      await expect(rowMenuOrder(menu).slice(0, 2)).toEqual([`order-menu-${id}-title`, `order-changeShop-${id}`]);
      await closeMenu(`order-menu-${id}`);
      await expect(within(canvas.getByTestId(`order-row-${id}`)).getByTestId("shop-item-name")).toBeVisible();
    }
    await expect(screen.queryByTestId(/^order-row-change-shop-popover-/)).toBeNull();
  },
};

/** Ubah Toko opens the pick step under the row's Toko cell: *Ubah Toko*, the order's reference, the shop now, Lanjut off. */
export const ThePencilOpensThePickStep: Story = {
  name: "Ubah Toko opens the pick step under the Toko cell",
  beforeEach: () => {
    withOrderStatus(106n, OrderStatus.SHIPPED)();
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    const { canvas, box, popover } = await openFix(canvasElement, 106n);

    await expect(popover.getByText("Change Shop")).toBeVisible();
    await expect(popover.getByTestId("order-row-change-shop-ref-106")).toHaveTextContent("Order SP-2409-8877");
    await expect(popover.getByTestId("change-shop-current")).toHaveTextContent("Melati Official");
    await expect(popover.getByTestId("change-shop-hint")).toHaveTextContent("Only this team's Shopee shops that you may write.");
    await expect(popover.getByTestId("shop-select")).toHaveValue("");
    await expect(popover.getByTestId("change-shop-next")).toBeDisabled();

    // Anchored to the Toko cell: under it, from its start — not at the pointer, not under the menu.
    const cell = canvas.getByTestId("order-shop-fix-anchor-106").closest("td")!.getBoundingClientRect();
    await waitFor(() => {
      const rect = box.getBoundingClientRect();
      expect(rect.top).toBeGreaterThanOrEqual(cell.bottom - 1);
      expect(Math.abs(rect.left - cell.left)).toBeLessThan(24);
    });
  },
};

/** Lanjut asks to confirm, naming both shops — the order page's sentence; Kembali goes back to the pick. */
export const LanjutNamesBothShops: Story = {
  name: "Lanjut names both shops",
  beforeEach: () => {
    withOrderStatus(106n, OrderStatus.SHIPPED)();
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    const { popover } = await openFix(canvasElement, 106n);
    await pick(popover, SECOND_SHOPEE.id);
    await userEvent.click(popover.getByTestId("change-shop-next"));

    await expect(popover.getByTestId("change-shop-confirm-text")).toHaveTextContent(
      "Move order #106 from Melati Official to Melati Shopee Kedua?",
    );
    await expect(popover.getByTestId("change-shop-save")).toBeEnabled();
    await expect(popover.getByTestId("change-shop-back")).toBeVisible();
    // Nothing was sent.
    await expect(orderShopFixScenario.last).toBeUndefined();
  },
};

/**
 * THE ⋯, THE ITEM AND THE POPOVER NEVER OPEN THE ORDER (the row's click does): the menu, *Ubah Toko*, the popover's
 * title, its picker and its × leave the list where it was — and the row itself still opens the order.
 */
export const ThePencilNeverOpensTheOrder: Story = {
  name: "Menu item and popover never open the order",
  beforeEach: () => {
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    const { canvas, popover } = await openFix(canvasElement, 106n);
    await expect(canvas.queryByTestId("at-order-detail")).toBeNull();

    await userEvent.click(popover.getByText("Change Shop"));
    await userEvent.click(popover.getByTestId("shop-select"));
    await waitFor(() => expect(popover.getByTestId(`shop-select-option-${SECOND_SHOPEE.id}`)).toBeVisible(), { timeout: 5000 });
    await userEvent.click(popover.getByTestId(`shop-select-option-${SECOND_SHOPEE.id}`));
    await expect(canvas.queryByTestId("at-order-detail")).toBeNull();

    await userEvent.click(popover.getByTestId("order-row-change-shop-close-106"));
    await waitFor(() => expect(screen.queryByTestId("order-row-change-shop-popover-106")).not.toBeInTheDocument());
    await expect(canvas.queryByTestId("at-order-detail")).toBeNull();
    await expect(canvas.getByTestId("orders-table")).toBeInTheDocument();

    // The control: the row's own click opens the order.
    await userEvent.click(canvas.getByTestId("open-order-106"));
    await canvas.findByTestId("at-order-detail");
  },
};

/** A monitor (the admin team reading Toko Melati) gets the shop alone on every row — no item, no menu, no button. */
export const MonitorHasNoPencil: Story = {
  name: "Monitor: no Ubah Toko, no menu",
  beforeEach: asAdminTeam(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const row = canvas.getByTestId("order-row-106");

    await expect(within(row).getByTestId("shop-item-name")).toHaveTextContent("Melati Official");
    await expect(canvas.queryByTestId(/^order-row-change-shop-/)).toBeNull();
    // Nothing to offer, so the row is handed back untouched: no ⋯, no menu, no button.
    await expect(canvas.queryByTestId(/^order-actions-/)).toBeNull();
    await expect(canvas.queryByTestId(/^order-step-/)).toBeNull();
  },
};

/** The root team's list leads with Tim, not Toko: its menu acts as the row's selling team, but offers no Ubah Toko. */
export const RootTeamHasNoPencil: Story = {
  name: "Root team: no Ubah Toko on the Tim column",
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [])();
    asTeam(1n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(within(canvas.getByTestId("order-row-106")).queryByTestId("shop-item-name")).toBeNull();
    await expect(canvas.queryByTestId(/^order-row-change-shop-/)).toBeNull();
    const menu = await openMenu(canvasElement, 106n);
    await expect(within(menu).getByTestId("order-ship-106")).toBeVisible();
    await expect(within(menu).queryByTestId("order-changeShop-106")).toBeNull();
  },
};

/** Batal and × close the popover and drop the pick: the next opening starts at an empty pick, Lanjut off. */
export const BatalDropsThePick: Story = {
  name: "Batal drops the pick",
  beforeEach: () => {
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    let { popover } = await openFix(canvasElement, 106n);
    await pick(popover, SECOND_SHOPEE.id);
    await userEvent.click(popover.getByTestId("order-row-change-shop-cancel-106"));
    await waitFor(() => expect(screen.queryByTestId("order-row-change-shop-popover-106")).not.toBeInTheDocument());

    ({ popover } = await openFix(canvasElement, 106n));
    await expect(popover.getByTestId("shop-select")).toHaveValue("");
    await expect(popover.getByTestId("change-shop-next")).toBeDisabled();

    // Picked and confirmed, then ×: the next opening is back at an empty pick too.
    await pick(popover, SECOND_SHOPEE.id);
    await userEvent.click(popover.getByTestId("change-shop-next"));
    await expect(popover.getByTestId("change-shop-confirm-text")).toBeVisible();
    await userEvent.click(popover.getByTestId("order-row-change-shop-close-106"));
    await waitFor(() => expect(screen.queryByTestId("order-row-change-shop-popover-106")).not.toBeInTheDocument());

    ({ popover } = await openFix(canvasElement, 106n));
    await expect(popover.queryByTestId("change-shop-confirm-text")).toBeNull();
    await expect(popover.getByTestId("shop-select")).toHaveValue("");
    await expect(orderShopFixScenario.last).toBeUndefined();
  },
};

/**
 * ONLY WHAT THE SERVER TAKES: a CS (Budi, 62) is offered the order's marketplace's shops granted them — the second Shopee
 * shop, not the one granted to Ani alone, nor Melati Store (Tokopedia) or Melati Grosir (Lazada).
 */
export const OnlySameMarketplaceWritableShops: Story = {
  name: "Only same-marketplace writable shops are offered",
  beforeEach: () => {
    addShopForStory(SECOND_SHOPEE, [62n]);
    addShopForStory(ONLY_61, [61n]);
    setShopWriter(62n);
  },
  play: async ({ canvasElement }) => {
    const { popover } = await openFix(canvasElement, 106n);

    await userEvent.click(popover.getByTestId("shop-select"));
    await waitFor(() => expect(popover.getByTestId(`shop-select-option-${SECOND_SHOPEE.id}`)).toBeVisible(), { timeout: 5000 });
    await expect(popover.getByTestId("shop-select-option-21")).toBeVisible();
    await expect(popover.queryByTestId(`shop-select-option-${ONLY_61.id}`)).toBeNull();
    await expect(popover.queryByTestId("shop-select-option-22")).toBeNull();
    await expect(popover.queryByTestId("shop-select-option-23")).toBeNull();
  },
};

/** No shop to pick — a CS granted no Tokopedia shop, on 108 (Melati Store): the picker's empty state, Lanjut off. */
export const NoShopToPick: Story = {
  name: "No shop to pick: the empty picker, Lanjut off",
  beforeEach: () => {
    setShopWriter(62n);
  },
  play: async ({ canvasElement }) => {
    const { popover } = await openFix(canvasElement, 108n);

    await expect(popover.getByTestId("change-shop-current")).toHaveTextContent("Melati Store");
    await waitFor(() => expect(popover.getByTestId("shop-select")).toHaveAttribute("placeholder", "No Tokopedia shops"), { timeout: 4000 });
    await expect(popover.getByTestId("change-shop-next")).toBeDisabled();
  },
};

/** One popover at a time: Ubah Toko on another row closes the first (heard once the first has armed — `openFix`, #382). */
export const OnePopoverAtATime: Story = {
  name: "One popover open at a time",
  play: async ({ canvasElement }) => {
    await openFix(canvasElement, 106n);
    await openFix(canvasElement, 108n);

    await waitFor(() => expect(screen.queryByTestId("order-row-change-shop-popover-106")).not.toBeInTheDocument());
    await expect(screen.getAllByTestId(/^order-row-change-shop-popover-/)).toHaveLength(1);
  },
};

/**
 * A click whose press and release both land before the next frame — a person's click on a loaded PC, its frames late:
 * pointerdown, mousedown, pointerup, mouseup and click on `el`, at its centre, in one go.
 */
function clickWithinOneFrame(el: HTMLElement) {
  const rect = el.getBoundingClientRect();
  const at = { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true };
  fireEvent.pointerDown(el, { ...at, buttons: 1 });
  fireEvent.mouseDown(el, { ...at, buttons: 1 });
  fireEvent.pointerUp(el, at);
  fireEvent.mouseUp(el, at);
  fireEvent.click(el, at);
}

/**
 * ONE POPOVER AT A TIME WHEN THE ⋯ IS PRESSED AND RELEASED WITHIN ONE FRAME — a person's click on a loaded PC, its next
 * frame late (#419): 106's popover hears the press outside in the same frame as 108's menu asks to join zag's layer
 * stack. The browser runs the microtasks after each frame callback, so the popover — closed through React — has left the
 * stack before the menu joins it, and the menu stays open: its *Ubah Toko* opens 108's popover, and 106's is gone. (Were
 * the popover still on the stack, zag would shut the menu above it as its child as it left — the story above went red 9
 * of 9 that way under the batched late-frame probe, which ran a frame's callbacks without those microtasks.)
 */
export const OnePopoverAtATimeInOneFrame: Story = {
  name: "One popover open at a time — the ⋯ clicked within one frame",
  play: async ({ canvasElement }) => {
    await openFix(canvasElement, 106n);
    clickWithinOneFrame(screen.getByTestId("order-actions-108"));

    const menu = await screen.findByTestId("order-menu-108", {}, { timeout: 3000 });
    // 106's popover leaves in a frame (zag's presence) and 108's menu takes the focus in one: each frame first, then the
    // clock (#437, as the kits since #428).
    const popover106 = () => screen.queryByTestId("order-row-change-shop-popover-106");
    if (popover106() !== null) await nextFrame();
    await waitFor(() => expect(popover106()).not.toBeInTheDocument(), { timeout: 5000 });
    await layerTakesTheFocus(menu);
    // Two frames and a task on, the menu is still open: the popover left the stack before the menu joined it.
    await menuHearsOutside();
    await expect(menu).toHaveAttribute("data-state", "open");

    await pickRowMenuItem(menu, "order-changeShop-108");
    const box = await screen.findByTestId("order-row-change-shop-popover-108", {}, { timeout: 3000 });
    await waitFor(() => expect(box).toBeVisible(), { timeout: 5000 });
    await expect(screen.getAllByTestId(/^order-row-change-shop-popover-/)).toHaveLength(1);
  },
};

/**
 * A PHONE (390 px): the row's ⋯ opens the menu as a bottom sheet instead of a dropdown; its *Ubah Toko* opens
 * the editor as a bottom sheet — #202's choice for its row tag edit — whole inside the screen.
 */
export const PhoneOpensASheet: Story = {
  name: "Phone: the ⋯ sheet's Ubah Toko opens a sheet inside 390",
  globals: PHONE,
  beforeEach: () => {
    withOrderStatus(106n, OrderStatus.SHIPPED)();
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    await expect(window.innerWidth).toBeLessThanOrEqual(400);
    const { box, popover } = await openFix(canvasElement, 106n, true);

    await waitFor(() => {
      const rect = box.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(0);
      expect(rect.right).toBeLessThanOrEqual(window.innerWidth + 0.5);
      expect(rect.bottom).toBeLessThanOrEqual(window.innerHeight + 0.5);
    });
    await expect(popover.getByTestId("shop-select")).toBeVisible();
    await expect(popover.getByTestId("change-shop-next")).toBeDisabled();
  },
};

/**
 * Writes: THE FIX FROM THE ROW — a shipped order (customer service sets the statuses after handover, so a paid order can
 * still read shipped): pick, Lanjut, the confirm, Ubah Toko → the same OrderShopUpdate as the order page's, the toast, the
 * popover closes, and the list re-reads: the row reads the new shop in place.
 */
export const WritesTheFixFromTheRow: Story = {
  name: "Writes: a shipped row fixes from the row",
  beforeEach: () => {
    withOrderStatus(106n, OrderStatus.SHIPPED)();
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    const { canvas, popover } = await openFix(canvasElement, 106n);
    await pick(popover, SECOND_SHOPEE.id);
    await userEvent.click(popover.getByTestId("change-shop-next"));
    await expect(popover.getByTestId("change-shop-confirm-text")).toHaveTextContent(
      "Move order #106 from Melati Official to Melati Shopee Kedua?",
    );
    await userEvent.click(popover.getByTestId("change-shop-save"));

    await waitFor(() => expect(screen.queryByTestId("order-row-change-shop-popover-106")).not.toBeInTheDocument(), { timeout: 5000 });
    await expect(orderShopFixScenario.last).toMatchObject({ teamId: SELLER, orderId: 106n, shopId: SECOND_SHOPEE.id });
    await toastSays("Shop changed");
    await waitFor(() =>
      expect(within(canvas.getByTestId("order-row-106")).getByTestId("shop-item-name")).toHaveTextContent("Melati Shopee Kedua"),
    );
    // Still on the list; the other rows untouched.
    await expect(canvas.queryByTestId("at-order-detail")).toBeNull();
    await expect(within(canvas.getByTestId("order-row-108")).getByTestId("shop-item-name")).toHaveTextContent("Melati Store");
  },
};

/**
 * Writes: A CANCELLED ROW FIXES TOO (#211 — the owner's "C" on an-orders-shop-is-fixed-and-counted-on-the-day, Batal
 * included): 107, cancelled in Melati Official, is fixed from its ⋯ menu like any row — the same OrderShopUpdate, and the
 * row reads the new shop at the re-read.
 */
export const WritesACancelledRowFixes: Story = {
  name: "Writes: a cancelled row fixes from the row",
  beforeEach: () => {
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    const { canvas, popover } = await openFix(canvasElement, CANCELLED_ROW);
    await pick(popover, SECOND_SHOPEE.id);
    await userEvent.click(popover.getByTestId("change-shop-next"));
    await expect(popover.getByTestId("change-shop-confirm-text")).toHaveTextContent(
      "Move order #107 from Melati Official to Melati Shopee Kedua?",
    );
    await userEvent.click(popover.getByTestId("change-shop-save"));

    await waitFor(() => expect(screen.queryByTestId("order-row-change-shop-popover-107")).not.toBeInTheDocument(), { timeout: 5000 });
    await expect(orderShopFixScenario.last).toMatchObject({ teamId: SELLER, orderId: CANCELLED_ROW, shopId: SECOND_SHOPEE.id });
    await waitFor(() =>
      expect(within(canvas.getByTestId("order-row-107")).getByTestId("shop-item-name")).toHaveTextContent("Melati Shopee Kedua"),
    );
    await expect(canvas.queryByTestId("at-order-detail")).toBeNull();
  },
};

/**
 * Writes: A REFUSAL — the shop's grant went away between the pick and the save (Budi, 62, is not granted the second Shopee
 * shop): the server's message inside the popover, back on the pick step, the popover open, the row unchanged.
 */
export const WritesARefusalStaysOnThePick: Story = {
  name: "Writes: a refusal stays on the pick step",
  beforeEach: () => {
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    const { canvas, box, popover } = await openFix(canvasElement, 106n);
    await pick(popover, SECOND_SHOPEE.id);
    await userEvent.click(popover.getByTestId("change-shop-next"));
    await expect(popover.getByTestId("change-shop-confirm-text")).toBeVisible();

    setShopWriter(62n);
    await userEvent.click(popover.getByTestId("change-shop-save"));

    await waitFor(() => expect(popover.getByTestId("change-shop-error")).toHaveTextContent("You have no access to Melati Shopee Kedua"));
    await expect(orderShopFixScenario.last).toMatchObject({ orderId: 106n, shopId: SECOND_SHOPEE.id });
    await expect(popover.queryByTestId("change-shop-confirm-text")).toBeNull();
    await expect(popover.getByTestId("shop-select")).toBeVisible();
    await expect(popover.getByTestId("change-shop-next")).toBeVisible();
    await expect(box).toBeInTheDocument();
    await expect(within(canvas.getByTestId("order-row-106")).getByTestId("shop-item-name")).toHaveTextContent("Melati Official");
  },
};

/**
 * UBAH TOKO'S POPOVER GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#246): 106's ⋯ → Ubah Toko, then Esc, three times
 * over; the focus is back on the ⋯ each time, never on the page. (The popover, anchored to the Toko cell, has no trigger
 * of its own, so on close it gave the focus to nothing; it now names the row's ⋯.)
 */
export const UbahTokoGivesTheFocusBack: Story = {
  name: "Desktop — Ubah Toko gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("order-row-106"), "order-menu-106", "order-changeShop-106");
  },
};

/**
 * ON A PHONE, UBAH TOKO'S SHEET HOLDS THE FOCUS AND GIVES IT BACK TO THE ROW'S ⋯ — every time (#385): 106's ⋯ → its
 * sheet → *Ubah Toko*, and once the sheet's picker has its shops the sheet still holds the focus; then Esc — and then ×
 * — three times each; once the sheet has gone the focus is back on 106's ⋯, never on the page. (The sheet's focus
 * started on the picker's field, which the picker draws afresh the moment its shops land: the focused field was thrown
 * away and the focus fell to the page, or to the row's ⋯ behind the open sheet when the ⋯ sheet's late hand-back came
 * after. The sheet's focus now starts on its ×, as the ⋯ sheet's does.)
 */
export const PhoneUbahTokoHoldsTheFocus: Story = {
  name: "Phone — Ubah Toko's sheet holds the focus and gives it back to the ⋯",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const row = canvas.getByTestId("order-row-106");
    const sheetDots = canvas.getByTestId("order-actions-106");

    await dialogGivesTheFocusBack(row, "order-menu-106", "order-changeShop-106", {
      sheetDots,
      close: async (sheet) => {
        await stillHoldsTheFocus(sheet);
        await userEvent.keyboard("{Escape}");
      },
    });
    await dialogGivesTheFocusBack(row, "order-menu-106", "order-changeShop-106", {
      sheetDots,
      close: async (sheet) => {
        await stillHoldsTheFocus(sheet);
        await userEvent.click(within(sheet).getByTestId("order-row-change-shop-close-106"));
      },
    });
  },
};
