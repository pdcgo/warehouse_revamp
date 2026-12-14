import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Card, Stack, Table, Text } from "@chakra-ui/react";
import { expect, waitFor, within } from "storybook/test";

import { SortableHeader, type SortState } from "./SortableHeader";

// ONE TABLE LOOK (owner, `a-statistic-table-is-banded-and-its-headings-bold`) — set once, in theme.ts's table recipe
// and SortableHeader, never per page. This file pins it by COMPUTED STYLE on a table built the way the pages build
// theirs: on EVERY table every heading bold and the sorted heading's label and arrow rose; the band — every second body
// row on the palest rose — only on a table that opts in with `<Table.Root striped>` (owner, 2026-12-02: *"for now use
// just in page analytic"*), so a default table's rows are plain.

type Column = "shop" | "count" | "total";

// The owner's own example rows (docs/business/analytic/rpc_provide.md §Analytic UI), two more for the band to repeat.
const ROWS = [
  { shop: "Toko Satria", count: "30", total: "400.000" },
  { shop: "Toko Maryam", count: "12", total: "12.000.000" },
  { shop: "Toko Baru Segu", count: "10", total: "1.000.000" },
  { shop: "Toko Melati", count: "8", total: "640.000" },
  { shop: "Toko Indah", count: "3", total: "90.000" },
];

const SORT: SortState<Column> = { by: "count", dir: "desc" };

// A HELD column, as the Financial Account Report's `stickyEdges` (SeriesTable): sticky, painting the ground under it so
// the columns scrolling past are hidden.
const HELD = { position: "sticky", left: "0", zIndex: "1", bg: "bg" } as const;
// The 4th row paints its OWN ground, as a late order does on Pesanan (SellerOrders: `error.subtle`).
const OWN_GROUND = 3;

function noop() {}

function LookTable({ testId, striped = false }: { testId: string; striped?: boolean }) {
  return (
    <Box overflowX="auto">
      <Table.Root size="sm" striped={striped} data-testid={testId}>
        <Table.Header>
          <Table.Row>
            <SortableHeader
              column="shop"
              label="Shop"
              sort={SORT}
              onSortChange={noop}
              firstDir="asc"
              testId={`${testId}-sort-shop`}
              headerProps={HELD}
            />
            <SortableHeader column="count" label="Order count" sort={SORT} onSortChange={noop} end testId={`${testId}-sort-count`} />
            <SortableHeader column="total" label="Order total" sort={SORT} onSortChange={noop} end testId={`${testId}-sort-total`} />
            <Table.ColumnHeader>Note</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {ROWS.map((r, i) =>
            i === OWN_GROUND ? (
              <Table.Row key={r.shop} bg="error.subtle" data-testid={`${testId}-row-${i}`}>
                <Table.Cell whiteSpace="nowrap" {...HELD}>
                  {r.shop}
                </Table.Cell>
                <Table.Cell textAlign="end">{r.count}</Table.Cell>
                <Table.Cell textAlign="end">{r.total}</Table.Cell>
                <Table.Cell>Late</Table.Cell>
              </Table.Row>
            ) : (
              <Table.Row key={r.shop} data-testid={`${testId}-row-${i}`}>
                <Table.Cell whiteSpace="nowrap" {...HELD}>
                  {r.shop}
                </Table.Cell>
                <Table.Cell textAlign="end">{r.count}</Table.Cell>
                <Table.Cell textAlign="end">{r.total}</Table.Cell>
                <Table.Cell>—</Table.Cell>
              </Table.Row>
            ),
          )}
        </Table.Body>
        <Table.Footer>
          <Table.Row data-testid={`${testId}-foot`}>
            <Table.Cell>Total</Table.Cell>
            <Table.Cell textAlign="end">63</Table.Cell>
            <Table.Cell textAlign="end">14.130.000</Table.Cell>
            <Table.Cell />
          </Table.Row>
        </Table.Footer>
      </Table.Root>
    </Box>
  );
}

