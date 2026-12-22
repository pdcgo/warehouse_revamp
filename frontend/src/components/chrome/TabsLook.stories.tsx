import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stack, Tabs } from "@chakra-ui/react";
import { expect, waitFor, within } from "storybook/test";

// EVERY TAB ANSWERS THE POINTER (every-tab-answers-the-pointer) — set once, in theme.ts's tabs recipe, never per page: a line
// tab draws a pale underline under the pointer, an enclosed one a ground, and the picked tab keeps its own look.
//
// ⚠ HOVER IS DRIVEN BY `data-hover`, which Chakra's `_hover` honours — a synthetic pointer sets no CSS `:hover`.

type Variant = "line" | "enclosed";

function LookTabs({ variant, orientation = "horizontal", id }: { variant: Variant; orientation?: "horizontal" | "vertical"; id: string }) {
  return (
    <Tabs.Root defaultValue="one" variant={variant} orientation={orientation} data-testid={id}>
      <Tabs.List>
        <Tabs.Trigger value="one">Outgoing</Tabs.Trigger>
        <Tabs.Trigger value="two">Incoming</Tabs.Trigger>
      </Tabs.List>
    </Tabs.Root>
  );
}

function Looks() {
  return (
    <Stack gap="section" align="flex-start">
      <LookTabs id="line" variant="line" />
      <LookTabs id="vertical" variant="line" orientation="vertical" />
      <LookTabs id="enclosed" variant="enclosed" />
    </Stack>
  );
}

const meta = {
  title: "Components/Chrome/Tabs look",
  component: Looks,
} satisfies Meta<typeof Looks>;

export default meta;
type Story = StoryObj<typeof meta>;

const CLEAR = "rgba(0, 0, 0, 0)";
const tabOf = (canvasElement: HTMLElement, id: string, name: string) =>
  within(within(canvasElement).getByTestId(id)).getByRole("tab", { name });

export const ALineTabDrawsAnUnderline: Story = {
  name: "A line tab draws an underline",
  play: async ({ canvasElement }) => {
    for (const id of ["line", "vertical"]) {
      const tab = tabOf(canvasElement, id, "Incoming");
      const line = () => getComputedStyle(tab, "::after");
      await expect(line().backgroundColor).toBe(CLEAR);
      tab.setAttribute("data-hover", "");
      await waitFor(() => expect(line().backgroundColor).not.toBe(CLEAR));
      // Along the tab's foot, or a standing strip's side.
      await expect(id === "line" ? line().height : line().width).toBe("2px");
      tab.removeAttribute("data-hover");
      await waitFor(() => expect(line().backgroundColor).toBe(CLEAR));
    }
  },
};

export const AnEnclosedTabTakesAGround: Story = {
  name: "An enclosed tab takes a ground",
  play: async ({ canvasElement }) => {
    const tab = tabOf(canvasElement, "enclosed", "Incoming");
    const ground = () => getComputedStyle(tab).backgroundColor;
    const before = ground();
    tab.setAttribute("data-hover", "");
    await waitFor(() => expect(ground()).not.toBe(before));
  },
};

export const ThePickedTabKeepsItsLook: Story = {
  name: "The picked tab keeps its look",
  play: async ({ canvasElement }) => {
    const line = tabOf(canvasElement, "line", "Outgoing");
    const enclosed = tabOf(canvasElement, "enclosed", "Outgoing");
    const before = getComputedStyle(enclosed).backgroundColor;
    for (const tab of [line, enclosed]) tab.setAttribute("data-hover", "");
    await new Promise((r) => setTimeout(r, 400));
    await expect(getComputedStyle(line, "::after").backgroundColor).toBe(CLEAR);
    await expect(getComputedStyle(enclosed).backgroundColor).toBe(before);
  },
};
