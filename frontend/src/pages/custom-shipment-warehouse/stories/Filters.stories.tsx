import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { customShipmentScenario } from "../../../../.storybook/customShipmentScenario";
import { searchMarks } from "../../../components/chrome/searchMarkStory";
import { aWordIsOneRead } from "../../../components/chrome/settledSearchStory";
import { customShipmentClient } from "../../../api/clients";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, loaded, rowIds } from "./kit";

// THE FILTER STRIP, as the warehouse's restock list has it: the search across the room the strip leaves, then the team,
// the kind and the tags — each known by its icon — and Reset at its end from the start.

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/List/Filters",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every filter but the search carries its icon; Reset is a button, there from the start and off while nothing narrows. */
export const TheStrip: Story = {
  name: "The strip",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("team-select-icon")).toBeVisible();
    await expect(canvas.getByTestId("custom-shipment-kind-icon")).toBeVisible();
    await expect(canvas.getByTestId("custom-shipment-tag-filter-icon")).toBeVisible();

    const reset = canvas.getByTestId("custom-shipment-filters-clear");
    await expect(reset.tagName).toBe("BUTTON");
    await expect(reset).toBeDisabled();

    // The search takes the room the others leave: it is the widest thing on the strip.
    const search = canvas.getByTestId("custom-shipment-search").getBoundingClientRect().width;
    for (const id of ["custom-shipment-from-filter", "custom-shipment-kind-filter", "custom-shipment-tag-filter"]) {
      await expect(search).toBeGreaterThan(canvas.getByTestId(id).getBoundingClientRect().width);
    }
  },
};

/** A kind is its badge — in the list of choices and, picked, in the field — and narrows the table; Reset takes it back. */
export const TheKindIsItsBadge: Story = {
  name: "The kind is its badge",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const trigger = canvas.getByTestId("custom-shipment-kind");

    await userEvent.click(trigger);
    const option = await canvas.findByTestId("custom-shipment-kind-option-reship");
    await waitFor(() => expect(option).toBeVisible());
    await expect(within(option).getByTestId("custom-shipment-kind-reship")).toBeVisible();
    await userEvent.click(option);

    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["805", "803"]));
    await expect(within(trigger).getByTestId("custom-shipment-kind-reship")).toBeVisible();
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("kind=reship"));

    await userEvent.click(canvas.getByTestId("custom-shipment-filters-clear"));
    await waitFor(() => expect(rowIds(canvasElement)).toHaveLength(7));
    await expect(canvas.getByTestId("custom-shipment-filters-clear")).toBeDisabled();
  },
};

/**
 * THE TEAM FILTER NARROWS NOTHING YET, AND SAYS SO — the list read takes no owner team: the field carries its mark, a
 * pick is kept in the address and asks the server nothing new.
 */
export const TheTeamFilterIsMarked: Story = {
  name: "The team filter is marked",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const field = canvas.getByTestId("custom-shipment-from-filter");

    await expect(within(field).getByTestId("not-implemented-teamFilter")).toBeVisible();
    const before = customShipmentScenario.calls.filter((c) => c.rpc === "CustomShipmentList").length;
    await userEvent.click(within(field).getByRole("combobox"));
    const option = await screen.findByTestId("team-select-option-SL-01", {}, { timeout: 4000 });
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("from=12"));
    await expect(rowIds(canvasElement)).toHaveLength(7);
    await expect(customShipmentScenario.calls.filter((c) => c.rpc === "CustomShipmentList").length).toBe(before);
  },
};

// A TYPED WORD IS ONE READ, AND ITS KEYS DRAW THE SEARCH BOX ALONE (#500,
// the-list-searches-settle-in-their-box-warehouse-first): the box holds the word while it is typed (SettledSearch) and
// hands the list the word once typing pauses — no key draws the strip, so none draws the page or a row, and no prefix
// of the word is ever asked.
export const ATypedWordIsOneRead: Story = {
  name: "A typed word is one read",
  play: async ({ canvasElement }) => {
    await aWordIsOneRead(canvasElement, {
      search: "custom-shipment-search",
      strip: "custom-shipment-filters",
      word: "toko",
      reads: [[customShipmentClient, "customShipmentList"]],
    });
  },
};

// THE SEARCH MARKS WHAT IT FOUND (a-search-marks-what-it-found) — in the recipient's name, in the product's, and the parcel's
// own number only when it is the whole term, as the server matches it.
export const TheSearchMarksWhatItFound: Story = {
  name: "The search marks what it found",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const search = "custom-shipment-search";

    await searchMarks(canvasElement, { search, term: "rina", row: "custom-shipment-row-801", marks: ["Rina"] });
    await searchMarks(canvasElement, { search, term: "#801", row: "custom-shipment-row-801", marks: ["#801"] });
  },
};
