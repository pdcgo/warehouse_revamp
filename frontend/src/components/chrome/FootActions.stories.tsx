import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Flex, Text } from "@chakra-ui/react";
import { PackageCheck, PackageOpen, Printer } from "lucide-react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { ConfirmDialog } from "../feedback/ConfirmDialog";
import { atThePhonesFoot, isABottomDrawer } from "./phoneFootStory";
import { FootActions, description } from "./FootActions";
import { layerTakesTheFocus, menuHearsOutside, nextFrame } from "./rowMenuStory";

// A PHONE DETAIL PAGE'S ACTS — one big, the rest small (a-phone-pages-main-act-is-the-big-button-at-the-foot).

const accept = { id: "accept", label: "Accept", icon: PackageCheck, primary: true, testId: "act-accept", onClick: fn() };
const print = { id: "print", label: "Print", icon: Printer, testId: "act-print", onClick: fn() };
const arrive = { id: "arrive", label: "Set Arrived", icon: PackageOpen, testId: "act-arrive", onClick: fn() };

const meta = {
  title: "Components/Chrome/FootActions",
  component: FootActions,
  parameters: { layout: "fullscreen", docs: { description: { component: description } } },
  globals: { viewport: { value: "mobile2" } },
  args: { menuLabel: "Actions", menuTestId: "more", testId: "foot", actions: [] },
  decorators: [
    (Story) => (
      <Flex direction="column" px="card" pb="12" minH="100dvh">
        <Story />
      </Flex>
    ),
  ],
} satisfies Meta<typeof FootActions>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One act is the big button, whatever it is — nobody marked it the main one. */
export const One: Story = {
  args: { actions: [print] },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByTestId("act-print");
    await atThePhonesFoot(button);
    await expect(button).toHaveTextContent("Print");
    await expect(Math.round(button.getBoundingClientRect().width)).toBe(window.innerWidth - 24);
  },
};

/** Two: the main one big, the other its icon beside it, named for the ear. */
export const Two: Story = {
  args: { actions: [accept, print] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const small = canvas.getByTestId("act-print");
    await expect(small).toHaveAccessibleName("Print");
    await expect(small).not.toHaveTextContent("Print");
    await expect(small.getBoundingClientRect().right).toBeLessThan(canvas.getByTestId("act-accept").getBoundingClientRect().left);
    await expect(canvas.queryByTestId("more")).toBeNull();

    await userEvent.click(small);
    await expect(print.onClick).toHaveBeenCalled();
  },
};

/** Three or more: the others behind ⋯, named in a drawer from the bottom; a pick shuts it and acts. */
export const Three: Story = {
  args: { actions: [arrive, accept, print] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("act-accept")).toHaveTextContent("Accept");
    await expect(canvas.queryByTestId("act-print")).toBeNull();

    await userEvent.click(canvas.getByRole("button", { name: "Actions" }));
    const sheet = await screen.findByTestId("more-sheet");
    await isABottomDrawer(sheet);
    await expect(within(sheet).getByTestId("act-print")).toHaveTextContent("Print");
    await userEvent.click(within(sheet).getByTestId("act-arrive"));
    await expect(arrive.onClick).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId("more-sheet")).toBeNull());
  },
};

/** Nothing to do, no bar. */
export const None: Story = {
  args: { actions: [false, null] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId("foot")).toBeNull();
  },
};

/** AN OCCASIONAL ACT — on a page that is read, not worked through (a batch), the big button is bordered, never the main tone. */
export const Outlined: Story = {
  args: { outlined: true, actions: [print] },
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByTestId("act-print");
    await atThePhonesFoot(button);
    await expect(getComputedStyle(button).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    await expect(parseFloat(getComputedStyle(button).borderTopWidth)).toBeGreaterThan(0);
    await expect(Math.round(button.getBoundingClientRect().width)).toBe(window.innerWidth - 24);
  },
};

function WithADialog() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <FootActions
        menuLabel="Actions"
        menuTestId="more"
        testId="foot"
        actions={[accept, arrive, { ...print, onClick: () => setOpen(true) }]}
      />
      {open && (
        <ConfirmDialog open onOpenChange={setOpen} title="Print the Label" confirmLabel="Print" onConfirm={fn()}>
          <Text>One label.</Text>
        </ConfirmDialog>
      )}
    </>
  );
}

/** AN ACT BEHIND THE ⋯ THAT OPENS A DIALOG — closed, the dialog gives the focus back to the ⋯, never to the page. */
export const GivesTheFocusBack: Story = {
  name: "The dialog gives the focus back to the ⋯",
  render: () => <WithADialog />,
  play: async ({ canvasElement }) => {
    const dots = within(canvasElement).getByTestId("more");

    for (let trip = 0; trip < 3; trip++) {
      await userEvent.click(dots);
      const sheet = await screen.findByTestId("more-sheet");
      await waitFor(() => expect(sheet).toBeVisible());
      await layerTakesTheFocus(sheet);
      await userEvent.click(within(sheet).getByTestId("act-print"));

      const dismiss = await screen.findByTestId("confirm-dismiss");
      await waitFor(() => expect(screen.queryByTestId("more-sheet")).toBeNull());
      await waitFor(() => expect(dismiss).toBeVisible());
      await menuHearsOutside();
      await userEvent.click(dismiss);
      await waitFor(() => expect(screen.queryByTestId("confirm-dismiss")).toBeNull());
      await nextFrame();
      await waitFor(() => expect(dots).toHaveFocus());
    }
  },
};
