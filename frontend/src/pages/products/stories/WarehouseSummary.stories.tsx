import type { Decorator, Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, besideTheOpenSidebar } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { warehouseStockHeldForStory, warehouseStockScenario } from "../../../../.storybook/warehouseStockListStub";
import { PRODUCT_TAG } from "../../../../.storybook/productTagScenario";
import { WarehouseStockListDataType } from "../../../gen/warehouse/inventory/v1/inventory_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { searchTeamCode } from "../../../components/teams/teamSearchStory";
import { formatRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import { At, PRODUCTS_META } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// PRODUCTS — a WAREHOUSE's Products in the SELLING SHAPE (#446, the-warehouse-product-pages-take-the-selling-shape —
// accepted, with the picture in the list): the part of the screen above the rows. The three summary cards over the WHOLE
// narrowed list (products held · how many at 0, units on hand, stock value — the read's own `totals`), and the app's
// filter strip: the search filling it, the owner team (one selling team, `?owner=`), the tags, Reset at its end. The rows
// themselves are features/inventory/WarehouseStockList.stories.tsx; the page's other parts ./Warehouse*.stories.tsx.
//
// Gudang Pusat (11), as warehouseStockListStub.ts answers it: 7 products, 3 at 0, 30 pcs, Rp 898.000 —
//   Toko Melati  Beras (8)   ·  Toko Kenanga  Gula (12)  ·  Toko Anggrek  the Minyak and Tepung packs (6 + 4, three at 0)

function asGudangPusatAdmin() {
  asTeam(11n)();
  asRole(Role.WAREHOUSE_ADMIN)();
}

/**
 * The page beside the open sidebar's width on a desktop (as the app draws it); a phone has no sidebar. A story's
 * `screenWidth` parameter draws the sidebar and the page inside a screen that wide (a 1024 screen), whatever the viewport.
 */
const besideTheSidebarOnADesktop: Decorator = (Story, context) => {
  if (String(context.globals.viewport?.value ?? "").startsWith("mobile")) return <Story />;

  const width = context.parameters.screenWidth as string | undefined;

  return width ? (
    <Box w={width} data-testid="story-screen">
      {besideTheOpenSidebar(Story, context)}
    </Box>
  ) : (
    besideTheOpenSidebar(Story, context)
  );
};

const meta = {
  title: "Pages/Warehouse/Products/Summary and filters",
  ...PRODUCTS_META,
  decorators: [besideTheSidebarOnADesktop],
  globals: testsAt("desktop1440"),
  beforeEach: asGudangPusatAdmin,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const GUDANG_PUSAT = ["SKU-BERAS-5K", "SKU-GULA-1K", "SL-03-ANG-002", "SL-03-ANG-001-L", "SL-03-ANG-001", "SL-03-ANG-004", "SL-03-ANG-003"];

const held = (canvas: ReturnType<typeof within>) =>
  canvas.queryAllByTestId(/^stock-row-/).map((el: HTMLElement) => el.dataset.testid!.replace("stock-row-", ""));

async function heldLoaded(canvasElement: HTMLElement, first = "stock-row-SKU-BERAS-5K") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(first, {}, { timeout: 5000 });
  return canvas;
}

const lastAsk = () => warehouseStockScenario.requests.at(-1)!;

/**
 * THE CARDS AT 1440, beside the open sidebar — over every product held, the ones at 0 too: Products leads (lit) with how
 * many are at 0 under it, then the units and their value. The strip: the search, the owner, the tags, Reset — there from
 * the start, off while nothing narrows. One read carries it all, the reprint count too.
 */
export const TheCardsOverTheWholeList: Story = {
  name: "1440 — the cards and the strip",
  globals: { viewport: { value: "desktop1440" } },
  play: async ({ canvasElement }) => {
    const canvas = await heldLoaded(canvasElement);

    await expect(held(canvas)).toEqual(GUDANG_PUSAT);
    await expect(canvas.getByTestId("inventory-stat-products-value")).toHaveTextContent("7");
    await expect(canvas.getByTestId("inventory-stat-products")).toHaveTextContent("3 at 0");
    await expect(canvas.getByTestId("inventory-stat-products")).toHaveAttribute("data-emphasis", "true");
    await expect(canvas.getByTestId("inventory-stat-units-value")).toHaveTextContent("30 pcs");
    await expect(canvas.getByTestId("inventory-stat-value-value")).toHaveTextContent(formatRupiah(898_000));

    await expect(canvas.getByTestId("inventory-search")).toBeVisible();
    await expect(canvas.getByTestId("inventory-owner-filter")).toBeVisible();
    await expect(canvas.getByTestId("inventory-tag-filter")).toBeVisible();
    await expect(canvas.getByTestId("inventory-filter-clear")).toBeDisabled();

    // The reprint entry as before, on the same read.
    await expect(canvas.getByTestId("open-reprint-labels")).toBeVisible();
    await expect(lastAsk().dataRequest).toEqual(
      expect.arrayContaining([WarehouseStockListDataType.FIGURES, WarehouseStockListDataType.TOTALS, WarehouseStockListDataType.REPRINT_WAITING]),
    );
  },
};

/**
 * OVER THE WHOLE LIST, NEVER THE PAGE: with 22 products held a page shows 20 — and the cards still count all 22, their
 * units and their value (the read's `totals`, not a sum of the rows on screen).
 */
export const TheCardsCountTheWholeListNotThePage: Story = {
  name: "The cards count the whole list, not the page",
  beforeEach: () =>
    warehouseStockHeldForStory(
      11n,
      ...Array.from({ length: 15 }, (_, i) => ({ productId: BigInt(706 + i), onHand: 1n })),
    ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(held(canvas)).toHaveLength(20), { timeout: 5000 });
    await expect(canvas.getByTestId("inventory-stat-products-value")).toHaveTextContent("22");
    await expect(canvas.getByTestId("inventory-stat-units-value")).toHaveTextContent("45 pcs");
    await expect(canvas.getByTestId("inventory-stat-value-value")).toHaveTextContent(formatRupiah(913_000));
  },
};

