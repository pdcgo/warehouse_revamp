import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { products } from "../../../../.storybook/fixtures";
import { type HeldRpc, holdRpc } from "../../../../.storybook/holdRpc";
import { liveProducts } from "../../../../.storybook/productStub";
import { productDiscoverCalls } from "../../../../.storybook/productListScenario";
import { teamClient } from "../../../api/clients";
import { ProductDivision } from "../../../gen/warehouse/product/v1/product_pb";
import { userEvent } from "../../../lib/userEventStory";
import { AtDiscover, AtDiscoverWith, DISCOVER_PRODUCTS_META, GULA, KOPI, cards, withAPriorityTeam } from "./kit";

// DISCOVER PRODUCTS — the DIVISION CHIPS over the grid (a-research-team-marks-its-research-products): (Semua) (Prioritas)
// (Riset) (Umum), every one real — the pick is ProductDiscoverRequest.division, the stub narrows as the server does
// (division.ts `divisionsOf`, the server's rule). Discover opens on Prioritas while any team is a priority team, on Semua
// while none is (discover-opens-on-priority); Hapus Filter puts the default back. The page's stories are grouped by the
// part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx — whose
// meta makes NO team a priority team, so a story about Prioritas marks Toko Kenanga back (`withAPriorityTeam`).

const meta = {
  title: "Pages/Selling/Products/Discover Product/List/Division",
  ...DISCOVER_PRODUCTS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const chipOf = (canvas: ReturnType<typeof within>, d: string) => canvas.getByTestId(`discover-division-${d}`);
const lastDivision = () => productDiscoverCalls.at(-1)?.division;
const shownIds = (canvas: ReturnType<typeof within>) =>
  cards(canvas).map((el: HTMLElement) => el.dataset.testid!.replace("discover-card-", ""));
// The Riset products: a research team's MARKED ones — Gula (Kenanga), 701 and 702 (Anggrek); never Tepung, marked in a
// team that is not a research team.
const RISET_CODES = liveProducts()
  .filter((p) => p.research === true && (p.teamId === 13n || p.teamId === 15n))
  .map((p) => p.productCode);

/** SEMUA FIRST, THEN THE THREE WITH THEIR ICONS — and while NO team is a priority team, Discover opens on Semua: an empty
 * Prioritas is no place to open. The request asks no division; the division is no filter, so Hapus Filter is not there. */
export const SemuaWhenNoTeamIsPriority: Story = {
  name: "Semua first — chosen while no team is priority",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId(`discover-card-${KOPI.productCode}`, {}, { timeout: 4000 });

    const row = within(canvas.getByTestId("discover-division"));
    await expect(row.getAllByRole("button").map((b) => b.dataset.testid)).toEqual([
      "discover-division-all",
      "discover-division-priority",
      "discover-division-research",
      "discover-division-general",
    ]);
    // Semua carries no icon; each division its badge's (a-filter-chip-wears-its-badges-icon).
    await expect(chipOf(canvas, "all").querySelector("svg")).toBeNull();
    for (const d of ["priority", "research", "general"]) {
      await expect(chipOf(canvas, d).querySelector("svg")).not.toBeNull();
    }

    await expect(chipOf(canvas, "all")).toHaveAttribute("aria-pressed", "true");
    await expect(lastDivision()).toBe(ProductDivision.UNSPECIFIED);
    await expect(canvas.getByTestId("discover-count")).toHaveTextContent(`${products.length}`);
    await expect(canvas.queryByTestId("discover-filter-panel-clear")).toBeNull();
  },
};

/** DISCOVER OPENS ON PRIORITAS while a team is a priority team (owner: *"secara default di tampilkan yang prioritas
 * semua"*) — only that team's products, asked of the server; another chip is a change Hapus Filter takes back — to
 * Prioritas, and the URL names no division again. */
