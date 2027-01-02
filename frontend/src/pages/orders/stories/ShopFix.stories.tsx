import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { orderShopFixScenario } from "../../../../.storybook/orderShopStub";
import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { DESKTOP, PHONE, TAG_VIEWPORTS } from "../../../../.storybook/orderTagScenario";
import { asAdminTeam, asPlatformOnly, withOrderStatus } from "../../../../.storybook/sessionScenario";
import { addShopForStory, setShopWriter } from "../../../../.storybook/shopStub";
import { layerHears } from "../../../components/chrome/layerStory";
import { isABottomDrawer } from "../../../components/chrome/phoneFootStory";
import { dialogGivesTheFocusBack, menuHearsOutside, openRowSheet, pickRowMenuItem, rowMenuOrder } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { holdForActs } from "../../../lib/holdStory";
import { userEvent } from "../../../lib/userEventStory";
import { OrdersPage } from "../index";

// THE SELLER'S ORDER LIST — UBAH TOKO FROM THE ROW (backlog #204, an-orders-shop-is-fixed-from-the-list-row). *Ubah Toko* is
// an item of the row's ⋯ menu — of a phone's card, held — wherever the order page offers it (the order's selling team, a
// writer, in every status since #211 — `mayFixOrderShop`), and opens the one dialog the order page opens
// (features/orders/ChangeShopDialog, ubah-toko-is-one-dialog): the order's identity card with the shop it is in now, the
// new shop, *Lanjut*, the confirm naming both, *Ubah Toko* — a modal on a desktop, a drawer from the bottom on a phone. It
// sends OrderShopUpdate (.storybook/orderShopStub.ts), after which the list re-reads and the row reads the new shop.
//
// The scene: Toko Melati (12). 106 (SP-2409-8877, Melati Official on Shopee) and 108 (TK-88120411, Melati Store, the
// team's only Tokopedia shop) are handed over; 101/102 pending, 103/104/109 processed, 105 packed, 107 cancelled. Each story
// that picks adds a second Shopee shop, as the order page's ShopFix stories do.
//
// The first stories only read; the `Writes:` stories at the end send the fix.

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

/** `orderId`'s acts — its ⋯ on a desktop; its card held on a phone, as a bottom sheet. */
async function openMenu(canvasElement: HTMLElement, orderId: bigint) {
  const canvas = await loaded(canvasElement);
  const menuId = `order-menu-${orderId}`;
  const dots = canvas.queryByTestId(`order-actions-${orderId}`);

  return dots ? openRowSheet(dots, menuId) : holdForActs(canvas.getByTestId(`order-row-${orderId}`), menuId);
}

/** *Ubah Toko* picked from `orderId`'s acts, and its dialog once it is on screen, its shop has loaded and it hears. */
async function openFix(canvasElement: HTMLElement, orderId: bigint) {
  const canvas = await loaded(canvasElement);
  const menu = await openMenu(canvasElement, orderId);
  await pickRowMenuItem(menu, `order-changeShop-${orderId}`);
  const box = await screen.findByTestId("change-shop-dialog", {}, { timeout: 3000 });
  await waitFor(() => expect(box).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(within(box).getByTestId("change-shop-current")).toBeInTheDocument(), { timeout: 4000 });
  await layerHears(box);
  return { canvas, box, dialog: within(box) };
}

/** The dialog's own × — it has no test id, its name is the button's. */
const closeX = (box: HTMLElement) => within(box).getByRole("button", { name: /close/i });
const fixIsGone = () => waitFor(() => expect(screen.queryByTestId("change-shop-dialog")).toBeNull(), { timeout: 5000 });

/**
 * The open dialog once its picker has its shops — the picker draws its field again as they land, the options then in the
 * DOM, still closed — and it STILL holds the focus, never the page behind it (#385).
 */