/**
 * FILTERED — the owner team and a tag at once (`?owner=15&tag=803`, Toko Anggrek + Laris): the rows narrow, and so do
 * the cards, which count the narrowed list. The owner reads by its name; Reset is on; the server is asked for both.
 */
const FilteredPage = At(`/products?owner=15&tag=${PRODUCT_TAG.laris}`);

export const FilteredByOwnerAndTag: Story = {
  name: "Filtered — owner and tag",
  render: () => <FilteredPage />,
  play: async ({ canvasElement }) => {
    const canvas = await heldLoaded(canvasElement, "stock-row-SL-03-ANG-001");

    await waitFor(() => expect(held(canvas)).toEqual(["SL-03-ANG-001"]));
    await expect(canvas.getByTestId("inventory-stat-products-value")).toHaveTextContent("1");
    await expect(canvas.getByTestId("inventory-stat-units-value")).toHaveTextContent("6 pcs");
    await expect(canvas.getByTestId("inventory-stat-value-value")).toHaveTextContent(formatRupiah(186_000));
    await expect(canvas.getByTestId("inventory-filter-clear")).toBeEnabled();
    await waitFor(() => expect(within(canvas.getByTestId("inventory-owner-filter")).getByRole("combobox")).toHaveValue("Toko Anggrek"));

    await expect(lastAsk().filter?.ownerTeamId).toBe(15n);
    await expect(lastAsk().filter?.tagIds).toEqual([PRODUCT_TAG.laris]);
  },
};

