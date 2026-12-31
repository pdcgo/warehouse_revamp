import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { customShipmentListTerms } from "../../../../.storybook/customShipmentScenario";
import { customShipmentClient } from "../../../api/clients";
import { searchMarks } from "../../../components/chrome/searchMarkStory";
import { aWordIsOneRead } from "../../../components/chrome/settledSearchStory";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, lastListRequest, loaded, rowIds } from "./kit";

// WHAT NARROWS THE TEAM'S LIST — the status tabs, the kind, the search; every one the server's, in the address. The Tag
// filter: Tags.stories.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/List/Filters",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE STATUS TABS cut the list to one step ON THE SERVER, and say so in the URL (a-lists-filters-live-in-the-url).
export const ATabNarrowsToItsStatus: Story = {
  name: "A tab narrows to its status",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-tab-picked"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["808", "802"]));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("status=picked"));
    await expect(lastListRequest()).toMatchObject({ filter: { status: 2 } });

    await userEvent.click(canvas.getByTestId("custom-shipment-tab-cancelled"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["806"]));
  },
};

// THE KIND is one filter in the strip — Kirim balik ke supplier leaves the two reships.
export const TheKindFilterNarrows: Story = {
  name: "The kind filter narrows",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-kind"));
    const option = await within(canvasElement).findByTestId("custom-shipment-kind-option-reship");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["805", "803"]));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("kind=reship"));
    await expect(lastListRequest()).toMatchObject({ filter: { kind: 2 } });
  },
};

// THE SEARCH IS THE SERVER'S, sent once typing pauses — the whole term in one request (pasted here as a person's quick
// typing would land), never one request per letter.
export const TheSearchSendsTheWholeTerm: Story = {
  name: "The search sends the whole term",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-search"));
    await userEvent.paste("Dimas");

    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["808"]));
    await expect(customShipmentListTerms().filter((q) => q !== "")).toEqual(["Dimas"]);
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("q=Dimas"));
  },
};

// NO LETTER MINIMUM (a-product-picker-needs-no-two-letters' spirit): ONE letter is asked of the server as typed — here
// nothing matches it, so the list says so and offers to clear the search.
export const OneLetterIsSearchedToo: Story = {
  name: "One letter is searched too",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-search"));
    await userEvent.paste("x");

    await waitFor(() => expect(customShipmentListTerms()).toContain("x"));
    await waitFor(() => expect(canvas.getByTestId("custom-shipments-empty")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("custom-shipments-empty-clear"));
    await waitFor(() => expect(rowIds(canvasElement)).toHaveLength(7));
  },
};

// A TYPED WORD IS ONE READ, AND ITS KEYS DRAW THE SEARCH BOX ALONE (#501,
// the-list-searches-settle-in-their-box-warehouse-first): the box holds the word while it is typed (SettledSearch) and
// hands the list the word once typing pauses — no key draws the strip, so none draws the page or a row, and no prefix
// of the word is ever asked.
export const ATypedWordIsOneRead: Story = {
  name: "A typed word is one read",
  play: async ({ canvasElement }) => {
    await aWordIsOneRead(canvasElement, {
      search: "custom-shipment-search",
      strip: "custom-shipment-filters",
      word: "pick",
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
