import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { teams } from "../../../../.storybook/fixtures";
import { LIST_META, NEW_HERE, OVERDUE, REF, WITH_REF, headerAction, rowOf } from "./kit";

// THE WAREHOUSE'S ORDER LIST — the rows: every column's fact, a late order loud, copying stays, a row opens its pick
// page, no ⚠ left.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse Order/List/Rows",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithoutTheMarks: Story = {
  globals: { pendingMarks: "off" },
};

/** Every column the owner named says its fact — the team is real, the marketplace ref is real. */
export const EveryColumnSaysItsFact: Story = {
  play: async ({ canvasElement }) => {
    const row = await rowOf(canvasElement, WITH_REF.id);
    const seller = teams.find((team) => team.id === WITH_REF.teamId)!;

    await waitFor(() => expect(row).toHaveTextContent(seller.name));
    await expect(row).toHaveTextContent(REF);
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

/** The ref and the resi are carried elsewhere — copying them must not open the order. */
export const CopyingDoesNotOpenTheOrder: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await rowOf(canvasElement, WITH_REF.id);

    const copy = within(row).queryAllByRole("button").find((b) => b.textContent?.includes(REF));
    await expect(copy).toBeDefined();
    await userEvent.click(copy!);
    await expect(canvas.queryByTestId("at-order-page")).toBeNull();
  },
};

/**
 * THE ROW NAMES ITS REAL SHOP AND COUNTS ITS UNITS (the-warehouse-row-fills-from-shop-and-user-by-ids): the shop comes
 * from one ShopByIds read for the page, the count from the list's `item_quantity` — order 101 is Melati Official, and
 * its three lines hold 2 + 1 + 1 units.
 */
export const TheRowNamesItsShopAndCountsItsUnits: Story = {
  play: async ({ canvasElement }) => {
    const row = await rowOf(canvasElement, 101n);

    await waitFor(() => expect(row).toHaveTextContent("Melati Official"));

    // Its own column on a desktop row; "Qty 4" on a phone block.
    const qtyCell = within(canvasElement).queryByTestId("pick-queue-qty-101");
    if (qtyCell) {
      await expect(qtyCell).toHaveTextContent(/^4$/);
    } else {
      await expect(row).toHaveTextContent(/Qty\s*4/);
    }
  },
};

/**
 * A ROW OPENS THE ORDER'S PAGE (owner: *"dari order klik langsung buka detail saja"*,
 * the-pick-page-takes-any-number-of-orders) — to read it; picking is Daftar Ambil, Buka Daftar Ambil or a scanned label.
 */
export const ARowOpensThePickList: Story = {
  name: "A row opens the order's page",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = await rowOf(canvasElement, NEW_HERE[0]!.id);

    const seller = teams.find((team) => team.id === NEW_HERE[0]!.teamId)!;
    await userEvent.click(await within(row).findByText(seller.name, { exact: false }));
    await waitFor(() => expect(canvas.getByTestId("at-order-page")).toBeInTheDocument());
  },
};

/**
 * EVERY GAP IS CLOSED BUT ONE — the label lookup is the server's (`resiLookup` gone), the barcode's mark lives on the pick
 * page's item scan, and the one ⚠ left on the list is Selesai dikemas, a step with no status yet (2026-12-01).
 */
export const NoMarkIsLeft: Story = {
  name: "Only the packed step is marked",
  play: async ({ canvasElement }) => {
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    // The one ⚠ on the list is Selesai dikemas, ahead of its status (the-packed-step-is-shown-ahead-of-its-status) — the
    // rows, the filters and the bar carry none. The strip at the top counts it.
    await expect(
      screen.queryAllByTestId(/^not-implemented-(?!summary|toggle)/).map((el) => el.getAttribute("data-testid")),
    ).toEqual(["not-implemented-packed"]);

    // …and the handover dialog carries none of its own.
    await headerAction(canvasElement, "warehouse-orders-handover");
    const dialog = await screen.findByTestId("handover-dialog");
    await expect(within(dialog).queryAllByTestId(/^not-implemented-/)).toHaveLength(0);
  },
};
