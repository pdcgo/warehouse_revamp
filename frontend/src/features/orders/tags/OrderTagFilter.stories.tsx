import { useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import {
  FocusAsItMounts,
  InAnOpenDialog,
  keepsTheFocusGivenAsItMounts,
  keepsTheFocusOnceTheListLands,
} from "../../../components/pickers/pickerDialogStory";
import { OrderTagFilter } from "./OrderTagFilter";
import type { OrderTag } from "./orderTags";

// The order lists' Tag filter (the-order-tags-prototype-is-accepted) — the orders' one tag list. Its page reads the
// list and hands it over; picking is pinned by pages/orders/SellerOrderListTags and the pick queue's stories. Here: the
// field itself keeps a focus (#398 — it used to draw its field afresh right after every mount, a `key` seeding →
// ready).

const urgent: OrderTag = { id: 401n, name: "Urgent", type: "SYSTEM" };
const fragile: OrderTag = { id: 402n, name: "Pecah belah", type: "CUSTOM" };
const vip: OrderTag = { id: 403n, name: "VIP", type: "CUSTOM" };
const tags = [urgent, fragile, vip];

/** The list the page has read so far — none until the story hands it over. */
const NONE: OrderTag[] = [];

let landTags: (() => void) | undefined;

// Controlled for real (a value pinned to a constant would snap back after a pick).
function Filter({ shown, initial }: { shown: OrderTag[]; initial: bigint[] }) {
  const [value, setValue] = useState<bigint[]>(initial);

  return <OrderTagFilter tags={shown} value={value} onChange={setValue} />;
}

/** In an open dialog, the list handed over when the story says — as the page's own read would land. */
function TagsLandLater({ initial }: { initial: bigint[] }) {
  const [shown, setShown] = useState<OrderTag[]>(NONE);

  useEffect(() => {
    landTags = () => setShown(tags);
    return () => {
      landTags = undefined;
    };
  }, []);

  return (
    <InAnOpenDialog testId="order-tag-filter-dialog">
      <Filter shown={shown} initial={initial} />
    </InAnOpenDialog>
  );
}

const meta = {
  title: "Features/Orders/OrderTagFilter",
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
    const dialog = await screen.findByTestId("order-tag-filter-dialog");

    await keepsTheFocusOnceTheListLands({
      field: () => within(dialog).getByTestId("order-tag-filter-input"),
      options: () => within(dialog).queryAllByTestId(/^order-tag-filter-option-/),
      release: () => landTags!(),
    });
    const chip = () => within(dialog).getByTestId(`order-tag-filter-pick-${fragile.id}`);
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
      <FocusAsItMounts testId="order-tag-filter-input" />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await keepsTheFocusGivenAsItMounts({
      field: () => canvas.getByTestId("order-tag-filter-input"),
      options: () => canvas.queryAllByTestId(/^order-tag-filter-option-/),
    });
    await expect(canvas.getByTestId(`order-tag-filter-pick-${fragile.id}`)).toHaveTextContent("Pecah belah");
  },
};
