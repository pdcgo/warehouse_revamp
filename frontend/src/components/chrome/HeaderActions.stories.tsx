import type { Meta, StoryObj } from "@storybook/react-vite";
import { Download, PackageOpen, Plus, ScanBarcode, ScanLine, Upload } from "lucide-react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { HeaderActions, description } from "./HeaderActions";

// A DESKTOP HEADER SHOWS AT MOST THREE ACTIONS (a-desktop-header-shows-three-actions); on a phone the same list is
// CompactActions (a-phone-header-action-is-an-icon).

const meta = {
  title: "Components/Chrome/HeaderActions",
  component: HeaderActions,
  parameters: { docs: { description: { component: description } } },
  args: { menuLabel: "Actions", menuTestId: "actions-menu", actions: [] },
} satisfies Meta<typeof HeaderActions>;

export default meta;
type Story = StoryObj<typeof meta>;

const exportAction = { id: "export", label: "Export", icon: Download, testId: "act-export", onClick: fn() };
const importAction = { id: "import", label: "Import", icon: Upload, testId: "act-import", onClick: fn() };
const scanAction = { id: "scan", label: "Scan Label", icon: ScanBarcode, testId: "act-scan", onClick: fn() };
const handoverAction = { id: "handover", label: "Scan Handover", icon: ScanLine, testId: "act-handover", onClick: fn() };
const receiveAction = { id: "receive", label: "Receive a Return", icon: PackageOpen, primary: true, testId: "act-receive", onClick: fn() };
const createAction = { id: "create", label: "New Order", icon: Plus, primary: true, testId: "act-create", onClick: fn() };

/** Is this the desktop's drawing? The runner's canvas decides the shell — a phone draws CompactActions' icons. */
const onADesktop = (canvasElement: HTMLElement, testId: string) =>
  !within(canvasElement).getByTestId(testId).hasAttribute("aria-label");

/** Three or fewer — every one a labelled button, in the page's order; the committing one in the brand fill. No ⋯. */
export const ThreeAreButtons: Story = {
  args: { actions: [exportAction, importAction, createAction] },
  play: async ({ canvasElement, args }) => {
    if (!onADesktop(canvasElement, "act-export")) return;
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("actions-menu")).toBeNull();
    await expect(canvas.getAllByRole("button").map((b) => b.textContent)).toEqual(["Export", "Import", "New Order"]);

    await userEvent.click(canvas.getByTestId("act-create"));
    await expect((args.actions[2] as typeof createAction).onClick).toHaveBeenCalled();
  },
};

/**
 * PAST THREE, THE TWO IMPORTANT ONES STAY — marked by the page, kept in its reading order — and the rest are lines of
 * the ⋯ with their names: two buttons and a ⋯, never more than three things.
 */
export const PastThreeTwoImportantStay: Story = {
  args: {
    actions: [
      { ...scanAction, important: true },
      exportAction,
      { ...handoverAction, important: true },
      receiveAction,
    ],
  },
  play: async ({ canvasElement, args }) => {
    if (!onADesktop(canvasElement, "act-scan")) return;
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("button").map((b) => b.textContent || b.getAttribute("aria-label"))).toEqual([
      "Scan Label",
      "Scan Handover",
      "Actions",
    ]);

    await userEvent.click(canvas.getByTestId("actions-menu"));
    const receive = await screen.findByTestId("act-receive");
    await waitFor(() => expect(receive).toBeVisible());
    await expect(receive).toHaveTextContent("Receive a Return");
    await expect(screen.getByTestId("act-export")).toHaveTextContent("Export");
    // A kept one is not repeated in the ⋯.
    await expect(screen.getAllByTestId("act-scan")).toHaveLength(1);

    await userEvent.click(receive);
    await expect((args.actions[3] as typeof receiveAction).onClick).toHaveBeenCalled();
  },
};

/** None marked important: the first two stay, the rest fold. */
export const NoneMarkedKeepsTheFirstTwo: Story = {
  args: { actions: [exportAction, importAction, scanAction, createAction] },
  play: async ({ canvasElement }) => {
    if (!onADesktop(canvasElement, "act-export")) return;
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("act-export")).toHaveTextContent("Export");
    await expect(canvas.getByTestId("act-import")).toHaveTextContent("Import");
    await expect(canvas.queryByTestId("act-scan")).toBeNull();
    await expect(canvas.queryByTestId("act-create")).toBeNull();
    await expect(canvas.getByTestId("actions-menu")).toBeInTheDocument();
  },
};

/** An action this person may not take is passed as `false` and does not count — four become three, all buttons. */
export const ALeftOutActionDoesNotCount: Story = {
  args: { actions: [scanAction, exportAction, false, receiveAction] },
  play: async ({ canvasElement }) => {
    if (!onADesktop(canvasElement, "act-scan")) return;
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("actions-menu")).toBeNull();
    await expect(canvas.getByTestId("act-receive")).toHaveTextContent("Receive a Return");
  },
};

/** A RUNNING action (an export under way) spins on its button with its label, and cannot be pressed again. */
export const ARunningActionSpins: Story = {
  args: { actions: [{ ...exportAction, label: "Exporting 3 / 10", loading: true }, createAction] },
  play: async ({ canvasElement }) => {
    if (!onADesktop(canvasElement, "act-export")) return;
    const running = within(canvasElement).getByTestId("act-export");
    await expect(running).toBeDisabled();
    await expect(running).toHaveTextContent("Exporting 3 / 10");
  },
};
