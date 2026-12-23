import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { SUPPLIER_DISCOVER_META, NUSANTARA, SINAR, SUMBER, loaded } from "./kit";

// DISCOVER SUPPLIERS — the table view — a row lighting up, the description column
// (discover-table-shows-the-description), the figures last. The page's stories are grouped by the part of the screen
// they are about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Suppliers/Discover Supplier/List/Table",
  ...SUPPLIER_DISCOVER_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const TableView: Story = {
  name: "Table view",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("discover-suppliers-view-table"));
    await waitFor(() => expect(canvas.getByTestId("discover-suppliers-table")).toHaveAttribute("data-view", "table"));
  },
};

// NO ROW LIGHTS UP under the pointer (a-table-row-lights-up, reversed — the owner: *"i change my mind, no hover"*):
// the pointed row's cells keep the ground they rest on, the band or the surface. Driven by `data-hover`, which
// Chakra's `_hover` honours — a synthetic pointer sets no CSS `:hover`.
export const ATableRowDoesNotLightUp: Story = {
  name: "Row does not light up",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("discover-suppliers-view-table"));

    const row = await canvas.findByTestId(`discover-supplier-row-${SUMBER.id}`);
    await waitFor(() => expect(row.tagName).toBe("TR"));
    const cells = within(row).getAllByRole("cell");
    const resting = cells.map((cell) => getComputedStyle(cell).backgroundColor);
    row.setAttribute("data-hover", "");
    // A beat past the hover's 120ms, so a light easing in would have landed.
    await new Promise((r) => setTimeout(r, 300));
    await expect(cells.map((cell) => getComputedStyle(cell).backgroundColor)).toEqual(resting);
  },
};

// THE TABLE SHOWS THE DESCRIPTION — what the supplier sells, in its own column; a dash when it has none
// (discover-table-shows-the-description).
export const TheTableShowsTheDescription: Story = {
  name: "Description column",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("discover-suppliers-view-table"));

    await waitFor(() =>
      expect(within(canvas.getByTestId("discover-suppliers-table")).getByRole("columnheader", { name: "Description" })).toBeVisible(),
    );
    await expect(canvas.getByTestId(`discover-table-description-${NUSANTARA.id}`)).toHaveTextContent(NUSANTARA.description);
    await expect(canvas.getByTestId(`discover-table-description-${SINAR.id}`)).toHaveTextContent("—");
  },
};

// …and the table carries them last, at the right edge, as the supplier list does — a dash for a supplier none of whose
// goods ever arrived.
export const TheTableCarriesTheFiguresLast: Story = {
  name: "Figures last",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("discover-suppliers-view-table"));
    await waitFor(() => expect(canvas.getByTestId("discover-suppliers-table")).toHaveAttribute("data-view", "table"));

    const headers = within(canvas.getByTestId("discover-suppliers-table"))
      .getAllByRole("columnheader")
      .map((h) => h.textContent ?? "");
    await expect(headers.at(-2)).toMatch(/^Sold/);
    await expect(headers.at(-1)).toMatch(/^Ready/);
    await expect(canvas.getByTestId(`discover-sold-${SUMBER.id}`)).toHaveTextContent(/^1\.507ordered \w+ \d+, \d{4}$/);
    await expect(canvas.getByTestId(`discover-ready-${SUMBER.id}`)).toHaveTextContent(/^151restocked \w+ \d+, \d{4}$/);
    await expect(canvas.getByTestId(`discover-sold-${SINAR.id}`)).toHaveTextContent("—");
  },
};
