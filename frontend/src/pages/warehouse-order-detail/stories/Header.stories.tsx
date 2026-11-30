import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { REPRINT, withReprintedOrders } from "../../../../.storybook/reprintLabelScenario";
import { At103, AtElsewhere, FromTheList, WAREHOUSE_ORDER_DETAIL_META, loaded } from "./kit";

// THE WAREHOUSE'S ORDER PAGE — the heading: the title that sticks, the shop and the seller as one card, the way back, an
// order that is not this building's. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse Order/Detail/Header",
  ...WAREHOUSE_ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE HEADING STICKS ONCE IT HAS SCROLLED AWAY (the-title-row-is-the-sticky-bar) — hidden while it is on screen; after a
// jump down the page, the number in small with the SHOP under it (*Order #101* alone says nothing about whose parcel),
// back, and the acts as icons.
export const TheTitleSticks: Story = {
  name: "Title sticks",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const bar = canvas.getByTestId("warehouse-order-name-bar");

    await expect(bar).not.toHaveAttribute("data-shown");
    await waitFor(() => expect(canvas.getByTestId("warehouse-order-shop")).toHaveTextContent("Melati Official"));
    await userEvent.click(canvas.getByTestId("section-nav-info"));
    await waitFor(() => expect(bar).toHaveAttribute("data-shown"));
    await expect(bar).toHaveTextContent("Order #101");
    await expect(bar).toHaveTextContent("Melati Official");
    await expect(within(bar).getByTestId("warehouse-order-sticky-back")).toBeVisible();
    await expect(within(bar).getByTestId("warehouse-order-open-pick-sticky")).toBeVisible();
  },
};

// WHOSE PARCEL IT IS, AS ONE CARD (a-detail-leads-with-its-subject-card) — the shop with its marketplace and the
// marketplace's Order ID, which copies; the selling team beside it at the same size, as *Seller*, no type badge
// (a-team-of-a-known-type-shows-no-badge). The order's number copies too: it is what people quote.
export const TheShopAndTheSeller: Story = {
  name: "Shop and seller",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const card = canvas.getByTestId("warehouse-order-subject");

    await waitFor(() => expect(within(card).getByTestId("warehouse-order-shop")).toHaveTextContent("Shopee"));
    await expect(within(card).getByTestId("warehouse-order-shop")).toHaveTextContent("Order ID");
    await expect(within(card).getByRole("button", { name: /SP-2409-8841/ })).toBeInTheDocument();
    const seller = within(card).getByTestId("warehouse-order-seller");
    await waitFor(() => expect(seller).toHaveTextContent("Toko Melati"));
    await expect(seller).toHaveTextContent("Seller");
    await expect(seller).not.toHaveTextContent("Selling");
    // Beside the shop on a desktop, a thin line between.
    await expect(Math.round(seller.getBoundingClientRect().top)).toBeLessThan(
      Math.round(within(card).getByTestId("warehouse-order-shop").getBoundingClientRect().bottom),
    );
    await expect(within(canvas.getByTestId("warehouse-order-title")).getByRole("button", { name: /#101/ })).toBeInTheDocument();
  },
};

// THE DEADLINE RIDES BESIDE THE STEP while the parcel is still in the building — the marketplace's ship-by, in its band.
export const TheDeadlineIsBesideTheStep: Story = {
  name: "Deadline beside the step",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("warehouse-order-deadline")).toHaveTextContent(/left|late/);
  },
};

// CETAK ULANG LABEL (a-changed-label-asks-the-warehouse-to-reprint) — the seller changed 103's label after it was printed:
// the line under the card says so, and its Print Label opens the print page with this one order.
export const AReprintIsAskedUnderTheCard: Story = {
  name: "Reprint asked",
  beforeEach: () => {
    asTeam(11n)();
    return withReprintedOrders();
  },
  render: () => <At103 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("pick-reprint-label-line")).toHaveTextContent("Reprint label"));
    await userEvent.click(canvas.getByTestId("pick-reprint-label-print"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(`ids=${REPRINT.confirmed}`));
  },
};

// OPENED FROM THE LIST, BACK TO THE LIST (a-form-returns-where-it-was-opened) — with its tab and its search.
export const BackToTheList: Story = {
  name: "Back to the list",
  render: () => <FromTheList />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-order-back"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("?step=confirm&q=melati"));
  },
};

// AN ORDER ANOTHER BUILDING SHIPS reads as not found — with the way back to this building's list.
export const AnotherWarehousesOrderIsNotFound: Story = {
  name: "Another warehouse's order",
  render: () => <AtElsewhere />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("warehouse-order-error", {}, { timeout: 4000 })).toBeVisible();
    await expect(canvas.queryByTestId("warehouse-order-page")).toBeNull();
    await userEvent.click(canvas.getByTestId("warehouse-order-back"));
    await canvas.findByTestId("at-warehouse-orders");
  },
};

// A SELLING TEAM IS TURNED AWAY — this is the building's page; the seller's own is /orders/:id.
export const ASellingTeamIsTurnedAway: Story = {
  name: "A selling team",
  beforeEach: asTeam(12n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("warehouse-order-not-warehouse")).toBeVisible();
    await expect(canvas.queryByTestId("warehouse-order-page")).toBeNull();
  },
};
