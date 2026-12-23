import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam, besideTheOpenSidebar, routedPage } from "../../../../.storybook/pageStory";
import { AnalyticPage } from "../index";
import { testsAt } from "../../../../.storybook/testViewport";

// THE ANALYTIC PAGE'S TABLE IS BANDED (a-statistic-table-is-banded-and-its-headings-bold, owner 2026-12-02: *"for now
// use just in page analytic"*) — the one table in the app that switches the band on (`<Table.Root striped>`, theme.ts's
// one switch): every second body row on the palest rose, every heading bold, the sorted heading rose. Every other
// table's rows are plain (Components/Chrome/Table look). Read at 1440 beside the open sidebar, grouped by shop and
// sorted by the order count, in light and dark.

const CREATED = "metrics/orders/created";
const ByShopSorted = routedPage(
  [{ path: "/analytic", element: <AnalyticPage /> }],
  `/analytic?g=shop&m=${CREATED},metrics/settlement&s=${CREATED}:created_count:desc`,
);

const AT_1440 = testsAt("desktop1440");

const meta = {
  title: "Pages/Every Team/Analytic/Banded table",
  component: ByShopSorted,
  parameters: { dataRouter: true, signedIn: true },
  decorators: [besideTheOpenSidebar],
  globals: AT_1440,
  beforeEach: [asTeam(12n)],
} satisfies Meta<typeof ByShopSorted>;

export default meta;
type Story = StoryObj<typeof meta>;

const TRANSPARENT = "rgba(0, 0, 0, 0)";

// The band `table.band` — rose 50 / 950 — and `brand.fg` — rose 700 / 300, the sorted heading's colour.
const LIGHT = { band: "rgb(255, 241, 242)", rose: "rgb(190, 18, 60)" };
const DARK = { band: "rgb(76, 5, 25)", rose: "rgb(253, 164, 175)" };

const bgOf = (el: Element) => getComputedStyle(el).backgroundColor;
const cellsOf = (row: Element) => Array.from(row.querySelectorAll(":scope > td"));

async function pinsTheBand(canvasElement: HTMLElement, look: typeof LIGHT) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("analytic-table")).toBeVisible(), { timeout: 5000 });
  const table = canvas.getByTestId("analytic-table");
  await waitFor(() => expect(table.querySelectorAll(":scope > tbody > tr").length).toBeGreaterThanOrEqual(4));
  const rows = Array.from(table.querySelectorAll(":scope > tbody > tr"));

  // EVERY SECOND BODY ROW carries the band, every cell of it; the rows between are plain (Chakra's own stripe — the odd
  // rows on `bg.muted` — is not drawn).
  for (const [i, row] of rows.entries()) {
    for (const cell of cellsOf(row)) await expect(bgOf(cell)).toBe(i % 2 === 1 ? look.band : TRANSPARENT);
  }

  // The header row is never banded; every heading is bold; the sorted one — the order count — is rose.
  const headings = Array.from(table.querySelectorAll(":scope > thead th"));
  await expect(headings.length).toBeGreaterThan(1);
  for (const th of headings) {
    await expect(bgOf(th)).not.toBe(look.band);
    await expect(getComputedStyle(th).fontWeight).toBe("700");
  }
  const sorted = canvas.getByTestId("analytic-sort-created_count");
  await expect(sorted).toHaveAttribute("data-sort", "desc");
  await expect(getComputedStyle(sorted).color).toBe(look.rose);
}

/** Light: every second row of the report on rose 50, grouped by shop, sorted by the order count. */
export const BandedLight: Story = {
  name: "Banded · by shop, sorted · light",
  play: async ({ canvasElement }) => {
    await pinsTheBand(canvasElement, LIGHT);
  },
};

/** Dark: the band rose 950, the sorted heading the dark rose. */
export const BandedDark: Story = {
  name: "Banded · by shop, sorted · dark",
  globals: { ...AT_1440, colorMode: "dark" },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(document.documentElement.classList.contains("dark")).toBe(true));
    await pinsTheBand(canvasElement, DARK);
  },
};
