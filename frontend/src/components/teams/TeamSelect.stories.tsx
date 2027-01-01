import { useState } from "react";
import { Dialog, Portal } from "@chakra-ui/react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { teams } from "../../../.storybook/fixtures";
import { holdRpc, type HeldRpc } from "../../../.storybook/holdRpc";
import { teamClient } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { userEvent } from "../../lib/userEventStory";
import { fillIn } from "../inputs/fillInStory";
import { codesOffered } from "./teamSearchStory";
import { keepsTheFocusOnceTheListLands } from "../pickers/pickerDialogStory";
import { TeamSelect, description } from "./TeamSelect";

const meta = {
  title: "Components/Teams/TeamSelect",
  component: TeamSelect,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { onChange: fn() },
} satisfies Meta<typeof TeamSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

// `teamType` narrows the list SERVER-side (TeamList's filter). The order form's warehouse field is this
// story — and while the Storybook stub ignored the filter, that field offered every selling team too, a
// bug that existed only in the workbench and read as a real one to whoever reviewed the form.
export const WarehousesOnly: Story = {
  args: { teamType: TeamType.WAREHOUSE },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("combobox"));

    const warehouse = teams.find((t) => t.type === TeamType.WAREHOUSE)!;
    const option = await screen.findByTestId(`team-select-option-${warehouse.teamCode}`);
    await waitFor(() => expect(option).toBeVisible());

    for (const selling of teams.filter((t) => t.type === TeamType.SELLING)) {
      await expect(screen.queryByTestId(`team-select-option-${selling.teamCode}`)).toBeNull();
    }
  },
};

export const Disabled: Story = {
  args: { disabled: true },
};

// ⚠ The listbox is PORTALLED, so it lands on document.body rather than inside the story canvas —
// hence `screen` and not `within(canvasElement)`. RackSelect is the deliberate opposite (it renders
// inline so it survives inside a modal), and getting the two mixed up is the most likely way one of
// these tests breaks for a reason that has nothing to do with the component.
export const OpensOnClickWithoutTyping: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("combobox"));

    // openOnClick: the teams are already loaded, so making somebody type before they can see what
    // exists would be asking them to guess.
    //
    // `waitFor` around the VISIBILITY check, not just `findBy`: the option is in the DOM as soon as
    // the collection fills, but the popover animates in, so it is briefly present-and-invisible.
    // Asserting presence alone would pass on a picker whose listbox never actually opened.
    const option = await screen.findByTestId(`team-select-option-${teams[0]!.teamCode}`);
    await waitFor(() => expect(option).toBeVisible());
  },
};

// Searching matches the team CODE as well as the name — the combobox's default matcher only ever
// sees the name, so this is a custom filter and worth pinning.
export const SearchesByTeamCode: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await userEvent.click(input);
    // The code in one go (fillIn): typed key by key, this controlled box can drop a key on a loaded PC — under the
    // CPU-throttle probe it held *SL-1* for *SL-01* and matched nothing (#584, RoleSelect's #581).
    await fillIn(input, teams[1]!.teamCode);

    // The list opened on every team; the code leaves its team alone in it (the others, the first team among them, gone).
    // Waited for, since a read at once can come before the narrowed list is drawn.
    await waitFor(() => expect(codesOffered(input)).toEqual([teams[1]!.teamCode]), { timeout: 5000 });
    await waitFor(() => expect(screen.getByTestId(`team-select-option-${teams[1]!.teamCode}`)).toBeVisible(), { timeout: 5000 });
    await expect(screen.queryByTestId(`team-select-option-${teams[0]!.teamCode}`)).toBeNull();
  },
};

export const EmitsTheTeamId: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByTestId(`team-select-option-${teams[1]!.teamCode}`));

    await expect(args.onChange).toHaveBeenCalledWith(teams[1]!.id);
  },
};

// The regression #131 was about, and the one caching nearly reintroduced: a form that PREFILLS a
// team mounts with `value` already set while the team list is still in flight. Zag derives the
// input's display text when the machine initialises, so a collection that fills in later leaves a
// blank REQUIRED field unless the component re-keys. This story is that bug's tripwire.
export const PrefilledValueShowsItsName: Story = {
  args: { value: teams[2]!.id },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByDisplayValue(teams[2]!.name)).toBeInTheDocument();
  },
};

