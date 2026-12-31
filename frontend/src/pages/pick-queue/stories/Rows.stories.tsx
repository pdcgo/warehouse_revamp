import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { orders, teams } from "../../../../.storybook/fixtures";
import { testsAt } from "../../../../.storybook/testViewport";
import { searchMarks } from "../../../components/chrome/searchMarkStory";
import { formatUnixDateTimeShort } from "../../../lib/datetime";
import { holdCard } from "../../../lib/holdStory";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, NEW_HERE, OVERDUE, REF, WITH_REF, headerAction, resiOf, rowOf } from "./kit";

// THE WAREHOUSE'S ORDER LIST — the rows: every column's fact, a late order loud, copying stays, its #id opens the order; a
// phone's card. What a click on the row does is ./Ticks, its ⋯ ./RowActions, its Status ./StatusPopup, its tags ./Tags.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Rows",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const DESKTOP = testsAt("desktop1440");
const PHONE = { viewport: { value: "mobile2" } };

export const WithoutTheMarks: Story = {
  globals: { pendingMarks: "off" },
};

/**
 * THE COLUMNS (the-warehouse-list-is-laid-out-as-the-restock-list): the seller over its code, the shop as its marketplace's
 * logo and its name over the Order ID, the resi, the items, the status, the tags, when it was placed and by whom, the
 * marketplace's date over its deadline.
 */
export const EveryColumnSaysItsFact: Story = {
  name: "Every column says its fact",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await rowOf(canvasElement, WITH_REF.id);
    const headings = [...canvasElement.querySelectorAll("thead th")].map((th) => th.textContent).filter(Boolean);
    await expect(headings).toEqual([
      "Seller",
      "Marketplace shop",
      "AWB",
      "Items",
      "Status",
      "Tags",
      "Created",
      "Marketplace date",
      "Actions",
    ]);

    const seller = teams.find((team) => team.id === WITH_REF.teamId)!;
    await waitFor(() => expect(canvas.getByTestId(`pick-queue-seller-${WITH_REF.id}`)).toHaveTextContent(seller.name));
    await expect(canvas.getByTestId(`pick-queue-seller-code-${WITH_REF.id}`)).toHaveTextContent(seller.teamCode);
    await expect(row).toHaveTextContent(REF);
    await expect(row).toHaveTextContent(resiOf(WITH_REF));
    await waitFor(() => expect(canvas.getByTestId(`pick-queue-created-by-${WITH_REF.id}`)).toHaveTextContent(/^by \S/));
    await expect(canvas.getByTestId(`pick-queue-created-${WITH_REF.id}`)).toHaveTextContent(formatUnixDateTimeShort(WITH_REF.createdAtUnix));
  },
};

/**
 * THE ROW'S OWN NUMBER AND ITS SHOP: #101 right of its box (the-order-id-is-right-of-the-box); the shop is its
 * marketplace's logo and its name, no marketplace name (a-shop-cell-is-its-logo-and-its-name).
 */
export const TheIdAndTheShop: Story = {
  name: "The #id, the shop's logo and name",
  play: async ({ canvasElement }) => {
    const row = await rowOf(canvasElement, 101n);
    const id = within(row).getByTestId("pick-queue-id-101");
    await expect(id).toHaveTextContent(/^#101$/);
    const box = within(row).getByTestId("pick-queue-select-101");
    await expect(id.getBoundingClientRect().left).toBeGreaterThanOrEqual(box.getBoundingClientRect().right);

    const shop = await within(row).findByTestId("order-shop-name");
    await waitFor(() => expect(shop).toHaveTextContent("Melati Official"));
    const cell = shop.parentElement!;
    await expect(cell.querySelector('[data-testid^="brand-logo-marketplace-"]')).not.toBeNull();
    await expect(cell.textContent).not.toMatch(/Shopee|Tokopedia|Lazada|TikTok/);
  },
};

/**
 * LATE IS LOUD — the deadline takes the MP date's second line when the order has one, and an overdue
 * order tints its whole row (or block), as on the seller's list.
 */
export const AnOverdueOrderTintsItsRow: Story = {
  play: async ({ canvasElement }) => {
    if (!OVERDUE) return; // the fixtures always carry one; the guard keeps a changed fixture honest
    const row = await rowOf(canvasElement, OVERDUE.id);

    await expect(row).toHaveAttribute("data-overdue", "true");
    await expect(within(row).getByTestId("order-deadline")).toHaveAttribute("data-urgency", "overdue");
  },
};

/** The ref and the resi are carried elsewhere — copying them neither opens the order nor ticks its row. */
export const CopyingDoesNotOpenTheOrder: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await rowOf(canvasElement, WITH_REF.id);

    const copy = within(row).queryAllByRole("button").find((b) => b.textContent?.includes(REF));
    await expect(copy).toBeDefined();
    await userEvent.click(copy!);
    await expect(canvas.queryByTestId("at-order-page")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-bulk-count")).toBeNull();
  },
};

/**
 * THE ROW NAMES ITS REAL SHOP AND COUNTS ITS UNITS (the-warehouse-row-fills-from-shop-and-user-by-ids): the shop comes
 * from one ShopByIds read for the page, the count from the list's `item_quantity` — order 101 is Melati Official, and
 * its three lines hold 2 + 1 + 1 units, said with their unit as the restock list says a box's.
 */
