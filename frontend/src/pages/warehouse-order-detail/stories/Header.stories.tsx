import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { teams } from "../../../../.storybook/fixtures";
import { asTeam } from "../../../../.storybook/pageStory";
import { REPRINT, withReprintedOrders } from "../../../../.storybook/reprintLabelScenario";
import { escapeFrom } from "../../../components/chrome/layerStory";
import { userEvent } from "../../../lib/userEventStory";
import { At103, AtElsewhere, FromTheList, WAREHOUSE_ORDER_DETAIL_META, loaded } from "./kit";

// THE WAREHOUSE'S ORDER PAGE — the heading: the title that sticks, the shop and the seller (in Info now), the way back, an
// order that is not this building's. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/Detail/Header",
  ...WAREHOUSE_ORDER_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE HEADING STICKS ONCE IT HAS SCROLLED AWAY (the-title-row-is-the-sticky-bar) — hidden while it is on screen; after a
// jump down the page, the number in small with its STEP AND ITS DEADLINE under it, not the shop (owner: *"di heading
// sticky, di bawah pesanan ganti status dan deadline jika ada"*, the-sticky-bar-says-the-step-and-the-deadline), back, and
// the acts as icons.
export const TheTitleSticks: Story = {
  name: "Title sticks",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const bar = canvas.getByTestId("warehouse-order-name-bar");

    await expect(bar).not.toHaveAttribute("data-shown");
    await waitFor(() => expect(canvas.getByTestId("warehouse-order-seller")).toHaveTextContent("Toko Melati"));
    await userEvent.click(canvas.getByTestId("section-nav-timeline"));
    await waitFor(() => expect(bar).toHaveAttribute("data-shown"));
    await expect(bar).toHaveTextContent("Order #101");
    const line = within(bar).getByTestId("warehouse-order-sticky-status");
    await expect(within(line).getByTestId("warehouse-order-sticky-step")).toHaveTextContent("To confirm");
    await expect(within(line).getByTestId("warehouse-order-sticky-deadline")).toHaveTextContent(/left|late/);
    // Under the number, not beside it.
    await expect(line.getBoundingClientRect().top).toBeGreaterThan(
      within(bar).getByRole("heading").getBoundingClientRect().bottom - 1,
    );
    await expect(bar).not.toHaveTextContent("Melati Official");
    await expect(within(bar).getByTestId("warehouse-order-sticky-back")).toBeVisible();
    await expect(within(bar).getByTestId("warehouse-order-open-pick-sticky")).toBeVisible();
  },
};

// WHOSE PARCEL IT IS, IN INFO (owner: *"order id dan info di atas taruh saja di info order, info order di atas tag"*,
// info-carries-the-subject-above-tag) — no card over the page: Info leads with the marketplace's Order ID, which copies,
// and the selling team as *Team* (owner: *"ganti aja jadi tim"*), no type badge (a-team-of-a-known-type-shows-no-badge);
// the shop and its marketplace are folded under *Created by* (owner: *"shop di bawah created by"*,
// info-folds-under-created-by). The order's number copies too: it is what people quote.
export const TheShopAndTheSeller: Story = {
  name: "Shop and seller in Info",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const info = canvas.getByTestId("warehouse-order-info");

    await expect(canvas.queryByTestId("warehouse-order-subject")).toBeNull();
    await expect(
      within(within(info).getByTestId("warehouse-order-ref")).getByRole("button", { name: /SP-2409-8841/ }),
    ).toBeInTheDocument();
    const seller = within(info).getByTestId("warehouse-order-seller");
    await waitFor(() => expect(seller).toHaveTextContent("Toko Melati"));
    await expect(seller).not.toHaveTextContent("Selling");
    // The shop, folded under Created by — its marketplace and its name once opened.
    await userEvent.click(canvas.getByTestId("warehouse-order-info-toggle"));
    const shop = within(info).getByTestId("warehouse-order-shop");
    await waitFor(() => expect(shop).toBeVisible());
    await waitFor(() => expect(shop).toHaveTextContent("Shopee"));
    await expect(shop).toHaveTextContent("Melati Official");
    await expect(within(canvas.getByTestId("warehouse-order-title")).getByRole("button", { name: /#101/ })).toBeInTheDocument();
  },
};

// THE TEAM'S PICTURE, WHEN IT HAS ONE (owner: *"apa tim punya gambar?"*) — a team manager sets it in Pengaturan; Info's
// *Team* shows it, and a click opens it big (a-small-picture-opens-its-preview). Toko Melati is given one for this story
// alone; with none, its initials show and open nothing.
export const TheTeamsPictureOpensBig: Story = {
  name: "Team picture",
  beforeEach: () => {
    const melati = teams.find((team) => team.id === 12n)!;
    const before = melati.imageUrl;
    melati.imageUrl =
      "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='64' height='64' fill='%23e11d48'/></svg>";
    return () => {
      melati.imageUrl = before;
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const team = canvas.getByTestId("warehouse-order-seller");

    const picture = await within(team).findByTestId("team-item-image-12", {}, { timeout: 4000 });
    await userEvent.click(picture);
    const preview = await screen.findByTestId("image-preview");
    await waitFor(() => expect(preview).toBeVisible());
    await expect(preview).toHaveTextContent("Toko Melati");
    await escapeFrom(preview);
    await waitFor(() => expect(screen.queryByTestId("image-preview")).toBeNull(), { timeout: 5000 });
  },
};

// THE TEAM AND THE PERSON WHO TYPED IT IN, EACH WITH THEIR PICTURE, SMALL AND ROUND (owner: *"created by juga punya gambar,
// gambar keduanya buat lebih kecil dan circle"*) — the shared TeamItem and UserItem at `xs`, the team's drawn as a circle.
export const TheTwoPicturesAreSmallAndRound: Story = {
  name: "Team and typist pictures",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const team = canvas.getByTestId("warehouse-order-seller");
    const typist = await canvas.findByTestId("warehouse-order-typist", {}, { timeout: 4000 });

    await waitFor(() => expect(typist).toHaveTextContent("Eko Prasetyo"));
    for (const fact of [team, typist]) {
      const avatar = fact.querySelector<HTMLElement>(".chakra-avatar__root")!;
      await expect(avatar.getBoundingClientRect().height).toBeLessThanOrEqual(24);
      await expect(parseFloat(getComputedStyle(avatar).borderTopLeftRadius)).toBeGreaterThanOrEqual(avatar.offsetHeight / 2);
    }
  },
};

// …AND WITH NONE, ITS INITIALS — nothing to click.
export const TheTeamsInitialsOpenNothing: Story = {
  name: "Team initials",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const team = canvas.getByTestId("warehouse-order-seller");

    await waitFor(() => expect(team).toHaveTextContent("Toko Melati"));
    await expect(within(team).queryByTestId("team-item-image-12")).toBeNull();
    await expect(within(team).queryByRole("button")).toBeNull();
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
// the line under the title says so, and its Print Label opens the print page with this one order.
export const AReprintIsAskedUnderTheTitle: Story = {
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

    await waitFor(() => expect(canvas.getByTestId("warehouse-order-error")).toBeVisible(), { timeout: 4000 });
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

    await waitFor(() => expect(canvas.getByTestId("warehouse-order-not-warehouse")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("warehouse-order-page")).toBeNull();
  },
};
