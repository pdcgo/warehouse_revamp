import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, inTabTitleFrame, marker, routedPage, tabTitleIs } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { STOCK_TEAM, STOCK_WAREHOUSE } from "../../../.storybook/stockFixtures";
import { allProducts } from "../../../.storybook/productStub";
import { crowdStockRack, fillStockRack } from "../../../.storybook/stockStub";
import { layerHears, pickOption } from "../../components/chrome/layerStory";
import { typeNumber } from "../../components/inputs/numberInputStory";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { StockRackDetailPage } from "./index";

// A rack's own page (docs/business/stock_thoni/rack_flow.md), its reads played by .storybook/stockStub.ts. A-01 (501) after `fillStockRack`: 87 + 18 + 45 + 39 good,
// 3 + 1 broken, from restocks 603, 607 and 608.

const at = (rackId: number | string) =>
  routedPage(
    [
      { path: "/stock/racks/:rackId", element: <StockRackDetailPage /> },
      marker("/stock/racks", "at-racks"),
      marker("/stock/restock/:txId", "at-restock"),
    ],
    `/stock/racks/${rackId}`,
  );

const Full = at(501);
const Empty = at(506);
const Foreign = at(511);
const KAOS = allProducts().find((p) => p.id === 700n)!.productCode;

const as = (teamId: bigint, role: Role) => () => {
  asTeam(teamId)();
  asRole(role)();
  fillStockRack();
};

const meta = {
  title: "Pages/Stock/Rack Detail",
  component: Full,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: as(STOCK_WAREHOUSE, Role.WAREHOUSE_ADMIN),
} satisfies Meta<typeof Full>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("rack-shelf", {}, { timeout: 4000 });
  await canvas.findByTestId("rack-history", {}, { timeout: 4000 });
  return canvas;
}

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("rack-detail-name")).toHaveTextContent("A-01");
    await expect(canvas.getByTestId("rack-figure-skuCount")).toHaveTextContent("4");
    await expect(canvas.getByTestId("rack-figure-good")).toHaveTextContent("189");
    await expect(canvas.getByTestId("rack-figure-broken")).toHaveTextContent("4");
    await expect(canvas.getByTestId("rack-figure-total")).toHaveTextContent("193");
    // Good leads the strip.
    await expect(canvas.getByTestId("rack-figures").firstElementChild).toBe(canvas.getByTestId("rack-figure-card-good"));
    await expect(canvas.getByTestId("rack-figure-card-good")).toHaveAttribute("data-emphasis");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await tabTitleIs("A-01 · PDC Warehouse");
  },
};

// Eleven products, ten a page: losing the only one on page 2 steps back to page 1 — the rack is not empty.
let crowd: string[] = [];
export const AnEmptiedPageStepsBack: Story = {
  beforeEach: () => {
    crowd = crowdStockRack();
  },
  render: () => <Empty />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-shelf", {}, { timeout: 4000 });
    const shelf = within(canvas.getByTestId("rack-detail-shelf"));
    const size = shelf.getByTestId("rack-shelf-pager-size");
    await userEvent.click(size);
    await pickOption(size, await shelf.findByRole("option", { name: "10", hidden: false }));
    await userEvent.click(await shelf.findByTestId("rack-shelf-pager-page-2"));
    await waitFor(() => expect(shelf.getByText(crowd[10]!)).toBeVisible());

    await userEvent.click(canvas.getByTestId("rack-detail-adjust"));
    const dialog = await screen.findByTestId("adjust-stock-dialog", {}, { timeout: 4000 });
    await layerHears(dialog);
    const d = within(dialog);
    await userEvent.click(d.getByTestId("adjust-kind-lost"));
    const count = await d.findByTestId(`adjust-count-${crowd[10]}`);
    await typeNumber(count.matches("input") ? count : within(count).getByRole("spinbutton"), "1");
    await waitFor(() => expect(d.getByTestId("submit-adjust")).toBeEnabled());
    await userEvent.click(d.getByTestId("submit-adjust"));
    const asked = await screen.findByRole("alertdialog");
    await layerHears(asked);
    await userEvent.click(within(asked).getByTestId("confirm-action"));

    await waitFor(() => expect(shelf.getByText(crowd[0]!)).toBeInTheDocument());
    await expect(shelf.queryByTestId("rack-shelf-empty")).toBeNull();
  },
};

// The section nav is one row over the sections on a desktop too, and a jump lands clear of it.
export const TheNavIsOneRow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const row = canvas.getByTestId("rack-detail-nav");
    const tops = ["shelf", "info", "history"].map((k) => within(row).getByTestId(`section-nav-${k}`).getBoundingClientRect().top);
    await expect(new Set(tops).size).toBe(1);

    await userEvent.click(within(row).getByTestId("section-nav-history"));
    await waitFor(() => {
      const top = canvas.getByTestId("rack-detail-history").getBoundingClientRect().top;
      expect(top).toBeGreaterThanOrEqual(row.getBoundingClientRect().bottom);
      expect(window.scrollY).toBeGreaterThan(0);
    });
    await expect(within(row).getByTestId("section-nav-history")).toHaveAttribute("aria-current", "location");
  },
};

export const Mobile: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(within(canvas.getByTestId("rack-shelf")).queryAllByRole("columnheader")).toHaveLength(0);
    await userEvent.click(canvas.getByTestId("rack-shelf-toggle-700"));
    await expect(await canvas.findByTestId("rack-arrivals-700")).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

export const EmptyRack: Story = {
  render: () => <Empty />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-shelf-empty", {}, { timeout: 4000 });
    await canvas.findByTestId("rack-history-empty");
    // Nothing to move, but goods may be found here.
    await expect(canvas.getByTestId("rack-detail-move")).toBeDisabled();
    await expect(canvas.getByTestId("rack-detail-adjust")).toBeEnabled();
  },
};

