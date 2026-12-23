import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button, Text } from "@chakra-ui/react";
import { expect, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { DialogSheet, description } from "./DialogSheet";
import { layerTakesTheFocus, nextFrame } from "./rowMenuStory";

const meta = {
  title: "Components/Chrome/DialogSheet",
  parameters: { docs: { description: { component: description } } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

function Framed({ sheet }: { sheet: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <DialogSheet
      sheet={sheet}
      open={open}
      onOpenChange={setOpen}
      trigger={<Button>Pick a Product</Button>}
      triggerTestId="frame-open"
      title="Pick a Product"
      height="min(88dvh, 48rem)"
      sheetHeight="88dvh"
      body={<Text>The rows a picker lists.</Text>}
      bodyTestId="frame-body"
      footer={<Button onClick={() => setOpen(false)}>Done</Button>}
      contentTestId="frame-content"
    />
  );
}

/** A DESKTOP'S FRAME IS A DIALOG — in the middle of the screen, its title, its body and its foot; the × closes it. */
export const ADialog: Story = {
  render: () => <Framed sheet={false} />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("frame-open"));
    const content = await screen.findByTestId("frame-content");
    await waitFor(() => expect(content).toBeVisible());
    await layerTakesTheFocus(content);
    await expect(within(content).getByText("Pick a Product")).toBeVisible();
    await expect(within(content).getByTestId("frame-body")).toHaveTextContent("The rows a picker lists.");
    await expect(within(content).getByRole("button", { name: "Done" })).toBeVisible();

    // In the middle — a gap under it, not glued to the screen's foot.
    await expect(content.getBoundingClientRect().bottom).toBeLessThan(window.innerHeight - 8);

    await userEvent.click(within(content).getByRole("button", { name: "Close" }));
    await nextFrame();
    await waitFor(() => expect(screen.queryByTestId("frame-content")).toBeNull());
  },
};

/** A PHONE'S FRAME IS A DRAWER — the same title, body and foot, risen from the screen's foot. */
export const ADrawer: Story = {
  globals: { viewport: { value: "mobile1" } },
  render: () => <Framed sheet />,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("frame-open"));
    const content = await screen.findByTestId("frame-content");
    await waitFor(() => expect(content).toBeVisible());
    await layerTakesTheFocus(content);
    await expect(within(content).getByText("Pick a Product")).toBeVisible();
    await expect(within(content).getByRole("button", { name: "Done" })).toBeVisible();

    // Its foot sits on the screen's foot once it has risen.
    await waitFor(() => expect(Math.abs(content.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThan(1));

    await userEvent.click(within(content).getByRole("button", { name: "Done" }));
    await nextFrame();
    await waitFor(() => expect(screen.queryByTestId("frame-content")).toBeNull());
  },
};