// The same table on the page ground and inside a card, each twice: as every table is — plain rows — and switched to
// the band (`striped`, as the Analytic page's table is). A resting row takes the surface it sits on, the band is its
// own. Below them, Chakra's `interactive` table, switched: a `_selected` row, painted on the row by the recipe itself,
// must still out-rank the band. (No list uses `interactive` any more — its only effect is a row that lights up.)
function Harness() {
  return (
    <Stack gap="6" p="4" maxW="2xl">
      <LookTable testId="look-page" />
      <LookTable testId="look-striped-page" striped />
      <Card.Root>
        <Card.Body>
          <Text fontWeight="bold" mb="2">
            In a card
          </Text>
          <Stack gap="6">
            <LookTable testId="look-card" />
            <LookTable testId="look-striped-card" striped />
          </Stack>
        </Card.Body>
      </Card.Root>
      <Table.Root size="sm" interactive striped data-testid="look-interactive">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>Shop</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">Order count</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {ROWS.map((r, i) => (
            <Table.Row key={r.shop} data-selected={i === OWN_GROUND ? "" : undefined}>
              <Table.Cell>{r.shop}</Table.Cell>
              <Table.Cell textAlign="end">{r.count}</Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Stack>
  );
}

const meta = {
  title: "Components/Chrome/Table look",
  component: Harness,
  parameters: {
    docs: {
      description: {
        component:
          "ONE table look for the whole app (`a-statistic-table-is-banded-and-its-headings-bold`): every column heading bold and the sorted heading's label and arrow in rose (`brand.fg`, the picked tab's colour) on EVERY table; the band — every second body row on the palest main tone, rose (`table.band`: rose 50 light, rose 950 dark — the owner: *\"band is use rose\"*), always, not by hover — only on a table that opts in with `<Table.Root striped>`: today the Analytic page's (owner, 2026-12-02: *\"for now use just in page analytic\"*). A default table's rows are plain. Set once in theme.ts's table recipe and SortableHeader. A row painting its own ground keeps it, a held (sticky) cell carries its row's band, and header and footer rows are not banded.",
      },
    },
  },
} satisfies Meta<typeof Harness>;

export default meta;
type Story = StoryObj<typeof meta>;

const TRANSPARENT = "rgba(0, 0, 0, 0)";

interface Look {
  band: string;
  ground: string;
  rose: string;
}

// The decision's colours, by mode: the band rose 50 / 950 (owner: *"band is use rose"*), the page ground white / gray
// 950, and `brand.fg` — rose 700 / 300, the token the picked tab is drawn in (a-selected-tab-is-in-the-main-tone).
const LIGHT: Look = {
  band: "rgb(255, 241, 242)",
  ground: "rgb(255, 255, 255)",
  rose: "rgb(190, 18, 60)",
};
const DARK: Look = {
  band: "rgb(76, 5, 25)",
  ground: "rgb(3, 7, 18)",
  rose: "rgb(253, 164, 175)",
};

const bgOf = (el: Element) => getComputedStyle(el).backgroundColor;
const cellsOf = (row: Element) => Array.from(row.querySelectorAll(":scope > td"));

// A default table (`look-page`, `look-card`) and the same table switched to the band (`look-striped-*`, `striped`).
const PLAIN = ["look-page", "look-card"];
const STRIPED = ["look-striped-page", "look-striped-card"];

