import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { TAG } from "../../../../.storybook/customShipmentTagScenario";
import { PHONE, warehouseAt } from "../../../features/customShipment/storyKit";
import { holdCard } from "../../../lib/holdStory";
import { LIST_META, loaded, rowIds } from "./kit";

// ONE PARCEL ON THE WAREHOUSE'S PHONE (components/ParcelPhoneBlock) — the restock list's card for a parcel going out:
// its number, status and kind; the team and who asked; the courier with its resi, how many products and pieces; when
// it was asked for and who pays the courier. Neither product names nor the recipient.

const TaggedOnly = warehouseAt(`/inventories/custom-shipments?tag=${TAG.bungkusUlang}`);

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/List/Phone",
  ...LIST_META,
  globals: PHONE,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** What a card holds, and what it leaves to the parcel's page. */
export const TheCard: Story = {
  name: "The card",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const card = canvas.getByTestId("custom-shipment-row-801");

    await expect(within(card).getByTestId("custom-shipment-status-requested")).toBeVisible();
    await expect(within(card).getByTestId("custom-shipment-kind-sample")).toBeVisible();
    await waitFor(() => expect(within(card).getByTestId("custom-shipment-other-801")).toHaveTextContent("Toko Melati"));
    await expect(within(card).getByTestId("custom-shipment-products-801")).toHaveTextContent("1");
    await expect(within(card).getByTestId("custom-shipment-units-801")).toHaveTextContent("3");
    await expect(card).toHaveTextContent("Paid by the warehouse");
    // Not on the card: what is in it by name, who it goes to, any money.
    await expect(card).not.toHaveTextContent("Beras Pandan Wangi");
    await expect(within(card).queryByTestId("custom-shipment-recipient-801")).toBeNull();
    await expect(card).not.toHaveTextContent("Rp");
  },
};

/** The statuses are pills on as many rows as they need, every one in sight — nothing scrolls sideways. */
export const TheStatusesWrap: Story = {
  name: "The statuses wrap",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const pills = canvas.getAllByTestId(/^custom-shipment-tab-/);
    await expect(pills.length).toBeGreaterThan(3);
    for (const pill of pills) {
      const { left, right } = pill.getBoundingClientRect();
      await expect(left).toBeGreaterThanOrEqual(0);
      await expect(right).toBeLessThanOrEqual(window.innerWidth);
    }
    await expect(new Set(pills.map((pill) => Math.round(pill.getBoundingClientRect().top))).size).toBeGreaterThan(1);
  },
};

/** No resi: "not yet" while the parcel is still moving, "none" once it is final; one that has it shows it, to copy. */
export const TheResiLine: Story = {
  name: "The resi line",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("custom-shipment-resi-801")).toHaveTextContent("No tracking number yet");
    const finals = rowIds(canvasElement).filter((id) => within(canvas.getByTestId(`custom-shipment-row-${id}`)).queryByTestId("custom-shipment-status-handed_over"));
    await expect(finals.length).toBeGreaterThan(0);
    for (const id of finals) await expect(canvas.getByTestId(`custom-shipment-resi-${id}`)).not.toHaveTextContent("No tracking number yet");
  },
};

/** The tags' line shows only while the list is filtered by tag — the filter's own answer, on each card. */
export const TagsOnlyUnderATagFilter: Story = {
  name: "Tags only under a tag filter",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("custom-shipment-list-tags-801")).not.toBeVisible();
  },
};

/** Filtered by Bungkus Ulang: the cards left each show their tags. */
export const TagsUnderTheFilter: Story = {
  name: "Under the filter, the tags show",
  render: () => <TaggedOnly />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["805", "801"]));
    await expect(canvas.getByTestId("custom-shipment-list-tags-801")).toBeVisible();
    await expect(canvas.getByTestId("custom-shipment-list-tags-801")).toHaveTextContent("Bungkus Ulang");
  },
};

/** A HOLD opens the parcel's page — a tap picks it (a-phones-selectable-card-is-tapped-to-pick-and-held-to-open). */
export const ATapOpensIt: Story = {
  name: "A hold opens it",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await holdCard(canvas.getByTestId("custom-shipment-row-803"));
    await canvas.findByTestId("custom-shipment-warehouse-page", {}, { timeout: 5000 });
  },
};
