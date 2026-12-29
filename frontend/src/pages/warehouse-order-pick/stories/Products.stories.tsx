import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { orders } from "../../../../.storybook/fixtures";
import { type HeldRpc, callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { asTeam, inTabTitleFrame, tabTitleIs } from "../../../../.storybook/pageStory";
import { withOrderStatus } from "../../../../.storybook/sessionScenario";
import { inventoryClient, orderClient, productClient, shopClient } from "../../../api/clients";
import { escapeFrom } from "../../../components/chrome/layerStory";
import { countIs } from "../../../features/picking/pickCountStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { At106, PICK_META, loaded } from "./kit";

// THE PICK PAGE — the product cards: one per product, or each order's under its resi. The page's stories are grouped by the
// part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Pick/Products",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ONE CARD PER PRODUCT, IN WALK ORDER — Kaos Polos Hitam is wanted by all three orders: ONE card, its state
// at the right over how many are asked and scanned, no bar, and every rack side by side with its units summed over the orders (B-02-1: 2, from 103 and 104),
// never one chosen for the picker. Cards go by their first rack (A-01-1 before the unplaced pile, a product with no rack
// last). Under the title, what the list is.
export const OneCardPerProduct: Story = {
  name: "One card per product",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const list = canvas.getByTestId("pick-list-table");

    await expect(list).toHaveAttribute("data-layout", "products");
    const cards = [...list.querySelectorAll<HTMLElement>('[data-testid^="pick-line-"][data-total]')].map(
      (el) => el.dataset.testid,
    );
    await expect(cards).toEqual(["pick-line-301", "pick-line-302", "pick-line-303"]);

    const kaos = canvas.getByTestId("pick-line-301");
    const count = canvas.getByTestId("pick-scan-line-301");
    const state = canvas.getByTestId("pick-line-state-301");
    await countIs(count, 0, 4);
    await expect(count).toHaveTextContent(/^Asked4Scanned0$/);
    await expect(state).toHaveTextContent("Waiting");
    await expect(state).toHaveAttribute("data-state", "waiting");
    // The two figures UNDER the state, at the card's right (a-pick-card-shows-asked-and-scanned); no bar in the card.
    await expect(count.getBoundingClientRect().top).toBeGreaterThan(state.getBoundingClientRect().bottom - 1);
    await expect(Math.abs(state.getBoundingClientRect().right - count.getBoundingClientRect().right)).toBeLessThan(2);
    await expect(kaos.querySelector("[data-part='track']")).toBeNull();
    await expect(canvas.getByTestId("pick-products-line")).toHaveTextContent("The products to pick in this session");
    await expect(kaos).toHaveTextContent("for 3 orders");

    await waitFor(() => expect(within(kaos).getByTestId("pick-shelf-301-41")).toHaveTextContent("A-01-1"));
    await expect(within(kaos).getByTestId("pick-shelf-301-41")).toHaveTextContent("Aisle A bawah");
    await expect(within(kaos).getByTestId("pick-shelf-301-43-count")).toHaveTextContent(/^2$/);
    await expect(canvas.getByTestId("pick-shelf-302-0")).toHaveTextContent("Processing");
    await expect(canvas.getByTestId("pick-line-noshelf-303")).toHaveTextContent("None 1");
  },
};

