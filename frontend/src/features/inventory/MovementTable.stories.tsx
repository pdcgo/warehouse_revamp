import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { moveTheClock } from "../../../.storybook/heldClock";
import { MovementKind } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { formatRfc3339DateTime } from "../../lib/datetime";
import { MovementTable, type MovementRow } from "./MovementTable";

// THE STOCK LEDGER — one component for a product's, a shelf's and a batch's history. The shape is fixed
// (When · What · <context> · Change · After); only the context columns and the after-label vary, by what
// the page is about. Here on its own so it can be read beside the money ledgers.
//
//   | story                | the rule it pins                                                |
//   | -------------------- | --------------------------------------------------------------- |
//   | Default              | the bare five questions; the sign is written, zero has none      |
//   | WithContextColumns   | context columns sit between What and Change, in the given order  |
//   | TheAfterLabelIsTheCallers | the balance column says WHICH number it is                  |
//   | Empty                | the page's own sentence under the header                         |
//   | EachKindByItsOwnWord | a cancel, a broken and a found unit each by its own word (#143)  |
//   | TheProductPagesKeepTheirWords | the product pages say Return / Adjustment for them, as before |
//   | ACreatedBatchByItsOwnWord | a created batch's receipt is *Create Batch*, green as a restock's |
//   | ACreatedBatchOnTheProductPages | the product pages say *Create Batch* for it too, never *Restock* |
//   | AnOldMovementGivesItsClockOnHover | past 6 months the day and its year, the full moment on hover (#403) |

const row = (id: bigint, createdAt: string, kind: MovementKind, delta: bigint, balance: bigint, extra: Partial<MovementRow> = {}): MovementRow => ({
  id,
  createdAt,
  kind,
  delta,
  balance,
  actorUserId: 61n,
  batchId: 801n,
  productId: 41n,
  rackId: 71n,
  ...extra,
});

const movements: MovementRow[] = [
  row(4n, "2026-09-30T14:10:00+07:00", MovementKind.PICK, -2n, 22n),
  row(3n, "2026-09-29T09:00:00+07:00", MovementKind.ADJUST, 0n, 24n, { actorUserId: 62n }),
  row(2n, "2026-09-28T16:30:00+07:00", MovementKind.MOVE, 4n, 24n, { rackId: 72n }),
  row(1n, "2026-09-25T10:00:00+07:00", MovementKind.RECEIVE, 20n, 20n, { batchId: 0n }),
];

const meta = {
  title: "Features/Inventory/MovementTable",
  component: MovementTable,
  args: {
    movements,
    testId: "ledger",
    afterLabel: "After",
    emptyText: "Nothing has moved here yet.",
  },
} satisfies Meta<typeof MovementTable>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The five questions and nothing else. A change is signed; a movement that moved nothing has no sign. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("ledger-row-1")).toHaveTextContent("+20");
    await expect(canvas.getByTestId("ledger-row-4")).toHaveTextContent("-2");
    await expect(canvas.getByTestId("ledger-row-3")).not.toHaveTextContent("+0");
  },
};

/** Who, which batch and which shelf — between What and Change, in the order the page listed them. */
export const WithContextColumns: Story = {
  args: {
    columns: ["by", "batch", "place"],
    actorNames: new Map([
      ["61", "Ani"],
      ["62", "Budi"],
    ]),
    rackLabel: (id: bigint) => (id === 71n ? "A-01-02" : "A-03-01"),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const headers = Array.from(canvas.getByTestId("ledger-table").querySelectorAll("th")).map((th) => th.textContent);
    await expect(headers).toHaveLength(7);
    await expect(canvas.getByTestId("ledger-row-2")).toHaveTextContent("A-03-01");
    await expect(canvas.getByTestId("ledger-row-3")).toHaveTextContent("Budi");
    // A batch-less recount reads as a dash, not "#0".
    await expect(canvas.getByTestId("ledger-row-1")).not.toHaveTextContent("#0");
  },
};

/** The same `balance` means a batch's ready units, a shelf's count or a place's — so the page names it. */
export const TheAfterLabelIsTheCallers: Story = {
  args: { afterLabel: "On shelf after" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("ledger-table")).toHaveTextContent("On shelf after");
  },
};

export const Empty: Story = {
  args: { movements: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("ledger-empty")).toHaveTextContent("Nothing has moved here yet.");
  },
};