async function stillHoldsTheFocus(box: HTMLElement) {
  await waitFor(() => expect(within(box).getAllByTestId(/^shop-select-option-/).length).toBeGreaterThan(0), { timeout: 4000 });
  await menuHearsOutside();
  const at = document.activeElement;
  await expect(box.contains(at), `focus on ${at?.tagName} ${at?.getAttribute("data-testid") ?? ""}`).toBe(true);
}

/** The picker opened inside the dialog, and `shopId` picked from it — its options are inline, inside the dialog (the page's
 * shop filter draws the same option ids, so never `screen`). */
async function pick(dialog: ReturnType<typeof within>, shopId: bigint) {
  await userEvent.click(dialog.getByTestId("shop-select"));
  const option = await dialog.findByTestId(`shop-select-option-${shopId}`);
  await waitFor(() => expect(option).toBeVisible(), { timeout: 5000 });
  await userEvent.click(option);
  await waitFor(() => expect(dialog.getByTestId("change-shop-next")).toBeEnabled());
}

const closeMenu = async (menuId: string) => {
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByTestId(menuId)).toBeNull(), { timeout: 5000 });
};

/**
 * UBAH TOKO IS WHERE THE ORDER PAGE OFFERS IT — `mayFixOrderShop`, since #211 in every status (the owner's "C" on
 * an-orders-shop-is-fixed-and-counted-on-the-day): a handed-over, a pending, a packed and the cancelled row's menus all lead
 * with it (a correction, before the moves), and the shop is drawn on every row. The dialog's reads start only when it opens.
 */
export const EveryRowOffersIt: Story = {
  name: "Every row offers Ubah Toko in its menu",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const id of [...FIXABLE_ROWS, 101n, 105n, CANCELLED_ROW]) {
      const menu = await openMenu(canvasElement, id);
      const changeShop = within(menu).getByTestId(`order-changeShop-${id}`);
      await expect(changeShop).toHaveTextContent("Change Shop");
      await expect(changeShop.querySelector("svg")).not.toBeNull();
      // First after the title: a correction comes before the moves.
      await expect(rowMenuOrder(menu).slice(0, 2)).toEqual([`order-menu-${id}-title`, `order-changeShop-${id}`]);
      await closeMenu(`order-menu-${id}`);
      await expect(within(canvas.getByTestId(`order-row-${id}`)).getByTestId("order-shop-name")).toBeVisible();
    }
    await expect(screen.queryByTestId("change-shop-dialog")).toBeNull();
  },
};