// A RACK IS A PILL, THE RACK ICON BEFORE IT (a-rack-is-a-pill-with-the-rack-icon) — the racks menu's icon first, the code,
// the name, its units in a circle; rounded at both ends. The unplaced pile is a pill in the warning tone, as the summary
// counts it.
export const ARackIsAPill: Story = {
  name: "A rack is a pill",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const pill = await canvas.findByTestId("pick-shelf-301-41");

    await expect(pill.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    await expect(parseFloat(getComputedStyle(pill).borderTopLeftRadius)).toBeGreaterThanOrEqual(pill.offsetHeight / 2);
    await waitFor(() => expect(pill).toHaveTextContent(/^A-01-1Aisle A bawah 1$/));
    const unplaced = canvas.getByTestId("pick-shelf-302-0");
    await expect(unplaced.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    await expect(getComputedStyle(unplaced).color).not.toBe(getComputedStyle(pill).color);
  },
};

// PER RESI & ID — the same count read under each order's resi: ONE CARD per Dikemas order, headed on gray by its resi and
// its Order ID — both to copy — then n / total and its state; its products are rows in it, not a card each, with that
// order's own racks. An order with no resi says so, with nothing to copy.
export const ByResi: Story = {
  name: "By resi",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("pick-view-awb"));
    await waitFor(() => expect(canvas.getByTestId("pick-list-table")).toHaveAttribute("data-layout", "awb"));

    const groups = [...canvas.getByTestId("pick-list-table").querySelectorAll<HTMLElement>('[data-testid^="pick-awb-"]')]
      .map((el) => el.dataset.testid)
      .filter((id) => /^pick-awb-\d+$/.test(id ?? ""));
    await expect(groups).toEqual(["pick-awb-101", "pick-awb-103", "pick-awb-104"]);
    const resi = orders.find((o) => o.id === 101n)!.receiptCode;
    await expect(canvas.getByTestId("pick-awb-resi-101-copy")).toHaveTextContent(resi);
    await expect(canvas.getByTestId("pick-awb-order-101-copy")).toHaveTextContent("SP-2409-8841");
    // Both on the head's one line while they fit.
    const lineOf = (id: string) => Math.round(canvas.getByTestId(id).getBoundingClientRect().top);
    await expect(Math.abs(lineOf("pick-awb-resi-101") - lineOf("pick-awb-order-101"))).toBeLessThan(6);
    await countIs(canvas.getByTestId("pick-awb-line-count-101-301"), 0, 2);
    await expect(canvas.getByTestId("pick-awb-line-state-101-301")).toHaveTextContent("Waiting");
    await countIs(canvas.getByTestId("pick-awb-line-count-103-301"), 0, 1);
    await expect(canvas.getByTestId("pick-awb-shelf-103-301-43")).toHaveTextContent("B-02-1");
    await expect(canvas.getByTestId("pick-products-line")).toHaveTextContent("under its AWB");
    // 101's three products are three ROWS of one card, not three cards.
    const card = canvas.getByTestId("pick-awb-101");
    await expect(card.querySelectorAll('[data-testid^="pick-awb-line-101-"][data-total]')).toHaveLength(3);
    await expect(canvas.getByTestId("pick-awb-count-101")).toHaveTextContent(/^0 \/ 4 items$/);
    await expect(canvas.getByTestId("pick-awb-state-101")).toHaveTextContent("Waiting");

    // A row counted by hand says so in its own state, and the order's head follows.
    await userEvent.click(canvas.getByTestId("pick-awb-inc-101-301"));
    await expect(canvas.getByTestId("pick-awb-line-state-101-301")).toHaveTextContent("Partial");
    await expect(canvas.getByTestId("pick-awb-state-101")).toHaveTextContent("Partial");
  },
};

// ON A PHONE (a-pick-card-shows-asked-and-scanned) — a product is one block the whole width in both views: its two
// figures side by side, its − + and Penuhi a thumb high under them; an order's head is its resi and its Order ID alone.
export const OnAPhone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const [asked, scanned] = [...canvas.getByTestId("pick-scan-line-301").children] as HTMLElement[];
    await expect(Math.abs(asked!.getBoundingClientRect().width - scanned!.getBoundingClientRect().width)).toBeLessThan(2);
    await expect(canvas.getByTestId("pick-line-fill-301").getBoundingClientRect().height).toBeGreaterThanOrEqual(40);

    await userEvent.click(canvas.getByTestId("pick-view-awb"));
    await waitFor(() => expect(canvas.getByTestId("pick-awb-resi-101")).toBeVisible());
    await expect(canvas.queryByTestId("pick-awb-count-101")).toBeNull();
    await expect(canvas.queryByTestId("pick-awb-state-101")).toBeNull();
    await userEvent.click(canvas.getByTestId("pick-awb-inc-101-301"));
    await countIs(canvas.getByTestId("pick-awb-line-count-101-301"), 1, 2);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
  },
};

