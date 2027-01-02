import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, besideTheOpenSidebar, marker, routedPage } from "../../../../.storybook/pageStory";
import { DESKTOP, PHONE, TAG, TAG_VIEWPORTS, orderTagScenario } from "../../../../.storybook/orderTagScenario";
import { orderExportScenario, withOrderStatus } from "../../../../.storybook/sessionScenario";
import { toastSays } from "../../../components/feedback/toastStory";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { OrdersPage } from "../index";
import { applyFilterPanel, filterControls, openFilterPanel, rowIds } from "./kit";

// THE SELLER'S ORDER LIST — ITS TAGS (backlog #100, live since the-order-tags-prototype-is-accepted). Orders have a tag
// list of their own (orders-have-their-own-tag-list) on the restock tags' accepted design
// (the-restock-tags-prototype-is-accepted): the order's tags as chips in a Tags column — after its status and
// before the dates; the system's first, purple with a lock — and a Tag filter behind the Filter button: SEVERAL tags, an
// order shown when it carries ANY of them, kept in the address and sent as the list's `tag_ids`. The stub's OrderService
// plays the tags (.storybook/orderTagScenario.ts). Since #223 (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-
// right-click, 🔄 2026-12-02) a desktop row shows its FIRST chip + `+N` on one line in a narrow column, so the Toko, *oleh
// …* and money cells are whole at 1440 beside the open sidebar; a phone's card keeps them on one line.
//
// The scene: Toko Melati's orders — 101 carries Kemasan Ulang (the warehouse's) + Kirim Pagi + VIP, 103 an admin's
// *Audit Admin*, 104 VIP; Toko Kenanga's *Bonus Stiker* (on its 110) is on the one list too, though no Melati order
// carries it. No tag here is the app's: there are no app-owned order tags for now.

const Routed = routedPage(
  [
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
  ],
  "/orders",
);

const meta = {
  title: "Pages/Selling/Orders/List/Tags",
  component: OrdersPage,
  parameters: { signedIn: true, dataRouter: true, layout: "fullscreen", viewport: { options: TAG_VIEWPORTS } },
  beforeEach: asTeam(12n),
  globals: DESKTOP,
  render: () => <Routed />,
} satisfies Meta<typeof OrdersPage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("order-row-101", {}, { timeout: 4000 });
  return canvas;
}

/** The phone's Tag field opened — a click on it; its options are inline, in the Filter sheet. */
async function openTagField(canvasElement: HTMLElement) {
  const controls = await filterControls(canvasElement);
  const field = within(controls.getByTestId("orders-tag-filter")).getByRole("combobox");
  await userEvent.click(field);
  const first = await screen.findByTestId(`order-tag-filter-option-${TAG.audit}`, {}, { timeout: 3000 });
  await waitFor(() => expect(first).toBeVisible());
  return field;
}

const headingsOf = (canvas: ReturnType<typeof within>) =>
  within(canvas.getByTestId("orders-table"))
    .getAllByRole("columnheader")
    .map((el) => el.textContent);

/**
 * CHIPS ON EVERY ROW — a Tags column after Status, before the dates: 101's FIRST chip by name and a `+2` naming Kirim Pagi
 * and VIP on hover, on one line (#223); 103's admin-made *Audit Admin*, purple with a lock; a custom tag plain; an order
 * with none offers a round + (a-tag-cell-offers-a-plus-and-opens-its-editor).
 */
export const ChipsOnEveryRow: Story = {
  name: "Chips on every row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const headers = headingsOf(canvas);
    await expect(headers.indexOf("Tags")).toBe(headers.indexOf("Status") + 1);
    await expect(headers[headers.indexOf("Tags") + 1]).toBe("Created");

    const chips101 = canvas.getByTestId("order-tags-101");
    await expect([...chips101.querySelectorAll("[data-tag-type]")].map((el) => el.textContent)).toEqual(["Kemasan Ulang"]);
    const first = canvas.getByTestId(`order-tags-101-${TAG.kemasanUlang}`);
    const more = canvas.getByTestId("order-tags-101-more");
    await expect(first).toHaveAttribute("title", "Kemasan Ulang");
    await expect(more).toHaveTextContent("+2");
    await expect(more).toHaveAttribute("title", "Kirim Pagi, VIP");
    await expect(first).toHaveAttribute("data-tag-type", "custom");
    await expect(canvas.queryByTestId(`order-tags-101-${TAG.kemasanUlang}-lock`)).toBeNull();

    await expect(canvas.getByTestId(`order-tags-103-${TAG.audit}`)).toHaveAttribute("data-tag-type", "system");
    await expect(canvas.getByTestId(`order-tags-103-${TAG.audit}-lock`)).toBeInTheDocument();
    await expect(canvas.getByTestId(`order-tags-104-${TAG.vip}`)).toHaveTextContent("VIP");
    await expect(canvas.getByTestId("order-tags-cell-102")).toContainElement(canvas.getByTestId("order-tags-add-102"));
    await expect(canvas.queryByTestId("order-tags-add-101")).toBeNull();

    // ONE line (#223): the first chip and its `+2` share a top, and the `+2` stays inside the narrow column.
    await expect(Math.abs(first.getBoundingClientRect().top - more.getBoundingClientRect().top)).toBeLessThan(4);
    await expect(more.getBoundingClientRect().right).toBeLessThanOrEqual(chips101.getBoundingClientRect().right + 0.5);
  },
};