/** Ubah Toko opens the pick step as a modal: the order's identity card with the shop it is in now, Lanjut off. */
export const ThePickStepIsAModal: Story = {
  name: "Ubah Toko opens the pick step as a modal",
  beforeEach: () => {
    withOrderStatus(106n, OrderStatus.SHIPPED)();
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    const { box, dialog } = await openFix(canvasElement, 106n);

    await expect(box).toHaveAttribute("aria-modal", "true");
    await expect(dialog.getByRole("heading", { name: "Change Shop" })).toBeVisible();
    await expect(dialog.getByTestId("change-shop-order")).toContainElement(dialog.getByTestId("change-shop-current"));
    await expect(dialog.getByTestId("change-shop-current")).toHaveTextContent("Melati Official");
    await expect(dialog.getByTestId("change-shop-hint")).toHaveTextContent("Only this team's Shopee shops that you may write.");
    await expect(dialog.getByTestId("shop-select")).toHaveValue("");
    await expect(dialog.getByTestId("change-shop-next")).toBeDisabled();

    // In the middle of the window, whichever row it came from.
    await waitFor(() => {
      const rect = box.getBoundingClientRect();
      expect(Math.abs(rect.left + rect.width / 2 - window.innerWidth / 2)).toBeLessThanOrEqual(1);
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
    const { dialog } = await openFix(canvasElement, 106n);
    await pick(dialog, SECOND_SHOPEE.id);
    await userEvent.click(dialog.getByTestId("change-shop-next"));

    await expect(dialog.getByTestId("change-shop-confirm-text")).toHaveTextContent(
      "Move order #106 from Melati Official to Melati Shopee Kedua?",
    );
    await expect(dialog.getByTestId("change-shop-save")).toBeEnabled();
    await expect(dialog.getByTestId("change-shop-back")).toBeVisible();
    // Nothing was sent.
    await expect(orderShopFixScenario.last).toBeUndefined();
  },
};

/**
 * THE ⋯, THE ITEM AND THE DIALOG NEVER OPEN THE ORDER (the row's click does): the menu, *Ubah Toko*, the dialog's title, its
 * picker and its × leave the list where it was — and the row itself still opens the order.
 */
export const ItNeverOpensTheOrder: Story = {
  name: "Menu item and dialog never open the order",
  beforeEach: () => {
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    const { canvas, box, dialog } = await openFix(canvasElement, 106n);
    await expect(canvas.queryByTestId("at-order-detail")).toBeNull();

    await userEvent.click(dialog.getByRole("heading", { name: "Change Shop" }));
    await pick(dialog, SECOND_SHOPEE.id);
    await expect(canvas.queryByTestId("at-order-detail")).toBeNull();

    await userEvent.click(closeX(box));
    await fixIsGone();
    await expect(canvas.queryByTestId("at-order-detail")).toBeNull();
    await expect(canvas.getByTestId("orders-table")).toBeInTheDocument();

    // The control: the row's own click opens the order.
    await userEvent.click(canvas.getByTestId("open-order-106"));
    await canvas.findByTestId("at-order-detail");
  },
};

/** A monitor (the admin team reading Toko Melati) gets the shop alone on every row — no item, no menu. */
export const MonitorHasNoUbahToko: Story = {
  name: "Monitor: no Ubah Toko, no menu",
  beforeEach: asAdminTeam(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const row = canvas.getByTestId("order-row-106");

    await expect(within(row).getByTestId("order-shop-name")).toHaveTextContent("Melati Official");
    // Nothing to offer, so the row is handed back untouched: no ⋯, no menu.
    await expect(canvas.queryByTestId(/^order-actions-/)).toBeNull();
  },
};

/** The root team's menu acts as the row's selling team, but offers no Ubah Toko. */
export const RootTeamHasNoUbahToko: Story = {
  name: "Root team: no Ubah Toko",
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [])();
    asTeam(1n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("order-team-106")).toBeInTheDocument();
    const menu = await openMenu(canvasElement, 106n);
    await expect(within(menu).getByTestId("order-ship-106")).toBeVisible();
    await expect(within(menu).queryByTestId("order-changeShop-106")).toBeNull();
  },
};

/** Batal and × close the dialog and drop the pick: the next opening starts at an empty pick, Lanjut off. */
export const BatalDropsThePick: Story = {
  name: "Batal drops the pick",
  beforeEach: () => {
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    let { dialog } = await openFix(canvasElement, 106n);
    await pick(dialog, SECOND_SHOPEE.id);
    await userEvent.click(dialog.getByTestId("change-shop-cancel"));
    await fixIsGone();

    ({ dialog } = await openFix(canvasElement, 106n));
    await expect(dialog.getByTestId("shop-select")).toHaveValue("");
    await expect(dialog.getByTestId("change-shop-next")).toBeDisabled();

    // Picked and confirmed, then ×: the next opening is back at an empty pick too.
    await pick(dialog, SECOND_SHOPEE.id);
    await userEvent.click(dialog.getByTestId("change-shop-next"));
    await expect(dialog.getByTestId("change-shop-confirm-text")).toBeVisible();
    await userEvent.click(closeX(screen.getByTestId("change-shop-dialog")));
    await fixIsGone();

    ({ dialog } = await openFix(canvasElement, 106n));
    await expect(dialog.queryByTestId("change-shop-confirm-text")).toBeNull();
    await expect(dialog.getByTestId("shop-select")).toHaveValue("");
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
    const { dialog } = await openFix(canvasElement, 106n);

    await userEvent.click(dialog.getByTestId("shop-select"));
    await waitFor(() => expect(dialog.getByTestId(`shop-select-option-${SECOND_SHOPEE.id}`)).toBeVisible(), { timeout: 5000 });
    await expect(dialog.getByTestId("shop-select-option-21")).toBeVisible();
    await expect(dialog.queryByTestId(`shop-select-option-${ONLY_61.id}`)).toBeNull();
    await expect(dialog.queryByTestId("shop-select-option-22")).toBeNull();
    await expect(dialog.queryByTestId("shop-select-option-23")).toBeNull();
  },
};

