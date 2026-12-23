import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { holdRpc } from "../../../../.storybook/holdRpc";
import { orderShopFixScenario } from "../../../../.storybook/orderShopStub";
import { asTeam } from "../../../../.storybook/pageStory";
import { asAdminTeam, withOrderStatus } from "../../../../.storybook/sessionScenario";
import { addShopForStory, setShopWriter } from "../../../../.storybook/shopStub";
import { shopClient } from "../../../api/clients";
import { buttonDialogGivesTheFocusBack, layerTakesTheFocus, menuHearsOutside } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { ORDER_DETAIL_META, Routed, SELLER, WAREHOUSE } from "./kit";

// UBAH TOKO — an order filed under the wrong shop is fixed (an-orders-shop-is-fixed-and-counted-on-the-day): on the
// seller's Info card, beside the shop, in every status (the owner's "C" of 2026-12-01). The picker offers only the team's shops of the
// order's marketplace that the person may write; Next asks to confirm, naming both shops; the order then reads in the
// new shop and its notes name the move. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Orders/Detail/ShopFix",
  ...ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// Order #106 sits in Melati Official (Shopee). The fixtures hold one shop per marketplace, so the story adds a second
// Shopee shop to fix it to, and a third granted to nobody but person 61.
const AtOrder = Routed("/orders/106");

const SECOND_SHOPEE = { id: 26n, teamId: SELLER.id, name: "Melati Shopee Kedua", shopCode: "MEL-SH2", marketplace: Marketplace.SHOPEE };
const ONLY_61 = { id: 27n, teamId: SELLER.id, name: "Melati Shopee Grosir", shopCode: "MEL-SH3", marketplace: Marketplace.SHOPEE };

/**
 * THE FIX: the shop's own button opens the dialog on the order's shop now; only Shopee shops are offered (Melati Store,
 * on Tokopedia, is not); the shop it is in picks nothing new. Next names both shops; the fix closes the dialog, toasts,
 * and the page reads the new shop — and Catatan carries the note row the fix wrote.
 */
export const SellerFixesACompletedOrdersShop: Story = {
  name: "Seller fixes a completed order's shop",
  beforeEach: () => {
    toaster.remove();
    asTeam(SELLER.id)();
    withOrderStatus(106n, OrderStatus.COMPLETED)();
    addShopForStory(SECOND_SHOPEE);
  },
  render: () => <AtOrder />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-shop-name")).toHaveTextContent("Melati Official"));
    await userEvent.click(canvas.getByTestId("order-change-shop"));

    const box = await screen.findByTestId("change-shop-dialog");
    await waitFor(() => expect(box).toBeVisible());
    const dialog = within(box);
    await waitFor(() => expect(dialog.getByTestId("change-shop-current")).toHaveTextContent("Melati Official"));
    // Nothing picked, nothing to confirm.
    await expect(dialog.getByTestId("change-shop-next")).toBeDisabled();

    await userEvent.click(dialog.getByTestId("shop-select"));
    const option = await screen.findByTestId(`shop-select-option-${SECOND_SHOPEE.id}`);
    await waitFor(() => expect(option).toBeVisible());
    // The same marketplace only: Melati Store (Tokopedia) and Melati Grosir (Lazada) are not offered.
    await expect(screen.queryByTestId("shop-select-option-22")).toBeNull();
    await expect(screen.queryByTestId("shop-select-option-23")).toBeNull();
    await userEvent.click(option);

    await waitFor(() => expect(dialog.getByTestId("change-shop-next")).toBeEnabled());
    await userEvent.click(dialog.getByTestId("change-shop-next"));

    await expect(dialog.getByTestId("change-shop-confirm-text")).toHaveTextContent(
      "Move order #106 from Melati Official to Melati Shopee Kedua?",
    );
    await userEvent.click(dialog.getByTestId("change-shop-save"));

    await waitFor(() => expect(screen.queryByTestId("change-shop-dialog")).not.toBeInTheDocument());
    await expect(orderShopFixScenario.last).toMatchObject({ teamId: SELLER.id, orderId: 106n, shopId: SECOND_SHOPEE.id });
    await toastSays("Shop changed");

    // The order reads in the new shop, and its notes name the move.
    await waitFor(() => expect(canvas.getByTestId("order-shop-name")).toHaveTextContent("Melati Shopee Kedua"));
    await waitFor(() =>
      expect(canvas.getAllByTestId("order-note-text").map((note) => note.textContent)).toContain(
        "Toko: Melati Official → Melati Shopee Kedua",
      ),
    );
  },
};

