import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { NoteAlert, description } from "./NoteAlert";

// ONE NOTE, READ IN PLACE (a-single-note-is-a-grey-alert-over-the-lines).

const meta = {
  title: "Components/Feedback/NoteAlert",
  component: NoteAlert,
  parameters: { docs: { description: { component: description } } },
  args: { title: "Note from the team", children: "Tolong bungkus bubble wrap dua kali", testId: "note" },
} satisfies Meta<typeof NoteAlert>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const note = within(canvasElement).getByTestId("note");
    await expect(note).toHaveTextContent("Note from the team");
    await expect(note).toHaveTextContent("Tolong bungkus bubble wrap dua kali");
    await expect(note.querySelector("svg")).not.toBeNull();
  },
};

/** A long note is read whole, its own lines kept, the icon at its top beside the title. */
export const Long: Story = {
  args: { children: "Pecah belah.\nBungkus bubble wrap dua kali, jangan ditumpuk. ".repeat(6) },
  play: async ({ canvasElement }) => {
    const note = within(canvasElement).getByTestId("note");
    const icon = note.querySelector("svg")!.getBoundingClientRect();
    await expect(icon.top - note.getBoundingClientRect().top).toBeLessThan(32);
    await expect(note.scrollHeight).toBeLessThanOrEqual(note.clientHeight + 1);
  },
};
