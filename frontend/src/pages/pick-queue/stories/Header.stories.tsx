import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import { buttonDialogGivesTheFocusBack, escapeFromItsField, menuDialogGivesTheFocusBack } from "../../../components/chrome/rowMenuStory";
import { LIST_META, NEW_HERE, rowOf } from "./kit";

// THE WAREHOUSE'S ORDER LIST — the header's actions on a desktop: three at most (a-desktop-header-shows-three-actions).
// The list's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen,
// the-list-stories-are-in-folders-by-part); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse Order/List/Header",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * FOUR ACTIONS, SO TWO STAY AND A ⋯ (a-desktop-header-shows-three-actions) — the two scans the crew makes all day,
 * Scan Label and Scan Handover, keep their labelled buttons (the-two-scans-stay-on-the-desktop-header); Export and
 * Receive a Return are lines of the ⋯, each with its name. (A monitor has two — Scan Label and Export — so no ⋯: Access.)
 */
export const TwoScansStayTheRestFold: Story = {
  name: "Desktop — the two scans stay, the rest fold",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await rowOf(canvasElement, NEW_HERE[0]!.id);
    const header = canvas.getByTestId("warehouse-orders-header");

    // A writer's first scan is Pindai untuk Kemas, in Scan Label's place (the-pick-station-design-is-accepted;
    // both-scans-listen-with-a-pulse-under-the-manual-field named the two).
    const scan = canvas.getByTestId("warehouse-orders-pick-station");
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
      ["pick-queue-bulk-export", "Export All"],
      ["pick-queue-receive", "Receive a Return"],
    ] as const) {
      const line = await screen.findByTestId(id);
      await waitFor(() => expect(line).toBeVisible());
      await expect(line).toHaveTextContent(name);
    }

    // A line of the ⋯ opens what its button opened.
    await userEvent.click(screen.getByTestId("pick-queue-receive"));
    await waitFor(() => expect(screen.getByTestId("receive-return-input")).toBeVisible());
  },
};

const DESKTOP = { viewport: { value: "desktop1440" } };

/** The desktop header, loaded — its first row drawn. */
async function header(canvasElement: HTMLElement) {
  await rowOf(canvasElement, NEW_HERE[0]!.id);
  return within(canvasElement);
}

/**
 * SCAN TO HAND OVER GIVES THE FOCUS BACK TO ITS BUTTON — every time (#246): the header's *Scan to Hand Over*, its manual
 * field holding the focus while the dialog is open, then Esc, three times over; the focus is back on the button each time,
 * never on the page. (The field's own `autoFocus` took the focus before the dialog recorded where it was opened from.)
 */
export const HandoverGivesTheFocusBack: Story = {
  name: "Desktop — Scan to Hand Over gives the focus back to its button",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = await header(canvasElement);
    await buttonDialogGivesTheFocusBack(canvas.getByTestId("warehouse-orders-handover"), { close: escapeFromItsField("handover-scan") });
  },
};

/** SCAN TO PACK THE SAME (#246): the pick station's door, its label field focused, Esc — the focus back on the door. */
export const PickStationGivesTheFocusBack: Story = {
  name: "Desktop — Scan to Pack gives the focus back to its button",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = await header(canvasElement);
    await buttonDialogGivesTheFocusBack(canvas.getByTestId("warehouse-orders-pick-station"), { close: escapeFromItsField("pick-station-label") });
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
      close: escapeFromItsField("pile-search-text"),
    });
  },
};

/** RECEIVE A RETURN, FROM THE HEADER'S ⋯, THE SAME (#246) — the header's ⋯ menu lets go of the focus as it closes. */
export const ReceiveGivesTheFocusBack: Story = {
  name: "Desktop — Receive a Return gives the focus back to the ⋯",
  globals: DESKTOP,
  play: async ({ canvasElement }) => {
    const canvas = await header(canvasElement);
    await menuDialogGivesTheFocusBack(canvas.getByTestId("warehouse-orders-actions"), "pick-queue-receive", {
      close: escapeFromItsField("receive-return-input"),
    });
  },
};
