import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, fn, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { FileDropField, description, type DroppedFile, type FileDropFieldProps } from "./FileDropField";

const meta = {
  title: "Components/Inputs/FileDropField",
  parameters: { docs: { description: { component: description } } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const TEXTS = {
  title: "Upload resi",
  description: "Upload the resi's file",
  accept: "image/*,application/pdf",
  maxBytes: 1024,
  tooLargeText: "That file is larger than 1 KB",
  wrongTypeText: "Only a picture or a PDF",
  removeLabel: "Remove resi",
  openLabel: "Open in a new tab",
  dropText: "Let go to upload",
  testId: "resi",
};

const ATTACHED: DroppedFile = { name: "resi-jne.pdf", mimeType: "application/pdf", url: "https://example.com/resi-jne.pdf" };

// The field with its file kept in state — what a form does with `onFile` and `onRemove`.
function Field(props: Partial<FileDropFieldProps> & { onFileSpy?: (file: File) => void }) {
  const { onFileSpy, ...rest } = props;
  const [attached, setAttached] = useState<DroppedFile | undefined>(props.attached);

  return (
    <Box maxW="md">
      <FileDropField
        {...TEXTS}
        {...rest}
        attached={attached}
        onFile={(file) => {
          onFileSpy?.(file);
          setAttached({ name: file.name, mimeType: file.type, url: "" });
        }}
        onRemove={() => setAttached(undefined)}
      />
    </Box>
  );
}

const input = (canvasElement: HTMLElement) => canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!;

/** EMPTY — a dashed box saying what to upload, a cloud before it. */
export const Empty: Story = {
  render: () => <Field />,
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByTestId("resi");
    await expect(box).toHaveTextContent("Upload resi");
    await expect(box).toHaveTextContent("Upload the resi's file");
    await expect(box).not.toHaveAttribute("data-attached");
  },
};

/** A FILE PICKED — the same box shows it (its name, a link to open it), and the × takes it off again. */
export const PickedThenRemoved: Story = {
  render: () => <Field onFileSpy={fn()} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const height = canvas.getByTestId("resi").getBoundingClientRect().height;

    await userEvent.upload(input(canvasElement), new File(["%PDF"], "resi-jne.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(canvas.getByTestId("resi-name")).toHaveTextContent("resi-jne.pdf"));
    await expect(canvas.getByTestId("resi")).toHaveAttribute("data-attached");
    // One height in both states, so the form does not move when a file arrives.
    await expect(Math.abs(canvas.getByTestId("resi").getBoundingClientRect().height - height)).toBeLessThan(1);

    await userEvent.click(canvas.getByTestId("resi-remove"));
    await waitFor(() => expect(canvas.queryByTestId("resi-name")).toBeNull());
    await expect(canvas.getByTestId("resi")).toHaveTextContent("Upload resi");
  },
};

/** ATTACHED — the name and the preview open the file in a new tab. */
export const Attached: Story = {
  render: () => <Field attached={ATTACHED} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("resi-open")).toHaveAttribute("href", ATTACHED.url);
    await expect(canvas.getByTestId("resi-open")).toHaveAttribute("target", "_blank");
    await expect(canvas.getByTestId("resi-preview")).toHaveAttribute("href", ATTACHED.url);
  },
};

/** TOO LARGE — refused on the field, before any upload: a red edge and a line saying why. */
export const RefusesTooLarge: Story = {
  render: () => <Field onFileSpy={fn()} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.upload(input(canvasElement), new File([new Uint8Array(4096)], "big.png", { type: "image/png" }));
    await waitFor(() => expect(canvas.getByTestId("resi-refused")).toHaveTextContent("That file is larger than 1 KB"));
    await expect(canvas.queryByTestId("resi-name")).toBeNull();

    // The next file taken clears it.
    await userEvent.upload(input(canvasElement), new File(["%PDF"], "resi.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(canvas.queryByTestId("resi-refused")).toBeNull());
    await expect(canvas.getByTestId("resi-name")).toHaveTextContent("resi.pdf");
  },
};

/** ANOTHER KIND — refused on the field the same way, saying which kinds it takes. */
export const RefusesAnotherKind: Story = {
  render: () => <Field onFileSpy={fn()} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // A plain `userEvent.upload` drops a file `accept` does not name before the field sees it — a drop does not.
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(input(canvasElement), new File(["x"], "notes.txt", { type: "text/plain" }));
    await waitFor(() => expect(canvas.getByTestId("resi-refused")).toHaveTextContent("Only a picture or a PDF"));
    await expect(canvas.queryByTestId("resi-name")).toBeNull();
  },
};

/** DISABLED — the box is greyed, and a file in it has no ×. */
export const Disabled: Story = {
  render: () => <Field attached={ATTACHED} disabled />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("resi")).toHaveAttribute("data-disabled");
    await expect(canvas.queryByTestId("resi-remove")).toBeNull();
    await expect(canvas.getByTestId("resi-name")).toHaveTextContent("resi-jne.pdf");
  },
};
