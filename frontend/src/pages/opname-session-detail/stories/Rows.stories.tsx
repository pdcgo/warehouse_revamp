import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { layerHears } from "../../../components/chrome/layerStory";
import { buttonDialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { userEvent } from "../../../lib/userEventStory";
import { OPNAME_DETAIL_META, loaded } from "./kit";

// STOCK COUNT DETAIL — its rows: a product on a rack each, and the one act on them.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Detail/Rows",
  ...OPNAME_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A ROW OPENS ITS PRODUCT (a-row-that-opens-its-record-lights-up).
export const OpensItsProduct: Story = {
  name: "Opens its product",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("opname-row-book-1503"));
    await canvas.findByTestId("at-product");
  },
};

// A DOUBTFUL ROW IS ASKED TO BE COUNTED AGAIN: its count and its reasons are cleared
// (a-counted-row-is-read-only-until-sent-back). The dialog names the product and what its status becomes; a row not counted
// yet has no button.
export const AskForARecount: Story = {
  name: "Ask for a recount",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("opname-row-send-back-1504")).toBeNull();
    await userEvent.click(canvas.getByTestId("opname-row-send-back-1503"));
    const dialog = await screen.findByRole("alertdialog");
    await layerHears(dialog);
    await expect(within(dialog).getByTestId("opname-send-back-identity")).toHaveTextContent("Gula Pasir 1kg");
    await expect(within(dialog).getByTestId("opname-send-back-status-from")).toHaveTextContent("Counted");
    await expect(within(dialog).getByTestId("opname-send-back-status-to")).toHaveTextContent("Not counted");
    await userEvent.click(within(dialog).getByTestId("confirm-action"));

    await toastSays("Recount asked for on A-01-2");
    await waitFor(() => expect(within(canvas.getByTestId("opname-row-1503")).getByTestId("opname-row-state-created")).toBeInTheDocument());
    await expect(canvas.queryByTestId("opname-row-send-back-1503")).toBeNull();
  },
};

/** THE RECOUNT'S DIALOG GIVES THE FOCUS BACK TO THE ROW'S BUTTON — every time (#246). */
export const GivesTheFocusBack: Story = {
  name: "Gives the focus back",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await buttonDialogGivesTheFocusBack(canvas.getByTestId("opname-row-send-back-1503"));
  },
};

// A PHONE'S CARD carries the same button at its foot, and a tap on it opens the act, never the product.
export const Phone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("opname-row-send-back-1501"));
    await waitFor(() => expect(screen.getByRole("alertdialog")).toBeVisible());
    await expect(screen.getByTestId("opname-send-back-identity")).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(canvas.queryByTestId("at-product")).toBeNull();
  },
};
