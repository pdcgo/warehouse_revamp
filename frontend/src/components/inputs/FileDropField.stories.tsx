import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, fn, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import {
  FileDropField,
  FilesDropField,
  description,
  type DroppedFile,
  type DroppedFileRow,
  type FileDropFieldProps,
} from "./FileDropField";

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
  openText: "Open",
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
          setAttached({ name: file.name, mimeType: file.type, url: "", sizeBytes: file.size });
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

/** A FILE PICKED — the same box shows it (its name, its size, a link to open it), and the × takes it off again. */
export const PickedThenRemoved: Story = {
  render: () => <Field onFileSpy={fn()} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const height = canvas.getByTestId("resi").getBoundingClientRect().height;

    await userEvent.upload(input(canvasElement), new File(["%PDF"], "resi-jne.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(canvas.getByTestId("resi-name")).toHaveTextContent("resi-jne.pdf"));
    await expect(canvas.getByTestId("resi")).toHaveAttribute("data-attached");
    await expect(canvas.getByTestId("resi-size")).toHaveTextContent("1 KB");
    // One height in both states, so the form does not move when a file arrives.
    await expect(Math.abs(canvas.getByTestId("resi").getBoundingClientRect().height - height)).toBeLessThan(1);

    await userEvent.click(canvas.getByTestId("resi-remove"));
    await waitFor(() => expect(canvas.queryByTestId("resi-name")).toBeNull());
    await expect(canvas.getByTestId("resi")).toHaveTextContent("Upload resi");
  },
};

/** ATTACHED — *Open* and the preview open the file in a new tab. Its size stands before *Open* only when it is known: the
 * server says none of a file kept before. */
export const Attached: Story = {
  render: () => <Field attached={ATTACHED} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("resi-open")).toHaveAttribute("href", ATTACHED.url);
    await expect(canvas.getByTestId("resi-open")).toHaveAttribute("target", "_blank");
    await expect(canvas.getByTestId("resi-preview")).toHaveAttribute("href", ATTACHED.url);
    await expect(canvas.getByTestId("resi-open")).toHaveTextContent(/^Open$/);
    await expect(canvas.getByTestId("resi-open")).toHaveAccessibleName("Open in a new tab");
    await expect(canvas.queryByTestId("resi-size")).toBeNull();
  },
};

/** ITS SIZE BEFORE THE LINK — `1.2 MB · Open`, on one line. */
export const SizeThenOpen: Story = {
  render: () => <Field attached={{ ...ATTACHED, sizeBytes: 1.2 * 1024 * 1024 }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("resi-size").parentElement).toHaveTextContent(/^1\.2 MB·Open$/);
  },
};

/** UPLOADING — the × is gone meanwhile: the upload would land after it and put the file back. */
export const Uploading: Story = {
  render: () => <Field attached={{ ...ATTACHED, sizeBytes: 1.2 * 1024 * 1024 }} busy />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("resi-name")).toHaveTextContent("resi-jne.pdf");
    await expect(canvas.queryByTestId("resi-remove")).toBeNull();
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

/** TAKEN OFF, THE SAME BAD FILE AGAIN — the × cleared the refusal; the same file is refused again, not ignored. */
export const TheSameBadFileTwice: Story = {
  render: () => <Field attached={ATTACHED} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const big = () => new File([new Uint8Array(4096)], "big.png", { type: "image/png" });

    await userEvent.upload(input(canvasElement), big());
    await waitFor(() => expect(canvas.getByTestId("resi-refused")).toBeVisible());
    await userEvent.click(canvas.getByTestId("resi-remove"));
    await waitFor(() => expect(canvas.queryByTestId("resi-refused")).toBeNull());
    await userEvent.upload(input(canvasElement), big());
    await waitFor(() => expect(canvas.getByTestId("resi-refused")).toBeVisible());
  },
};

/** TAKEN OFF, THE SAME FILE AGAIN — it goes back in: the picker forgot it with the ×. */
export const TheSameFileTwice: Story = {
  render: () => <Field />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const file = new File(["%PDF"], "resi-jne.pdf", { type: "application/pdf" });

    await userEvent.upload(input(canvasElement), file);
    await userEvent.click(await canvas.findByTestId("resi-remove"));
    await waitFor(() => expect(canvas.queryByTestId("resi-name")).toBeNull());
    await userEvent.upload(input(canvasElement), file);
    await waitFor(() => expect(canvas.getByTestId("resi-name")).toHaveTextContent("resi-jne.pdf"));
  },
};