/** The cells the narrow Tag column gives the width back to (#223) — each must read whole. */
const WHOLE = ["order-shop-name", "order-placed-by", "order-spend", "order-total-mp", "order-margin"];

const isCut = (el: HTMLElement) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1;

/**
 * AT 1440 BESIDE THE OPEN SIDEBAR, IN INDONESIAN (#223) — shops that start alike (*Melati Store / Official / Grosir*) and
 * 101's three tags: the page never scrolls sideways (the table does, in its own box, when its columns outgrow it), and no
 * shop name, *oleh …* line or amount is cut; 101's Tag cell is its first chip + `+2`.
 */
export const At1440NothingIsCut: Story = {
  name: "1440 beside the sidebar — Toko, oleh and the money whole",
  globals: { ...DESKTOP, locale: "id" },
  decorators: [besideTheOpenSidebar],
  beforeEach: withOrderStatus(106n, OrderStatus.SHIPPED),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(1440);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    const table = canvas.getByTestId("orders-table");
    await waitFor(() => expect(table.querySelectorAll('[data-testid="order-placed-by"]').length).toBeGreaterThan(5));
    const cells = WHOLE.flatMap((id) => [...table.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)]);
    await expect(cells.length).toBeGreaterThan(30);
    await expect(cells.filter(isCut).map((el) => el.textContent)).toEqual([]);
    const shops = new Set([...table.querySelectorAll('[data-testid="order-shop-name"]')].map((el) => el.textContent));
    await expect(shops).toEqual(new Set(["Melati Official", "Melati Store", "Melati Grosir"]));

    const tags101 = canvas.getByTestId("order-tags-101");
    await expect(tags101.querySelectorAll("[data-tag-type]")).toHaveLength(1);
    await expect(canvas.getByTestId("order-tags-101-more")).toHaveTextContent("+2");
    await expect(tags101.getBoundingClientRect().width).toBeLessThanOrEqual(96.5);
  },
};

/**
 * ANY OF THE PICKED — the Filter panel's tags are chips, several at once: VIP and *Audit Admin* leave the orders carrying
 * either (101, 104 for VIP; 103 for Audit Admin). Kept in the address (`?tag=11,1`), each named by a chip under the strip
 * whose × takes that one off.
 */
export const AnyOfThePickedTags: Story = {
  name: "Filter — several tags, any of them",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const panel = await openFilterPanel(canvasElement);
    await userEvent.click(panel.getByTestId(`orders-tag-chip-${TAG.vip}`));
    await userEvent.click(panel.getByTestId(`orders-tag-chip-${TAG.audit}`));
    await applyFilterPanel();

    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["101", "103", "104"]));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(`tag=${TAG.vip}%2C${TAG.audit}`));
    await expect(canvas.getByTestId(`orders-filters-applied-tag-${TAG.vip}`)).toHaveTextContent("Tag: VIP");
    await expect(canvas.getByTestId(`orders-filters-applied-tag-${TAG.audit}`)).toHaveTextContent("Tag: Audit Admin");

    await userEvent.click(canvas.getByTestId(`orders-filters-applied-tag-${TAG.audit}-remove`));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["101", "104"]));
  },
};

/**
 * THE FILTER OFFERS THE ORDERS' OWN LIST — every team's ORDER tags (Toko Kenanga's *Bonus Stiker*, *Pre-order* on nobody's
 * order yet), the system's first; no restock tag (*Barang kurang*, *Prioritas* — another list).
 */
