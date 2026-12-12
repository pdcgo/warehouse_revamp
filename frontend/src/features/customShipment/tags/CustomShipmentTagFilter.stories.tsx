import { useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import {
  FocusAsItMounts,
  InAnOpenDialog,
  keepsTheFocusGivenAsItMounts,
  keepsTheFocusOnceTheListLands,
} from "../../../components/pickers/pickerDialogStory";
import { CustomShipmentTagFilter } from "./CustomShipmentTagFilter";
import type { CustomShipmentTag } from "./customShipmentTags";

// The custom-shipment lists' Tag filter (backlog #193) — the parcels' one tag list. Its page reads the list and hands
// it over; picking is pinned by pages/custom-shipments/stories/Tags. Here: the field itself keeps a focus (#398 — it
// used to draw its field afresh right after every mount, a `key` seeding → ready).

const sample: CustomShipmentTag = { id: 701n, name: "Sampel", type: "SYSTEM" };
const fragile: CustomShipmentTag = { id: 702n, name: "Pecah belah", type: "CUSTOM" };
const express: CustomShipmentTag = { id: 703n, name: "Kilat", type: "CUSTOM" };
const tags = [sample, fragile, express];

/** The list the page has read so far — none until the story hands it over. */
const NONE: CustomShipmentTag[] = [];

let landTags: (() => void) | undefined;

// Controlled for real (a value pinned to a constant would snap back after a pick).
function Filter({ shown, initial }: { shown: CustomShipmentTag[]; initial: bigint[] }) {
  const [value, setValue] = useState<bigint[]>(initial);

  return <CustomShipmentTagFilter tags={shown} value={value} onChange={setValue} />;
}

/** In an open dialog, the list handed over when the story says — as the page's own read would land. */
function TagsLandLater({ initial }: { initial: bigint[] }) {
  const [shown, setShown] = useState<CustomShipmentTag[]>(NONE);

  useEffect(() => {
    landTags = () => setShown(tags);
    return () => {
      landTags = undefined;
    };
  }, []);

  return (
    <InAnOpenDialog testId="custom-shipment-tag-filter-dialog">
      <Filter shown={shown} initial={initial} />
    </InAnOpenDialog>
  );
}

const meta = {
  title: "Features/CustomShipment/CustomShipmentTagFilter",
  component: TagsLandLater,
  args: { initial: [fragile.id] },
} satisfies Meta<typeof TagsLandLater>;

export default meta;
type Story = StoryObj<typeof meta>;

// A DIALOG STARTING ON IT KEEPS THE FOCUS ONCE THE TAGS LAND (the app's dialog rule — pickerDialogStory; #388 and #394
// for the search pickers). The tags are held back until the field has the focus, then handed over: the field stays,
// keeps the focus, and the tag picked from the address shows its chip.
export const ADialogStartingOnItKeepsTheFocus: Story = {
  name: "A dialog starting on it keeps the focus once the tags land",
  play: async () => {
    const dialog = await screen.findByTestId("custom-shipment-tag-filter-dialog");

    await keepsTheFocusOnceTheListLands({
      field: () => within(dialog).getByTestId("custom-shipment-tag-filter-input"),
      options: () => within(dialog).queryAllByTestId(/^custom-shipment-tag-filter-option-/),
      release: () => landTags!(),
    });
    const chip = () => within(dialog).getByTestId(`custom-shipment-tag-filter-pick-${fragile.id}`);
    await waitFor(() => expect(chip()).toHaveTextContent("Pecah belah"));
  },
};

// ⚠ A FOCUS GIVEN AS IT MOUNTS STAYS ON THE FIELD (#398). The field used to be drawn afresh right after EVERY mount (a
// `key`, seeding → ready, flipped in its first effect), and a focus already on it fell to the page (`<body>`) — red
// before the fix. The tags are the page's cached read, there at once.
export const AFocusGivenAsItMountsStays: Story = {
  name: "A focus given as it mounts stays on the field",
  render: (args) => (
    <>
      <Filter shown={tags} initial={args.initial} />
      <FocusAsItMounts testId="custom-shipment-tag-filter-input" />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await keepsTheFocusGivenAsItMounts({
      field: () => canvas.getByTestId("custom-shipment-tag-filter-input"),
      options: () => canvas.queryAllByTestId(/^custom-shipment-tag-filter-option-/),
    });
    await expect(canvas.getByTestId(`custom-shipment-tag-filter-pick-${fragile.id}`)).toHaveTextContent("Pecah belah");
  },
};