/** No shop to pick — a CS granted no Tokopedia shop, on 108 (Melati Store): the picker's empty state, Lanjut off. */
export const NoShopToPick: Story = {
  name: "No shop to pick: the empty picker, Lanjut off",
  beforeEach: () => {
    setShopWriter(62n);
  },
  play: async ({ canvasElement }) => {
    const { dialog } = await openFix(canvasElement, 108n);

    await expect(dialog.getByTestId("change-shop-current")).toHaveTextContent("Melati Store");
    await waitFor(() => expect(dialog.getByTestId("shop-select")).toHaveAttribute("placeholder", "No Tokopedia shops"), { timeout: 4000 });
    await expect(dialog.getByTestId("change-shop-next")).toBeDisabled();
  },
};

/** A PHONE (390 px): the card held opens the acts; *Ubah Toko* opens the same dialog as a drawer from the bottom. */
export const PhoneOpensADrawer: Story = {
  name: "Phone: a held card's Ubah Toko opens a drawer",
  globals: PHONE,
  beforeEach: () => {
    withOrderStatus(106n, OrderStatus.SHIPPED)();
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    await expect(window.innerWidth).toBeLessThanOrEqual(400);
    const { box, dialog } = await openFix(canvasElement, 106n);

    await isABottomDrawer(box);
    await expect(dialog.getByTestId("change-shop-current")).toHaveTextContent("Melati Official");
    await expect(dialog.getByTestId("shop-select")).toBeVisible();
    // The two buttons share its width.
    const [cancel, next] = [dialog.getByTestId("change-shop-cancel"), dialog.getByTestId("change-shop-next")];
    await expect(Math.abs(cancel.offsetWidth - next.offsetWidth)).toBeLessThanOrEqual(1);
    await expect(next).toBeDisabled();
  },
};

/**
 * Writes: THE FIX FROM THE ROW — a shipped order (customer service sets the statuses after handover, so a paid order can
 * still read shipped): pick, Lanjut, the confirm, Ubah Toko → the same OrderShopUpdate as the order page's, the toast, the
 * dialog closes, and the list re-reads: the row reads the new shop in place.
 */
export const WritesTheFixFromTheRow: Story = {
  name: "Writes: a shipped row fixes from the row",
  beforeEach: () => {
    withOrderStatus(106n, OrderStatus.SHIPPED)();
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    const { canvas, dialog } = await openFix(canvasElement, 106n);
    await pick(dialog, SECOND_SHOPEE.id);
    await userEvent.click(dialog.getByTestId("change-shop-next"));
    await expect(dialog.getByTestId("change-shop-confirm-text")).toHaveTextContent(
      "Move order #106 from Melati Official to Melati Shopee Kedua?",
    );
    await userEvent.click(dialog.getByTestId("change-shop-save"));

    await fixIsGone();
    await expect(orderShopFixScenario.last).toMatchObject({ teamId: SELLER, orderId: 106n, shopId: SECOND_SHOPEE.id });
    await toastSays("Shop changed");
    await waitFor(() =>
      expect(within(canvas.getByTestId("order-row-106")).getByTestId("order-shop-name")).toHaveTextContent("Melati Shopee Kedua"),
    );
    // Still on the list; the other rows untouched.
    await expect(canvas.queryByTestId("at-order-detail")).toBeNull();
    await expect(within(canvas.getByTestId("order-row-108")).getByTestId("order-shop-name")).toHaveTextContent("Melati Store");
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
    const { canvas, dialog } = await openFix(canvasElement, CANCELLED_ROW);
    await pick(dialog, SECOND_SHOPEE.id);
    await userEvent.click(dialog.getByTestId("change-shop-next"));
    await expect(dialog.getByTestId("change-shop-confirm-text")).toHaveTextContent(
      "Move order #107 from Melati Official to Melati Shopee Kedua?",
    );
    await userEvent.click(dialog.getByTestId("change-shop-save"));

    await fixIsGone();
    await expect(orderShopFixScenario.last).toMatchObject({ teamId: SELLER, orderId: CANCELLED_ROW, shopId: SECOND_SHOPEE.id });
    await waitFor(() =>
      expect(within(canvas.getByTestId("order-row-107")).getByTestId("order-shop-name")).toHaveTextContent("Melati Shopee Kedua"),
    );
    await expect(canvas.queryByTestId("at-order-detail")).toBeNull();
  },
};