// A PRODUCT SHOWS ITS PICTURE (a-product-line-shows-its-picture) — Beras, the fixture product with one; a click opens it big
// (a-small-picture-opens-its-preview). The lines carry no picture: the page reads them in one ProductByIds. At the order's
// own address the browser tab names it by its number (the-browser-tab-names-the-page-and-its-record).
export const AProductShowsItsPicture: Story = {
  name: "Picture",
  beforeEach: () => {
    asTeam(11n)();
    withOrderStatus(106n, OrderStatus.PROCESSED)();
  },
  decorators: [inTabTitleFrame],
  render: () => <At106 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await tabTitleIs("#106 · PDC Warehouse");

    const image = await canvas.findByTestId("product-list-item-image-74", {}, { timeout: 4000 });
    await userEvent.click(image);
    const preview = await screen.findByTestId("image-preview");
    await waitFor(() => expect(preview).toBeVisible());
    await expect(preview).toHaveTextContent("Beras Pandan Wangi 5kg");
    // Esc once the preview hears it (escapeFrom): pressed before its layer armed, the Esc went to the page and the preview
    // stayed open — red under the batched late-frame probe (#409).
    await escapeFrom(preview);
    await waitFor(() => expect(screen.queryByTestId("image-preview")).toBeNull());
  },
};

// THE PRODUCT CODE COPIES (sku-is-copyable) — what the crew reads to a colleague or types into a search.
export const TheProductCodeCopies: Story = {
  name: "Product code copies",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("product-list-item-sku-301")).toHaveTextContent("KPH-M");
    await expect(canvas.getByTestId("product-list-item-sku-301").tagName).toBe("BUTTON");
  },
};

// THE PICTURES ARE ASKED WITH THE RACKS (#328, the-speed-audits-old-findings-are-fixed-smallest-first) — ProductByIds needs
// only the lines' product ids, so it goes out the moment OrderPickLines answers, while StockPickLocations is still out; it
// waited for it — three deep. The lines are asked once, the pictures once, and the page still draws once the lines AND
// their racks are in, never by halves. No shop is asked: the page names none (checked-orders-are-marked-picked).
let racksHeld: HeldRpc | undefined;

export const PicturesAskedWithTheRacks: Story = {
  name: "Pictures asked with the racks",
  beforeEach: () => {
    // Where the takes drew the lines from answers late — the pictures that used to queue behind it go out meanwhile.
    racksHeld = holdRpc(inventoryClient, "stockPickLocations");
    const spies = [spyOn(orderClient, "orderPickLines"), spyOn(productClient, "productByIds"), spyOn(shopClient, "shopByIds")];

    return () => {
      racksHeld?.restore();
      for (const spy of spies) spy.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Held: the racks. Asked all the same — the pictures of the Dikonfirmasi orders' products (101, 103, 104).
    await waitFor(
      () => {
        expect(callsOf(inventoryClient.stockPickLocations).length).toBeGreaterThan(0);
        expect(callsOf(productClient.productByIds).length).toBeGreaterThan(0);
      },
      { timeout: 5000 },
    );
    const asked = callsOf(productClient.productByIds)[0]![0] as { filter: { ids: bigint[] } };
    await expect(asked.filter.ids.map(String)).toEqual(["301", "302", "303"]);
    // ...and the page is not drawn by halves: still its first load's shape.
    await expect(canvas.getByTestId("pick-order-loading")).toBeInTheDocument();
    await expect(canvas.queryByTestId("pick-order-page")).toBeNull();

    racksHeld?.release();
    const page = await loaded(canvasElement);

    // All of it at once — the cards with their racks; the lines read once, the pictures once, no shop at all.
    await waitFor(() => expect(page.getByTestId("pick-shelf-301-41")).toHaveTextContent("A-01-1"), { timeout: 4000 });
    await expect(callsOf(orderClient.orderPickLines).length).toBe(1);
    await expect(callsOf(productClient.productByIds).length).toBe(1);
    await expect(callsOf(shopClient.shopByIds).length).toBe(0);
  },
};
