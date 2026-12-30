import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";
import { buttonDialogGivesTheFocusBack, menuDialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, NEW_HERE, rowOf } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// THE WAREHOUSE'S ORDER LIST — the header's actions on a desktop: three at most (a-desktop-header-shows-three-actions).
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Orders/List/Header",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * FIVE ACTIONS, SO TWO STAY AND A ⋯ (a-desktop-header-shows-three-actions) — the two scans the crew makes at the packing
 * table and at the van, Scan to Pack and Scan to Hand Over, keep their labelled buttons
 * (the-two-scans-stay-on-the-desktop-header); Scan to Pick, Export and Find in the Pile are lines of the ⋯, each with its
 * name (picked-stands-between-confirmed-and-packed). Receive a Return is not there — it is Retur's
 * (returns-are-handled-by-retur-not-the-order-list). (A monitor has two — Scan Label and Export — so no ⋯: Access.)
 */
export const TwoScansStayTheRestFold: Story = {
  name: "Desktop — the two scans stay, the rest fold",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    const header = canvas.getByTestId("warehouse-orders-header");

    const scan = canvas.getByTestId("warehouse-orders-pack-scan");
    // The runner's canvas decides the shell: a phone draws icons (the Mobile story) — this is the desktop's rule.
    if (scan.hasAttribute("aria-label")) return;

    await expect(scan).toHaveTextContent("Scan to Pack");
    await expect(canvas.getByTestId("warehouse-orders-handover")).toHaveTextContent("Scan to Hand Over");
    await expect(canvas.queryByTestId("pick-queue-bulk-export")).toBeNull();
    await expect(canvas.queryByTestId("pick-queue-receive")).toBeNull();

    // Three things on the right of the title: two buttons and the ⋯, in that order.
    const menu = canvas.getByTestId("warehouse-orders-actions");
    await expect(menu).toHaveAccessibleName("Actions");
    const actions = within(header).getAllByRole("button");
    await expect(actions).toEqual([scan, canvas.getByTestId("warehouse-orders-handover"), menu]);

    await userEvent.click(menu);
    for (const [id, name] of [
      ["warehouse-orders-pick-station", "Scan to Pick"],
      ["pick-queue-bulk-export", "Export All"],
      ["warehouse-orders-pile", "Find in the Pile"],
    ] as const) {
      const line = await screen.findByTestId(id);
      await waitFor(() => expect(line).toBeVisible());
      await expect(line).toHaveTextContent(name);
    }
    await expect(screen.queryByTestId("pick-queue-receive")).toBeNull();

    // A line of the ⋯ opens what its button opened.
    await userEvent.click(screen.getByTestId("warehouse-orders-pile"));
    await waitFor(() => expect(screen.getByTestId("pile-search-text")).toBeVisible());
  },
};

const DESKTOP = testsAt("desktop1440");

/** The desktop header, loaded — its first row drawn. */
async function header(canvasElement: HTMLElement) {
  await rowOf(canvasElement, NEW_HERE[0]!.id);
  return within(canvasElement);
}

/** Closes an open scan dialog by its × — the only way out beside its own buttons (one may read *Close* too): Esc is not heard. */
const byItsCross = (dialog: HTMLElement) => userEvent.click(dialog.querySelector<HTMLElement>('[data-part="close-trigger"]')!);

/**
 * SCAN TO HAND OVER GIVES THE FOCUS BACK TO ITS BUTTON — every time (#246): the header's *Scan to Hand Over*, closed by its
 * ×, three times over; the focus is back on the button each time, never on the page.
 */
export const HandoverGivesTheFocusBack: Story = {
  name: "Desktop — Scan to Hand Over gives the focus back to its button",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = await header(canvasElement);
    await buttonDialogGivesTheFocusBack(canvas.getByTestId("warehouse-orders-handover"), { close: byItsCross });
  },
};

/** SCAN TO PACK THE SAME (#246): closed by its × — the focus back on its button. */
export const PackScanGivesTheFocusBack: Story = {
  name: "Desktop — Scan to Pack gives the focus back to its button",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = await header(canvasElement);
    await buttonDialogGivesTheFocusBack(canvas.getByTestId("warehouse-orders-pack-scan"), { close: byItsCross });
  },
};

/** SCAN TO PICK, FROM THE ⋯ (#246): closed by its × — the focus back on the ⋯. */
export const PickStationGivesTheFocusBack: Story = {
  name: "Desktop — Scan to Pick gives the focus back to the ⋯",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = await header(canvasElement);
    await menuDialogGivesTheFocusBack(canvas.getByTestId("warehouse-orders-actions"), "warehouse-orders-pick-station", { close: byItsCross });
  },
};

/**
 * FIND IN THE PILE, FROM THE HEADER'S ⋯, GIVES THE FOCUS BACK TO THE ⋯ — every time (#246): its text box holding the focus
 * while the dialog is open (the box's `autoFocus` took it before the dialog recorded where it was opened from), and the
 * closing ⋯ menu letting go of the focus (`CompactActions` spreads `useClosingMenuLetsGoOfTheFocus`).
 */
export const PileSearchGivesTheFocusBack: Story = {
  name: "Desktop — Find in the Pile gives the focus back to the ⋯",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = await header(canvasElement);
    await menuDialogGivesTheFocusBack(canvas.getByTestId("warehouse-orders-actions"), "warehouse-orders-pile", {
      close: async (dialog) => {
        await waitFor(() => expect(within(dialog).getByTestId("pile-search-text")).toHaveFocus(), { timeout: 3000 });
        await byItsCross(dialog);
      },
    });
  },
};

