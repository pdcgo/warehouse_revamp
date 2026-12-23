import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { toastSays } from "../../../components/feedback/toastStory";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, NEW_HERE, openMenuOf, PROCESSED_HERE, pickUntilShown, rowOf, tick } from "./kit";
import { confirmMove } from "./moveConfirmStory";

// THE WAREHOUSE'S ORDER LIST — the moves a row's menu and the bar's Change Step offer — never picked — and the way
// back, which asks a reason.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Change Step",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE MENU NEVER OFFERS DIKEMAS (the-item-scans-live-on-the-page): a Dikonfirmasi order only goes back to the
 * queue from here — it is packed on its pick page, after every line is scanned exact, which the menu's Ambil Pesanan
 * opens (the-pick-page-takes-any-number-of-orders; the row's own click opens the order's page). No skip to the handover
 * either, and no scan of its own on the list any more.
 */
export const TheMenuNeverOffersPacked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await rowOf(canvasElement, PROCESSED_HERE.id);
    await openMenuOf(canvasElement, PROCESSED_HERE.id);

    const id = PROCESSED_HERE.id;
    await waitFor(() => expect(screen.getByTestId(`pick-queue-move-${id}-toConfirm`)).toBeVisible());
    await expect(screen.getByTestId(`pick-queue-print-${id}`)).toBeVisible();
    await expect(screen.getByTestId(`pick-queue-open-${id}`)).toBeVisible();
    await expect(screen.queryByTestId(`pick-queue-move-${id}-packed`)).toBeNull();
    await expect(screen.queryByTestId(`pick-queue-move-${id}-handover`)).toBeNull();
    await expect(screen.queryByTestId(`pick-queue-validate-${id}`)).toBeNull();
  },
};

/**
 * …and the bulk Change Step offers Dikemas only as PAKSA DIKEMAS (a-warehouse-may-force-an-order-to-picked-without-
 * scanning): a ticked Dikonfirmasi order goes back, or is forced — never the plain move, which is the scan's.
 */
export const ChangeStepOffersPackedOnlyForced: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await tick(canvasElement, PROCESSED_HERE.id);
    await userEvent.click(canvas.getByTestId("pick-queue-bulk-move"));

    await waitFor(() => expect(screen.getByTestId("pick-queue-bulk-move-toConfirm")).toBeVisible());
    await expect(screen.getByTestId("pick-queue-bulk-force")).toBeVisible();
    await expect(screen.queryByTestId("pick-queue-bulk-move-packed")).toBeNull();
  },
};

/**
 * Picks a row's *Back to To Confirm* from its menu and returns the reason dialog's button once the dialog asks (#327):
 * `pickUntilShown` picks again when the pick came to nothing under load. A going back that asks nothing never shows
 * this dialog, so it still fails there, on the same find.
 */
const pickBackUntilItAsks = (canvasElement: HTMLElement, id: bigint): Promise<HTMLElement> =>
  pickUntilShown(canvasElement, id, `pick-queue-move-${id}-toConfirm`, "step-back-confirm");

/** Going back to the queue is a warning with a reason — the button waits until one is written. */
export const GoingBackAsksForAReason: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);

    await userEvent.click(canvas.getByTestId("pick-tab-confirm"));
    await rowOf(canvasElement, PROCESSED_HERE.id);

    const confirm = await pickBackUntilItAsks(canvasElement, PROCESSED_HERE.id);
    // Back goes to the queue — pending, Perlu konfirmasi (the-status-move-is-the-only-journey).
    await expect(within(await screen.findByTestId("step-back-dialog")).getByText("Back to To Confirm")).toBeInTheDocument();
    await expect(confirm).toBeDisabled();
    // The reason in one go (`delay: null`, #481): a timer per key waits behind the run's other story files on the test
    // browser's one thread — 16 of them were half this story's time and took it past vitest's 15 s under a full run.
    await userEvent.type(screen.getByTestId("step-back-reason"), "Not on the shelf", { delay: null });
    // Every key kept — the field is plain React state, which takes keys at machine speed.
    await expect(screen.getByTestId("step-back-reason")).toHaveValue("Not on the shelf");
    await expect(confirm).toBeEnabled();
  },
};

/** A move runs for real, through OrderStatusChange: Perlu konfirmasi → Dikemas. */
export const AForwardStepRunsForReal: Story = {
  play: async ({ canvasElement }) => {
    const order = NEW_HERE[0]!;
    await rowOf(canvasElement, order.id);

    await openMenuOf(canvasElement, order.id);
    const item = await screen.findByTestId(`pick-queue-move-${order.id}-confirm`);
    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);
    // Not yet — the move asks first (a-move-confirms-first-and-a-bulk-one-lists-its-orders).
    await confirmMove();

    await toastSays(/Moved to Packing/);
  },
};
