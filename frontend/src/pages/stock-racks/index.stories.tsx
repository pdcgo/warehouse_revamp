import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, LocationProbe, marker, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { STOCK_TEAM, STOCK_WAREHOUSE } from "../../../.storybook/stockFixtures";
import { buttonDialogGivesTheFocusBack, openRowSheet } from "../../components/chrome/rowMenuStory";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { StockRacksPage } from "./index";

// ⚠ PROTOTYPE for design_accept — stock_thoni's racks (docs/business/stock_thoni/rack_flow.md), served by stock_service's
// RackService, which only .storybook/stockStub.ts answers. Gudang Pusat (11): A-01 holds 60, A-02 holds 38 good + 2 broken,
// B-01 holds 29 — all from restock 603's placement; A-03, B-02 and A-1 are empty. Gudang Cabang's A-01 (511) never shows.

function standingIn(teamId: bigint, role: Role) {
  return () => {
    asTeam(teamId)();
    asRole(role)();
  };
}

const meta = {
  title: "Pages/Stock/Racks",
  component: StockRacksPage,
  parameters: { signedIn: true },
  beforeEach: standingIn(STOCK_WAREHOUSE, Role.WAREHOUSE_ADMIN),
} satisfies Meta<typeof StockRacksPage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("rack-row-501", {}, { timeout: 4000 });
  return canvas;
}

const rowIds = (canvas: ReturnType<typeof within>) =>
  canvas.getAllByTestId(/^rack-row-\d+$/).map((el: HTMLElement) => el.getAttribute("data-testid")!.replace("rack-row-", ""));

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // Another warehouse's rack of the same name is never here (nama-rak-unik-per-gudang is per warehouse).
    await expect(canvas.queryByTestId("rack-row-511")).toBeNull();
    // An empty rack says so under its name; one holding something does not.
    await expect(canvas.getByTestId("rack-empty-505")).toBeVisible();
    await expect(canvas.queryByTestId("rack-empty-501")).toBeNull();
  },
};

// A phone reads each rack as a block — its name, then what it holds as one line; the sort moves to the filter sheet.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(within(canvas.getByTestId("racks-table")).queryAllByRole("columnheader")).toHaveLength(0);
    await expect(canvas.getByTestId("rack-holds-502")).toHaveTextContent("1 SKU · 40 units");
    await expect(canvas.getByTestId("rack-holds-505")).toHaveTextContent("0 SKUs · 0 units");
    await expect(canvas.getByTestId("rack-empty-505")).toHaveTextContent("Empty");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    // Its acts are a sheet from the block's ⋯.
    const sheet = await openRowSheet(canvas.getByTestId("rack-actions-501"), "rack-row-menu-501");
    for (const act of ["adjust", "move", "edit"]) await expect(within(sheet).getByTestId(`${act}-rack-501`)).toBeVisible();
  },
};

// A staff member searches racks but never adds or renames one (only the warehouse admin does).
export const StaffOnlySearches: Story = {
  beforeEach: standingIn(STOCK_WAREHOUSE, Role.WAREHOUSE_STAFF),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("open-create-rack")).toBeNull();
    // Nor adjusts its stock (rusak-dan-hilang-di-gudang-hanya-admin). The three buttons stay, theirs greyed.
    await expect(canvas.getByTestId("adjust-rack-501")).toBeDisabled();
    await expect(canvas.getByTestId("move-rack-501")).toBeEnabled();
    await expect(canvas.getByTestId("edit-rack-501")).toBeDisabled();
    // A greyed button says its name, and why.
    await userEvent.hover(canvas.getByTestId("adjust-rack-501").parentElement!);
    await expect(await screen.findByRole("tooltip")).toHaveTextContent("Adjust · warehouse admin only");
  },
};

const Routed = routedPage([{ path: "/stock/racks", element: <StockRacksPage /> }, marker("/stock/racks/:rackId", "at-rack")], "/stock/racks");

const Narrowed = routedPage(
  [{ path: "/stock/racks", element: <><StockRacksPage /><LocationProbe hidden /></> }],
  "/stock/racks?q=A-0&sort=skuSum:asc",
);

// a-lists-filters-live-in-the-url: Back from a rack finds the list as it was left.
export const FiltersLiveInTheUrl: Story = {
  parameters: { dataRouter: true },
  render: () => <Narrowed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(rowIds(canvas)).toEqual(["503", "502", "501"]));
    await userEvent.click(canvas.getByText("Empty racks only"));
    await waitFor(() => expect(rowIds(canvas)).toEqual(["503"]));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("empty=1"));
  },
};