// The selected team reads `name [Type]` (owner) — the name with its type badge beside it, on one
// line. The input keeps the name underneath (the story above), so this asserts on what is actually
// SHOWN.
export const SelectedShowsNameAndTypeBadge: Story = {
  args: { value: teams[2]!.id },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const shown = within(await canvas.findByTestId("team-select-selected"));

    await expect(shown.getByText(teams[2]!.name)).toBeVisible();
    // The type badge — the half a bare name loses.
    await expect(shown.getByText("Selling")).toBeVisible();

    // The input still HOLDS the name (Zag and screen readers need it) but must not PAINT it —
    // otherwise the name shows twice, once under the overlay and once in it.
    const input = canvas.getByRole("combobox");
    await expect(input).toHaveValue(teams[2]!.name);
    await expect(getComputedStyle(input).color).toBe("rgba(0, 0, 0, 0)");
  },
};

// The badge is the part that must survive a narrow field: a clipped badge would read as a DIFFERENT
// team type, while a clipped name is still recognisably the team. The overlay is `overflow: hidden`,
// so "it renders" is not the same as "it is readable".
export const LongTeamNameKeepsTheBadge: Story = {
  args: { value: teams[2]!.id },
  render: (args) => (
    <div style={{ width: "180px" }}>
      <TeamSelect {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const overlay = await canvas.findByTestId("team-select-selected");
    const badge = within(overlay).getByText("Selling");

    await waitFor(() => {
      const box = badge.getBoundingClientRect();
      const bounds = overlay.getBoundingClientRect();

      expect(box.width).toBeGreaterThan(0);
      expect(box.right).toBeLessThanOrEqual(bounds.right + 1);
    });
  },
};

// The overlay covers the input, so it has to get OUT OF THE WAY the moment somebody searches —
// otherwise the picker looks like a field that refuses to accept typing.
export const SelectedCardHidesWhileSearching: Story = {
  args: { value: teams[2]!.id },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("team-select-selected")).toBeVisible(), { timeout: 5000 });

    await userEvent.click(canvas.getByRole("combobox"));

    await waitFor(() => expect(canvas.queryByTestId("team-select-selected")).toBeNull());
  },
};

// ⚠ CLEARING EMITS 0n — it does not do nothing (ShippingSelect's #131 lesson, repeated here). The ✕
// empties the field; swallowing that left the form holding the old team, so it would still submit a
// warehouse the field no longer showed.
export const ClearingEmitsZero: Story = {
  args: { value: teams[2]!.id },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("team-select-selected");
    await userEvent.click(canvas.getByRole("button", { name: /clear/i }));

    await expect(args.onChange).toHaveBeenCalledWith(0n);
  },
};

// …and what that bug LOOKED like: the input emptied to its placeholder while the name-and-badge
// overlay — drawn from the parent's value, which never heard about the clear — sat on top of it. With
// the parent told, the overlay goes and only the placeholder is left.
export const ClearingShowsOnlyThePlaceholder: Story = {
  render: (args) => {
    const [value, setValue] = useState<bigint>(teams[2]!.id);

    return <TeamSelect {...args} value={value} onChange={setValue} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("team-select-selected");
    await userEvent.click(canvas.getByRole("button", { name: /clear/i }));

    await waitFor(() => expect(canvas.queryByTestId("team-select-selected")).toBeNull());
    await expect(canvas.getByRole("combobox")).toHaveValue("");
  },
};

export const Interactive: Story = {
  render: (args) => {
    const [value, setValue] = useState<bigint | undefined>(undefined);

    return <TeamSelect {...args} value={value} onChange={setValue} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByTestId(`team-select-option-${teams[0]!.teamCode}`));

    await expect(canvas.getByRole("combobox")).toHaveValue(teams[0]!.name);
  },
};