/**
 * A CS PICKS ONLY THE SHOPS GRANTED THEM (a-write-needs-a-grant-or-a-manager): person 62 holds Melati Official, not the
 * second Shopee shop — so the picker offers neither that one nor the one granted to 61 alone.
 */
export const ACsPicksOnlyTheShopsTheyMayWrite: Story = {
  name: "A CS picks only the shops they may write",
  beforeEach: () => {
    toaster.remove();
    asTeam(SELLER.id)();
    withOrderStatus(106n, OrderStatus.LOST)();
    addShopForStory(SECOND_SHOPEE, [62n]);
    addShopForStory(ONLY_61, [61n]);
    setShopWriter(62n);
  },
  render: () => <AtOrder />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Lost: the sale is still open, so the shop may still be fixed.
    await userEvent.click(await canvas.findByTestId("order-change-shop"));

    const box = await screen.findByTestId("change-shop-dialog");
    await waitFor(() => expect(box).toBeVisible());
    await waitFor(() => expect(within(box).getByTestId("change-shop-current")).toBeInTheDocument());

    await userEvent.click(within(box).getByTestId("shop-select"));
    await waitFor(() => expect(screen.getByTestId(`shop-select-option-${SECOND_SHOPEE.id}`)).toBeVisible());
    await expect(screen.queryByTestId(`shop-select-option-${ONLY_61.id}`)).toBeNull();
  },
};

/**
 * A SHIPPED order is fixed too — customer service sets the statuses after handover by hand, so an order the platform
 * has paid can still read shipped, and its statement imports only once the shop is right. The fix goes through and the
 * page reads the new shop.
 */
