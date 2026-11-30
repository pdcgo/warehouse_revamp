import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { LIST_META, NEW_HERE, PICKED_HERE, resiOf, rowOf } from "./kit";

// THE WAREHOUSE'S ORDER LIST — Find This Parcel, a row's dialog for one parcel in a sack.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse Order/List/Find Parcel",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Finding a parcel in a sack: a wrong label is not it, the right one sounds a match — no server asked. */
export const FindParcelSoundsAMatch: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await userEvent.click(canvas.getByTestId("pick-tab-picked"));
    await rowOf(canvasElement, PICKED_HERE.id);
    await userEvent.click(canvas.getByTestId(`pick-queue-actions-${PICKED_HERE.id}`));

    const item = await screen.findByTestId(`pick-queue-find-${PICKED_HERE.id}`);
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);

    const dialog = await screen.findByTestId("find-parcel-dialog");
    const scan = within(dialog).getByTestId("find-parcel-scan");

    await userEvent.type(scan, "NOT-THIS-ONE{Enter}", { delay: 10 });
    await waitFor(() => expect(within(dialog).getByTestId("find-parcel-result")).toHaveAttribute("data-match", "false"));

    await userEvent.type(scan, `${resiOf(PICKED_HERE)}{Enter}`, { delay: 10 });
    await waitFor(() => expect(within(dialog).getByTestId("find-parcel-result")).toHaveAttribute("data-match", "true"));
  },
};
