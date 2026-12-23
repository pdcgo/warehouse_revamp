import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Icon } from "@chakra-ui/react";
import { Printer } from "lucide-react";
import { expect, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { IconHint, description } from "./IconHint";

// AN ICON'S WORDS ON HOVER, IN CHAKRA'S TOOLTIP — never the browser's `title` (owner: *"tooltip icon pakai chakra"*).

const meta = {
  title: "Components/Feedback/IconHint",
  component: IconHint,
  parameters: { docs: { description: { component: description } } },
  args: {
    hint: "The seller changed the tracking number or the label after it was printed — print it again.",
    testId: "hint",
    children: (
      <Box as="span" display="inline-flex" color="warning.fg" role="img" aria-label="Reprint label" data-testid="icon">
        <Icon as={Printer} boxSize="4" />
      </Box>
    ),
  },
} satisfies Meta<typeof IconHint>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Hovered, the words show in Chakra's tooltip; the icon has no `title`, so the browser draws no second box. */
export const ShowsOnHover: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const icon = canvas.getByTestId("icon");
    await expect(icon).not.toHaveAttribute("title");
    await expect(icon).toHaveAccessibleName("Reprint label");
    await expect(screen.queryByTestId("hint")).toBeNull();

    await userEvent.hover(icon);
    const hint = await screen.findByTestId("hint");
    await waitFor(() => expect(hint).toBeVisible());
    await expect(hint).toHaveTextContent("print it again");

    await userEvent.unhover(icon);
    await waitFor(() => expect(screen.queryByTestId("hint")).toBeNull());
  },
};
