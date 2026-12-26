import type { Meta, StoryObj } from "@storybook/react-vite";
import { create } from "@bufbuild/protobuf";
import { Box, HStack, Text } from "@chakra-ui/react";
import { useLocation, useParams } from "react-router-dom";
import { expect, within } from "storybook/test";

import { routedPage } from "../../../.storybook/pageStory";
import { marksIn } from "../../components/chrome/searchMarkStory";
import { BatchOrigin, StockBatchSchema } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { cameFrom } from "../../lib/cameFrom";
import { userEvent } from "../../lib/userEventStory";
import { BatchSource, BatchSourceCell, BatchSourcePill, description } from "./BatchSource";

// WHERE A BATCH CAME FROM, AS A WAY THERE (a-batch-opens-where-it-came-from, a-returns-batch-opens-its-order,
// the-batch-source-is-a-badge) — a phone card's badge, a table's cell and a batch page's pill, the first two inside a row
// that opens the batch.

let rowClicks = 0;

const RESTOCK = create(StockBatchSchema, { id: 5031n, deliveryId: 503n, receiptNo: "SCP5544332211", origin: BatchOrigin.RESTOCK });
// A return's batch names the order whose return it is — Pak Firman's 106.
const RETURN = create(StockBatchSchema, { id: 9101n, deliveryId: 0n, origin: BatchOrigin.RETURN, returnOrderId: 106n });
// A return no order names yet: its stock went in, the order's move to return_completed has not landed.
const UNNAMED = create(StockBatchSchema, { id: 9102n, deliveryId: 0n, origin: BatchOrigin.RETURN, returnOrderId: 0n });
// Neither: a found unit, a transfer in.
const NEITHER = create(StockBatchSchema, { id: 9103n, deliveryId: 0n, origin: BatchOrigin.RESTOCK });

/** The order's warehouse page, saying which order and where it was opened from (its Back). */
function AtWarehouseOrder() {
  const { orderId } = useParams();
  const from = cameFrom(useLocation());

  return (
    <Text data-testid="at-warehouse-order" data-order-id={orderId} data-from={from ?? ""}>
      at-warehouse-order
    </Text>
  );
}

const elsewhere = [
  { path: "/inventories/restock/:requestId", element: <Text data-testid="at-restock">at-restock</Text> },
  { path: "/warehouse-orders/:orderId/detail", element: <AtWarehouseOrder /> },
];

const InARow = routedPage(
  [
    {
      path: "/",
      element: (
        <HStack p="2" gap="3" onClick={() => (rowClicks += 1)}>
          <BatchSource batch={RESTOCK} testId="source-restock" />
          <BatchSource batch={RETURN} testId="source-return" />
          <BatchSource batch={UNNAMED} testId="source-unnamed" />
        </HStack>
      ),
    },
    ...elsewhere,
  ],
  "/",
);

const AsCells = routedPage(
  [
    {
      path: "/",
      element: (
        <HStack p="2" gap="8" align="start" onClick={() => (rowClicks += 1)}>
          {[RESTOCK, RETURN, UNNAMED, NEITHER].map((batch) => (
            <BatchSourceCell key={batch.id.toString()} batch={batch} testId={`cell-${batch.id}`} />
          ))}
          <BatchSourceCell batch={RESTOCK} testId="cell-found-number" term="50" />
          <BatchSourceCell batch={RESTOCK} testId="cell-found-resi" term="scp55" />
        </HStack>
      ),
    },
    ...elsewhere,
  ],
  "/",
);

const AsPills = routedPage(
  [
    {
      path: "/",
      element: (
        <HStack p="2" gap="3">
          <BatchSourcePill batch={RESTOCK} testId="pill-restock" />
          <BatchSourcePill batch={RETURN} testId="pill-return" />
          <BatchSourcePill batch={UNNAMED} testId="pill-unnamed" />
          <Box data-testid="pill-none">
            <BatchSourcePill batch={NEITHER} testId="pill-neither" />
          </Box>
        </HStack>
      ),
    },
    ...elsewhere,
  ],
  "/",
);