export const TheFilterOffersTheOrdersOwnList: Story = {
  name: "Filter — the orders' own list, every team's",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const panel = await openFilterPanel(canvasElement);

    const offered = panel.getAllByTestId(/^orders-tag-chip-\d+$/).map((el) => el.getAttribute("data-testid")!.replace("orders-tag-chip-", ""));
    await expect(offered).toEqual([TAG.audit, TAG.bonusStiker, TAG.kemasanUlang, TAG.kirimPagi, TAG.preOrder, TAG.vip].map(String));
    await expect(panel.queryByText("Barang kurang")).toBeNull();
    await expect(panel.queryByText("Prioritas")).toBeNull();
  },
};

/**
 * OPENED AT `?tag=` A TAG NO ORDER HERE CARRIES (Toko Kenanga's *Bonus Stiker*) — a chip names it, nothing matches and
 * the empty hint says so; Reset takes the tag off with the rest.
 */
const AtBonusStiker = routedPage(
  [
    {
      path: "/orders",
      element: (
        <>
          <OrdersPage />
          <LocationProbe hidden />
        </>
      ),
    },
  ],
  `/orders?tag=${TAG.bonusStiker}`,
);

export const OpensFilteredFromTheAddress: Story = {
  name: "Filter — opened from the address, then cleared",
  render: () => <AtBonusStiker />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("orders-empty", {}, { timeout: 4000 });
    await waitFor(() => expect(canvas.getByTestId(`orders-filters-applied-tag-${TAG.bonusStiker}`)).toHaveTextContent("Tag: Bonus Stiker"));
    await expect(canvas.getByTestId("orders-empty")).toHaveTextContent("No orders match these filters.");

    await userEvent.click(canvas.getByTestId("orders-filters-clear"));
    await canvas.findByTestId("order-row-101", {}, { timeout: 4000 });
    await waitFor(() => expect(canvas.getByTestId("location-search")).not.toHaveTextContent("tag="));
  },
};

/**
 * THE STATISTICS AND EKSPOR FOLLOW THE TAGS — opened at `?tag=` VIP: the rows are 101 and 104; the statistics are asked
 * with the same pick (`OrderStatFilter.tag_ids`), and Ekspor writes exactly those two rows — one predicate on the server
 * (`scopedOrders`), so the file, the cards and the table agree.
 */
const AtVip = routedPage([{ path: "/orders", element: <OrdersPage /> }], `/orders?tag=${TAG.vip}`);

export const TheStatisticsAndEksporFollowTheTags: Story = {
  name: "Filter — the statistics and Ekspor follow it",
  render: () => <AtVip />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["101", "104"]));

    await userEvent.click(canvas.getByTestId("order-summary-toggle"));
    await waitFor(() => expect(canvas.getByTestId("order-summary")).toBeInTheDocument());
    await waitFor(() => expect(orderTagScenario.statTagIds).toEqual([TAG.vip]));

    await userEvent.click(canvas.getByTestId("orders-export"));
    await toastSays("Export ready — the file is downloading");
    await expect(orderExportScenario.last?.rows).toBe(2);
  },
};

/**
 * ON A PHONE — the card carries its tags on one line; the Tag field sits in the Filter sheet, narrows as it is picked, and
 * typing narrows what it offers.
 */
export const OnAPhone: Story = {
  name: "Phone — the card's tags, and the filter in the sheet",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(390);
    await expect(within(canvas.getByTestId("order-row-101")).getByTestId("order-tags-101")).toBeVisible();
    await expect(canvas.queryByTestId("order-tags-102")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    const field = await openTagField(canvasElement);
    await userEvent.type(field, "vi", { delay: 40 });
    await waitFor(() => expect(screen.queryByTestId(`order-tag-filter-option-${TAG.kirimPagi}`)).toBeNull());
    await userEvent.click(screen.getByTestId(`order-tag-filter-option-${TAG.vip}`));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["101", "104"]));
  },
};

/**
 * BESIDE A STATUS DATE — with the date filter on a status (`?date=shipping`) the list gains its *Tgl {status}* column
 * (the-order-list-filters-by-seven-dates), before the actions; the Tags column keeps its place after Status.
 */
const AtStatusDate = routedPage([{ path: "/orders", element: <OrdersPage /> }], "/orders?date=shipping");

export const TheColumnBesideAStatusDate: Story = {
  name: "Beside a status date column",
  render: () => <AtStatusDate />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(headingsOf(canvas)).toEqual([
      // The number's heading is only spoken (the-id-column-has-no-heading).
      "",
      "Shop",
      "Shipment",
      "Units",
      "Total cost",
      "MP total",
      "Gross margin",
      "Status",
      "Tags",
      "Created",
      "MP date",
      "Handed over on",
      "Actions",
    ]);
    await expect(canvas.getByTestId(`order-tags-101-${TAG.kemasanUlang}`)).toBeVisible();
  },
};
