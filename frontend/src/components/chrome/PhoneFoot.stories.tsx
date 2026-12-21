import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Button, Flex } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { atThePhonesFoot } from "./phoneFootStory";
import { PhoneFoot, description } from "./PhoneFoot";

// A PHONE PAGE'S ACT AT THE FOOT (a-foot-button-takes-the-tab-bars-place). The tab bar leaving is the shell's story —
// Layouts/Mobile/AppShell.

const meta = {
  title: "Components/Chrome/PhoneFoot",
  component: PhoneFoot,
  parameters: { layout: "fullscreen", docs: { description: { component: description } } },
  globals: { viewport: { value: "mobile2" } },
  args: {
    testId: "foot",
    children: (
      <Button size="md" w="full">
        Accept
      </Button>
    ),
  },
} satisfies Meta<typeof PhoneFoot>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Over a page longer than the screen: in sight from the start. */
export const OverALongPage: Story = {
  name: "Over a long page",
  render: (args) => (
    <Flex direction="column" px="card" pb="12" minH="100dvh">
      <Box h="1600px" flexShrink={0} bg="bg.muted" />
      <PhoneFoot {...args} />
    </Flex>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(document.documentElement.scrollHeight).toBeGreaterThan(window.innerHeight);
    await atThePhonesFoot(canvas.getByRole("button", { name: "Accept" }));
    // Its ground runs to both edges, so nothing shows past it.
    await expect(Math.round(canvas.getByTestId("foot").getBoundingClientRect().width)).toBe(window.innerWidth);
  },
};

/** On a page shorter than the screen it is still at the foot, and the page does not scroll for it. */
export const OnAShortPage: Story = {
  name: "On a short page",
  render: (args) => (
    <Flex direction="column" px="card" pb="12" minH="100dvh">
      <Box h="120px" bg="bg.muted" />
      <PhoneFoot {...args} />
    </Flex>
  ),
  play: async ({ canvasElement }) => {
    await atThePhonesFoot(within(canvasElement).getByRole("button", { name: "Accept" }));
    await expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(window.innerHeight);
  },
};
