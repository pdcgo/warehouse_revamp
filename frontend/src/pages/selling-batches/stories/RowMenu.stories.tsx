import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { holdForActs } from "../../../lib/holdStory";
import { userEvent } from "../../../lib/userEventStory";
import { SELLING_BATCHES_META, loaded } from "./kit";

const meta = {
  title: "Pages/Selling/Products/Batches/List/Row Menu",
  ...SELLING_BATCHES_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** KOREKSI HARGA, IN THE ROW'S ⋯ — the owner's act on a batch, as on its product's page: the dialog on THIS batch and its warehouse. */
export const CorrectPriceFromTheRow: Story = {
  name: "Correct Price",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("selling-batches-actions-7002"));
    const item = await screen.findByTestId("selling-batches-correct-7002");
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);

    const form = within(await screen.findByTestId("correct-price-dialog"));
    await waitFor(() => expect(form.getByTestId("correct-price-batch")).toHaveTextContent("Batch #7002 · Gudang Cabang"));
  },
};

/** ON A PHONE the card is held for it — the same act, from the bottom. */
export const CorrectPriceFromAHeldCard: Story = {
  name: "Correct Price on a phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("selling-batches-hold-hint")).toBeVisible();

    const sheet = await holdForActs(canvas.getByTestId("selling-batches-row-7002"), "selling-batches-row-menu-7002");
    await userEvent.click(within(sheet).getByTestId("selling-batches-correct-7002"));

    const form = within(await screen.findByTestId("correct-price-dialog"));
    await waitFor(() => expect(form.getByTestId("correct-price-batch")).toHaveTextContent("Batch #7002 · Gudang Cabang"));
  },
};

/**
 * A CS reads the rows only — no ⋯, no Koreksi Harga (the-owning-team-revalues-with-a-reason). Acceptance:
 * docs/acceptances/inventory/batch.md given 22.
 */
export const ACsReadsOnly: Story = {
  name: "A CS reads only",
  beforeEach: asRole(Role.SELLING_CS),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("selling-batches-actions-7003")).toBeNull();
    await expect(canvas.queryByRole("columnheader", { name: "Batch actions" })).toBeNull();
  },
};
