import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import {
  ACCEPT_META,
  A_01_1,
  BERAS,
  B_02_1,
  PHOTO,
  TEH,
  count,
  countWhole,
  expectAccept,
  lineOf,
  loaded,
  openProblemNote,
  place,
  saveProblemNote,
} from "./kit";

// WHAT A TRANSFER'S LINE DOES NOT HAVE — everything else about counting one is the restock's, and checked there
// (pages/restock-accept/stories/Count.stories.tsx).

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Accept/Count",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// MORE THAN WAS SENT CANNOT ARRIVE — the count shows with its warning, in the transfer's words, and holds Terima: the box is
// counted again, for nobody edits a transfer's line at the door.
export const MoreThanWasSent: Story = {
  name: "More than was sent",
  play: async ({ canvasElement }) => {
    await count(canvasElement, BERAS.productId, "4");
    const line = await lineOf(canvasElement, BERAS.productId);

    const over = await line.findByTestId(`accept-over-${BERAS.productId}`);
    await expect(over).toHaveTextContent("1 more than was sent");
    await expect(over).toHaveTextContent("Count the box again");
    await expectAccept(canvasElement, false);
  },
};

// NO WORTH AND NO EXPIRY — a warehouse is given no price for another team's goods (a-warehouse-sees-no-seller-money), and each
// unit keeps the expiry of the batch it left (the-receiver-mints-one-batch-per-source-batch): the problems are counted, never
// priced, and no date is asked for.
export const NoWorthAndNoExpiry: Story = {
  name: "No worth, no expiry",
  play: async ({ canvasElement }) => {
    const id = BERAS.productId;
    await count(canvasElement, id, "2", "1");
    const line = await lineOf(canvasElement, id);

    await waitFor(() => expect(line.getByTestId(`accept-broken-count-${id}`)).toHaveTextContent("1"));
    await expect(line.getByTestId(`accept-missing-${id}`)).toHaveTextContent("1");
    await expect(line.queryByTestId(`accept-broken-value-${id}`)).toBeNull();
    await expect(line.queryByTestId(`accept-missing-value-${id}`)).toBeNull();
    await expect(line.queryByTestId(`accept-expiry-${id}`)).toBeNull();
    await expect(line.queryByText(/expiry/i)).toBeNull();
  },
};

// A PHOTO IS SHOWN, MARKED, AND NOT WAITED FOR — nothing keeps a transfer's photo yet (../pending.ts): its picker carries the
// mark, Simpan stays on, the line shows the picture, and Terima is free.
export const APhotoIsOnlyShown: Story = {
  name: "A photo is only shown",
  play: async ({ canvasElement }) => {
    const id = BERAS.productId;
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("not-implemented-summary")).toBeVisible();

    await count(canvasElement, id, "3", "1");
    await place(canvasElement, id, 0, A_01_1);
    await countWhole(canvasElement, TEH.productId, B_02_1);

    const note = await openProblemNote(canvasElement, "broken", id);
    await expect(note.getByTestId("not-implemented-photos")).toBeVisible();
    await userEvent.upload(note.getByTestId(`accept-broken-photo-${id}-input`), PHOTO());
    await waitFor(() => expect(note.getByTestId(`accept-broken-photo-${id}-shown`)).toHaveAttribute("data-state", "shown"));
    await expect(note.getByTestId(`accept-broken-block-${id}-save`)).toBeEnabled();
    await saveProblemNote("broken", id);

    await waitFor(() => expect(canvas.getByTestId(`accept-broken-block-${id}-photo`)).toBeVisible(), { timeout: 5000 });
    await expectAccept(canvasElement, true);
  },
};
