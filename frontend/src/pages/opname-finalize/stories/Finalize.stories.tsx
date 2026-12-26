import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { layerHears } from "../../../components/chrome/layerStory";
import { buttonDialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { userEvent } from "../../../lib/userEventStory";
import { OPNAME_FINALIZE_META, loaded } from "./kit";

// THE FINALIZE PAGE — the act: finalizing is the agreement (finalizing-is-the-agreement), so it is confirmed.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Finalize/Finalize",
  ...OPNAME_FINALIZE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// It names the count, its status move (an-act-names-its-record-and-its-status-move) and what the warehouse will owe; then
// back to the count.
export const Posts: Story = {
  name: "Confirmed and posted",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("opname-finalize-submit"));
    const dialog = await screen.findByRole("alertdialog");
    await layerHears(dialog);
    await expect(within(dialog).getByTestId("opname-finalize-identity")).toHaveTextContent("Count #21");
    await expect(within(dialog).getByTestId("opname-finalize-status-from")).toHaveTextContent("Active");
    await expect(within(dialog).getByTestId("opname-finalize-status-to")).toHaveTextContent("Finished");
    await expect(dialog).toHaveTextContent("Rp 154.000");
    await userEvent.click(within(dialog).getByTestId("confirm-action"));

    await toastSays("Count #21 finalized");
    await canvas.findByTestId("at-session-detail");
  },
};

/** ON A PHONE it is a drawer at the screen's foot, and closing it gives the focus back to Finalize — every time (#246). */
export const Phone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await buttonDialogGivesTheFocusBack(canvas.getByTestId("opname-finalize-submit"), {
      close: async (drawer) => {
        await waitFor(() => expect(Math.round(drawer.getBoundingClientRect().bottom)).toBe(window.innerHeight));
        await userEvent.keyboard("{Escape}");
      },
    });
  },
};
