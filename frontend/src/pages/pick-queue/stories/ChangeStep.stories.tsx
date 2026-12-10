import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { openDialog } from "../../../components/chrome/rowMenuStory";
import { LIST_META, NEW_HERE, openMenuOf, PROCESSED_HERE, rowOf, tick } from "./kit";
import { confirmMove } from "./moveConfirmStory";

// THE WAREHOUSE'S ORDER LIST — the moves a row's menu and the bar's Change Step offer — never picked — and the way
// back, which asks a reason.
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Outbound/Orders/List/Change Step",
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
 * Picks a row's *Back to To Confirm* from its menu and returns the reason dialog's button once the dialog asks (#327).
 * Under a full run's load the pick can come to nothing: the item's click never reaches the menu, which stays open with
 * no dialog (a Chakra `Menu.Item` click swallowed), or the menu has closed under it. So each round looks for a dialog
 * FIRST — a pick that landed is never picked again, and a dialog of any other kind ends the rounds — then clicks the
 * item again while the menu is still open (a landed pick always closes it), and opens the menu again only once it has
 * closed AND a slow dialog has had its time. A going back that asks nothing never shows this dialog, so it still fails
 * here, on the same find.
 */
async function pickBackUntilItAsks(canvasElement: HTMLElement, id: bigint): Promise<HTMLElement> {
  const itemId = `pick-queue-move-${id}-toConfirm`;
  const asked = () => screen.queryByTestId("step-back-confirm");
  const dialogShows = (timeout: number) => waitFor(() => expect(asked()).not.toBeNull(), { timeout }).catch(() => undefined);
  const until = Date.now() + 9000;

  for (let round = 0; !asked() && !openDialog() && Date.now() < until; round += 1) {
    let item = screen.queryByTestId(itemId);
    if (!item?.checkVisibility()) {
      if (round > 0) {
        // The menu closed: the last pick may have landed with a slow dialog — give it its time before opening again.
        await dialogShows(3000);
        if (asked() || openDialog()) break;
      }
      await waitFor(() => expect(screen.queryByTestId(`pick-queue-row-menu-${id}`)).toBeNull(), { timeout: 3000 });
      await openMenuOf(canvasElement, id);
      item = await screen.findByTestId(itemId);
    }

    await waitFor(() => expect(item).toBeVisible());
    await userEvent.click(item);
    await dialogShows(2000);
  }

  return screen.findByTestId("step-back-confirm", {}, { timeout: 1000 });
}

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
    await userEvent.type(screen.getByTestId("step-back-reason"), "Not on the shelf", { delay: 20 });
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

    await expect(await screen.findByText(/Moved to Packing/)).toBeInTheDocument();
  },
};