export const PriorityIsWhereItOpens: Story = {
  name: "Opens on Priority",
  render: () => <AtDiscover />,
  parameters: { dataRouter: true },
  beforeEach: withAPriorityTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId(`discover-card-${GULA.productCode}`, {}, { timeout: 4000 });

    await expect(chipOf(canvas, "priority")).toHaveAttribute("aria-pressed", "true");
    await expect(productDiscoverCalls[0]!.division).toBe(ProductDivision.PRIORITY);
    await expect(shownIds(canvas)).toEqual([GULA.productCode]);
    await expect(canvas.queryByTestId("discover-filter-panel-clear")).toBeNull();

    await userEvent.click(chipOf(canvas, "research"));
    await expect(chipOf(canvas, "research")).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(await canvas.findByTestId("discover-filter-panel-clear"));
    await waitFor(() => expect(chipOf(canvas, "priority")).toHaveAttribute("aria-pressed", "true"));
    await waitFor(() => expect(lastDivision()).toBe(ProductDivision.PRIORITY));
    await waitFor(() => expect(canvas.getByTestId("location-search").textContent).not.toContain("division="));
  },
};

/** EVERY CHIP IS REAL — each sends its division and the grid narrows to it: Riset is a research team's MARKED products
 * (Gula, and Toko Anggrek's two — never Tepung, marked in a team that is not one), Umum everything that is neither, Semua
 * the whole catalogue, Prioritas the priority team's. Gula is under both Prioritas and Riset. */
export const EachChipSendsItsDivision: Story = {
  name: "Each chip sends its division",
  beforeEach: withAPriorityTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId(`discover-card-${GULA.productCode}`, {}, { timeout: 4000 });
    await expect(RISET_CODES).toHaveLength(3);

    await userEvent.click(chipOf(canvas, "research"));
    await waitFor(() => expect(lastDivision()).toBe(ProductDivision.RESEARCH));
    await waitFor(() => expect(shownIds(canvas).sort()).toEqual([...RISET_CODES].sort()));
    await expect(shownIds(canvas)).not.toContain("SKU-TEPUNG-1K");

    await userEvent.click(chipOf(canvas, "general"));
    await waitFor(() => expect(lastDivision()).toBe(ProductDivision.GENERAL));
    // Everything that is neither: the catalogue less Gula (Prioritas and Riset) and the two Riset — 3 out.
    await waitFor(() => expect(canvas.getByTestId("discover-count")).toHaveTextContent(`${products.length - 3}`));
    await expect(shownIds(canvas)).toContain(KOPI.productCode);
    for (const code of RISET_CODES) {
      await expect(shownIds(canvas)).not.toContain(code);
    }

    await userEvent.click(chipOf(canvas, "all"));
    await waitFor(() => expect(lastDivision()).toBe(ProductDivision.UNSPECIFIED));
    await waitFor(() => expect(canvas.getByTestId("discover-count")).toHaveTextContent(`${products.length}`));

    await userEvent.click(chipOf(canvas, "priority"));
    await waitFor(() => expect(lastDivision()).toBe(ProductDivision.PRIORITY));
    await waitFor(() => expect(shownIds(canvas)).toEqual([GULA.productCode]));
  },
};

/** HAPUS FILTER PUTS THE DEFAULT BACK — with no priority team that is Semua: a picked Riset counts as a filter, and
 * Hapus Filter takes it back to Semua, the whole catalogue, with no division in the URL. */
export const HapusFilterGoesBackToTheDefault: Story = {
  name: "Hapus Filter back to the default",
  render: () => <AtDiscover />,
  parameters: { dataRouter: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId(`discover-card-${KOPI.productCode}`, {}, { timeout: 4000 });

    await userEvent.click(chipOf(canvas, "research"));
    await waitFor(() => expect(canvas.getByTestId("location-search").textContent).toContain("division=research"));
    await userEvent.click(await canvas.findByTestId("discover-filter-panel-clear"));

    await waitFor(() => expect(chipOf(canvas, "all")).toHaveAttribute("aria-pressed", "true"));
    await waitFor(() => expect(lastDivision()).toBe(ProductDivision.UNSPECIFIED));
    await waitFor(() => expect(canvas.getByTestId("discover-count")).toHaveTextContent(`${products.length}`));
    await waitFor(() => expect(canvas.getByTestId("location-search").textContent).not.toContain("division="));
    await expect(canvas.queryByTestId("discover-filter-panel-clear")).toBeNull();
  },
};

