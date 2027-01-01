import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { productPlacesForStory } from "../../../../.storybook/batchStub";
import { inventoryClient } from "../../../api/clients";
import { pickOption } from "../../../components/chrome/layerStory";
import { typeNumber } from "../../../components/inputs/numberInputStory";
import { userEvent } from "../../../lib/userEventStory";
import { BATCH_DETAIL_META, loaded } from "./kit";

// BATCH DETAIL — Sesuaikan from a batch's page: the batch and its racks given, the product's places read once.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/Detail/Adjust",
  ...BATCH_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE PRODUCT'S RACKS ARE READ ONCE (#133, the-speed-audits-old-findings-are-fixed-smallest-first) — the page's own
// ProductPlaces names its shelves and gives the Adjust dialog each rack's figure; the dialog, mounted closed beside the
// page, read the same ProductPlaces again on every load.
export const TheRacksAreReadOnce: Story = {
  name: "Racks read once",
  beforeEach: () => {
    // Beras (74) holds 5 on A-01-1 and 2 on B-02-1 now.
    productPlacesForStory({ "74": [[41n, 5n], [43n, 2n]] });
    const spy = spyOn(inventoryClient, "productPlaces");

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("batch-detail-shelf-41")).toHaveTextContent("A-01-1"));

    await userEvent.click(canvas.getByTestId("batch-detail-adjust"));
    await waitFor(() => expect(screen.getByTestId("adjust-dialog")).toBeVisible());

    // At the top, the product's units here — 5 + 2 across its racks — and THIS batch with its own left
    // (the-adjust-dialog-leads-with-what-it-adjusts, the-batch-page-adjusts-its-own-batch).
    await expect(screen.getByTestId("adjust-available")).toHaveTextContent("7 units");
    const fixed = screen.getByTestId("adjust-batch-fixed");
    await expect(fixed).toHaveTextContent("Batch #5031");
    await expect(fixed).toHaveTextContent("Restock #503");
    await expect(screen.getByTestId("adjust-batch-left")).toHaveTextContent("7 units");

    // Only the racks 5031 was put on — A-01-1 and B-02-1, not A-01-2.
    const trigger = screen.getByTestId("rack-select");
    const root = trigger.closest<HTMLElement>('[data-scope="select"][data-part="root"]')!;
    await userEvent.click(trigger);
    await waitFor(() => expect(within(root).getByTestId("rack-select-option-41")).toBeVisible(), { timeout: 5000 });
    await expect(within(root).getByTestId("rack-select-option-43")).toBeInTheDocument();
    await expect(within(root).queryByTestId("rack-select-option-42")).toBeNull();

    // A-01-1 reads the page's figure: a recount to 3 is 5 before, down 2, 3 in total. The rack is picked once the list
    // takes the click and the count typed once the shut list has handed the focus back to its trigger (`pickOption`) —
    // typed at once, the key went to the trigger a frame later (#588) — the count a key at a time, the box settled.
    await pickOption(trigger, within(root).getByTestId("rack-select-option-41"));
    await typeNumber(screen.getByTestId("adjust-amount"), "3");
    await waitFor(() => expect(screen.getByTestId("adjust-delta-before")).toHaveTextContent(/^5$/));
    await expect(screen.getByTestId("adjust-delta-diff")).toHaveTextContent(/^Decreased\s*−2$/);
    await expect(screen.getByTestId("adjust-delta-total")).toHaveTextContent(/^3$/);

    await expect((inventoryClient.productPlaces as unknown as { mock: { calls: unknown[] } }).mock.calls).toHaveLength(1);

    // Rusak takes THIS batch — nothing opens to pick one.
    await userEvent.click(screen.getByTestId("adjust-reason-option-damaged"));
    await expect(screen.queryByTestId("adjust-batch")).toBeNull();
  },
};
