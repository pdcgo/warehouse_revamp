import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import i18n from "../../i18n/config";
import { userEvent } from "../../lib/userEventStory";
import { MarkdownEditor, description } from "./MarkdownEditor";

// A field holding formatted text, as a form writes it: the editor over real state, its limit the field's.
function Harness({ initial = "", max = 5000 }: { initial?: string; max?: number }) {
  const [value, setValue] = useState(initial);

  return <MarkdownEditor value={value} onChange={setValue} max={max} placeholder="# Judul" testId="ed" />;
}

const meta = {
  title: "Components/Markdown/MarkdownEditor",
  component: Harness,
  parameters: { docs: { description: { component: description } } },
} satisfies Meta<typeof Harness>;

export default meta;
type Story = StoryObj<typeof meta>;

const GUIDE = "## Pasang\n1. Unduh zip-nya\n2. Buka **chrome://extensions**\n\n[panduan](https://example.com/p)";

// TULIS: the box, the one-line hint of the marks, the count; what is typed counts.
export const Write: Story = {
  name: "Tulis — the box, the hint, the count",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("ed")).toHaveAttribute("data-tab", "write");
    await expect(canvas.getByTestId("ed-hint")).toHaveTextContent(i18n.t("markdown.hint"));
    await expect(canvas.getByTestId("ed-write")).toHaveTextContent(i18n.t("markdown.write"));
    await expect(canvas.getByTestId("ed-preview")).toHaveTextContent(i18n.t("markdown.preview"));
    await userEvent.click(canvas.getByTestId("ed-input"));
    await userEvent.paste("# Halo");
    await expect(canvas.getByTestId("ed-count")).toHaveTextContent("6/5000");
  },
};

// PRATINJAU draws exactly what the reader will see (the shared Markdown); back on Tulis the text is still there.
export const PreviewDrawsTheText: Story = {
  name: "Pratinjau — the text drawn",
  args: { initial: GUIDE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId("ed-preview"));
    const shown = await canvas.findByTestId("ed-rendered", {}, { timeout: 5000 });
    await waitFor(() => expect(shown.querySelector("h4")).toHaveTextContent("Pasang"), { timeout: 5000 });
    await expect(shown.querySelectorAll("ol li")).toHaveLength(2);
    await expect(shown.querySelector("a")).toHaveAttribute("rel", "noopener noreferrer");
    await expect(canvas.getByTestId("ed")).toHaveAttribute("data-tab", "preview");
    await expect(canvas.getByTestId("ed-input")).not.toBeVisible();

    await userEvent.click(canvas.getByTestId("ed-write"));
    await waitFor(() => expect(canvas.getByTestId("ed-input")).toHaveValue(GUIDE), { timeout: 5000 });
  },
};

// Pratinjau of nothing says so — never an empty box.
export const PreviewOfNothing: Story = {
  name: "Pratinjau — nothing written yet",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId("ed-preview"));
    const empty = await canvas.findByTestId("ed-empty", {}, { timeout: 5000 });
    await expect(empty).toHaveTextContent(i18n.t("markdown.previewEmpty"));
  },
};

// AT THE LIMIT: the count turns amber and the box takes nothing more (maxLength is the limit).
export const AtTheLimit: Story = {
  name: "At the limit — 5000/5000, nothing more goes in",
  args: { initial: "a".repeat(5000) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const count = canvas.getByTestId("ed-count");
    await expect(count).toHaveTextContent("5000/5000");
    await expect(count).toHaveAttribute("data-full", "true");
    const box = canvas.getByTestId("ed-input");
    await expect(box).toHaveAttribute("maxLength", "5000");
    await userEvent.type(box, "b");
    await expect((box as HTMLTextAreaElement).value).toHaveLength(5000);
  },
};
