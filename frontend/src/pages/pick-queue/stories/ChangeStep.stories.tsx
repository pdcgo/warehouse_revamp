import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { LIST_META, NEW_HERE, PROCESSED_HERE, rowOf, tick } from "./kit";

// THE WAREHOUSE'S ORDER LIST — the moves a row's menu and the bar's Change Step offer — never picked — and the way
// back, which asks a reason.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse Order/List/Change Step",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE MENU NEVER OFFERS SUDAH DIAMBIL (the-item-scans-live-on-the-page): a Dikonfirmasi order only goes back to the
 * queue from here — it is picked on its pick page, after every line is scanned exact, and Open Pick List is the way
 * there. No skip to the handover either, and no scan of its own on the list any more.
 */
export const TheMenuNeverOffersPicked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await rowOf(canvasElement, PROCESSED_HERE.id);
    await userEvent.click(canvas.getByTestId(`pick-queue-actions-${PROCESSED_HERE.id}`));

    const id = PROCESSED_HERE.id;
    await waitFor(() => expect(screen.getByTestId(`pick-queue-move-${id}-toConfirm`)).toBeVisible());
    await expect(screen.getByTestId(`pick-queue-open-${id}`)).toBeVisible();
    await expect(screen.queryByTestId(`pick-queue-move-${id}-picked`)).toBeNull();
    await expect(screen.queryByTestId(`pick-queue-move-${id}-handover`)).toBeNull();
    await expect(screen.queryByTestId(`pick-queue-validate-${id}`)).toBeNull();
  },
};

/** …nor does the bulk Change Step: a ticked Dikonfirmasi order can only go back. */
export const ChangeStepNeverOffersPicked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await tick(canvasElement, PROCESSED_HERE.id);
    await userEvent.click(canvas.getByTestId("pick-queue-bulk-move"));

    await waitFor(() => expect(screen.getByTestId("pick-queue-bulk-move-toConfirm")).toBeVisible());
    await expect(screen.queryByTestId("pick-queue-bulk-move-picked")).toBeNull();
  },
};

/** Going back to the queue is a warning with a reason — the button waits until one is written. */
export const GoingBackAsksForAReason: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await rowOf(canvasElement, PROCESSED_HERE.id);
    await userEvent.click(canvas.getByTestId(`pick-queue-actions-${PROCESSED_HERE.id}`));

    const back = await screen.findByTestId(`pick-queue-move-${PROCESSED_HERE.id}-toConfirm`);
    await waitFor(() => expect(back).toBeVisible());
    await userEvent.click(back);

    const confirm = await screen.findByTestId("step-back-confirm");
    // Back goes to the queue — pending, Perlu konfirmasi (the-status-move-is-the-only-journey).
    await expect(within(await screen.findByTestId("step-back-dialog")).getByText("Back to To Confirm")).toBeInTheDocument();
    await expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByTestId("step-back-reason"), "Not on the shelf", { delay: 20 });
    await expect(confirm).toBeEnabled();
  },
};

/** A move runs for real, through OrderStatusChange: Perlu konfirmasi → Dikonfirmasi. */
export const AForwardStepRunsForReal: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const order = NEW_HERE[0]!;
    await rowOf(canvasElement, order.id);

    await userEvent.click(canvas.getByTestId(`pick-queue-actions-${order.id}`));
    const item = await screen.findByTestId(`pick-queue-move-${order.id}-confirm`);
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);

    await expect(await screen.findByText(/Moved to Confirmed/)).toBeInTheDocument();
  },
};