/** NOT SENT YET — a file the form holds until its own button sends it: its size stands where the link does, nothing opens. */
export const NotSentYet: Story = {
  render: () => (
    <Field
      openText={undefined}
      attached={{
        name: "statement.xlsx",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        url: "",
        sizeBytes: 1.2 * 1024 * 1024,
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("resi-size")).toHaveTextContent("1.2 MB");
    await expect(within(canvas.getByTestId("resi")).queryByRole("link")).toBeNull();
  },
};

/** THE LARGE BOX — an order's resi and an import's file: taller, and as tall with its file in it. */
export const Large: Story = {
  render: () => <Field size="lg" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const height = () => canvas.getByTestId("resi").getBoundingClientRect().height;
    const empty = height();
    await expect(empty).toBe(160);

    await userEvent.upload(input(canvasElement), new File(["x"], "resi.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(canvas.getByTestId("resi")).toHaveAttribute("data-attached"));
    await expect(height()).toBe(empty);
  },
};

// ── SEVERAL FILES (FilesDropField) — a payment's transfer slips ──────────────────────────────────────────────────────

function Files({ start = [], maxFiles = 3 }: { start?: DroppedFileRow[]; maxFiles?: number }) {
  const [files, setFiles] = useState(start);

  return (
    <Box maxW="md">
      <FilesDropField
        {...TEXTS}
        title="Upload proof"
        description="Photos or PDFs, several at once"
        addText="Add another slip"
        tooManyText="At most 3 files"
        maxFiles={maxFiles}
        files={files}
        onFiles={(picked) => setFiles((had) => [...had, ...picked.map((f) => ({ id: f.name, name: f.name, mimeType: f.type, url: "" }))])}
        onRemove={(id) => setFiles((had) => had.filter((f) => f.id !== id))}
        testId="slips"
      />
    </Box>
  );
}

const pdf = (name: string) => new File(["%PDF " + name], name, { type: "application/pdf" });

/** SEVERAL — two at once stand as rows in the one box, its last line takes another, a row's × takes that one off. */
export const Several: Story = {
  render: () => <Files />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.upload(input(canvasElement), [pdf("a.pdf"), pdf("b.pdf")]);
    await waitFor(() => expect(canvas.getByTestId("slips-list")).toHaveTextContent(/a\.pdf.*b\.pdf/));
    await expect(canvas.getByTestId("slips-add")).toHaveTextContent("Add another slip");

    await userEvent.click(canvas.getByTestId("slips-remove-a.pdf"));
    await waitFor(() => expect(canvas.queryByTestId("slips-name-a.pdf")).toBeNull());
    await expect(canvas.getByTestId("slips-name-b.pdf")).toBeVisible();
  },
};

/** OF SEVERAL, ONE TOO LARGE — the good one is taken, and the other's refusal is said under the box. */
export const SeveralWithOneTooLarge: Story = {
  render: () => <Files />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.upload(input(canvasElement), [new File([new Uint8Array(4096)], "big.png", { type: "image/png" }), pdf("a.pdf")]);
    await waitFor(() => expect(canvas.getByTestId("slips-list")).toHaveTextContent("a.pdf"));
    await expect(canvas.getByTestId("slips-list")).not.toHaveTextContent("big.png");
    await waitFor(() => expect(canvas.getByTestId("slips-refused")).toHaveTextContent("That file is larger than 1 KB"));
  },
};

/** PAST ITS MOST — none of the pick is taken, and the field says how many it holds. */
export const TooMany: Story = {
  render: () => <Files start={[{ id: "1", name: "a.pdf", mimeType: "application/pdf", url: "" }]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.upload(input(canvasElement), [pdf("b.pdf"), pdf("c.pdf"), pdf("d.pdf")]);
    await waitFor(() => expect(canvas.getByTestId("slips-refused")).toHaveTextContent("At most 3 files"));
    await expect(canvas.getByTestId("slips-list")).not.toHaveTextContent("b.pdf");
  },
};

/** FULL — no line offers another and nothing more is taken; a row's × still works, and makes room. */
export const Full: Story = {
  render: () => <Files start={["a", "b", "c"].map((n) => ({ id: n, name: `${n}.pdf`, mimeType: "application/pdf", url: "" }))} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("slips-add")).toBeNull();
    await expect(input(canvasElement)).toBeDisabled();
    await userEvent.click(canvas.getByTestId("slips-remove-b"));
    await waitFor(() => expect(canvas.getByTestId("slips-add")).toBeVisible());
    await expect(input(canvasElement)).toBeEnabled();
  },
};