const meta = {
  title: "Features/Inventory/BatchSource",
  component: InARow,
  parameters: { dataRouter: true, docs: { description: { component: description } } },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A restock's batch opens its restock — no resi — and the click never reaches the row.
export const OpensTheRestock: Story = {
  name: "Badge · opens the restock",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    rowClicks = 0;

    const source = canvas.getByTestId("source-restock");
    await expect(source).toHaveTextContent(/^Restock #503$/);
    await expect(source).toHaveAttribute("data-kind", "restock");
    await expect(source.classList.contains("chakra-badge")).toBe(true);

    await userEvent.click(source);
    await canvas.findByTestId("at-restock");
    await expect(rowClicks).toBe(0);
  },
};

// A RETURN'S BATCH OPENS ITS ORDER (a-returns-batch-opens-its-order): *Return · order #106* opens that order's WAREHOUSE
// page — /warehouse-orders/106/detail, where the return was accepted — carrying where it was opened, so Back returns; the
// click never reaches the row.
export const OpensTheReturnsOrder: Story = {
  name: "Badge · opens the return's order",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    rowClicks = 0;

    const source = canvas.getByTestId("source-return");
    await expect(source).toHaveTextContent(/^Return · order #106$/);
    await expect(source).toHaveAttribute("data-kind", "return");
    await expect(source).toHaveAttribute("data-order-id", "106");

    await userEvent.click(source);
    const at = await canvas.findByTestId("at-warehouse-order");
    await expect(at).toHaveAttribute("data-order-id", "106");
    await expect(at).toHaveAttribute("data-from", "/");
    await expect(rowClicks).toBe(0);
  },
};

// A return no order names yet reads *Return* — nothing to open.
export const AReturnWithNoOrderYet: Story = {
  name: "Badge · a return with no order yet",
  play: async ({ canvasElement }) => {
    const source = within(canvasElement).getByTestId("source-unnamed");
    await expect(source).toHaveTextContent(/^Return$/);
    await expect(source.tagName).not.toBe("BUTTON");
    await expect(source).not.toHaveAttribute("data-order-id");
  },
};

/**
 * A TABLE'S CELL (the-batch-source-is-a-badge) — the record's name, which opens it, over what kind it is: *Restock #503*
 * over a blue Restock, *Order #106* over a purple Return; a dash for a record there is none of.
 */
export const ACell: Story = {
  name: "Cell · the record over its kind",
  render: () => <AsCells />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    rowClicks = 0;

    await expect(canvas.getByTestId("cell-5031")).toHaveTextContent(/^Restock #503$/);
    await expect(canvas.getByTestId("cell-5031-kind")).toHaveTextContent(/^Restock$/);
    await expect(canvas.getByTestId("cell-9101")).toHaveTextContent(/^Order #106$/);
    await expect(canvas.getByTestId("cell-9101-kind")).toHaveTextContent(/^Return$/);
    const name = canvas.getByTestId("cell-5031").getBoundingClientRect();
    await expect(canvas.getByTestId("cell-5031-kind").getBoundingClientRect().top).toBeGreaterThanOrEqual(name.bottom - 1);

    // A return no order names yet: nothing to open, its kind still said; neither — a dash alone.
    await expect(canvas.getByTestId("cell-9102")).toHaveTextContent(/^—$/);
    await expect(canvas.getByTestId("cell-9102-kind")).toHaveTextContent(/^Return$/);
    await expect(canvas.getByTestId("cell-9103")).toHaveTextContent(/^—$/);
    await expect(canvas.queryByTestId("cell-9103-kind")).toBeNull();

    // The name is the way there, and the row under it does not open.
    await userEvent.click(canvas.getByTestId("cell-9101"));
    await expect(await canvas.findByTestId("at-warehouse-order")).toHaveAttribute("data-order-id", "106");
    await expect(rowClicks).toBe(0);
  },
};

/**
 * WHAT THE LIST'S SEARCH FOUND (a-search-marks-what-it-found) — a part of the restock's number is marked where it is; a row
 * found by the restock's resi, which no row draws, says the resi, only then.
 */
export const ASearchMarksIt: Story = {
  name: "Cell · what a search found",
  render: () => <AsCells />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(marksIn(canvas.getByTestId("cell-found-number"))).toEqual(["50"]);
    await expect(canvas.queryByTestId("cell-found-number-resi")).toBeNull();

    const resi = canvas.getByTestId("cell-found-resi-resi");
    await expect(resi).toHaveTextContent("SCP5544332211");
    await expect(marksIn(resi)).toEqual(["SCP55"]);
    await expect(marksIn(canvas.getByTestId("cell-found-resi"))).toEqual([]);
    await expect(canvas.queryByTestId("cell-5031-resi")).toBeNull();
  },
};

/** UNDER A BATCH PAGE'S TITLE — the outlined pill the other detail pages show a reference in; nothing where neither. */
export const APill: Story = {
  name: "Pill · under a batch page's title",
  render: () => <AsPills />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("pill-restock")).toHaveTextContent(/^Restock #503$/);
    await expect(canvas.getByTestId("pill-restock").querySelector("svg.lucide-chevron-right")).not.toBeNull();
    await expect(canvas.getByTestId("pill-return")).toHaveTextContent(/^Return · order #106$/);
    // It opens nothing, so it does not say it does.
    const unnamed = canvas.getByTestId("pill-unnamed");
    await expect(unnamed).toHaveTextContent(/^Return$/);
    await expect(unnamed.querySelector("svg.lucide-chevron-right")).toBeNull();
    await expect(canvas.getByTestId("pill-none")).toBeEmptyDOMElement();

    await userEvent.click(canvas.getByTestId("pill-restock"));
    await canvas.findByTestId("at-restock");
  },
};
