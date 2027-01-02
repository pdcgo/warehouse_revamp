import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { userEvent } from "../../../lib/userEventStory";
import { ORDERS_META, OWN, ownIds, rowIds } from "./kit";

// THE STATUS TABS — All, the warehouse's five in one tab with sub tabs of its own, then a tab per status
// (the-warehouses-steps-are-one-tab). Never a count; the drafts are a list of their own.
const meta = {
  title: "Pages/Selling/Orders/List/Tabs",
  ...ORDERS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The warehouse's five, as its own list names and orders them. */
const WAREHOUSE = [
  ["pending", "To confirm"],
  ["processed", "Picking"],
  ["picked", "Packing"],
  ["packed", "Packed"],
  ["shipping", "Handed over"],
] as const;
const IN_WAREHOUSE = [OrderStatus.PENDING, OrderStatus.PROCESSED, OrderStatus.PICKED, OrderStatus.PACKED, OrderStatus.SHIPPING];

// A TAB NARROWS THE TABLE to its one status (one-tab-per-status).
export const ATabNarrowsTheTable: Story = {
  name: "A tab narrows the table",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("orders-tab-cancel", {}, { timeout: 4000 }));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(ownIds((o) => o.status === OrderStatus.CANCEL)));
  },
};

// PROSES GUDANG IS THE WAREHOUSE'S FIVE — its tab lists every order the warehouse is working on, and a row of sub tabs under
// it, named as the warehouse names them, narrows to one step. The row is there only under that tab.
export const TheWarehousesStepsAreOneTab: Story = {
  name: "Warehouse Process and its sub tabs",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const group = await canvas.findByTestId("orders-tab-warehouse", {}, { timeout: 4000 });
    await expect(group).toHaveTextContent("Warehouse Process");
    await expect(canvas.queryByTestId("orders-tab-pending")).toBeNull();
    await userEvent.click(group);

    await waitFor(() => expect(rowIds(canvasElement)).toEqual(ownIds((o) => IN_WAREHOUSE.includes(o.status))));
    await expect(canvas.getByTestId("orders-tab-warehouse-all")).toHaveTextContent("All");
    for (const [id, name] of WAREHOUSE) {
      await expect(canvas.getByTestId(`orders-tab-${id}`)).toHaveTextContent(name);
    }

    // One step of it — the tab above stays the picked one.
    await userEvent.click(canvas.getByTestId("orders-tab-processed"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(ownIds((o) => o.status === OrderStatus.PROCESSED)));
    await expect(group).toHaveAttribute("aria-selected", "true");

    await userEvent.click(canvas.getByTestId("orders-tab-warehouse-all"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(ownIds((o) => IN_WAREHOUSE.includes(o.status))));

    // Out of the group, its row goes.
    await userEvent.click(canvas.getByTestId("orders-tab-all"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(ownIds()));
    await expect(canvas.queryByTestId("orders-tab-pending")).toBeNull();
  },
};

// NO DRAFTS TAB — the drafts are a list of their own, reached from the menu (the-drafts-are-a-list-of-their-own).
export const NoDraftsTab: Story = {
  name: "No drafts tab",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("orders-tab-all")).toBeInTheDocument());
    await expect(canvas.queryByTestId("orders-tab-drafts")).toBeNull();
  },
};

// ON A PHONE THE STATUSES ARE PILLS ON AS MANY ROWS AS THEY NEED (a-phones-statuses-are-pills-on-many-rows) — every one in
// sight, nothing to scroll sideways — and Proses Gudang's own are the same pills, parted by a line.
export const PhonePills: Story = {
  name: "Phone · pills on many rows",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("orders-tab-warehouse", {}, { timeout: 4000 }));
    const sub = await canvas.findByTestId("orders-tab-shipping");

    const strips = canvas.getAllByTestId("section-nav-strip");
    await expect(strips).toHaveLength(2);
    for (const strip of strips) {
      for (const pill of within(strip).getAllByTestId(/^orders-tab-/)) {
        const { left, right } = pill.getBoundingClientRect();
        await expect(left).toBeGreaterThanOrEqual(0);
        await expect(right).toBeLessThanOrEqual(window.innerWidth);
      }
    }

    // One look for both rows, the sub tabs under the statuses.
    const shipped = canvas.getByTestId("orders-tab-shipped");
    await expect(sub.offsetHeight).toBe(shipped.offsetHeight);
    await expect(getComputedStyle(sub).fontSize).toBe(getComputedStyle(shipped).fontSize);
    await expect(strips[1]!.getBoundingClientRect().top).toBeGreaterThan(strips[0]!.getBoundingClientRect().bottom);

    await userEvent.click(sub);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(ownIds((o) => o.status === OrderStatus.SHIPPING)));
    await expect(OWN.length).toBeGreaterThan(rowIds(canvasElement).length);
  },
};
