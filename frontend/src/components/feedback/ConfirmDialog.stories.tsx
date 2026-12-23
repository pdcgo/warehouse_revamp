import { useState } from "react";
import type { ComponentProps } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button, Input, RadioGroup, Stack, Text } from "@chakra-ui/react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { layerHasTheFocus } from "../chrome/layerStory";
import { ConfirmDialog } from "./ConfirmDialog";

const meta = {
  title: "Components/Feedback/ConfirmDialog",
  component: ConfirmDialog,
  parameters: {
    docs: {
      description: {
        component:
          "The confirmation every destructive action goes through — delete, suspend, remove, reset. Not decoration: those are the things in this app that cannot be undone with a click, and each is one menu-item away. Triggers itself when given a `trigger`, or is controlled by the page when opened from a menu. Titles are Title Case.",
      },
    },
  },
  args: {
    title: "Delete Product",
    message: "Kopi Arabika 250g will be removed from the catalogue. This cannot be undone.",
    confirmLabel: "Delete",
    onConfirm: fn(async () => {}),
  },
} satisfies Meta<typeof ConfirmDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

// Self-triggering — the products and categories screens still use this shape.
export const WithTrigger: Story = {
  args: {
    trigger: <Button colorPalette="error">Delete</Button>,
  },
};

// Non-destructive variant: same confirmation, brand-coloured rather than red.
export const NotDestructive: Story = {
  args: {
    title: "Reset Password for ani",
    message: "A new password will be issued and every existing session signed out.",
    confirmLabel: "Reset Password",
    destructive: false,
    trigger: <Button>Reset password</Button>,
  },
};

export const OpenControlledByThePage: Story = {
  render: (args) => {
    const [open, setOpen] = useState(false);

    return (
      <>
        <Button onClick={() => setOpen(true)}>Open from a menu</Button>
        <ConfirmDialog {...args} open={open} onOpenChange={setOpen} />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Open from a menu" }));

    // Portalled, like every Chakra Dialog — and it animates in, so the node is in the DOM a beat
    // before it is visible. `waitFor` around the visibility check keeps the assertion meaningful.
    const title = await screen.findByText("Delete Product");
    await waitFor(() => expect(title).toBeVisible());
  },
};

export const ConfirmRunsTheActionThenCloses: Story = {
  args: { trigger: <Button colorPalette="error">Delete</Button> },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Delete" }));
    await userEvent.click(await screen.findByTestId("confirm-action"));

    await expect(args.onConfirm).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText("Delete Product")).toBeNull());
  },
};

// A THIRD WAY OUT — the act done the plainer way, between Cancel and Confirm (the print page's *Hanya Cetak*: print, move
// nothing). It runs its own action — never Confirm's — and closes the dialog as Confirm does.
export const AThirdWayOut: Story = {
  args: {
    trigger: <Button>Print</Button>,
    title: "Confirm Orders",
    message: "2 orders at To confirm will be changed to Confirmed together with the print.",
    confirmLabel: "Change Status",
    destructive: false,
    extraAction: { label: "Print Only", onAction: fn(async () => {}), testId: "confirm-extra" },
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Print" }));
    const extra = await screen.findByTestId("confirm-extra");
    await waitFor(() => expect(extra).toBeVisible());
    // Between the two.
    const left = (id: string) => screen.getByTestId(id).getBoundingClientRect().left;
    await expect(left("confirm-extra")).toBeGreaterThan(left("confirm-dismiss"));
    await expect(left("confirm-action")).toBeGreaterThan(left("confirm-extra"));

    await userEvent.click(extra);
    await expect(args.extraAction!.onAction).toHaveBeenCalled();
    await expect(args.onConfirm).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText("Confirm Orders")).toBeNull());
  },
};

// IN THE MIDDLE OF THE SCREEN (a-dialog-opens-in-the-middle) — the theme's default for every dialog, not a prop on this one.
export const OpensInTheMiddle: Story = {
  args: { trigger: <Button colorPalette="error">Delete</Button> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await waitFor(() => {
      const box = dialog.getBoundingClientRect();
      expect(Math.abs(box.top + box.height / 2 - window.innerHeight / 2)).toBeLessThan(4);
      expect(Math.abs(box.left + box.width / 2 - window.innerWidth / 2)).toBeLessThan(4);
    });
  },
};

// Cancelling must NOT run the action — the whole point of the dialog.
export const CancelDoesNothing: Story = {
  args: { trigger: <Button colorPalette="error">Delete</Button> },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Delete" }));
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByText("Delete Product")).toBeNull());
    await expect(args.onConfirm).not.toHaveBeenCalled();
  },
};

// A slow delete has to show it is running, or an impatient second click sends the request twice.
export const ShowsBusyWhileTheActionRuns: Story = {
  args: {
    trigger: <Button colorPalette="error">Delete</Button>,
    onConfirm: fn(() => new Promise<void>((resolve) => setTimeout(resolve, 400))),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Delete" }));

    const confirm = await screen.findByTestId("confirm-action");
    await userEvent.click(confirm);

    await waitFor(() => expect(confirm).toHaveAttribute("data-loading"));
  },
};

