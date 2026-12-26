import { useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { userEvent } from "../../../lib/userEventStory";
import { OrderTagsBox } from "./OrderTagsBox";
import type { OrderTag } from "./orderTags";
import type { OrderTagsApi } from "./tagQueries";

// AN ORDER'S TAGS (the-order-tags-prototype-is-accepted) — the box in a page's section is pinned by the order pages'
// stories, `compact` in a row's popup by the lists'. Here, `fill`: a phone's TAG TAB, as the restock page's.

const urgent: OrderTag = { id: 401n, name: "Urgent", type: "SYSTEM" };
const fragile: OrderTag = { id: 402n, name: "Pecah belah", type: "CUSTOM" };
const vip: OrderTag = { id: 403n, name: "VIP", type: "CUSTOM" };

type Args = { onIt: OrderTag[]; writable: boolean; admin: boolean; onAdd: (tag: OrderTag) => void };

function Tab({ onIt, writable, admin, onAdd }: Args) {
  const [tags, setTags] = useState(onIt);
  const api = useMemo<OrderTagsApi>(
    () => ({
      catalogue: [urgent, fragile, vip],
      admin,
      writable,
      create: async () => null,
      add: async (_id, tag) => {
        onAdd(tag);
        setTags((now) => [...now, tag]);
      },
      remove: async (_id, tag) => setTags((now) => now.filter((x) => x.id !== tag.id)),
      rename: async () => "renamed",
      drop: async () => {},
    }),
    [admin, writable, onAdd],
  );

  return <OrderTagsBox orderId={106n} tags={tags} api={api} fill />;
}

const meta = {
  title: "Features/Orders/OrderTagsBox",
  component: Tab,
  globals: { viewport: { value: "mobile1" } },
  args: { onIt: [urgent, fragile], writable: true, admin: false, onAdd: fn() },
} satisfies Meta<typeof Tab>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A PHONE'S TAG TAB — the chips and the hint in a card; *Tambah Tag* a full-width button at the screen's foot, which opens
 * the tags in a drawer; a tap on one puts it on. A system tag is locked for a team's user, a custom one comes off by its ×.
 */
export const APhonesTagTab: Story = {
  name: "Phone's tab · add and take off",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    await expect(within(canvas.getByTestId("order-tags-card")).getByTestId("order-tag-402")).toHaveTextContent("Pecah belah");
    await expect(canvas.queryByTestId("order-tag-manage")).toBeNull();
    const foot = canvas.getByTestId("order-tags-foot");
    await expect(within(foot).getByTestId("order-tag-add-open").getBoundingClientRect().width).toBeGreaterThan(
      window.innerWidth * 0.8,
    );

    await userEvent.click(within(foot).getByTestId("order-tag-add-open"));
    const search = await screen.findByTestId("order-tag-add-search");
    await waitFor(() => expect(search).toBeVisible());
    await fillIn(search, "vip");
    const option = await screen.findByTestId("order-tag-add-option-403");
    await userEvent.click(option);
    await waitFor(() => expect(args.onAdd).toHaveBeenCalledWith(vip));
    await waitFor(() => expect(canvas.getByTestId("order-tag-403")).toBeVisible());

    await userEvent.click(within(canvas.getByTestId("order-tag-402")).getByRole("button"));
    await waitFor(() => expect(canvas.queryByTestId("order-tag-402")).toBeNull());
    await expect(within(canvas.getByTestId("order-tag-401")).queryByRole("button")).toBeNull();
  },
};

/** NONE YET — said in the card; an admin's *Kelola Tag* is under *Tambah Tag*. */
export const AnAdminWithNone: Story = {
  name: "Phone's tab · none yet, an admin",
  args: { onIt: [], admin: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("order-tags-empty")).toBeVisible();
    await expect(within(canvas.getByTestId("order-tags-foot")).getByTestId("order-tag-manage")).toBeVisible();
  },
};

/** WHO ONLY READS — the chips, no foot. */
export const AReaderOnly: Story = {
  name: "Phone's tab · read only",
  args: { writable: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("order-tag-402")).toBeVisible();
    await expect(canvas.queryByTestId("order-tags-foot")).toBeNull();
    await expect(within(canvas.getByTestId("order-tag-402")).queryByRole("button")).toBeNull();
  },
};
