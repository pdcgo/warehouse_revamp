import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { userEvent } from "../../lib/userEventStory";
import { fillIn } from "../inputs/fillInStory";
import { RoleSelect, description } from "./RoleSelect";

const meta = {
  title: "Components/Pickers/RoleSelect",
  component: RoleSelect,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { onChange: fn() },
} satisfies Meta<typeof RoleSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllRoles: Story = {};

export const ForAWarehouseTeam: Story = { args: { teamType: TeamType.WAREHOUSE } };

export const ForASellingTeam: Story = { args: { teamType: TeamType.SELLING } };

// A prefilled role READS — the field is not blank while the value is set (the late-collection bug).
export const Selected: Story = {
  args: { value: Role.WAREHOUSE_ADMIN },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("combobox")).toHaveValue("Warehouse Admin");
  },
};

export const Disabled: Story = { args: { value: Role.SELLING_OWNER, disabled: true } };

// ROOT and ADMIN are only meaningful in the root team — the backend refuses to grant them anywhere
// else — so a warehouse-team picker that offered them would just be a button that always errors.
export const TeamTypeNarrowsTheOfferedRoles: Story = {
  args: { teamType: TeamType.WAREHOUSE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("combobox"));

    await expect(await screen.findByTestId(`role-select-option-${Role.WAREHOUSE_STAFF}`)).toBeInTheDocument();
    await expect(screen.queryByTestId(`role-select-option-${Role.ROOT}`)).toBeNull();
  },
};

// Precedence is explicit `roles` → `teamType` → all. An explicit list wins outright, which is what
// lets a caller offer something the team-type default would not.
export const ExplicitRolesWinOverTeamType: Story = {
  args: { teamType: TeamType.WAREHOUSE, roles: [Role.ROOT, Role.ADMINISTRATOR] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("combobox"));

    await expect(await screen.findByTestId(`role-select-option-${Role.ROOT}`)).toBeInTheDocument();
    await expect(screen.queryByTestId(`role-select-option-${Role.WAREHOUSE_STAFF}`)).toBeNull();
  },
};

// SYSTEM is an internal role and UNSPECIFIED is the absence of one — neither is assignable, so
// neither appears even in the "all" list.
export const NeitherSystemNorUnspecifiedIsOffered: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("combobox"));

    await expect(await screen.findByTestId(`role-select-option-${Role.ROOT}`)).toBeInTheDocument();
    await expect(screen.queryByTestId(`role-select-option-${Role.SYSTEM}`)).toBeNull();
    await expect(screen.queryByTestId(`role-select-option-${Role.UNSPECIFIED}`)).toBeNull();
  },
};

export const SearchesByLabel: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    // The word in one go (fillIn): typed key by key, this controlled box can drop a key on a loaded PC.
    await fillIn(input, "warehouse");

    await expect(await screen.findByTestId(`role-select-option-${Role.WAREHOUSE_OWNER}`)).toBeInTheDocument();
    // Every role is in the list from the start, so the search has narrowed it once Selling Owner is gone: waited for,
    // since a read at once can come before the narrowed list is drawn.
    await waitFor(() => expect(screen.queryByTestId(`role-select-option-${Role.SELLING_OWNER}`)).toBeNull());
  },
};

// ⚠ CLEARING EMITS Role.UNSPECIFIED — it does not do nothing (ShippingSelect's #131 lesson). The
// dialogs that use this picker disable their submit on UNSPECIFIED, so a cleared role is a form that
// cannot be sent rather than one that quietly sends the role the field no longer shows.
export const ClearingEmitsUnspecified: Story = {
  args: { value: Role.WAREHOUSE_ADMIN },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: /clear/i }));

    await expect(args.onChange).toHaveBeenCalledWith(Role.UNSPECIFIED);
  },
};

export const Interactive: Story = {
  render: (args) => {
    const [value, setValue] = useState<Role | undefined>(undefined);

    return <RoleSelect {...args} value={value} onChange={setValue} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // ⚠ RoleSelect does NOT set `openOnClick`, unlike TeamSelect — clicking the input alone leaves
    // the listbox closed, so the options stay in the DOM but invisible and unclickable. Text put in
    // the box (typed or pasted) is what opens it. (That inconsistency between two sibling pickers is
    // real, and this is where it is visible.)
    const input = canvas.getByRole("combobox");
    await userEvent.click(input);
    // The word in one go (fillIn): typed key by key, this controlled box can drop a key on a loaded PC.
    await fillIn(input, "Team Admin");

    // Then wait for VISIBILITY, not just presence: while the popover animates in the options carry
    // `pointer-events: none` and a click is rejected outright.
    const option = await screen.findByTestId(`role-select-option-${Role.SELLING_ADMIN}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(input).toHaveValue("Team Admin"));
  },
};

/** Opened again after a pick, every offered role is there — the picked label is not a search (owner). */
export const ReopeningAfterAPickShowsEveryRole: Story = {
  args: { teamType: TeamType.WAREHOUSE },
  render: (args) => {
    const [value, setValue] = useState<Role | undefined>(undefined);

    return <RoleSelect {...args} value={value} onChange={setValue} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    // The label put in as the search, in one go (fillIn): typed key by key, this controlled box dropped a key on the
    // 2026-12-31 full run, the search matched nothing and Warehouse Admin was never there to pick.
    await fillIn(input, "Warehouse Admin");
    const option = await screen.findByTestId(`role-select-option-${Role.WAREHOUSE_ADMIN}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    await waitFor(() => expect(input).toHaveValue("Warehouse Admin"));

    await userEvent.click(canvas.getByRole("button", { name: /toggle/i }));
    await waitFor(() => expect(screen.getByTestId(`role-select-option-${Role.WAREHOUSE_STAFF}`)).toBeVisible());
  },
};
