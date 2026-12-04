import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";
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
