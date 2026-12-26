import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { productLeftItsRacksForStory } from "../../../../.storybook/batchStub";
import { withHistoryRecords } from "../../../../.storybook/historyRecords";
import { MovementKind } from "../../../gen/warehouse/inventory/v1/inventory_pb";
import { userEvent } from "../../../lib/userEventStory";
import { BATCH_DETAIL_META, loaded } from "./kit";

// BATCH DETAIL — Riwayat: its filters (the date, one kind), the kinds as badges, every rack named.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/Detail/History",
  ...BATCH_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ITS HISTORY — the put-away on each rack, at the accept; the reworked ledger. A line under the title saying what it
// holds, the date filter the section's width, each kind a badge in its colour and each rack a named pill
// (riwayat-reads-as-penempatan, the-batch-pages-racks-are-pills).
export const History: Story = {
  name: "History",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const panel = canvas.getByTestId("batch-history-panel");

    // On the page — no tab to open first.
    const table = await within(panel).findByTestId("batch-detail-history-table", {}, { timeout: 4000 });
    await expect(table).toHaveTextContent("A-01-1");
    await expect(table).toHaveTextContent("B-02-1");

    await expect(canvas.getByTestId("batch-history-panel-description")).toHaveTextContent(
      "Every movement of this batch's stock, from its arrival to its leaving.",
    );
    // The two filters span the section together — Kegiatan, then the date, the wider (riwayat-filters-by-one-kind).
    const filters = canvas.getByTestId("batch-detail-history-filters");
    await expect(filters.getBoundingClientRect().width).toBeGreaterThan(panel.getBoundingClientRect().width * 0.8);
    const date = canvas.getByTestId("batch-detail-date").getBoundingClientRect();
    const kindFilter = canvas.getByTestId("batch-detail-kind");
    await expect(kindFilter.getBoundingClientRect().right).toBeLessThan(date.left);
    await expect(kindFilter.getBoundingClientRect().width).toBeLessThan(date.width);
    await expect(kindFilter).toHaveAttribute("placeholder", "All activities");

    // The date's × — on screen once a window is set, back to every date in one click.
    await expect(canvas.queryByTestId("batch-detail-date-reset")).toBeNull();
    await userEvent.click(canvas.getByTestId("batch-detail-date"));
    await userEvent.click(await screen.findByTestId("batch-detail-date-quick-7"));
    await waitFor(() => expect(canvas.getByTestId("batch-detail-date")).toHaveTextContent("Last 7 days"));
    await userEvent.click(canvas.getByTestId("batch-detail-date-reset"));
    await waitFor(() => expect(canvas.getByTestId("batch-detail-date")).toHaveTextContent("All dates"));
    await expect(canvas.queryByTestId("batch-detail-date-reset")).toBeNull();

    // Each kind a badge in its colour — a put-away is stock IN, green.
    const kinds = table.querySelectorAll<HTMLElement>('[data-testid$="-kind"]');
    await expect(kinds.length).toBeGreaterThan(0);
    const received = [...kinds].find((el) => el.textContent === "Received")!;
    await expect(received.className).toMatch(/badge/);

    // Each rack a pill, as Penempatan's — its code bold and its name beside it (the-batch-pages-racks-are-pills).
    await expect(within(table).getAllByText("Aisle A bawah").length).toBeGreaterThan(0);
    const pills = table.querySelectorAll<HTMLElement>("[data-rack-code]");
    await expect(pills.length).toBeGreaterThan(0);
    await expect(pills[0]!.querySelector("svg.lucide-grid3x3, svg.lucide-grid-3x3")).not.toBeNull();
    await expect(pills[0]!.dataset.testid).toMatch(/^batch-detail-history-row-\d+-rack$/);

    // ONE KIND AT A TIME, read from the server — 5031 was put away and nothing has been picked from it: Picked is empty,
    // Received its two put-away rows.
    const pick = async (kind: MovementKind) => {
      await userEvent.click(kindFilter);
      const option = await screen.findByTestId(`batch-detail-kind-${kind}`);
      await waitFor(() => expect(option).toBeVisible());
      await userEvent.click(option);
    };
    await pick(MovementKind.PICK);
    await waitFor(() => expect(kindFilter).toHaveValue("Picked"));
    await waitFor(() => expect(within(panel).getByTestId("batch-detail-history-empty")).toBeVisible(), { timeout: 4000 });
    await pick(MovementKind.RECEIVE);
    await waitFor(() =>
      expect(within(panel).getAllByTestId(/^batch-detail-history-row-\d+$/)).toHaveLength(2),
    );
    // Its × — every kind again.
    await userEvent.click(canvas.getByTestId("batch-detail-kind-clear"));
    await waitFor(() => expect(kindFilter).toHaveValue(""));
  },
};

// THE RACK EACH MOVEMENT TOUCHED (backlog #47) — Riwayat's Rak names it on every row: 5031's put-away, one row per rack,
// A-01-1 and B-02-1; "Unplaced" never, as each of its rows touched a rack. Named from the warehouse's racks, so a
// rack the product has LEFT since (it sits on none now — ProductPlaces lists only racks holding it) still reads by its
// code, never "#41"; the put-away (Ditaruh) too.
export const HistoryNamesEachRack: Story = {
  name: "Each rack named",
  beforeEach: () => productLeftItsRacksForStory(74n),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const table = await within(canvas.getByTestId("batch-history-panel")).findByTestId(
      "batch-detail-history-table",
      {},
      { timeout: 4000 },
    );
    await waitFor(() => expect(table).toHaveTextContent("B-02-1"));
    const rows = within(table).getAllByTestId(/^batch-detail-history-row-\d+$/);
    await expect(rows).toHaveLength(2);
    for (const row of rows) {
      await expect(row).toHaveTextContent(/A-01-1|B-02-1/);
      await expect(row).not.toHaveTextContent(/#\d|Unplaced/);
    }

    const placed = canvas.getByTestId("batch-placements-panel");
    await expect(placed).toHaveTextContent("A-01-1");
    await expect(placed).toHaveTextContent("B-02-1");
    await expect(placed).not.toHaveTextContent(/#\d/);
  },
};

// A MOVEMENT NAMES ITS RECORD — what Riwayat looks like the day its rows carry one (historyRecords.tsx; pending.ts
// `record`).
export const NamesItsRecord: Story = {
  name: "Restock, order, transfer",
  decorators: [withHistoryRecords()],
};

export const NamesItsRecordOnAPhone: Story = {
  ...NamesItsRecord,
  name: "Restock, order, transfer on a phone",
  globals: { viewport: { value: "mobile1" } },
};
