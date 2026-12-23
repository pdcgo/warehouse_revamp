import { useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, screen, waitFor, within } from "storybook/test";

import {
  FocusAsItMounts,
  InAnOpenDialog,
  keepsTheFocusGivenAsItMounts,
  keepsTheFocusOnceTheListLands,
} from "../../components/pickers/pickerDialogStory";
import { userEvent } from "../../lib/userEventStory";
import { RestockTagFilter } from "./RestockTagFilter";
import type { RestockTag } from "./restockTags";

// The restock lists' Tag filter (backlog #87, the-restock-tags-prototype-is-accepted) — the app-wide restock tag list.
// Its page reads the list and hands it over; picking is pinned by pages/restock-selling/stories/Tags and
// restock-warehouse/stories/Tags. Here: the field itself keeps a focus (#398 — it used to draw its field afresh right
// after every mount, a `key` seeding → ready).

const missing: RestockTag = { id: 601n, name: "Barang kurang", type: "SYSTEM" };
const broken: RestockTag = { id: 602n, name: "Barang rusak", type: "CUSTOM" };
const urgent: RestockTag = { id: 603n, name: "Mendesak", type: "CUSTOM" };
const tags = [missing, broken, urgent];

/** The list the page has read so far — none until the story hands it over. */
const NONE: RestockTag[] = [];

let landTags: (() => void) | undefined;

// Controlled for real (a value pinned to a constant would snap back after a pick).
function Filter({ shown, initial }: { shown: RestockTag[]; initial: bigint[] }) {
  const [value, setValue] = useState<bigint[]>(initial);

  return <RestockTagFilter tags={shown} value={value} onChange={setValue} />;
}

/** In an open dialog, the list handed over when the story says — as the page's own read would land. */
function TagsLandLater({ initial }: { initial: bigint[] }) {
  const [shown, setShown] = useState<RestockTag[]>(NONE);

  useEffect(() => {
    landTags = () => setShown(tags);
    return () => {
      landTags = undefined;
    };
  }, []);

  return (
    <InAnOpenDialog testId="restock-tag-filter-dialog">
      <Filter shown={shown} initial={initial} />
    </InAnOpenDialog>
  );
}

const meta = {
  title: "Features/Restock/RestockTagFilter",
  component: TagsLandLater,
  args: { initial: [broken.id] },
} satisfies Meta<typeof TagsLandLater>;

export default meta;
type Story = StoryObj<typeof meta>;

// A DIALOG STARTING ON IT KEEPS THE FOCUS ONCE THE TAGS LAND (the app's dialog rule — pickerDialogStory; #388 and #394
// for the search pickers). The tags are held back until the field has the focus, then handed over: the field stays,
// keeps the focus, and the tag picked from the address shows its chip.
export const ADialogStartingOnItKeepsTheFocus: Story = {
  name: "A dialog starting on it keeps the focus once the tags land",
  play: async () => {
    const dialog = await screen.findByTestId("restock-tag-filter-dialog");

    await keepsTheFocusOnceTheListLands({
      field: () => within(dialog).getByTestId("restock-tag-filter-input"),
      options: () => within(dialog).queryAllByTestId(/^restock-tag-filter-option-/),
      release: () => landTags!(),
    });
    const chip = () => within(dialog).getByTestId(`restock-tag-filter-pick-${broken.id}`);
    await waitFor(() => expect(chip()).toHaveTextContent("Barang rusak"));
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
      <FocusAsItMounts testId="restock-tag-filter-input" />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await keepsTheFocusGivenAsItMounts({
      field: () => canvas.getByTestId("restock-tag-filter-input"),
      options: () => canvas.queryAllByTestId(/^restock-tag-filter-option-/),
    });
    await expect(canvas.getByTestId(`restock-tag-filter-pick-${broken.id}`)).toHaveTextContent("Barang rusak");
  },
};

// ONE LINE HOWEVER MANY ARE PICKED (the-tag-filter-stays-on-one-line) — the first pick by name and "+2" for the rest, hover
// naming them; the open list takes the room back to search in, and the shut field is as tall as with nothing picked.
export const OneLineHoweverManyArePicked: Story = {
  name: "One line, however many are picked",
  render: () => (
    <Box maxW="3xs">
      <Filter shown={tags} initial={tags.map((tag) => tag.id)} />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const picks = () => canvas.getByTestId("restock-tag-filter-picks");

    await expect(canvas.getByTestId(`restock-tag-filter-pick-${missing.id}`)).toHaveTextContent("Barang kurang");
    await expect(canvas.queryByTestId(`restock-tag-filter-pick-${broken.id}`)).toBeNull();
    const more = canvas.getByTestId("restock-tag-filter-more");
    await expect(more).toHaveTextContent("+2");
    await expect(more).toHaveAttribute("title", "Barang rusak, Mendesak");
    const shut = picks().getBoundingClientRect().height;
    await expect(shut).toBeLessThan(40);

    // Open, the picks leave the field to the search; the list still ticks them.
    await userEvent.click(canvas.getByTestId("restock-tag-filter-input"));
    await waitFor(() => expect(canvas.queryByTestId("restock-tag-filter-more")).toBeNull());
    await waitFor(() =>
      expect(canvas.getByTestId(`restock-tag-filter-option-${missing.id}`)).toHaveAttribute("data-state", "checked"),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(canvas.getByTestId("restock-tag-filter-more")).toHaveTextContent("+2"));
    await expect(picks().getBoundingClientRect().height).toBe(shut);
  },
};