export const TheRowNamesItsShopAndCountsItsUnits: Story = {
  play: async ({ canvasElement }) => {
    const row = await rowOf(canvasElement, 101n);

    await waitFor(() => expect(row).toHaveTextContent("Melati Official"));
    await expect(within(row).getByTestId("pick-queue-qty-101")).toHaveTextContent(/^4 pcs$/);
  },
};

/** ITS #ID OPENS THE ORDER'S PAGE (a-click-on-a-row-ticks-it-and-its-id-opens-it) — a link, and the row stays unticked. */
export const TheIdOpensTheOrder: Story = {
  name: "The #id opens the order's page",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const id = NEW_HERE[0]!.id;
    await rowOf(canvasElement, id);

    const link = canvas.getByTestId(`pick-queue-open-detail-${id}`);
    await expect(link).toHaveAttribute("href", `/warehouse-orders/${id}/detail`);
    await userEvent.click(link);
    await waitFor(() => expect(canvas.getByTestId("at-order-page")).toBeInTheDocument());
  },
};

/**
 * THE SEARCH MARKS WHAT IT FOUND (a-search-marks-what-it-found) — the Order ID, the resi, or the whole number of an order;
 * found by the buyer, whom no column names, the row says so under its #id.
 */
export const TheSearchMarksWhatItFound: Story = {
  name: "The search marks what it found",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const search = "warehouse-orders-search";
    const row = "pick-queue-row-101";
    await rowOf(canvasElement, 101n);

    await searchMarks(canvasElement, { search, term: "2409-88", row, marks: ["2409-88"] });
    const resi = resiOf(orders.find((o) => o.id === 101n)!);
    await searchMarks(canvasElement, { search, term: resi, row, marks: [resi] });
    await searchMarks(canvasElement, { search, term: "101", row, marks: ["#101"] });

    const buyer = "Pak Joko";
    await searchMarks(canvasElement, { search, term: buyer, row: "pick-queue-row-110", marks: [buyer] });
    await expect(within(canvasElement).getByTestId("pick-queue-found-buyer-110")).toHaveTextContent(buyer);
  },
};

/**
 * ON A PHONE an order is a card, as a restock's box is: which one, where it has got to and when it must leave; the seller
 * and who typed it in; the shop and its Order ID; the courier's logo over the resi, and how many — no ⋯. HOLDING it opens
 * the order; a tap picks it (./Ticks).
 */
export const APhonesCard: Story = {
  name: "Phone — a card, held to open the order",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const card = await rowOf(canvasElement, 101n);
    await expect(card).toHaveAttribute("data-testid", "pick-queue-block-101");
    const inCard = within(card);
    await waitFor(() => expect(inCard.getByTestId("pick-queue-shop-101")).toHaveTextContent("Melati Official"));
    await expect(inCard.getByTestId("pick-queue-id-101")).toHaveTextContent("#101");
    await expect(inCard.getByTestId("pick-queue-seller-101")).toHaveTextContent("Toko Melati");
    await expect(inCard.getByTestId("pick-queue-ref-101")).toHaveTextContent("SP-2409-8841");
    await expect(inCard.getByTestId("pick-queue-receipt-101")).toHaveTextContent(resiOf(orders.find((o) => o.id === 101n)!));
    await waitFor(() => expect(inCard.getByTestId("brand-logo-courier-jne")).toBeVisible());
    await expect(inCard.getByTestId("pick-queue-qty-101")).toHaveTextContent("4 pcs");
    await expect(inCard.getByTestId("pick-queue-created-101")).toHaveTextContent(/^Created /);
    await expect(canvas.queryByTestId("pick-queue-actions-101")).toBeNull();

    await holdCard(card);
    await waitFor(() => expect(canvas.getByTestId("at-order-page")).toBeInTheDocument());
  },
};

/**
 * WHAT THE SERVER CANNOT DO YET IS MARKED (../pending.ts) — the strip at the top lists two parts, both on their filters
 * (./Filters). The Pengemasan card carries none since the status is on the server (#575); nor do the rows, the tabs and
 * the handover.
 */
export const WhatIsMarked: Story = {
  name: "What is marked not implemented yet",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    // The closed panels keep theirs in the page, unseen.
    const seen = screen.queryAllByTestId(/^not-implemented-/).filter((el) => el.checkVisibility({ visibilityProperty: true }));
    await expect(seen.map((el) => el.getAttribute("data-testid"))).toEqual(["not-implemented-summary", "not-implemented-toggle"]);
    await expect(
      within(canvas.getByTestId("warehouse-orders-stat-to-pack")).queryAllByTestId(/^not-implemented-/),
    ).toHaveLength(0);

    await userEvent.click(canvas.getByTestId("not-implemented-toggle"));
    for (const part of ["dateType", "deadline"]) {
      await waitFor(() => expect(canvas.getByTestId(`pending-row-${part}`)).toBeVisible());
    }
    await expect(canvas.queryByTestId("pending-row-picked")).toBeNull();

    // …and the handover dialog carries none of its own.
    await headerAction(canvasElement, "warehouse-orders-handover");
    const dialog = await screen.findByTestId("handover-dialog");
    await expect(within(dialog).queryAllByTestId(/^not-implemented-/)).toHaveLength(0);
  },
};