// Built once, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
const AtPrioritas = AtDiscoverWith("/products/discover?division=priority");

/** A PRIORITAS IN THE URL STAYS PRIORITAS — even when no team is a priority team: the link asked for it. The grid is
 * empty and says nothing matches; the pick differs from the default (Semua), so Hapus Filter takes it back. */
export const AnExplicitPrioritasStays: Story = {
  name: "?division=priority stays Prioritas",
  render: () => <AtPrioritas />,
  parameters: { dataRouter: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("discover-none-match", {}, { timeout: 4000 });

    await expect(chipOf(canvas, "priority")).toHaveAttribute("aria-pressed", "true");
    await expect(lastDivision()).toBe(ProductDivision.PRIORITY);

    await userEvent.click(await canvas.findByTestId("discover-filter-panel-clear"));
    await waitFor(() => expect(chipOf(canvas, "all")).toHaveAttribute("aria-pressed", "true"));
    await canvas.findByTestId(`discover-card-${KOPI.productCode}`, {}, { timeout: 4000 });
  },
};

// The priority-team read held back, and every empty-grid hint that ever appeared on the page while it was.
let teamsHeld: HeldRpc | undefined;
let flashed: string[] = [];

/** THE GRID WAITS FOR BOTH READS — the default's (which teams are priority) goes out BESIDE the grid's, never before it:
 * the grid asks Prioritas at once. While the default is unknown the skeleton stays, so a page with no priority team never
 * flashes an empty Prioritas; once it answers none, the grid asks Semua and shows the whole catalogue. */
export const TheGridWaitsForTheDefault: Story = {
  name: "No empty-Prioritas flash",
  beforeEach: () => {
    flashed = [];
    teamsHeld = holdRpc(teamClient, "teamList");
    const seen = new MutationObserver(() => {
      for (const id of ["discover-none-match", "discover-empty"]) {
        if (document.querySelector(`[data-testid="${id}"]`)) flashed.push(id);
      }
    });
    seen.observe(document.body, { childList: true, subtree: true });

    return () => {
      seen.disconnect();
      teamsHeld?.restore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The grid's read is out while the priority-team read is still held — in parallel, asking Prioritas.
    await waitFor(() => expect(productDiscoverCalls.length).toBeGreaterThan(0), { timeout: 4000 });
    await expect(productDiscoverCalls[0]!.division).toBe(ProductDivision.PRIORITY);
    // It has answered (nothing — no team is priority), and still the skeleton holds the grid's place.
    await new Promise((resolve) => setTimeout(resolve, 300));
    await expect(canvas.getByTestId("discover-loading")).toBeInTheDocument();
    await expect(canvas.queryByTestId("discover-grid")).toBeNull();

    teamsHeld?.release();
    await canvas.findByTestId(`discover-card-${KOPI.productCode}`, {}, { timeout: 4000 });
    await expect(lastDivision()).toBe(ProductDivision.UNSPECIFIED);
    await expect(chipOf(canvas, "all")).toHaveAttribute("aria-pressed", "true");
    await expect(flashed).toEqual([]);
  },
};

/** ON A PHONE the chips are one row that scrolls sideways, Semua first — the page itself never wider than the screen. */
export const OnAPhone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile2" } },
  beforeEach: withAPriorityTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId(`discover-card-${GULA.productCode}`, {}, { timeout: 4000 });

    const row = canvas.getByTestId("discover-division");
    await expect(within(row).getAllByRole("button")[0]).toHaveAttribute("data-testid", "discover-division-all");
    await expect(chipOf(canvas, "priority")).toHaveAttribute("aria-pressed", "true");
    // One row: every chip on the first chip's line.
    const tops = within(row)
      .getAllByRole("button")
      .map((b) => Math.round(b.getBoundingClientRect().top));
    await expect(new Set(tops).size).toBe(1);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