// ── The body slot ───────────────────────────────────────────────────────────────────────────────
//
// A confirmation that has to ASK something — a restock cancel asks whether the money came back. The question lives
// inside the one dialog, under the message, and the confirm waits until it is answered (`confirmDisabled`).
function AskingTheMoneyQuestion(args: ComponentProps<typeof ConfirmDialog>) {
  const [answer, setAnswer] = useState<"" | "yes" | "no">("");

  return (
    <ConfirmDialog
      {...args}
      title="Cancel Restock #501"
      message="It is still on its way. Once cancelled it cannot be reopened."
      confirmLabel="Cancel Restock"
      dismissLabel="Keep Restock"
      confirmDisabled={answer === ""}
      trigger={<Button colorPalette="error">Cancel</Button>}
    >
      <RadioGroup.Root value={answer} onValueChange={(e) => setAnswer((e.value ?? "") as "yes" | "no")}>
        <Stack gap="2">
          <Text fontWeight="bold">Did the money come back?</Text>
          <RadioGroup.Item value="yes" data-testid="money-yes">
            <RadioGroup.ItemHiddenInput />
            <RadioGroup.ItemIndicator />
            <RadioGroup.ItemText>Yes</RadioGroup.ItemText>
          </RadioGroup.Item>
          <RadioGroup.Item value="no" data-testid="money-no">
            <RadioGroup.ItemHiddenInput />
            <RadioGroup.ItemIndicator />
            <RadioGroup.ItemText>No</RadioGroup.ItemText>
          </RadioGroup.Item>
        </Stack>
      </RadioGroup.Root>
    </ConfirmDialog>
  );
}

export const WithAQuestionInTheBody: Story = {
  render: (args) => <AskingTheMoneyQuestion {...args} />,
};

// The question is part of the act: the confirm stays disabled until it is answered, then runs.
export const ConfirmWaitsForTheAnswer: Story = {
  render: (args) => <AskingTheMoneyQuestion {...args} />,
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));

    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(screen.getByText("Did the money come back?")).toBeVisible();
    await expect(confirm).toBeDisabled();
    // The dismiss button is renamed — "Cancel" beside "Cancel Restock" would be two cancels.
    await expect(screen.getByRole("button", { name: "Keep Restock" })).toBeVisible();

    await userEvent.click(screen.getByTestId("money-yes"));
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);

    await expect(args.onConfirm).toHaveBeenCalled();
  },
};

// THE DEFAULT BUTTONS SPEAK THE SCREEN'S LANGUAGE — a dialog naming no dismiss (or confirm) of its own reads *Batal* /
// *Konfirmasi* on an Indonesian screen, never a hard-coded English *Cancel*.
export const TheDefaultButtonsAreTranslated: Story = {
  args: { trigger: <Button>Buka</Button>, confirmLabel: undefined, title: "Hapus Produk", message: undefined },
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Buka" }));
    const dismiss = await screen.findByTestId("confirm-dismiss");
    await waitFor(() => expect(dismiss).toBeVisible());
    await expect(dismiss).toHaveTextContent("Batal");
    await expect(screen.getByTestId("confirm-action")).toHaveTextContent("Konfirmasi");
    await expect(dismiss).not.toHaveTextContent("Cancel");
  },
};

// ON A PHONE, A BOTTOM SHEET — `sheetOnPhone` (the-tandai-tiba-dialog-is-a-sheet-on-a-phone): from the screen's foot, across
// it, the buttons two equal halves; Confirm runs and closes it as the dialog does. Without the flag a phone keeps the
// dialog in the middle.
export const SheetOnAPhone: Story = {
  globals: { viewport: { value: "mobile1" } },
  args: { trigger: <Button>Set Arrived</Button>, destructive: false, title: "Set Arrived", sheetOnPhone: true },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Set Arrived" }));
    const sheet = await screen.findByTestId("confirm-sheet");
    await waitFor(() => expect(Math.abs(sheet.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThan(2));
    await expect(Math.round(sheet.getBoundingClientRect().width)).toBe(window.innerWidth);
    await expect(screen.getByRole("alertdialog")).toBe(sheet);
    const dismiss = screen.getByTestId("confirm-dismiss").getBoundingClientRect();
    const confirm = screen.getByTestId("confirm-action").getBoundingClientRect();
    await expect(Math.abs(dismiss.width - confirm.width)).toBeLessThan(2);

    await userEvent.click(screen.getByTestId("confirm-action"));
    await expect(args.onConfirm).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId("confirm-sheet")).toBeNull());
  },
};

export const NoSheetWithoutTheFlag: Story = {
  globals: { viewport: { value: "mobile1" } },
  args: { trigger: <Button colorPalette="error">Delete</Button> },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.getByRole("alertdialog")).toBeVisible());
    await expect(screen.queryByTestId("confirm-sheet")).toBeNull();
  },
};

// A BODY THAT IS TYPED OR SCANNED INTO — `initialFocusEl`: its field has the focus on opening, where a dialog of words has
// it on the dismiss button (a scanner gun's Enter there would close it).
export const ItsFieldHasTheFocus: Story = {
  args: {
    trigger: <Button>Ship</Button>,
    destructive: false,
    title: "Ship 2 Transfers",
    initialFocusEl: () => document.querySelector<HTMLInputElement>("[data-testid='ship-number']"),
    children: <Input data-testid="ship-number" aria-label="Tracking number" placeholder="Example: JNE0123456789" />,
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Ship" }));
    const field = await screen.findByTestId("ship-number");
    await layerHasTheFocus(field);
    await waitFor(() => expect(field).toHaveFocus());
  },
};
