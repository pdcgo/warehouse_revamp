import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { batchAsCreatedForStory } from "../../../../.storybook/batchStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { SELLING_BATCH_DETAIL_META, loaded } from "./kit";

const meta = {
  title: "Pages/Selling/Products/Batches/Detail/Header",
  ...SELLING_BATCH_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A BATCH THE OWNER CREATED (the-selling-owner-creates-a-batch, point 5 part 3) — its pill under the title reads *Buat Batch
// #N ›* over the teal, from the batch's origin (BATCH_ORIGIN_CREATE_BATCH — the stub's batchAsCreatedForStory, its record
// 7001), and opens that record as a restock's does.
export const ACreatedBatch: Story = {
  name: "A created batch",
  beforeEach: () => {
    batchAsCreatedForStory(7001n, 7001n);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const pill = canvas.getByTestId("selling-batch-detail-source");
    await expect(pill).toHaveTextContent(/^Create Batch #7001$/);
    await expect(pill).toHaveAttribute("data-kind", "create");
    await userEvent.click(pill);
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });
  },
};

/** KOREKSI HARGA — the dialog on THIS batch and its warehouse. */
export const CorrectPrice: Story = {
  name: "Correct Price",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("selling-batch-detail-warehouse")).toHaveTextContent("Gudang Pusat"));
    await userEvent.click(canvas.getByTestId("selling-batch-detail-correct-price"));
    const form = within(await screen.findByTestId("correct-price-dialog"));
    await waitFor(() => expect(form.getByTestId("correct-price-batch")).toHaveTextContent("Batch #7001 · Gudang Pusat"));
  },
};

/**
 * A CS reads the batch only — no Koreksi Harga (the-owning-team-revalues-with-a-reason). Acceptance:
 * docs/acceptances/inventory/batch.md given 23.
 */
export const ACsReadsOnly: Story = {
  name: "A CS reads only",
  beforeEach: asRole(Role.SELLING_CS),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("selling-batch-detail-correct-price")).toBeNull();
  },
};

/** BACK — opened by a link, the page returns to the Batch list. */
export const BackGoesToTheList: Story = {
  name: "Back to the list",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("selling-batch-detail-back"));
    await canvas.findByTestId("at-selling-batches");
  },
};
