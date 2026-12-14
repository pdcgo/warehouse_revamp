import { useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import {
  FocusAsItMounts,
  InAnOpenDialog,
  keepsTheFocusGivenAsItMounts,
  keepsTheFocusOnceTheListLands,
} from "../../../components/pickers/pickerDialogStory";
import { ProductTagFilter } from "./ProductTagFilter";
import type { ProductTag } from "./productTags";

// The Products lists' Tag filter (backlog #148) — the products' one tag list. Its page reads the list and hands it
// over; picking is pinned by pages/products/stories/Tags and WarehouseTags. Here: the field itself keeps a focus (#398
// — it used to draw its field afresh right after every mount, a `key` seeding → ready).

const reprint: ProductTag = { id: 501n, name: "need_reprint_code", type: "SYSTEM" };
const bundle: ProductTag = { id: 502n, name: "Paket hemat", type: "CUSTOM" };
const seasonal: ProductTag = { id: 503n, name: "Musiman", type: "CUSTOM" };
const tags = [reprint, bundle, seasonal];

/** The list the page has read so far — none until the story hands it over. */
const NONE: ProductTag[] = [];

let landTags: (() => void) | undefined;

// Controlled for real (a value pinned to a constant would snap back after a pick).
function Filter({ shown, initial }: { shown: ProductTag[]; initial: bigint[] }) {
  const [value, setValue] = useState<bigint[]>(initial);

  return <ProductTagFilter tags={shown} value={value} onChange={setValue} />;
}

/** In an open dialog, the list handed over when the story says — as the page's own read would land. */
function TagsLandLater({ initial }: { initial: bigint[] }) {
  const [shown, setShown] = useState<ProductTag[]>(NONE);

  useEffect(() => {
    landTags = () => setShown(tags);
    return () => {
      landTags = undefined;
    };
  }, []);

  return (
    <InAnOpenDialog testId="product-tag-filter-dialog">
      <Filter shown={shown} initial={initial} />
    </InAnOpenDialog>
  );
}

const meta = {
  title: "Features/Products/ProductTagFilter",
  component: TagsLandLater,
  args: { initial: [bundle.id] },
} satisfies Meta<typeof TagsLandLater>;

export default meta;
type Story = StoryObj<typeof meta>;

// A DIALOG STARTING ON IT KEEPS THE FOCUS ONCE THE TAGS LAND (the app's dialog rule — pickerDialogStory; #388 and #394
// for the search pickers). The tags are held back until the field has the focus, then handed over: the field stays,
// keeps the focus, and the tag picked from the address shows its chip.
export const ADialogStartingOnItKeepsTheFocus: Story = {
  name: "A dialog starting on it keeps the focus once the tags land",
  play: async () => {
    const dialog = await screen.findByTestId("product-tag-filter-dialog");

    await keepsTheFocusOnceTheListLands({
      field: () => within(dialog).getByTestId("product-tag-filter-input"),
      options: () => within(dialog).queryAllByTestId(/^product-tag-filter-option-/),
      release: () => landTags!(),
    });
    const chip = () => within(dialog).getByTestId(`product-tag-filter-pick-${bundle.id}`);
    await waitFor(() => expect(chip()).toHaveTextContent("Paket hemat"));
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
      <FocusAsItMounts testId="product-tag-filter-input" />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await keepsTheFocusGivenAsItMounts({
      field: () => canvas.getByTestId("product-tag-filter-input"),
      options: () => canvas.queryAllByTestId(/^product-tag-filter-option-/),
    });
    await expect(canvas.getByTestId(`product-tag-filter-pick-${bundle.id}`)).toHaveTextContent("Paket hemat");
  },
};
