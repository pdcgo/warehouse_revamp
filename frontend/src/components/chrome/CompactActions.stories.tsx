import type { Meta, StoryObj } from "@storybook/react-vite";
import { Download, Plus, Trash2, Upload } from "lucide-react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { CompactActions, description } from "./CompactActions";

// A PHONE'S HEADER ACTIONS ARE ICONS, AND PAST TWO THEY FOLD (a-phone-header-action-is-an-icon).

const meta = {
  title: "Components/Chrome/CompactActions",
  component: CompactActions,
  parameters: { docs: { description: { component: description } } },
  args: { menuLabel: "Actions", menuTestId: "actions-menu", actions: [] },
} satisfies Meta<typeof CompactActions>;

export default meta;
type Story = StoryObj<typeof meta>;

const exportAction = { id: "export", label: "Export", icon: Download, testId: "act-export", onClick: fn() };
const importAction = { id: "import", label: "Import", icon: Upload, testId: "act-import", onClick: fn() };
const createAction = { id: "create", label: "New Order", icon: Plus, primary: true, testId: "act-create", onClick: fn() };

/** One or two actions — each an icon, named by its label; the committing one in the brand fill. No menu. */
export const TwoAreIcons: Story = {
  args: { actions: [exportAction, createAction] },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("actions-menu")).toBeNull();

    const create = canvas.getByRole("button", { name: "New Order" });
    await expect(create).toHaveAttribute("data-testid", "act-create");
    await expect(create).not.toHaveTextContent("New Order");
    await userEvent.click(create);
    await expect((args.actions[1] as typeof createAction).onClick).toHaveBeenCalled();
  },
};

/** Three or more — all of them behind ⋯, each with its icon and its name; never two icons and a menu of one. */
export const ThreeFoldIntoTheMenu: Story = {
  args: { actions: [exportAction, importAction, createAction] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: "Export" })).toBeNull();

    await userEvent.click(canvas.getByTestId("actions-menu"));
    const create = await screen.findByTestId("act-create");
    await waitFor(() => expect(create).toBeVisible());
    await expect(create).toHaveTextContent("New Order");
    await expect(screen.getByTestId("act-export")).toHaveTextContent("Export");
  },
};

/** A DISABLED action in the ⋯ does nothing when clicked — its DOM click still fires, so it carries no handler (owner, on
 * the category page: "actionmu yang disabled masih trigger"). */
const disabledDelete = {
  id: "delete",
  label: "Delete",
  icon: Trash2,
  danger: true,
  disabled: true,
  testId: "act-delete",
  onClick: fn(),
};

export const ADisabledActionDoesNothing: Story = {
  args: { actions: [exportAction, importAction, disabledDelete] },
  play: async ({ canvasElement, args }) => {
    await userEvent.click(within(canvasElement).getByTestId("actions-menu"));
    const del = await screen.findByTestId("act-delete");
    await waitFor(() => expect(del).toBeVisible());
    await expect(del).toHaveAttribute("data-disabled");

    await userEvent.click(del, { pointerEventsCheck: 0 });
    await expect((args.actions[2] as typeof disabledDelete).onClick).not.toHaveBeenCalled();
  },
};

/** An action this person may not take is passed as `false` and left out — two remain, so they are icons. */
export const ALeftOutActionDoesNotCount: Story = {
  args: { actions: [exportAction, false, { id: "delete", label: "Delete", icon: Trash2, danger: true, testId: "act-delete" }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("actions-menu")).toBeNull();
    await expect(canvas.getByRole("button", { name: "Delete" })).toBeVisible();
  },
};

/**
 * A PINNED action stays its icon past two, and only the others fold behind ⋯ beside it — the exception a page grants its
 * every-visit action (the warehouse list's Scan Label, scan-label-stays-an-icon-on-a-phone).
 */
export const APinnedActionStaysAnIcon: Story = {
  args: { actions: [{ ...exportAction, pinned: true }, importAction, createAction] },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const pinned = canvas.getByRole("button", { name: "Export" });
    await expect(pinned).toHaveAttribute("data-testid", "act-export");
    await userEvent.click(pinned);
    await expect((args.actions[0] as typeof exportAction).onClick).toHaveBeenCalled();

    await userEvent.click(canvas.getByTestId("actions-menu"));
    const create = await screen.findByTestId("act-create");
    await waitFor(() => expect(create).toBeVisible());
    await expect(create).toHaveTextContent("New Order");
    await expect(screen.getByTestId("act-import")).toHaveTextContent("Import");
    // The pinned one is not repeated in the menu.
    await expect(screen.getAllByTestId("act-export")).toHaveLength(1);
  },
};