async function pinsTheLook(canvasElement: HTMLElement, look: Look) {
  const canvas = within(canvasElement);

  for (const testId of [...PLAIN, ...STRIPED]) {
    const banded = STRIPED.includes(testId);
    const table = canvas.getByTestId(testId);
    const rows = Array.from(table.querySelectorAll(":scope > tbody > tr"));
    await expect(rows).toHaveLength(ROWS.length);

    // THE BAND ONLY WHERE A TABLE OPTS IN (owner: *"for now use just in page analytic"*). Switched: every second body
    // row's cells carry it, the held one included. A default table: NO row carries it — every cell takes the surface it
    // sits on. Either way a row off the band is plain: Chakra's own stripe (the odd rows on `bg.muted`) is gone too.
    for (const [i, row] of rows.entries()) {
      if (i === OWN_GROUND) continue;
      const cells = cellsOf(row);
      const [held, ...rest] = cells;
      if (banded && i % 2 === 1) {
        for (const cell of cells) await expect(bgOf(cell)).toBe(look.band);
      } else {
        for (const cell of rest) await expect(bgOf(cell)).toBe(TRANSPARENT);
        // A held cell on an unbanded row still paints the ground, so a scrolled column cannot show through it.
        await expect(bgOf(held!)).toBe(look.ground);
      }
    }
    await expect(getComputedStyle(cellsOf(rows[1]!)[0]!).position).toBe("sticky");

    // A ROW THAT PAINTS ITS OWN GROUND keeps it, over the band too — its cells carry the row's red, not the band.
    const own = rows[OWN_GROUND]!;
    await expect(bgOf(own)).not.toBe(look.band);
    await expect(bgOf(own)).not.toBe(TRANSPARENT);
    for (const cell of cellsOf(own).slice(1)) await expect(bgOf(cell)).toBe(bgOf(own));

    // Header and footer rows are never banded, nor striped.
    for (const th of Array.from(table.querySelectorAll(":scope > thead th"))) await expect(bgOf(th)).not.toBe(look.band);
    for (const td of Array.from(table.querySelectorAll(":scope > tfoot td"))) await expect(bgOf(td)).toBe(TRANSPARENT);

    // EVERY HEADING BOLD, on every table — the sortable ones (their button too) and the plain one.
    const headings = Array.from(table.querySelectorAll(":scope > thead th"));
    await expect(headings).toHaveLength(4);
    for (const th of headings) await expect(getComputedStyle(th).fontWeight).toBe("700");
    for (const button of Array.from(table.querySelectorAll(":scope > thead button"))) {
      await expect(getComputedStyle(button).fontWeight).toBe("700");
    }

    // THE SORTED HEADING IS ROSE, on every table — its label and its arrow; an unsorted one's ⇅ stays quiet, its label
    // in the ink.
    const sorted = canvas.getByTestId(`${testId}-sort-count`);
    await expect(sorted).toHaveAttribute("data-sort", "desc");
    await expect(getComputedStyle(sorted).color).toBe(look.rose);
    await expect(getComputedStyle(sorted.querySelector("svg")!).color).toBe(look.rose);
    for (const id of [`${testId}-sort-total`, `${testId}-sort-shop`]) {
      const quiet = canvas.getByTestId(id);
      await expect(getComputedStyle(quiet).color).not.toBe(look.rose);
      await expect(getComputedStyle(quiet.querySelector("svg")!).color).not.toBe(look.rose);
    }
  }

  // CHAKRA'S OWN ROW GROUND out-ranks the band too (`:where()` keeps it the weakest rule on a row): the switched
  // `interactive` table's `_selected` row, painted on the row by the recipe, reaches every cell.
  const interactive = canvas.getByTestId("look-interactive");
  const irows = Array.from(interactive.querySelectorAll(":scope > tbody > tr"));
  for (const cell of cellsOf(irows[1]!)) await expect(bgOf(cell)).toBe(look.band);
  const selected = irows[OWN_GROUND]!;
  await expect(bgOf(selected)).not.toBe(look.band);
  for (const cell of cellsOf(selected)) await expect(bgOf(cell)).toBe(bgOf(selected));
}

/** Light: a default table's rows plain; switched (`striped`), the band rose 50 on every second body row — on the page
 * ground and in a card. Every heading bold, the sorted one rose, on both. */
export const TableLookLight: Story = {
  name: "Table look light",
  play: async ({ canvasElement }) => {
    await pinsTheLook(canvasElement, LIGHT);
  },
};

/** NO ROW LIGHTS UP under the pointer (a-table-row-lights-up, reversed — the owner: *"i change my mind, no hover"*):
 * a pointed row's cells, the held one too, keep the ground they rest on — the surface on a default table's row; on a
 * switched table the band on a banded row, the surface on the next. Driven by `data-hover`, which Chakra's `_hover`
 * honours; a synthetic pointer sets no CSS `:hover`. */
export const NoRowLightsUp: Story = {
  name: "No row lights up",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const testId of ["look-page", "look-striped-page"]) {
      const rows = Array.from(canvas.getByTestId(testId).querySelectorAll(":scope > tbody > tr"));
      for (const row of rows.slice(0, 3)) {
        const resting = cellsOf(row).map(bgOf);
        row.setAttribute("data-hover", "");
        // A beat past the hover's 120ms, so a light easing in would have landed.
        await new Promise((r) => setTimeout(r, 300));
        await expect(cellsOf(row).map(bgOf)).toEqual(resting);
        row.removeAttribute("data-hover");
      }
    }
    // The pointed banded row still reads as the band, every cell of it.
    const striped = Array.from(canvas.getByTestId("look-striped-page").querySelectorAll(":scope > tbody > tr"));
    for (const cell of cellsOf(striped[1]!)) await expect(bgOf(cell)).toBe(LIGHT.band);
  },
};

/** Dark: switched, the band rose 950; a default table plain; the sorted heading the dark rose. */
export const TableLookDark: Story = {
  name: "Table look dark",
  globals: { colorMode: "dark" },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(document.documentElement.classList.contains("dark")).toBe(true));
    await pinsTheLook(canvasElement, DARK);
  },
};
