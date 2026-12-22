import type { Meta, StoryObj } from "@storybook/react-vite";
import { Flex, Stack } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { CountPill, ProblemNoteCard } from "./LineOutcome";

// HOW A COUNTED LINE SAYS ITS FIGURES AND WHAT WENT WRONG — drawn by the warehouse's restock page and its transfer page.

const meta = {
  title: "Features/Inventory/LineOutcome",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** A pill, its figure in a circle at its end — grey, or the whole pill in the figure's tone; words fit in it as well. */
export const CountPills: Story = {
  name: "Count pills",
  render: () => (
    <Flex gap="2" wrap="wrap">
      <CountPill label="Sent" figure={10n} palette="gray" testId="sent" figureTestId="sent-count" />
      <CountPill label="Broken" figure={2n} palette="error" tinted testId="broken" figureTestId="broken-count" />
      <CountPill label="Received" figure="1 + 2 (correction)" palette="success" testId="corrected" figureTestId="corrected-count" />
    </Flex>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("sent")).toHaveTextContent(/^Sent 10$/);
    await expect(canvas.getByTestId("broken")).toHaveTextContent(/^Broken 2$/);
    await expect(canvas.getByTestId("corrected-count")).toHaveTextContent("1 + 2 (correction)");
    const ground = (id: string) => getComputedStyle(canvas.getByTestId(id)).backgroundColor;
    await expect(ground("broken")).not.toBe(ground("sent"));
    await expect(ground("broken-count")).not.toBe(ground("broken"));
  },
};

/** A PROBLEM AS A NOTE — the note whole, or said to be missing; a document that keeps no photos draws no slot for one. */
export const ProblemNotes: Story = {
  name: "Problem notes",
  render: () => (
    <Stack gap="3" maxW="28rem">
      <ProblemNoteCard kind="broken" figure={2n} note="Kardus penyok, dua kemasan sobek" photo={null} testId="photo-less" />
      <ProblemNoteCard kind="missing" figure={1n} note="" testId="no-slot" />
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("photo-less-note")).toHaveTextContent("Kardus penyok, dua kemasan sobek");
    await expect(canvas.getByTestId("photo-less-no-photo")).toBeVisible();
    await expect(canvas.getByTestId("photo-less-kind-count")).toHaveTextContent(/^2$/);
    await expect(canvas.getByTestId("no-slot-no-note")).toBeVisible();
    await expect(canvas.queryByTestId("no-slot-no-photo")).toBeNull();
  },
};
