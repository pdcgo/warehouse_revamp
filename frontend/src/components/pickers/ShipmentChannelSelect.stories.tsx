import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { shipmentChannels } from "../../../.storybook/fixtures";
import { holdRpc, type HeldRpc } from "../../../.storybook/holdRpc";
import { shipmentChannelClient } from "../../api/clients";
import { userEvent } from "../../lib/userEventStory";
import { ShipmentChannelSelect, description } from "./ShipmentChannelSelect";
import { InAnOpenDialog, keepsTheFocusOnceTheListLands } from "./pickerDialogStory";

const [jne, jnt, , pos] = shipmentChannels;

const meta = {
  title: "Components/Pickers/ShipmentChannelSelect",
  component: ShipmentChannelSelect,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { value: 0n, onChange: fn() },
} satisfies Meta<typeof ShipmentChannelSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoChannel: Story = {};

export const Selected: Story = { args: { value: jne!.id } };

export const Disabled: Story = { args: { value: jne!.id, disabled: true } };

// A pre-set id shows its NAME once the options land — the field's text is read again once the collection is seeded
// (ComboboxTextOnFill), the rule ShippingSelect shares.
export const APresetIdShowsItsName: Story = {
  args: { value: jne!.id },
  play: async ({ canvasElement }) => {
    // Re-query inside waitFor (until #394 the root REMOUNTED when the options landed, and an input grabbed before that
    // was a detached node that never showed the name).
    await waitFor(() => expect(within(canvasElement).getByRole("combobox")).toHaveValue(jne!.name));
  },
};

// A DIALOG STARTING ON IT KEEPS THE FOCUS ONCE THE CHANNELS LAND (#394, the app's dialog rule — pickerDialogStory). The
// channels are held back until the field has the focus. The picker used to draw its field afresh when they landed (a
// `key`, seeding → ready) and the focus fell to the page; now the field stays, keeps the focus, and still reads the
// pre-set channel's name.
let channelsHeld: HeldRpc | undefined;

export const ADialogStartingOnItKeepsTheFocus: Story = {
  name: "A dialog starting on it keeps the focus once the channels land",
  args: { value: jne!.id },
  beforeEach: () => {
    channelsHeld = holdRpc(shipmentChannelClient, "shipmentChannelList");
    return () => channelsHeld?.restore();
  },
  render: (args) => (
    <InAnOpenDialog testId="shipment-channel-dialog">
      <ShipmentChannelSelect {...args} />
    </InAnOpenDialog>
  ),
  play: async () => {
    const dialog = await screen.findByTestId("shipment-channel-dialog");

    await keepsTheFocusOnceTheListLands({
      field: () => within(dialog).getByRole("combobox"),
      // Portalled — the options sit in the page's body, not in the dialog.
      options: () => screen.queryAllByTestId(/^shipment-channel-option-/),
      release: () => channelsHeld!.release(),
    });
    await waitFor(() => expect(within(dialog).getByRole("combobox")).toHaveValue(jne!.name));
  },
};

// The option is the courier's BADGE, the same one the order it lands on will show — not a line of text.
export const OptionsCarryTheChannelBadge: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("combobox"));

    const option = await screen.findByTestId(`shipment-channel-option-${jne!.code}`);
    await waitFor(() => expect(option).toBeVisible());
    await expect(within(option).getByTestId(`shipment-channel-badge-${jne!.code}`)).toBeVisible();
  },
};

// a-deleted-channel-still-resolves-by-id: the picker is for NEW work, so a deleted courier is not offered.
export const DeletedChannelsAreNotOffered: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("combobox"));

    await waitFor(() => expect(screen.getByTestId(`shipment-channel-option-${jne!.code}`)).toBeVisible());
    await expect(screen.queryByTestId(`shipment-channel-option-${pos!.code}`)).toBeNull();
  },
};

// shipment-channel-is-an-id-into-shipment-service: it emits the ID, never the code or the name.
export const EmitsTheChannelId: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("combobox"));

    const option = await screen.findByTestId(`shipment-channel-option-${jnt!.code}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await expect(args.onChange).toHaveBeenCalledWith(jnt!.id);
  },
};

// Matches on code as well as name — people type "jnt" as often as "J&T".
export const MatchesOnCode: Story = {
  play: async ({ canvasElement }) => {
    const input = within(canvasElement).getByRole("combobox");
    await userEvent.click(input);
    await userEvent.type(input, "sicep", { delay: 40 });

    await waitFor(() => expect(screen.getByTestId("shipment-channel-option-sicepat")).toBeVisible());
    await expect(screen.queryByTestId(`shipment-channel-option-${jne!.code}`)).toBeNull();
  },
};

// A search matching NOTHING must not reset the field — the text is re-read on seeding, not on how many options are
// showing.
export const ANoMatchSearchKeepsTheTyping: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("combobox"));
    await waitFor(() => expect(screen.getByTestId(`shipment-channel-option-${jne!.code}`)).toBeVisible());

    await userEvent.type(canvas.getByRole("combobox"), "zzz", { delay: 40 });

    await waitFor(() => expect(canvas.getByRole("combobox")).toHaveValue("zzz"));
  },
};
