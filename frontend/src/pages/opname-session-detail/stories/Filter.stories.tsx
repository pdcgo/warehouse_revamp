import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { type HeldRpc, callsOf, holdRpc } from "../../../../.storybook/holdRpc";
import { opnameClient, rackClient } from "../../../api/clients";
import { pickOption } from "../../../components/chrome/layerStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { userEvent } from "../../../lib/userEventStory";
import { OPNAME_DETAIL_META, loaded } from "./kit";

// STOCK COUNT DETAIL — what narrows its rows: the rack, the status, the search.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Detail/Filter",
  ...OPNAME_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// Only the differences — the rows the second person has to read.
export const OnlyDifferences: Story = {
  name: "Differences only",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const status = canvas.getByTestId("opname-detail-lens");
    await userEvent.click(status);
    await pickOption(status, canvas.getByTestId("opname-detail-lens-option-difference"));
    await waitFor(() => expect(canvas.queryByTestId("opname-row-1503")).toBeNull());
    await expect(canvas.getByTestId("opname-row-1501")).toBeInTheDocument();

    // Its own × brings every row back (every-filter-clears-from-its-own-x).
    await userEvent.click(canvas.getByTestId("opname-detail-lens-clear"));
    await loaded(canvasElement, "1503");
  },
};

// EVERY ROW STANDS ON A RACK, so the filter offers the racks alone — no Unplaced, which no row of a count is.
export const OneRack: Story = {
  name: "One rack",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const filter = within(canvas.getByTestId("opname-detail-rack-filter"));

    await userEvent.click(filter.getByTestId("rack-select"));
    const rack = await filter.findByTestId("rack-select-option-42");
    await waitFor(() => expect(rack).toBeVisible(), { timeout: 5000 });
    await expect(filter.queryByTestId("rack-select-option-0")).toBeNull();
    await pickOption(filter.getByTestId("rack-select"), rack);

    await waitFor(() => expect(canvas.queryByTestId("opname-row-1501")).toBeNull());
    await expect(canvas.getByTestId("opname-row-1502")).toBeInTheDocument();
    await userEvent.click(filter.getByTestId("rack-select-clear"));
    await loaded(canvasElement);
  },
};

// NOTHING MATCHES — said under the filters, with the way back to every row.
export const NothingMatches: Story = {
  name: "Nothing matches",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await fillIn(canvas.getByRole("textbox"), "zzz");
    const empty = await canvas.findByTestId("opname-detail-empty", {}, { timeout: 5000 });
    await userEvent.click(within(empty).getByRole("button"));
    await loaded(canvasElement);
  },
};

// A PHONE filters from a drawer (a-phone-filters-from-a-sheet), and its rack picker is a drawer of its own
// (a-phones-pickers-are-drawers).
export const Phone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("opname-detail-filters-open"));
    const sheet = await screen.findByTestId("opname-detail-filters-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await userEvent.click(within(sheet).getByTestId("rack-select"));
    const racks = await screen.findByTestId("rack-select-sheet");
    await waitFor(() => expect(racks).toBeVisible());
    await userEvent.click(await within(racks).findByTestId("rack-select-option-42"));
    await waitFor(() => expect(screen.queryByTestId("rack-select-sheet")).toBeNull());
    await userEvent.click(screen.getByTestId("opname-detail-filters-done"));

    await waitFor(() => expect(canvas.queryByTestId("opname-row-1501")).toBeNull());
    await expect(canvas.getByTestId("opname-row-1502")).toBeInTheDocument();
  },
};

// THE RACK FILTER'S RACKS ARE ASKED WITH THE COUNT (#134, the-speed-audits-old-findings-are-fixed-smallest-first) — they
// need only the warehouse, but the filter mounts under the session once it is named, so its read waited for the session
// and its people. The page asks it beside the session and hands it to the picker, which reads none of its own.
let sessionHeld: HeldRpc | undefined;

export const TheRacksAreAskedWithTheCount: Story = {
  name: "Racks asked with the count",
  beforeEach: () => {
    // The count answers late — the warehouse's racks go out meanwhile.
    sessionHeld = holdRpc(opnameClient, "opnameSessionDetail");
    const spy = spyOn(rackClient, "rackList");

    return () => {
      sessionHeld?.restore();
      spy.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(callsOf(rackClient.rackList)).toHaveLength(1), { timeout: 5000 });
    await expect(canvas.queryByTestId("opname-detail-page")).toBeNull();

    sessionHeld?.release();
    await loaded(canvasElement);

    // The filter offers the racks from that one answer.
    const filter = canvas.getByTestId("opname-detail-rack-filter");
    await userEvent.click(within(filter).getByTestId("rack-select"));
    await waitFor(() => expect(within(filter).getByTestId("rack-select-option-41")).toBeVisible(), { timeout: 5000 });
    await expect(callsOf(rackClient.rackList)).toHaveLength(1);
  },
};