export const SellerFixesAShippedOrdersShop: Story = {
  name: "Seller fixes a shipped order's shop",
  beforeEach: () => {
    toaster.remove();
    asTeam(SELLER.id)();
    withOrderStatus(106n, OrderStatus.SHIPPED)();
    addShopForStory(SECOND_SHOPEE);
  },
  render: () => <AtOrder />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-shop-name")).toHaveTextContent("Melati Official"));
    await userEvent.click(canvas.getByTestId("order-change-shop"));

    const box = await screen.findByTestId("change-shop-dialog");
    await waitFor(() => expect(box).toBeVisible());
    const dialog = within(box);
    await waitFor(() => expect(dialog.getByTestId("change-shop-current")).toHaveTextContent("Melati Official"));

    await userEvent.click(dialog.getByTestId("shop-select"));
    const option = await screen.findByTestId(`shop-select-option-${SECOND_SHOPEE.id}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(dialog.getByTestId("change-shop-next")).toBeEnabled());
    await userEvent.click(dialog.getByTestId("change-shop-next"));
    await userEvent.click(dialog.getByTestId("change-shop-save"));

    await waitFor(() => expect(screen.queryByTestId("change-shop-dialog")).not.toBeInTheDocument());
    await expect(orderShopFixScenario.last).toMatchObject({ teamId: SELLER.id, orderId: 106n, shopId: SECOND_SHOPEE.id });
    await waitFor(() => expect(canvas.getByTestId("order-shop-name")).toHaveTextContent("Melati Shopee Kedua"));
  },
};

/** Picks the second Shopee shop in the open dialog, confirms, and waits for the page to read it. */
async function fixToTheSecondShopee(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(canvas.getByTestId("order-shop-name")).toHaveTextContent("Melati Official"));
  await userEvent.click(canvas.getByTestId("order-change-shop"));

  const box = await screen.findByTestId("change-shop-dialog");
  await waitFor(() => expect(box).toBeVisible());
  const dialog = within(box);
  await waitFor(() => expect(dialog.getByTestId("change-shop-current")).toHaveTextContent("Melati Official"));

  await userEvent.click(dialog.getByTestId("shop-select"));
  const option = await screen.findByTestId(`shop-select-option-${SECOND_SHOPEE.id}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);

  await waitFor(() => expect(dialog.getByTestId("change-shop-next")).toBeEnabled());
  await userEvent.click(dialog.getByTestId("change-shop-next"));
  await expect(dialog.getByTestId("change-shop-confirm-text")).toHaveTextContent(
    "Move order #106 from Melati Official to Melati Shopee Kedua?",
  );
  await userEvent.click(dialog.getByTestId("change-shop-save"));

  await waitFor(() => expect(screen.queryByTestId("change-shop-dialog")).not.toBeInTheDocument());
  await expect(orderShopFixScenario.last).toMatchObject({ teamId: SELLER.id, orderId: 106n, shopId: SECOND_SHOPEE.id });
  await waitFor(() => expect(canvas.getByTestId("order-shop-name")).toHaveTextContent("Melati Shopee Kedua"));
  await waitFor(() =>
    expect(canvas.getAllByTestId("order-note-text").map((note) => note.textContent)).toContain(
      "Toko: Melati Official → Melati Shopee Kedua",
    ),
  );
}

/**
 * IN EVERY STATUS (the owner's "C" of 2026-12-01 on an-orders-shop-is-fixed-and-counted-on-the-day): a PENDING order —
 * not handed over, the parcel still in the building — offers Ubah Toko and is fixed; the label is the marketplace's
 * document, so nothing asks for a reprint.
 */
export const SellerFixesAPendingOrdersShop: Story = {
  name: "Seller fixes a pending order's shop",
  beforeEach: () => {
    toaster.remove();
    asTeam(SELLER.id)();
    withOrderStatus(106n, OrderStatus.PENDING)();
    addShopForStory(SECOND_SHOPEE);
  },
  render: () => <AtOrder />,
  play: async ({ canvasElement }) => fixToTheSecondShopee(canvasElement),
};

/**
 * A CANCELLED order is fixed too (the same "C", Batal included): the reports carry its cancelled count to the new shop
 * on the day of the fix.
 */
export const SellerFixesACancelledOrdersShop: Story = {
  name: "Seller fixes a cancelled order's shop",
  beforeEach: () => {
    toaster.remove();
    asTeam(SELLER.id)();
    withOrderStatus(106n, OrderStatus.CANCEL)();
    addShopForStory(SECOND_SHOPEE);
  },
  render: () => <AtOrder />,
  play: async ({ canvasElement }) => fixToTheSecondShopee(canvasElement),
};

/**
 * The open dialog once its picker has its shops — the options in the DOM, the list still closed, then two frames and a
 * task — and the focus STILL on the picker's field, where the dialog started it. The picker used to draw its field
 * afresh the moment the shops landed (ShopSelect's `key`, loading → ready), and the focused field went with it: the
 * focus fell to the page (`<body>`), behind the open dialog (#388).
 */
async function keepsTheFocusOnceTheShopsLand(dialog: HTMLElement) {
  await waitFor(() => expect(within(dialog).getAllByTestId(/^shop-select-option-/).length).toBeGreaterThan(0), { timeout: 4000 });
  await menuHearsOutside();
  const at = document.activeElement;
  await expect(at, `focus on ${at?.tagName} ${at?.getAttribute("data-testid") ?? ""}`).toBe(within(dialog).getByTestId("shop-select"));
}