// A row opens the rack's own page — for a staff member too; its buttons, greyed ones included, do not.
export const ARowOpensTheRack: Story = {
  parameters: { dataRouter: true },
  beforeEach: standingIn(STOCK_WAREHOUSE, Role.WAREHOUSE_STAFF),
  render: () => <Routed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("edit-rack-501").parentElement!);
    await userEvent.click(canvas.getByTestId("move-rack-501"));
    await expect(await screen.findByTestId("move-rack-dialog")).toBeInTheDocument();
    await expect(canvas.queryByTestId("at-rack")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("move-rack-dialog")).toBeNull());
    await userEvent.click(canvas.getByTestId("rack-sku-sum-501"));
    await expect(await canvas.findByTestId("at-rack")).toBeVisible();
  },
};

// Racks belong to a warehouse — a selling team is told so instead of shown an empty list.
export const ASellingTeamHasNoRacks: Story = {
  beforeEach: standingIn(STOCK_TEAM, Role.SELLING_OWNER),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId("racks-warehouse-only");
  },
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// isi-rak-menjumlah-baik-dan-rusak: A-02 holds 38 good and 2 broken — it shows 40.
export const BrokenUnitsCountOnTheirRack: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("rack-sku-sum-502")).toHaveTextContent("40");
    await expect(canvas.getByTestId("rack-sku-count-502")).toHaveTextContent("1");
  },
};

// "Hanya rak kosong": the three empty racks, nothing else.
export const EmptyOnlyFindsTheEmptyRacks: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByText("Empty racks only"));
    await waitFor(() => expect(canvas.queryByTestId("rack-row-501")).toBeNull());
    await expect(rowIds(canvas).sort()).toEqual(["503", "505", "506"]);
  },
};

// Sorted by units, the fullest rack comes first; ties end on id (urutan-rak-diakhiri-id).
export const SortByUnitsPutsTheFullestFirst: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("rack-sort-sku-sum"));
    await waitFor(() => expect(rowIds(canvas).slice(0, 3)).toEqual(["501", "502", "504"]));
  },
};

// nama-rak-unik-per-gudang: "a-01" is A-01 whatever its case — refused, and the form says why.
export const ANameIsUniqueInItsWarehouse: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("open-create-rack"));

    const name = await screen.findByTestId("rack-name");
    await waitFor(() => expect(name).toBeVisible());
    await userEvent.type(name, "a-01", { delay: 40 });
    await userEvent.click(screen.getByTestId("submit-rack"));

    await expect(await screen.findByTestId("rack-form-error")).toHaveTextContent("already exists");
  },
};

export const ANewRackAppears: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("open-create-rack"));

    const name = await screen.findByTestId("rack-name");
    await waitFor(() => expect(name).toBeVisible());
    await userEvent.type(name, "C-01", { delay: 40 });
    await userEvent.click(screen.getByTestId("submit-rack"));

    await waitFor(() => expect(canvas.getByText("C-01")).toBeVisible());
  },
};

// Renaming keeps the rack — what it holds stays with it.
export const RenamingKeepsWhatItHolds: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("edit-rack-502"));

    const name = await screen.findByTestId("rack-name");
    await waitFor(() => expect(name).toBeVisible());
    await userEvent.clear(name);
    await userEvent.type(name, "A-02-ATAS", { delay: 40 });
    await userEvent.click(screen.getByTestId("submit-rack"));

    const row = canvas.getByTestId("rack-row-502");
    await waitFor(() => expect(row).toHaveTextContent("A-02-ATAS"));
    await expect(canvas.getByTestId("rack-sku-sum-502")).toHaveTextContent("40");
  },
};

// The admin adjusts any rack, an empty one too: goods are found there.
export const AdminAdjustsAnyRack: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await buttonDialogGivesTheFocusBack(canvas.getByTestId("adjust-rack-505"));
  },
};

// Any member moves goods off a rack that holds some — staff too; an empty rack has nothing to move.
export const StaffMovesGoods: Story = {
  beforeEach: standingIn(STOCK_WAREHOUSE, Role.WAREHOUSE_STAFF),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("move-rack-505")).toBeDisabled();
    await buttonDialogGivesTheFocusBack(canvas.getByTestId("move-rack-501"));
  },
};
