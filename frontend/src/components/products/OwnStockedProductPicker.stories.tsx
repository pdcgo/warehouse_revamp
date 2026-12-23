import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { products, teams } from "../../../.storybook/fixtures";
import { userEvent } from "../../lib/userEventStory";
import { OwnStockedProductPicker, description } from "./OwnStockedProductPicker";

// The INTERSECTION picker: my catalogue ∩ what this building holds. Only its load semantics are
// pinned here — the shared dialog behaviour lives once in OwnProductPicker.stories.tsx.
const meta = {
  title: "Components/Products/OwnStockedProductPicker",
  component: OwnStockedProductPicker,
  parameters: {
    docs: { description: { component: description } },
    signedIn: true,
  },
  args: { teamId: teams[0]!.id, warehouseId: teams[0]!.id, value: [], onChange: fn() },
} satisfies Meta<typeof OwnStockedProductPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

// ⚠ THE WHOLE POINT, and the one thing AllStockedProductPicker does NOT do. All three fixture
// products are on this warehouse's shelf, but 73 belongs to team 13 — so it is listed by the "all"
// picker and excluded here. "Own" means own CATALOGUE, resolved in product_service and handed to
// inventory as a `product_ids` narrowing, because inventory has no owner axis of its own.
export const ExcludesAnotherTeamsStockedGoods: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("product-picker-trigger"));

    const dialog = await screen.findByTestId("product-picker-dialog");
    await waitFor(() => expect(dialog).toBeVisible());

    // Mine, on the shelf → listed.
    await expect(await screen.findByTestId(`product-picker-option-${products[0]!.id}`)).toBeInTheDocument();
    await expect(await screen.findByTestId(`product-picker-option-${products[1]!.id}`)).toBeInTheDocument();
    // Team 13's, on the same shelf → not mine, so not here.
    await expect(screen.queryByTestId(`product-picker-option-${products[2]!.id}`)).toBeNull();
  },
};

// A SEARCH replaces the whole-catalogue resolve rather than intersecting with it — ProductList only
// ever returns my products, so the term is already narrowed to my catalogue by construction. And it
// stays narrowed: another team's stocked product is not findable here even by name.
export const SearchStaysInsideMyCatalogue: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("product-picker-trigger"));
    await waitFor(() => expect(screen.getByTestId("product-picker-dialog")).toBeVisible());

    // "Gula" is team 13's product — stocked in this warehouse, and still not mine to request.
    await userEvent.type(screen.getByTestId("product-picker-search"), "Gula", { delay: 40 });

    await waitFor(async () => await expect(screen.getByTestId("product-picker-empty")).toBeInTheDocument());
  },
};

// A caller with no team yet gets the no-team state rather than a call authorized as nobody — and,
// crucially, rather than an unnarrowed `product_ids` that would show the ENTIRE warehouse as if it
// were this team's catalogue.
export const NoTeamSelected: Story = {
  args: { teamId: 0n },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("product-picker-trigger"));

    await expect(await screen.findByTestId("product-picker-no-team")).toBeInTheDocument();
    await expect(screen.queryByTestId("product-picker-list")).toBeNull();
  },
};

// A TABLE, AS THE RESTOCK FORM'S PICKER — Product | Ongoing | Ready, and no team badge on a row: every product listed is
// the caller's own, so its team says nothing (own-pickers-carry-no-team-badge). Both figures are THIS warehouse's — the
// one the goods leave from (a-transfer-picks-from-the-sending-warehouse).
export const ATableOfThisWarehousesFigures: Story = {
  name: "A table of this warehouse's figures",
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("product-picker-trigger"));
    const table = await screen.findByTestId("product-picker-list");
    await expect(table.tagName).toBe("TABLE");
    await expect(within(table).getByText("Product")).toBeInTheDocument();
    await expect(within(table).getByText("Ongoing")).toBeInTheDocument();
    await expect(within(table).getByText("Ready")).toBeInTheDocument();

    // Fixture product 72 at Gudang Pusat: three on the shelf, six already ongoing.
    await waitFor(async () => {
      await expect(screen.getByTestId(`product-picker-ready-${products[1]!.id}`)).toHaveTextContent(/^3$/);
      await expect(screen.getByTestId(`product-picker-ongoing-${products[1]!.id}`)).toHaveTextContent(/^6$/);
    });
    await expect(screen.getByTestId(`product-picker-option-${products[0]!.id}`)).not.toHaveTextContent(/Gudang Pusat|Team #?11/);
  },
};

// NOTHING OF MINE IN THIS WAREHOUSE — the picker says so in the caller's words: it is THEIR stock that is missing, not the
// warehouse's (other teams may well keep goods there).
export const NoStockOfMineHere: Story = {
  name: "No stock of mine here",
  args: { warehouseId: 14n },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("product-picker-trigger"));
    const empty = await screen.findByTestId("product-picker-empty", {}, { timeout: 4000 });
    await expect(empty).toHaveTextContent("You have no stock in this warehouse yet");
    await expect(empty).toHaveTextContent("Only products on this warehouse's shelves can be picked.");
  },
};