/**
 * Writes: A REFUSAL — the shop's grant went away between the pick and the save (Budi, 62, is not granted the second Shopee
 * shop): the server's message inside the dialog, back on the pick step, the dialog open, the row unchanged.
 */
export const WritesARefusalStaysOnThePick: Story = {
  name: "Writes: a refusal stays on the pick step",
  beforeEach: () => {
    addShopForStory(SECOND_SHOPEE);
  },
  play: async ({ canvasElement }) => {
    const { canvas, box, dialog } = await openFix(canvasElement, 106n);
    await pick(dialog, SECOND_SHOPEE.id);
    await userEvent.click(dialog.getByTestId("change-shop-next"));
    await expect(dialog.getByTestId("change-shop-confirm-text")).toBeVisible();

    setShopWriter(62n);
    await userEvent.click(dialog.getByTestId("change-shop-save"));

    await waitFor(() => expect(dialog.getByTestId("change-shop-error")).toHaveTextContent("You have no access to Melati Shopee Kedua"));
    await expect(orderShopFixScenario.last).toMatchObject({ orderId: 106n, shopId: SECOND_SHOPEE.id });
    await expect(dialog.queryByTestId("change-shop-confirm-text")).toBeNull();
    await expect(dialog.getByTestId("shop-select")).toBeVisible();
    await expect(dialog.getByTestId("change-shop-next")).toBeVisible();
    await expect(box).toBeInTheDocument();
    await expect(within(canvas.getByTestId("order-row-106")).getByTestId("order-shop-name")).toHaveTextContent("Melati Official");
  },
};

/**
 * UBAH TOKO GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#246): 106's ⋯ → Ubah Toko, then Esc, three times over; the
 * focus is back on the ⋯ each time, never on the page.
 */
export const UbahTokoGivesTheFocusBack: Story = {
  name: "Desktop — Ubah Toko gives the focus back to the ⋯",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await dialogGivesTheFocusBack(canvas.getByTestId("order-row-106"), "order-menu-106", "order-changeShop-106");
  },
};

/**
 * ON A PHONE, THE DRAWER HOLDS THE FOCUS — every time (#385): once its picker has its shops the drawer still holds the
 * focus, never the page behind it; Esc closes it, then ×. (Its focus starts on the ×, so the keyboard does not rise over it.)
 */
export const PhoneUbahTokoHoldsTheFocus: Story = {
  name: "Phone — Ubah Toko's drawer holds the focus",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const esc = await openFix(canvasElement, 106n);
    await expect(closeX(esc.box)).toHaveFocus();
    await stillHoldsTheFocus(esc.box);
    await userEvent.keyboard("{Escape}");
    await fixIsGone();

    const again = await openFix(canvasElement, 106n);
    await stillHoldsTheFocus(again.box);
    await userEvent.click(closeX(again.box));
    await fixIsGone();
  },
};
