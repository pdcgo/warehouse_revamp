import { useEffect, useState } from "react";

import { create } from "@bufbuild/protobuf";
import { Box, Flex } from "@chakra-ui/react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { publicUsers } from "../../../.storybook/fixtures";
import { PublicUserSchema, type PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { userEvent } from "../../lib/userEventStory";
import { PersonFilterSelect, description, type PersonFilterSelectProps } from "./PersonFilterSelect";
import { InAnOpenDialog, keepsTheFocusOnceTheListLands } from "./pickerDialogStory";

// The people a list's own service said are on its rows, latest first: Budi, Citra (suspended — a filter keeps
// her), Eko, and a former user whose account was erased.
const ani = publicUsers[0]!;
const budi = publicUsers[1]!;
const citra = publicUsers[2]!;
const eko = publicUsers[4]!;

const people = [
  create(PublicUserSchema, budi),
  create(PublicUserSchema, citra),
  create(PublicUserSchema, eko),
  create(PublicUserSchema, { id: 69n, username: "erased69", name: "", isSuspended: true }),
];

const meta = {
  title: "Components/Pickers/PersonFilterSelect",
  component: PersonFilterSelect,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { people, onChange: fn(), placeholder: "Anyone who raised it" },
} satisfies Meta<typeof PersonFilterSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

async function open(canvasElement: HTMLElement) {
  const input = within(canvasElement).getByRole("combobox");
  await userEvent.click(input);

  return input;
}

export const OnTheRows: Story = {};

export const Loading: Story = { args: { people: undefined } };

// FUSED INTO A GROUP, THE LIST AS WIDE AS THE GROUP — `panelFillsGroup`: on a phone the role before it takes a third of the
// row, and a list as wide as the picker alone cut the names (the-phones-restock-filters-say-what-is-set).
export const TheListFillsItsGroup: Story = {
  args: { flush: true, panelFillsGroup: true },
  render: (args) => (
    <Flex data-filter-group data-testid="group" m="6" w="18rem" borderWidth="1px" borderRadius="l2" align="center">
      <Box w="7rem" ps="3" flexShrink={0}>
        Created by
      </Box>
      <Box flex="1" minW="0">
        <PersonFilterSelect {...args} />
      </Box>
    </Flex>
  ),
  play: async ({ canvasElement }) => {
    const input = await open(canvasElement);
    const group = within(canvasElement).getByTestId("group");
    await waitFor(() => {
      const list = document.getElementById(input.getAttribute("aria-controls") ?? "")!.getBoundingClientRect();
      expect(Math.abs(list.width - group.getBoundingClientRect().width)).toBeLessThan(3);
      expect(Math.abs(list.left - group.getBoundingClientRect().left)).toBeLessThan(3);
    });
  },
};

// A list nobody has touched yet offers nobody, and says so.
export const Nobody: Story = {
  args: { people: [] },
  play: async ({ canvasElement }) => {
    await open(canvasElement);

    await expect(await screen.findByText("Nobody yet")).toBeInTheDocument();
  },
};

// The people could not be read: the field says so, rather than reading as a list with nobody on it.
export const Unavailable: Story = {
  args: { people: undefined, error: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("combobox")).toHaveAttribute("placeholder", "People unavailable");
  },
};

// a-filter-keeps-former-and-suspended-people: Citra is suspended and still offered, with a warning icon whose word is its
// tooltip (a-picker-option-leads-with-its-kind) — last year's restocks are still hers. A former user reads as one, never by the synthetic username.
export const KeepsSuspendedAndFormerPeople: Story = {
  play: async ({ canvasElement }) => {
    await open(canvasElement);

    const suspended = await screen.findByTestId(`person-filter-option-${citra.id}`);
    await waitFor(() => expect(suspended).toBeVisible());
    await expect(suspended).toHaveTextContent(citra.name);
    const mark = screen.getByTestId(`person-filter-suspended-${citra.id}`);
    await expect(mark).toHaveAccessibleName("Suspended");
    await expect(mark).toHaveTextContent("");

    // Budi is not suspended, so no mark.
    await expect(screen.queryByTestId(`person-filter-suspended-${budi.id}`)).toBeNull();

    const former = screen.getByTestId("person-filter-option-69");
    await expect(former).toHaveTextContent("Former user #69");
    await expect(former).not.toHaveTextContent("erased69");
  },
};