/**
 * UBAH TOKO'S DIALOG HOLDS THE FOCUS ON ITS FIRST OPENING (#388, the app's dialog rule: a dialog that opens holds the
 * focus). Its focus starts on the shop picker's field, and the team's shops arrive a beat later — held back here until
 * the field has the focus, the order a first opening has at a normal speed. Once they land the field is still there, with
 * the focus; Esc then hands it back to Ubah Toko.
 */
export const UbahTokoKeepsTheFocusOnceTheShopsLand: Story = {
  name: "Ubah Toko's dialog keeps the focus once its shops land",
  beforeEach: () => {
    toaster.remove();
    asTeam(SELLER.id)();
    withOrderStatus(106n, OrderStatus.COMPLETED)();
    addShopForStory(SECOND_SHOPEE);
  },
  render: () => <AtOrder />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-shop-name")).toHaveTextContent("Melati Official"));
    const button = canvas.getByTestId("order-change-shop");

    // The dialog's own shop read (the writable Shopee shops) is held until its field has the focus.
    const held = holdRpc(shopClient, "shopList");
    try {
      await userEvent.click(button);
      const box = await screen.findByTestId("change-shop-dialog");
      // The dialog's trap puts the first focus on the field in a frame: that frame first, then the clock (#437).
      await layerTakesTheFocus(await within(box).findByTestId("shop-select"));
      await expect(within(box).queryAllByTestId(/^shop-select-option-/)).toHaveLength(0);

      held.release();
      await keepsTheFocusOnceTheShopsLand(box);
    } finally {
      held.restore();
    }

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("change-shop-dialog")).toBeNull(), { timeout: 3000 });
    await waitFor(() => expect(button).toHaveFocus(), { timeout: 3000 });
  },
};

/**
 * …AND EVERY TIME, AT THE PAGE'S OWN SPEED: three openings, nothing held — the first reads the shops afresh, the next
 * two from the cache — and each time, once the picker has its shops, the focus is still on its field; Esc gives it back
 * to Ubah Toko (`buttonDialogGivesTheFocusBack`).
 */
export const UbahTokoHoldsTheFocusEveryTime: Story = {
  name: "Ubah Toko's dialog holds the focus every time it opens",
  beforeEach: () => {
    toaster.remove();
    asTeam(SELLER.id)();
    withOrderStatus(106n, OrderStatus.COMPLETED)();
    addShopForStory(SECOND_SHOPEE);
  },
  render: () => <AtOrder />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-shop-name")).toHaveTextContent("Melati Official"));
    await buttonDialogGivesTheFocusBack(canvas.getByTestId("order-change-shop"), {
      close: async (dialog) => {
        await keepsTheFocusOnceTheShopsLand(dialog);
        await userEvent.keyboard("{Escape}");
      },
    });
  },
};

/** THE ADMIN TEAM MONITORING reads a pending order of the seller and is offered no fix: the gate is the writer, not the status. */
export const AMonitorHasNoFix: Story = {
  name: "Monitor, no fix",
  beforeEach: () => {
    asAdminTeam()();
    asTeam(SELLER.id)();
    withOrderStatus(106n, OrderStatus.PENDING)();
  },
  render: () => <AtOrder />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-shop-name")).toHaveTextContent("Melati Official"));
    await expect(canvas.queryByTestId("order-change-shop")).toBeNull();
  },
};

/** The warehouse reads the completed order on its own page, and is offered no fix: the shop is the seller's filing. */
export const TheWarehouseHasNoFix: Story = {
  name: "Warehouse, no fix",
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    withOrderStatus(106n, OrderStatus.COMPLETED)();
  },
  render: () => <AtOrder />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-detail-title")).toBeInTheDocument());
    await expect(canvas.queryByTestId("order-change-shop")).toBeNull();
  },
};