// INSIDE A MODAL DIALOG the list must not portal: a portalled listbox lands outside the dialog, where the modal makes it
// inert. `portalled={false}` renders it inline, so it opens and takes a click (the stock count's New Count dialog).
export const InsideADialog: Story = {
  args: { portalled: false, teamType: TeamType.SELLING },
  render: (args) => (
    <Dialog.Root open>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="team-select-dialog">
            <Dialog.Body p="6">
              <TeamSelect {...args} />
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  ),
  play: async ({ args }) => {
    const dialog = await screen.findByTestId("team-select-dialog");
    await waitFor(() => expect(dialog).toBeVisible());

    await userEvent.click(within(dialog).getByRole("combobox"));
    // The option is INSIDE the dialog, not portalled out of it.
    const option = await within(dialog).findByTestId(`team-select-option-${teams[1]!.teamCode}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    await waitFor(() => expect(args.onChange).toHaveBeenCalledWith(teams[1]!.id));
  },
};

// A DIALOG WHOSE FOCUS STARTS ON THE PICKER KEEPS IT ONCE THE TEAMS LAND (#388 — the app's dialog rule: a dialog that
// opens holds the focus). The teams are held back until the field has the focus, the order a first opening has at a
// normal speed. The picker used to draw its field afresh when they landed (a `key`, loading → ready) and the focused
// field went with it: the focus fell to the page (`<body>`). Now the field stays, keeps the focus, and still holds the
// prefilled team's name — what the remount was there for (#131).
let teamsHeld: HeldRpc | undefined;

export const ADialogStartingOnItKeepsTheFocus: Story = {
  name: "A dialog starting on it keeps the focus once the teams land",
  args: { portalled: false, teamType: TeamType.SELLING, value: teams[2]!.id },
  beforeEach: () => {
    teamsHeld = holdRpc(teamClient, "teamList");
    return () => teamsHeld?.restore();
  },
  render: (args) => (
    <Dialog.Root open>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="team-select-dialog">
            <Dialog.Body p="6">
              <TeamSelect {...args} />
            </Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  ),
  play: async () => {
    const dialog = await screen.findByTestId("team-select-dialog");
    // The dialog's trap puts the first focus on the field in a frame: that frame first, then the clock (#437 — the
    // pickers' kit, pickerDialogStory).
    await keepsTheFocusOnceTheListLands({
      field: () => within(dialog).getByRole("combobox"),
      options: () => within(dialog).queryAllByTestId(/^team-select-option-/),
      release: () => teamsHeld!.release(),
    });
    // The prefilled team: its name in the field (painted by the overlay) and held by the input underneath.
    await waitFor(() => expect(within(dialog).getByRole("combobox")).toHaveValue(teams[2]!.name));
    await expect(within(dialog).getByTestId("team-select-selected")).toHaveTextContent(teams[2]!.name);
  },
};

/** `optionNote` puts a short note beside an option — the order form's "Closed" on a warehouse that is closed now. */
export const WithAnOptionNote: Story = {
  args: { teamType: TeamType.WAREHOUSE, optionNote: (id: bigint) => (id === 14n ? <span data-testid="note-14">Closed</span> : null) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("combobox"));
    const note = await screen.findByTestId("note-14");
    await waitFor(() => expect(note).toBeVisible());
  },
};

/** ONE TYPE OF TEAM ONLY (`optionCode`) — an option says the code where it said the type, its picture a small circle. */
export const OptionsSayTheCode: Story = {
  name: "Options say the code, not the type",
  args: { teamTypes: [TeamType.SELLING], optionCode: true },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("combobox"));
    const selling = teams.filter((team) => team.type === TeamType.SELLING);
    const option = await screen.findByTestId(`team-select-option-${selling[0]!.teamCode}`);
    await waitFor(() => expect(option).toBeVisible());

    await expect(within(option).getByTestId(`team-select-code-${selling[0]!.teamCode}`)).toHaveTextContent(selling[0]!.teamCode);
    await expect(option).not.toHaveTextContent(/Selling/);
    const picture = option.querySelector<HTMLElement>("[data-scope='avatar'][data-part='root']")!;
    await expect(picture.getBoundingClientRect().height).toBeLessThanOrEqual(30);
  },
};