// A PERSON AS AN OPTION (a-picker-option-leads-with-its-kind) — the picture, the name, and the username as a badge UNDER it:
// the shape of the warehouse and the shop beside it on the strip.
export const TheUsernameIsABadgeUnderTheName: Story = {
  play: async ({ canvasElement }) => {
    await open(canvasElement);

    const option = await screen.findByTestId(`person-filter-option-${budi.id}`);
    await waitFor(() => expect(option).toBeVisible());
    const name = within(option).getByText(budi.name);
    const username = within(option).getByText(`@${budi.username}`);
    await expect(username.getBoundingClientRect().top).toBeGreaterThanOrEqual(name.getBoundingClientRect().bottom - 1);
  },
};

// Loaded whole, filtered in the field — on the name or the username.
export const FiltersAsYouType: Story = {
  play: async ({ canvasElement }) => {
    const input = await open(canvasElement);
    await userEvent.type(input, "eko", { delay: 40 });

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
    await expect(screen.getByTestId(`person-filter-option-${eko.id}`)).toBeVisible();
  },
};

// Only the people on the rows: Ani raised nothing here, so she is not offered — the list is not a member list.
export const OnlyThePeopleOnTheRows: Story = {
  play: async ({ canvasElement }) => {
    await open(canvasElement);

    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(people.length));
    await expect(screen.queryByTestId(`person-filter-option-${ani.id}`)).toBeNull();
  },
};

export const EmitsTheUserId: Story = {
  play: async ({ args, canvasElement }) => {
    await open(canvasElement);

    const option = await screen.findByTestId(`person-filter-option-${budi.id}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await expect(args.onChange).toHaveBeenCalledWith(budi.id);
  },
};

// A filter restored with a person already picked shows their name — read again once the people land.
export const PrefilledShowsTheName: Story = {
  args: { value: eko.id },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(within(canvasElement).getByRole("combobox")).toHaveValue(eko.name));
  },
};

// A DIALOG STARTING ON IT KEEPS THE FOCUS ONCE THE PEOPLE LAND (#394, the app's dialog rule — pickerDialogStory). The
// people are the caller's, so the story hands them over late itself, once the field has the focus — as the caller's own
// read would. Now the field stays, keeps the focus, and still reads the prefilled person's name.
let landPeople: (() => void) | undefined;

function PeopleLandLater(args: PersonFilterSelectProps) {
  const [shown, setShown] = useState<PublicUser[] | undefined>(undefined);

  useEffect(() => {
    landPeople = () => setShown(people);
    return () => {
      landPeople = undefined;
    };
  }, []);

  return (
    <InAnOpenDialog testId="person-filter-dialog">
      <PersonFilterSelect {...args} people={shown} />
    </InAnOpenDialog>
  );
}

export const ADialogStartingOnItKeepsTheFocus: Story = {
  name: "A dialog starting on it keeps the focus once the people land",
  args: { value: eko.id },
  render: (args) => <PeopleLandLater {...args} />,
  play: async () => {
    const dialog = await screen.findByTestId("person-filter-dialog");

    await keepsTheFocusOnceTheListLands({
      field: () => within(dialog).getByRole("combobox"),
      // Portalled — the options sit in the page's body, not in the dialog.
      options: () => screen.queryAllByTestId(/^person-filter-option-/),
      release: () => landPeople!(),
    });
    // The prefilled person still reads their name.
    await waitFor(() => expect(within(dialog).getByRole("combobox")).toHaveValue(eko.name));
  },
};

// ⚠ CLEARING EMITS `undefined` — "anybody", the filter removed (#131).
export const ClearingEmitsUndefined: Story = {
  args: { value: budi.id },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByRole("button", { name: /clear/i }));

    await expect(args.onChange).toHaveBeenCalledWith(undefined);
  },
};

export const Interactive: Story = {
  render: (args) => {
    const [value, setValue] = useState<bigint | undefined>(undefined);

    return <PersonFilterSelect {...args} value={value} onChange={setValue} />;
  },
  play: async ({ canvasElement }) => {
    const input = await open(canvasElement);

    const option = await screen.findByTestId(`person-filter-option-${citra.id}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(input).toHaveValue(citra.name));
  },
};

// OPENED AGAIN AFTER A PICK, IT SHOWS EVERYONE (owner: *"semua combobox kalau sudah select opsinya munculkan semua saat
// dibuka kembali"*, a-search-select-reopens-whole) — the picked name in the field is not a search.
export const AReopenedPickerShowsEveryone: Story = {
  render: (args) => {
    const [value, setValue] = useState<bigint | undefined>(undefined);

    return <PersonFilterSelect {...args} value={value} onChange={setValue} />;
  },
  play: async ({ canvasElement }) => {
    const input = await open(canvasElement);
    await userEvent.type(input, "eko", { delay: 40 });
    const option = await screen.findByTestId(`person-filter-option-${eko.id}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    await waitFor(() => expect(input).toHaveValue(eko.name));

    await userEvent.click(input);
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(people.length));
  },
};
