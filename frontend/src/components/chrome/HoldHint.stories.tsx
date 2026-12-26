import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Stack, Text } from "@chakra-ui/react";
import { Pencil } from "lucide-react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { holdForActs } from "../../lib/holdStory";
import { PRESSABLE } from "../../lib/motion";
import { useHold } from "../../lib/useHold";
import { userEvent } from "../../lib/userEventStory";
import { HoldHint, description } from "./HoldHint";
import { RowMenuSheet } from "./RowMenu";
import { pickRowMenuItem } from "./rowMenuStory";

const onOpen = fn();
const onEdit = fn();

/** A phone list of one card, as the rack list draws it: the line, then the card, its acts' sheet beside it. */
function List() {
  const [acts, setActs] = useState(false);
  const hold = useHold(() => setActs(true));

  return (
    <Stack gap="3" maxW="sm">
      <HoldHint testId="hint" />
      <Box borderWidth="1px" borderRadius="md" p="4" {...PRESSABLE} {...hold} onClick={onOpen} data-testid="card">
        <Text fontWeight="bold">A-01-1</Text>
      </Box>
      <RowMenuSheet
        title="Rack A-01-1"
        items={[{ id: "edit", label: "Edit", icon: Pencil, testId: "edit", onSelect: onEdit }]}
        open={acts}
        onOpenChange={setActs}
        menuTestId="acts"
      />
    </Stack>
  );
}

const meta = {
  title: "Components/Chrome/HoldHint",
  component: List,
  parameters: { docs: { description: { component: description } } },
  globals: { viewport: { value: "mobile1" } },
} satisfies Meta<typeof List>;

export default meta;
type Story = StoryObj<typeof meta>;

/** THE LINE SAYS BOTH — a tap opens the card's record, and nothing else does. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("hint")).toHaveTextContent("Tap a card to open it, hold it for actions");

    onOpen.mockClear();
    await userEvent.click(canvas.getByTestId("card"));
    await expect(onOpen).toHaveBeenCalledTimes(1);
    await expect(screen.queryByTestId("acts")).toBeNull();
  },
};

/** …and a hold its acts, from the bottom — the record not opened by the click that ends the hold. */
export const HeldForItsActs: Story = {
  name: "Held for its acts",
  play: async ({ canvasElement }) => {
    onOpen.mockClear();
    const sheet = await holdForActs(within(canvasElement).getByTestId("card"), "acts");
    await expect(onOpen).not.toHaveBeenCalled();

    await pickRowMenuItem(sheet, "edit");
    await expect(onEdit).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId("acts")).toBeNull());
  },
};
