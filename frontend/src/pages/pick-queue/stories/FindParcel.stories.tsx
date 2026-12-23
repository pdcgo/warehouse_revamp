import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, NEW_HERE, PACKED_HERE, pickUntilShown, resiOf, rowOf } from "./kit";

// THE WAREHOUSE'S ORDER LIST — Find This Parcel, a row's dialog for one parcel in a sack.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Find Parcel",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Finding a parcel in a sack: a wrong label is not it, the right one sounds a match — no server asked. */
export const FindParcelSoundsAMatch: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await userEvent.click(canvas.getByTestId("pick-tab-packed"));
    await rowOf(canvasElement, PACKED_HERE.id);

    // Picked again when the pick comes to nothing under load (#348) — the menu item's click swallowed.
    const dialog = await pickUntilShown(canvasElement, PACKED_HERE.id, `pick-queue-find-${PACKED_HERE.id}`, "find-parcel-dialog");
    const scan = within(dialog).getByTestId("find-parcel-scan");

    // A scanner's burst — no timer between keys (kit.tsx scan's note, #402).
    await userEvent.type(scan, "NOT-THIS-ONE{Enter}", { delay: null });
    await waitFor(() => expect(within(dialog).getByTestId("find-parcel-result")).toHaveAttribute("data-match", "false"));

    await userEvent.type(scan, `${resiOf(PACKED_HERE)}{Enter}`, { delay: null });
    await waitFor(() => expect(within(dialog).getByTestId("find-parcel-result")).toHaveAttribute("data-match", "true"));
  },
};
