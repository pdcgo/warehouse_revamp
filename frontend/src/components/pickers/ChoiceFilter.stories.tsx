import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge, Box, Text } from "@chakra-ui/react";
import { Shapes } from "lucide-react";
import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { ChoiceFilter, description } from "./ChoiceFilter";

// ONE OF A FEW FIXED CHOICES, AS A FILTER — the Team Balance list's team type, the products list's lock and stock age.
//
//   | story                        | the rule it pins                                                          |
//   | ---------------------------- | ------------------------------------------------------------------------- |
//   | NothingPickedReadsAsAny      | the placeholder is the "any" answer, and no × while nothing is picked      |
//   | APickNarrowsAndItsXClears    | a pick emits its value; its × sets it back to "any", emitting `undefined` |
//   | ItIsChakrasSelectNotANative  | the trigger is a button over a listbox — never a native `<select>`       |
//   | AnIconAndChoicesDrawnAsBadges | an icon at the start; a choice drawn as its badge, listed and picked       |
//   | APickReadsAfterItsName       | given `name`, a pick reads after it; the placeholder does not              |

const OPTIONS = [
  { value: "1", label: "Warehouse team" },
  { value: "2", label: "Selling team" },
];

// A real controlled caller, so a pick and a clear round-trip through state (a pinned `value` would snap back).
function Controlled({ initial }: { initial?: string }) {
  const [value, setValue] = useState<string | undefined>(initial);

  return (
    <Box w="48">
      <ChoiceFilter value={value} onChange={setValue} options={OPTIONS} placeholder="All teams" testId="kind" />
      <Text mt="2" fontSize="xs" data-testid="kind-value">
        {value ?? "any"}
      </Text>
    </Box>
  );
}

const meta = {
  title: "Components/Pickers/ChoiceFilter",
  component: ChoiceFilter,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { value: undefined, onChange: () => {}, options: OPTIONS, placeholder: "All teams", testId: "kind" },
  render: () => <Controlled />,
} satisfies Meta<typeof ChoiceFilter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NothingPickedReadsAsAny: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("kind")).toHaveTextContent("All teams");
    // Zag hides the × while nothing is picked.
    await expect(canvas.getByTestId("kind-clear")).not.toBeVisible();
  },
};

export const APickNarrowsAndItsXClears: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("kind"));
    // Inline, never portalled — the option is inside the canvas, so it also works inside the phone's Filter sheet.
    const option = await canvas.findByTestId("kind-option-1");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(canvas.getByTestId("kind-value")).toHaveTextContent("1"));
    await expect(canvas.getByTestId("kind")).toHaveTextContent("Warehouse team");

    // The × sets it back to "any" — the none sentinel, never nothing.
    const clear = canvas.getByTestId("kind-clear");
    await waitFor(() => expect(clear).toBeVisible());
    await userEvent.click(clear);
    await waitFor(() => expect(canvas.getByTestId("kind-value")).toHaveTextContent("any"));
    await expect(canvas.getByTestId("kind")).toHaveTextContent("All teams");
  },
};

// chakra-first-whenever-it-has-the-component: a NativeSelect only wraps the browser's `<select>`, which Chakra's full
// Select replaces. The trigger is a button; the native `<select>` present is Select.HiddenSelect's, for forms only.
export const ItIsChakrasSelectNotANative: Story = {
  render: () => <Controlled initial="2" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByTestId("kind");

    await expect(trigger.tagName).toBe("BUTTON");
    await expect(trigger).toHaveTextContent("Selling team");
    await userEvent.click(trigger);
    await waitFor(() => expect(canvas.getByRole("listbox")).toBeVisible());
  },
};

// A FILTER IS KNOWN BY ITS ICON, AND A CHOICE MAY BE DRAWN AS WHAT IT IS — `icon` sits at the field's start; an option's
// `node` (a kind's badge) is drawn in the list and, once picked, in the field, in place of the plain label.
function WithBadges() {
  const [value, setValue] = useState<string | undefined>(undefined);

  return (
    <Box w="56">
      <ChoiceFilter
        icon={Shapes}
        value={value}
        onChange={setValue}
        options={[
          { value: "a", label: "Sample", node: <Badge data-testid="badge-a">Sample</Badge> },
          { value: "b", label: "Return", node: <Badge data-testid="badge-b">Return</Badge> },
        ]}
        placeholder="All kinds"
        testId="kind"
      />
    </Box>
  );
}

export const AnIconAndChoicesDrawnAsBadges: Story = {
  name: "An icon, and choices drawn as badges",
  render: () => <WithBadges />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByTestId("kind");

    await expect(canvas.getByTestId("kind-icon")).toBeVisible();
    // The placeholder starts right after the icon — it is not pushed to the field's far end, under the chevron.
    const icon = canvas.getByTestId("kind-icon").getBoundingClientRect();
    const words = canvas.getByText("All kinds").getBoundingClientRect();
    await expect(words.left - icon.right).toBeLessThan(16);

    await userEvent.click(trigger);
    const option = await canvas.findByTestId("kind-option-b");
    await waitFor(() => expect(option).toBeVisible());
    await expect(within(option).getByTestId("badge-b")).toBeVisible();
    await userEvent.click(option);

    await waitFor(() => expect(within(trigger).getByTestId("badge-b")).toBeVisible());
  },
};

// A PICK MAY READ AFTER WHAT IT FILTERS — given `name`, for choices that do not say it alone ("Today" — of what?). Nothing
// picked, the placeholder stands as it is.
function Named() {
  const [value, setValue] = useState<string | undefined>("today");

  return (
    <Box w="56">
      <ChoiceFilter
        name="Ship-by deadline"
        value={value}
        onChange={setValue}
        options={[
          { value: "today", label: "Today" },
          { value: "later", label: "Tomorrow & later" },
        ]}
        placeholder="All ship-by deadlines"
        testId="deadline"
      />
    </Box>
  );
}

export const APickReadsAfterItsName: Story = {
  name: "A pick reads after its name",
  render: () => <Named />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByTestId("deadline");

    await expect(trigger).toHaveTextContent("Ship-by deadline · Today");
    await userEvent.click(canvas.getByTestId("deadline-clear"));
    await waitFor(() => expect(trigger).toHaveTextContent(/^All ship-by deadlines$/));
  },
};