/** PICKING AN OWNER narrows on the server, kept in the address (`?owner=13`) — Toko Kenanga's Gula alone, the cards too. */
export const PickingAnOwnerNarrows: Story = {
  name: "Picking an owner narrows",
  play: async ({ canvasElement }) => {
    const canvas = await heldLoaded(canvasElement);
    const field = canvas.getByTestId("inventory-owner-filter");

    // The code in one go, then the list narrowed to Toko Kenanga (searchTeamCode: typed key by key, the box can drop a
    // key on a loaded PC and match nothing). TeamSelect portals, so its option is on the screen.
    await searchTeamCode(within(field).getByRole("combobox"), "SL-02");
    const option = screen.getByTestId("team-select-option-SL-02");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(held(canvas)).toEqual(["SKU-GULA-1K"]), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("owner=13"), { timeout: 5000 });
    await expect(canvas.getByTestId("inventory-stat-products-value")).toHaveTextContent("1");
    await expect(canvas.getByTestId("inventory-stat-value-value")).toHaveTextContent(formatRupiah(156_000));
    await expect(lastAsk().filter?.ownerTeamId).toBe(13n);
  },
};

/** A FILTER THAT MATCHES NOTHING — the empty hint with its way back; the cards say 0. */
const NoMatchPage = At("/products?q=sabun&owner=13");

export const NothingMatches: Story = {
  name: "Filtered — nothing matches",
  render: () => <NoMatchPage />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("inventory-none-match", {}, { timeout: 5000 });

    await expect(canvas.getByTestId("inventory-stat-products-value")).toHaveTextContent("0");
    await expect(canvas.getByTestId("inventory-stat-units-value")).toHaveTextContent("0 pcs");
    await expect(canvas.getByTestId("inventory-stat-value-value")).toHaveTextContent(formatRupiah(0));
    await expect(held(canvas)).toHaveLength(0);
  },
};

/** RESET clears all three — the search, the owner and the tags — and the whole list is back. */
const AllFilteredPage = At(`/products?q=minyak&owner=15&tag=${PRODUCT_TAG.laris}`);

export const ResetClearsEveryFilter: Story = {
  name: "Reset clears every filter",
  render: () => <AllFilteredPage />,
  play: async ({ canvasElement }) => {
    const canvas = await heldLoaded(canvasElement, "stock-row-SL-03-ANG-001");

    await userEvent.click(canvas.getByTestId("inventory-filter-clear"));
    await waitFor(() => expect(held(canvas)).toEqual(GUDANG_PUSAT), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(/^$/), { timeout: 5000 });
    await expect(canvas.getByTestId("inventory-stat-products-value")).toHaveTextContent("7");
    await expect(lastAsk().filter?.ownerTeamId).toBe(0n);
  },
};

/**
 * AT 1024 the seven columns outgrow the room beside the open sidebar (837px in 725): the table scrolls sideways in its
 * own box, as the batch list's does, and the page itself never does.
 */
export const At1024TheTableScrollsInItsOwnBox: Story = {
  name: "1024 — the table scrolls in its own box",
  parameters: { screenWidth: "1024px" },
  play: async ({ canvasElement }) => {
    const canvas = await heldLoaded(canvasElement);

    const box = canvas.getByTestId("inventory-table").parentElement!;
    await waitFor(() => expect(box.scrollWidth).toBeGreaterThan(box.clientWidth));
    const screen1024 = canvas.getByTestId("story-screen");
    await expect(screen1024.scrollWidth).toBeLessThanOrEqual(screen1024.clientWidth);
  },
};

/** A PHONE'S FILTER SHEET — the owner and the tags, full width, Reset at its foot (a-phone-filters-from-a-sheet). */
export const PhoneFilterSheet: Story = {
  name: "Phone — filter sheet",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await heldLoaded(canvasElement);

    await expect(canvas.queryByTestId("inventory-owner-filter")).toBeNull();
    await userEvent.click(canvas.getByTestId("inventory-filter-open"));
    const sheet = await screen.findByTestId("inventory-filter-sheet", {}, { timeout: 5000 });
    await waitFor(() => expect(within(sheet).getByTestId("inventory-owner-filter")).toBeVisible(), { timeout: 5000 });
    await expect(within(sheet).getByTestId("inventory-tag-filter")).toBeVisible();
  },
};
