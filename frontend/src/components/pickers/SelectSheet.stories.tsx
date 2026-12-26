import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Stack, Text } from "@chakra-ui/react";
import { Landmark } from "lucide-react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { nextFrame } from "../chrome/rowMenuStory";
import { fillIn } from "../inputs/fillInStory";
import { SelectSheet, description } from "./SelectSheet";

const meta = {
  title: "Components/Pickers/SelectSheet",
  parameters: { docs: { description: { component: description } } },
  globals: { viewport: { value: "mobile1" } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

interface Account {
  id: string;
  name: string;
  number: string;
}

const ACCOUNTS: Account[] = [
  { id: "1", name: "BCA Operasional", number: "BCA •••7890" },
  { id: "2", name: "Dompet Kas", number: "Cash" },
  { id: "3", name: "Mandiri Gaji", number: "Mandiri •••1122" },
];

// The two things a story changes — the options and the pick it opens on.
function Picker({ start = null, items = ACCOUNTS }: { start?: string | null; items?: Account[] }) {
  const [value, setValue] = useState<string | null>(start);

  return (
    <Box maxW="sm">
      <SelectSheet<Account>
        title="Financial Account"
        items={items}
        valueOf={(a) => a.id}
        matches={(a, needle) => a.name.toLowerCase().includes(needle)}
        renderOption={(a) => (
          <Stack gap="0">
            <Text>{a.name}</Text>
            <Text fontSize="xs" color="fg.muted">
              {a.number}
            </Text>
          </Stack>
        )}
        renderValue={(a) => <Text lineClamp={1}>{a.name}</Text>}
        value={value}
        onPick={(a) => setValue(a.id)}
        onClear={() => setValue(null)}
        clearLabel="Clear account"
        placeholder="Select an account"
        searchPlaceholder="Search accounts"
        emptyText="No account yet"
        noMatchText="No account matches"
        icon={Landmark}
        testId="account"
        optionTestId={(a) => `account-option-${a.id}`}
      />
    </Box>
  );
}

async function openSheet(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByTestId("account"));
  const sheet = await screen.findByTestId("account-sheet");
  await waitFor(() => expect(sheet).toBeVisible());
  return sheet;
}

/**
 * A TAP OPENS A DRAWER — its focus on the × (never the search, which would throw the keyboard over the list); a tap on a
 * row picks it, closes the drawer, and the field shows it.
 */
export const PicksFromTheDrawer: Story = {
  render: () => <Picker />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("account")).toHaveTextContent("Select an account");
    const sheet = await openSheet(canvasElement);
    const close = within(sheet).getByTestId("account-close");
    await nextFrame();
    await waitFor(() => expect(close).toHaveFocus());

    await userEvent.click(within(sheet).getByTestId("account-option-3"));
    await nextFrame();
    await waitFor(() => expect(screen.queryByTestId("account-sheet")).toBeNull());
    await expect(within(canvasElement).getByTestId("account")).toHaveTextContent("Mandiri Gaji");
  },
};

/** THE PICKED ONE IS TICKED — and the × on the field empties it back to its placeholder. */
export const TickedThenCleared: Story = {
  render: () => <Picker start="1" />,
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    await expect(within(sheet).getByTestId("account-option-1")).toHaveAttribute("aria-pressed", "true");
    await expect(within(sheet).getByTestId("account-option-2")).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(within(sheet).getByTestId("account-close"));
    await nextFrame();
    await waitFor(() => expect(screen.queryByTestId("account-sheet")).toBeNull());

    await userEvent.click(within(canvasElement).getByTestId("account-clear"));
    await expect(within(canvasElement).getByTestId("account")).toHaveTextContent("Select an account");
    await expect(within(canvasElement).queryByTestId("account-clear")).toBeNull();
  },
};

/** A SEARCH NARROWS THE ROWS — and says so when nothing matches; the drawer keeps its height either way. */
export const SearchNarrows: Story = {
  render: () => <Picker />,
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    const height = sheet.getBoundingClientRect().height;
    const search = within(sheet).getByTestId("account-search");

    await fillIn(search, "bca");
    await waitFor(() => expect(within(sheet).queryByTestId("account-option-2")).toBeNull());
    await expect(within(sheet).getByTestId("account-option-1")).toBeVisible();

    await fillIn(search, "zzz");
    await waitFor(() => expect(within(sheet).getByTestId("account-none")).toHaveTextContent("No account matches"));
    await expect(Math.abs(sheet.getBoundingClientRect().height - height)).toBeLessThan(1);
  },
};

/** NOTHING TO PICK — the drawer says so instead of an empty list. */
export const NothingToPick: Story = {
  render: () => <Picker items={[]} />,
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    await expect(within(sheet).getByTestId("account-none")).toHaveTextContent("No account yet");
  },
};

const typed = fn();

/** What the server would answer: the names holding what is typed, the first one held by a sibling picker. */
function ServerPicker() {
  const [value, setValue] = useState<string | null>(null);
  const [asked, setAsked] = useState("");

  return (
    <Box maxW="sm">
      <SelectSheet<Account>
        title="Financial Account"
        items={ACCOUNTS.filter((a) => a.name.toLowerCase().includes(asked.toLowerCase()))}
        valueOf={(a) => a.id}
        onSearch={(search) => {
          typed(search);
          setAsked(search);
        }}
        disabledOf={(a) => a.id === "1"}
        renderOption={(a) => <Text>{a.name}</Text>}
        value={value}
        onPick={(a) => setValue(a.id)}
        placeholder="Select an account"
        searchPlaceholder="Search accounts"
        emptyText="No account yet"
        noMatchText="No account matches"
        testId="account"
        optionTestId={(a) => `account-option-${a.id}`}
      />
    </Box>
  );
}

/** THE SERVER SEARCHES (`onSearch`) — told what is typed and `""` as the drawer opens; its answer is drawn as it came. */
export const TheServerSearches: Story = {
  name: "The server searches",
  render: () => <ServerPicker />,
  play: async ({ canvasElement }) => {
    typed.mockClear();
    const sheet = await openSheet(canvasElement);
    await expect(typed).toHaveBeenLastCalledWith("");
    await expect(within(sheet).getAllByTestId(/^account-option-/)).toHaveLength(3);

    await fillIn(within(sheet).getByTestId("account-search"), "kas");
    await expect(typed).toHaveBeenLastCalledWith("kas");
    await waitFor(() => expect(within(sheet).getAllByTestId(/^account-option-/)).toHaveLength(1));

    // Closed and opened again, it starts whole.
    await userEvent.click(within(sheet).getByTestId("account-close"));
    await nextFrame();
    await waitFor(() => expect(screen.queryByTestId("account-sheet")).toBeNull());
    await expect(within(await openSheet(canvasElement)).getAllByTestId(/^account-option-/)).toHaveLength(3);
  },
};

/** SHOWN, NOT PICKABLE (`disabledOf`) — an answer a sibling picker already holds stays in the list, off. */
export const AnOptionThatIsOff: Story = {
  name: "An option that is off",
  render: () => <ServerPicker />,
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    await expect(within(sheet).getByTestId("account-option-1")).toBeDisabled();
    await expect(within(sheet).getByTestId("account-option-2")).toBeEnabled();
  },
};
