import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { users } from "../../../.storybook/fixtures";
import { asRole } from "../../../.storybook/sessionScenario";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../lib/userEventStory";
import { searchFor } from "./serverSearchStory";
import { UserSelect, description } from "./UserSelect";

const meta = {
  title: "Components/Pickers/UserSelect",
  component: UserSelect,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { onChange: fn() },
  // Searching everyone is Root's and the Administrator's alone (only-member-managers-open-the-search) — Create
  // Team's Owner picker is where it is used.
  beforeEach: asRole(Role.ROOT),
} satisfies Meta<typeof UserSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SearchesEveryone: Story = {};

// With a teamId the search narrows to that team's members (UserList) instead of everyone
// (SearchUser). Both are role-gated and scoped on the server, so this is not merely a client-side filter.
export const ScopedToATeam: Story = { args: { teamId: 11n } };

export const Disabled: Story = { args: { disabled: true } };

// `flush` drops the picker's own border so it can sit inside a bordered group — fused to a role
// segment, the way DateRangePicker fuses its field segment to its trigger. The FOCUS RING stays: it
// is the only thing that says which half of a fused control has the keyboard.
export const FlushInsideAGroup: Story = {
  render: (args) => (
    <Box borderWidth="1px" borderColor="border" borderRadius="l2" overflow="hidden" w="80">
      <UserSelect {...args} flush />
    </Box>
  ),
};

// ⚠ The search does not fire below TWO characters — both backends want it (SearchUser rejects
// fewer), so the component does not ask at all. The empty state says so rather than claiming
// "no users found", which would be a different and wrong answer to the question asked.
export const BelowTwoCharactersItDoesNotSearch: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    await userEvent.type(input, "a");

    await expect(await screen.findByText("Type at least 2 characters")).toBeInTheDocument();
  },
};

// A TEAM'S MEMBERS SHOW ON A CLICK, nothing typed (owner, on a shop's access panel: "select user langsung muncul
// usernya tanpa ketik dulu") — a team is a bounded set. Searching everyone still waits for 2 characters (above).
export const ATeamsMembersShowWithNothingTyped: Story = {
  args: { teamId: 12n },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("combobox"));

    await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThan(1));
    await waitFor(() => expect(screen.getAllByRole("option")[0]).toBeVisible());
    await expect(screen.queryByText("Type at least 2 characters")).toBeNull();
  },
};

// …and opened again after a pick it offers every member, not the picked one alone (a-search-select-reopens-whole).
export const ReopenedAfterAPickItOffersEveryMember: Story = {
  args: { teamId: 12n },
  render: (args) => {
    const [value, setValue] = useState<bigint | undefined>(undefined);

    return <UserSelect {...args} value={value} onChange={setValue} />;
  },
  play: async ({ canvasElement }) => {
    const input = within(canvasElement).getByRole("combobox");

    await userEvent.click(input);
    await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThan(1));
    const all = screen.getAllByRole("option").length;
    const first = screen.getAllByRole("option")[0]!;
    await waitFor(() => expect(first).toBeVisible());
    await userEvent.click(first);

    await userEvent.click(input);
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(all));
  },
};

export const SearchesServerSide: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");
    const option = () => screen.getByTestId(`user-select-option-${users[1]!.username}`);

    // The word in one go, then its ANSWER (searchFor), every option read afresh: the answer draws the list again.
    await userEvent.click(input);
    await searchFor(input, "bud");
    await waitFor(() => expect(option()).toBeVisible());

    // Options render with the shared UserItem, so a person is shown the same way here as in a list.
    await expect(option()).toHaveTextContent(users[1]!.name);
    await expect(option()).toHaveTextContent(`@${users[1]!.username}`);
  },
};

export const EmitsTheUserId: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");
    const option = () => screen.getByTestId(`user-select-option-${users[0]!.username}`);

    await userEvent.click(input);
    await searchFor(input, "ani");

    await waitFor(() => expect(option()).toBeVisible());
    await userEvent.click(option());

    await expect(args.onChange).toHaveBeenCalledWith(users[0]!.id);
  },
};

// ⚠ CLEARING EMITS `undefined` — it does not do nothing (ShippingSelect's #131 lesson). Swallowing the
// ✕ left a restock list's "created by" filter impossible to remove, and an add-member dialog still
// enabled for a user its field no longer showed.
export const ClearingEmitsUndefined: Story = {
  args: { value: users[0]!.id },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: /clear/i }));

    await expect(args.onChange).toHaveBeenCalledWith(undefined);
  },
};

// a-suspended-user-is-never-picked: Citra is suspended, so she is never offered.
export const NeverOffersASuspendedPerson: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    await userEvent.type(input, "citra");

    await expect(await screen.findByText("No users found")).toBeInTheDocument();
  },
};

export const Interactive: Story = {
  render: (args) => {
    const [value, setValue] = useState<bigint | undefined>(undefined);

    return <UserSelect {...args} value={value} onChange={setValue} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");
    const option = () => screen.getByTestId(`user-select-option-${users[3]!.username}`);

    await userEvent.click(input);
    await searchFor(input, "dewi");

    await waitFor(() => expect(option()).toBeVisible());
    await userEvent.click(option());

    await waitFor(() => expect(input).toHaveValue(users[3]!.username));
  },
};
