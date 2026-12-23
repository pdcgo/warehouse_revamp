import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { shipmentChannels as couriers } from "../../../.storybook/fixtures";
import { holdRpc, type HeldRpc } from "../../../.storybook/holdRpc";
import { shipmentChannelClient } from "../../api/clients";
import { userEvent } from "../../lib/userEventStory";
import { ShippingSelect, description } from "./ShippingSelect";
import { InAnOpenDialog, keepsTheFocusOnceTheListLands } from "./pickerDialogStory";

const meta = {
  title: "Components/Pickers/ShippingSelect",
  component: ShippingSelect,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { value: "", onChange: fn() },
} satisfies Meta<typeof ShippingSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoCourier: Story = {};

export const Selected: Story = { args: { value: couriers[0]!.code } };

export const Disabled: Story = { args: { value: couriers[0]!.code, disabled: true } };

// The catalogue is bounded, curated reference data — the one list CLAUDE.md exempts from pagination
// — so it opens on click with everything visible rather than demanding a search first (#146).
export const OpensOnClickWithTheWholeCatalogue: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("combobox"));

    const option = await screen.findByTestId(`shipping-select-option-${couriers[0]!.code}`);
    await waitFor(() => expect(option).toBeVisible());
    await expect(option).toHaveTextContent(couriers[0]!.name);
  },
};

// A courier is shown the SAME WAY everywhere, this list included: the option is a ShippingBadge, not a
// line of text. The logo is what the eye finds in a list of couriers it already knows; the name is
// inside the badge, so the logo is never the only cue.
export const OptionsCarryTheCourierBadge: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("combobox"));

    const option = await screen.findByTestId(`shipping-select-option-${couriers[0]!.code}`);
    await waitFor(() => expect(option).toBeVisible());
    await expect(within(option).getByTestId(`shipping-badge-${couriers[0]!.code}`)).toBeVisible();
  },
};

// DELETED channels are not offered for new work — the shared catalogue carries them for the badges, and
// the picker filters them out ("pos" is deleted in the fixtures).
export const InactiveCouriersAreNotOffered: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("combobox"));

    await waitFor(() => expect(screen.getByTestId(`shipping-select-option-${couriers[0]!.code}`)).toBeVisible());
    await expect(screen.queryByTestId(`shipping-select-option-${couriers[3]!.code}`)).toBeNull();
  },
};

export const EmitsTheCourierCode: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("combobox"));
    const option = await screen.findByTestId(`shipping-select-option-${couriers[1]!.code}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    // The stable CODE, not the editable name — a shipment stores the code.
    await expect(args.onChange).toHaveBeenCalledWith(couriers[1]!.code);
  },
};

// ⚠ CLEARING EMITS "" — it does not do nothing (#131).
//
// No courier is a legitimate value: neither a restock nor an order requires one, so the field must
// be un-settable. Swallowing the empty case is what made this picker's predecessor WRITE-ONCE, and
// the same mistake is one `if (picked !== undefined)` away.
export const ClearingEmitsTheEmptyString: Story = {
  args: { value: couriers[0]!.code },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByRole("button", { name: /clear/i }));

    await expect(args.onChange).toHaveBeenCalledWith("");
  },
};

export const Interactive: Story = {
  render: (args) => {
    const [value, setValue] = useState("");

    return <ShippingSelect {...args} value={value} onChange={setValue} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("combobox"));
    const option = await screen.findByTestId(`shipping-select-option-${couriers[2]!.code}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(canvas.getByRole("combobox")).toHaveValue(couriers[2]!.name));
  },
};

// An edit form mounting with a courier ALREADY set shows its NAME once the catalogue lands — the field's text is read
// again once the collection is seeded, or the field reads blank while a courier is selected.
export const PresetCourierShowsItsName: Story = {
  args: { value: couriers[0]!.code },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(within(canvasElement).getByRole("combobox")).toHaveValue(couriers[0]!.name));
  },
};

// A DIALOG STARTING ON IT KEEPS THE FOCUS ONCE THE CATALOGUE LANDS (#394, the app's dialog rule — pickerDialogStory).
// The couriers are held back until the field has the focus. The picker used to draw its field afresh when they landed
// (a `key`, seeding → ready) and the focus fell to the page; now the field stays, keeps the focus, and still reads the
// preset courier's name.
let couriersHeld: HeldRpc | undefined;

export const ADialogStartingOnItKeepsTheFocus: Story = {
  name: "A dialog starting on it keeps the focus once the couriers land",
  args: { value: couriers[0]!.code },
  beforeEach: () => {
    couriersHeld = holdRpc(shipmentChannelClient, "shipmentChannelList");
    return () => couriersHeld?.restore();
  },
  render: (args) => (
    <InAnOpenDialog testId="shipping-select-dialog">
      <ShippingSelect {...args} />
    </InAnOpenDialog>
  ),
  play: async () => {
    const dialog = await screen.findByTestId("shipping-select-dialog");

    await keepsTheFocusOnceTheListLands({
      field: () => within(dialog).getByRole("combobox"),
      // Portalled — the options sit in the page's body, not in the dialog.
      options: () => screen.queryAllByTestId(/^shipping-select-option-/),
      release: () => couriersHeld!.release(),
    });
    await waitFor(() => expect(within(dialog).getByRole("combobox")).toHaveValue(couriers[0]!.name));
  },
};