// The kinds #143 split out (docs/acceptances/inventory/transaction.md givens 2–3): an order's take put back, a broken
// unit, a found unit — they read Returned and Counted before.
const splitOut: MovementRow[] = [
  row(13n, "2026-10-03T09:00:00+07:00", MovementKind.CANCEL, 3n, 10n),
  row(12n, "2026-10-02T09:00:00+07:00", MovementKind.BROKEN, -1n, 7n),
  row(11n, "2026-10-01T09:00:00+07:00", MovementKind.FOUND, 1n, 8n),
];

/** On the warehouse's screens each says what happened at the shelf by its own word: Cancelled, Broken, Found. */
export const EachKindByItsOwnWord: Story = {
  args: { movements: splitOut },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("ledger-row-13")).toHaveTextContent("Cancelled");
    await expect(canvas.getByTestId("ledger-row-12")).toHaveTextContent("Broken");
    await expect(canvas.getByTestId("ledger-row-11")).toHaveTextContent("Found");
    await expect(canvas.getByTestId("ledger-table")).not.toHaveTextContent(/Returned|Counted/);
  },
};

/** The product pages keep the words they had for them (the-product-history-names-the-transaction): Return, Adjustment. */
export const TheProductPagesKeepTheirWords: Story = {
  args: { movements: splitOut, wording: "transaction" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("ledger-row-13")).toHaveTextContent("Return");
    await expect(canvas.getByTestId("ledger-row-12")).toHaveTextContent("Adjustment");
    await expect(canvas.getByTestId("ledger-row-11")).toHaveTextContent("Adjustment");
  },
};

// A CREATED BATCH'S RECEIPT (the-selling-owner-creates-a-batch, point 2: its own kind, *create batch*) — said by its own
// word on the warehouse's screens and on the product pages alike, never a restock's; and IN, the receipt's green.
const createBatchRows: MovementRow[] = [
  row(32n, "2026-10-05T09:00:00+07:00", MovementKind.CREATE_BATCH, 24n, 34n),
  row(31n, "2026-10-04T09:00:00+07:00", MovementKind.RECEIVE, 10n, 10n),
];

/** A created batch's receipt reads *Create Batch*, a badge in the same green as a restock's *Received*. */
export const ACreatedBatchByItsOwnWord: Story = {
  name: "A created batch by its own word",
  args: { movements: createBatchRows, kindBadge: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const kind = canvas.getByTestId("ledger-row-32-kind");
    const received = canvas.getByTestId("ledger-row-31-kind");

    await expect(kind).toHaveTextContent(/^Create Batch$/);
    await expect(received).toHaveTextContent(/^Received$/);
    await expect(getComputedStyle(kind).backgroundColor).toBe(getComputedStyle(received).backgroundColor);
  },
};

/** The product pages name its transaction too: *Create Batch*, not *Restock*. */
export const ACreatedBatchOnTheProductPages: Story = {
  name: "A created batch on the product pages",
  args: { movements: createBatchRows, wording: "transaction" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("ledger-row-32")).toHaveTextContent("Create Batch");
    await expect(canvas.getByTestId("ledger-row-32")).not.toHaveTextContent("Restock");
    await expect(canvas.getByTestId("ledger-row-31")).toHaveTextContent("Restock");
  },
};

// PAST THE 6-MONTH LINE a table date drops its clock for its year (a-table-date-is-short-and-every-time-is-wib, 🔄
// 2026-12-12), and the cell gives the full moment back on hover (#403). Today held at 10:00 WIB on 2 Jan 2027: last
// week's movement is inside the line, June's is past it.
const OLD = "2026-06-14T09:10:00+07:00";
const LAST_WEEK = "2026-12-30T10:00:00+07:00";

/** A movement from June reads `14 Jun 2026`, its full moment on hover; last week's reads `30 Dec 10:00`, nothing on hover. */
export const AnOldMovementGivesItsClockOnHover: Story = {
  name: "A date past 6 months — its year, the clock on hover",
  args: {
    movements: [row(22n, LAST_WEEK, MovementKind.PICK, -1n, 9n), row(21n, OLD, MovementKind.RECEIVE, 10n, 10n)],
  },
  beforeEach: () => moveTheClock("2027-01-02T03:00:00Z"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const old = canvas.getByTestId("ledger-when-21");
    await expect(old).toHaveTextContent(/^14 Jun 2026$/);
    await expect(old).toHaveAttribute("title", formatRfc3339DateTime(OLD));
    await expect(formatRfc3339DateTime(OLD)).toMatch(/09:10/);

    const recent = canvas.getByTestId("ledger-when-22");
    await expect(recent).toHaveTextContent(/^30 Dec 10:00$/);
    await expect(recent).not.toHaveAttribute("title");
  },
};