// ── The rules ───────────────────────────────────────────────────────────────────────────────────

// A product's row opens on the restocks its units came in with, the oldest first.
export const ArrivalsOldestFirst: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("rack-arrivals-700")).toBeNull();

    // The button and the row are one control: a click on either toggles once.
    await userEvent.click(canvas.getByTestId("rack-shelf-toggle-700"));
    const arrivals = await canvas.findByTestId("rack-arrivals-700");
    const rows = within(arrivals).getAllByTestId(/^rack-arrival-\d+$/);
    await expect(rows.map((r) => r.getAttribute("data-testid"))).toEqual(["rack-arrival-603", "rack-arrival-608"]);
    // 60 put away, 4 lost, 1 found again.
    await expect(rows[0]).toHaveTextContent("57 good");
    await expect(rows[1]).toHaveTextContent("30 good");

    await userEvent.click(canvas.getByTestId("rack-shelf-row-700"));
    await waitFor(() => expect(canvas.queryByTestId("rack-arrivals-700")).toBeNull());
  },
};

export const ArrivalOpensItsRestock: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("rack-shelf-toggle-700"));
    await userEvent.click(within(await canvas.findByTestId("rack-arrival-603")).getByRole("link"));
    await canvas.findByTestId("at-restock");
  },
};

export const SearchTheShelf: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.type(canvas.getByTestId("rack-shelf-search"), "kecap", { delay: 40 });
    await waitFor(() => expect(canvas.queryByTestId("rack-shelf-row-700")).toBeNull(), { timeout: 4000 });
    await expect(canvas.getByTestId("rack-shelf-row-76")).toBeVisible();

    await userEvent.type(canvas.getByTestId("rack-shelf-search"), "zzz", { delay: 40 });
    await canvas.findByTestId("rack-shelf-none", {}, { timeout: 4000 });
  },
};

// Newest first, each with what it did to the good and to the broken units.
export const HistorySaysWhy: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const row = (i: number) => canvas.getByTestId(`rack-history-row-${i}`);
    await expect(row(0)).toHaveTextContent(/Found.*\+1/);
    // Broken and left on this rack: good down, broken up.
    await expect(row(1)).toHaveTextContent(/Broken.*−1.*\+1/);
    // Broken and put on another rack: this one only loses a good unit.
    await expect(row(2)).toHaveTextContent(/Broken.*to B-02.*−2/);
    await expect(row(3)).toHaveTextContent(/Lost.*Tidak ada saat dicek.*−4/);
    await expect(row(4)).toHaveTextContent(/Moved out.*to B-01.*−10/);

    await userEvent.click(canvas.getByRole("button", { name: "Rack Moves" }));
    await waitFor(() => expect(canvas.getAllByTestId(/^rack-history-row-/)).toHaveLength(1), { timeout: 4000 });
  },
};

// The other rack's name opens that rack, where the same move reads from the other side.
export const TheOtherRacksSide: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(within(canvas.getByTestId("rack-history-row-4")).getByRole("link", { name: "B-01" }));
    await waitFor(() => expect(canvas.getByTestId("rack-detail-name")).toHaveTextContent("B-01"), { timeout: 4000 });
    await expect(await canvas.findByTestId("rack-history-row-0")).toHaveTextContent(/Moved in.*from A-01.*\+10/);
  },
};

// A write from the page is read back by the page: the figures and a new line on top of the history.
export const AdjustIsReadBack: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("rack-detail-adjust"));
    const dialog = await screen.findByTestId("adjust-stock-dialog", {}, { timeout: 4000 });
    await layerHears(dialog);
    const d = within(dialog);
    await userEvent.click(d.getByTestId("adjust-kind-lost"));
    const count = await d.findByTestId(`adjust-count-${KAOS}`);
    await typeNumber(count.matches("input") ? count : within(count).getByRole("spinbutton"), "5");
    await waitFor(() => expect(d.getByTestId("submit-adjust")).toBeEnabled());
    await userEvent.click(d.getByTestId("submit-adjust"));
    const asked = await screen.findByRole("alertdialog");
    await layerHears(asked);
    await userEvent.click(within(asked).getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("rack-figure-good")).toHaveTextContent("184"), { timeout: 4000 });
    await waitFor(() => expect(canvas.getByTestId("rack-history-row-0")).toHaveTextContent(/Lost.*−5/), { timeout: 4000 });
  },
};

// Every member opens it; staff move goods, and only the admin adjusts or renames.
export const StaffOnlyMoves: Story = {
  beforeEach: as(STOCK_WAREHOUSE, Role.WAREHOUSE_STAFF),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("rack-detail-move")).toBeEnabled();
    await expect(canvas.getByTestId("rack-detail-adjust")).toBeDisabled();
    await expect(canvas.getByTestId("rack-detail-edit")).toBeDisabled();
  },
};

// No price and no supplier: they are the selling team's purchase.
export const NeverShowsTheGoodsValue: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("rack-shelf-toggle-700"));
    await canvas.findByTestId("rack-arrivals-700");
    await expect(canvas.getByTestId("rack-detail-page")).not.toHaveTextContent("Rp");
  },
};

// Another warehouse's rack is not found — and back goes to the list.
export const AnotherWarehousesRack: Story = {
  render: () => <Foreign />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId("rack-detail-error", {}, { timeout: 4000 })).toHaveTextContent("No such rack");
    await userEvent.click(canvas.getByTestId("rack-detail-back"));
    await canvas.findByTestId("at-racks");
  },
};

export const ASellingTeamHasNoRacks: Story = {
  beforeEach: as(STOCK_TEAM, Role.SELLING_OWNER),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId("rack-warehouse-only");
  },
};
