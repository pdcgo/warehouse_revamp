import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button, Textarea } from "@chakra-ui/react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { layerTakesTheFocus, menuHearsOutside } from "../../components/chrome/rowMenuStory";
import { userEvent } from "../../lib/userEventStory";
import { InfoFormDialog } from "./InfoFormDialog";

// THE FORM BEHIND AN ACCEPT PAGE'S Tambah / Ubah — the courier's charge and a line's problem note, on Terima and Terima
// Retur. What each form asks is pinned by the pages' own stories; here, the frame they share.

type Args = { onSave: () => void; onRemove?: () => void; saveDisabled?: boolean };

function Shown({ onSave, onRemove, saveDisabled }: Args) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button data-testid="open" onClick={() => setOpen(true)}>
        Add
      </Button>
      <InfoFormDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Problem Note"
        saveLabel="Save"
        saveDisabled={saveDisabled}
        onSave={onSave}
        removeLabel="Remove"
        onRemove={onRemove}
        focus="textarea"
        testId="info"
      >
        <Textarea data-testid="info-note" />
      </InfoFormDialog>
    </>
  );
}

const meta = {
  title: "Features/Receiving/InfoFormDialog",
  component: Shown,
  args: { onSave: fn(), onRemove: fn() },
} satisfies Meta<typeof Shown>;

export default meta;
type Story = StoryObj<typeof meta>;

async function opened(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByTestId("open"));
  const dialog = await screen.findByTestId("info-dialog");
  await waitFor(() => expect(dialog).toBeVisible());
  await layerTakesTheFocus(dialog);
  return dialog;
}

/** ON A DESKTOP — a dialog that starts on its field; Hapus in words at the left, Batal and Simpan at the right. */
export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await opened(canvasElement);
    await expect(screen.getByTestId("info-note")).toHaveFocus();
    await expect(screen.getByTestId("info-remove")).toHaveTextContent("Remove");

    // A STRAY CLICK OUTSIDE KEEPS WHAT WAS TYPED — Batal and × leave, nothing else.
    await menuHearsOutside();
    await userEvent.click(document.documentElement, { pointerEventsCheck: 0 });
    await expect(screen.getByTestId("info-dialog")).toBeVisible();

    await userEvent.click(screen.getByTestId("info-save"));
    await expect(args.onSave).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByTestId("info-cancel"));
    await waitFor(() => expect(screen.queryByTestId("info-dialog")).toBeNull());
  },
};

/** NOTHING THERE YET — no Hapus; nothing to save yet, Simpan off. */
export const NothingToRemove: Story = {
  name: "Nothing there yet",
  args: { onRemove: undefined, saveDisabled: true },
  play: async ({ canvasElement }) => {
    await opened(canvasElement);
    await expect(screen.queryByTestId("info-remove")).toBeNull();
    await expect(screen.getByTestId("info-save")).toBeDisabled();
  },
};

/**
 * ON A PHONE, A DRAWER (a-phones-dialog-is-a-drawer) — at the screen's foot, Batal and Simpan sharing its width with Hapus its
 * icon; it opens on Batal, never the field: the keyboard would cover it.
 */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const dialog = await opened(canvasElement);

    await waitFor(() => expect(Math.round(dialog.getBoundingClientRect().bottom)).toBe(window.innerHeight));
    await waitFor(() => expect(screen.getByTestId("info-cancel")).toHaveFocus());
    await expect(screen.getByTestId("info-remove")).toHaveAccessibleName("Remove");
    await expect(screen.getByTestId("info-remove")).toHaveTextContent(/^$/);
    const width = (id: string) => screen.getByTestId(id).getBoundingClientRect().width;
    await expect(Math.abs(width("info-cancel") - width("info-save"))).toBeLessThan(2);
  },
};
