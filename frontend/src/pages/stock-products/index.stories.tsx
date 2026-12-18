import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { STOCK_WAREHOUSE } from "../../../.storybook/stockFixtures";
import { allProducts } from "../../../.storybook/productStub";
import { menuDialogGivesTheFocusBack, openMenuFrom } from "../../components/chrome/rowMenuStory";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { StockProductsPage } from "./index";

// ⚠ stock_thoni — Produk (Thoni): what Gudang Pusat (11) holds on stock_service, its SKU_STATEMENT derived from the
// restocks (stockStub): 700 on its way (601) and placed (603: 98 ready, 2 broken), 708 placed (29 ready, 1 lost), 710
// cancelled (604, kept at 0), Toko Melati's 74 on its way (606). 712 went to Gudang Cabang — never here.

const Routed = routedPage([{ path: "/stock/products", element: <StockProductsPage /> }], "/stock/products");
const AsCards = routedPage([{ path: "/stock/products", element: <StockProductsPage /> }], "/stock/products?view=card");
const HELD = [700n, 702n, 704n, 706n, 708n, 710n, 74n];

const meta = {
  title: "Pages/Stock/Products",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(STOCK_WAREHOUSE)();
    asRole(Role.WAREHOUSE_ADMIN)();
  },
} satisfies Meta<typeof Routed>;

export default meta;
type Story = StoryObj<typeof meta>;

const code = (id: bigint) => allProducts().find((p) => p.id === id)!.productCode;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId(`stock-row-${code(700n)}`, {}, { timeout: 4000 });
  return canvas;
}

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    // Every SKU with a statement here, any team's — 712 is Gudang Cabang's.
    for (const id of [700n, 702n, 704n, 706n, 708n, 710n, 74n]) {
      await expect(canvas.getByTestId(`stock-row-${code(id)}`)).toBeVisible();
    }
    await expect(canvas.queryByTestId(`stock-row-${code(712n)}`)).toBeNull();
  },
};

export const Mobile: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(within(canvas.getByTestId("stock-products-table")).queryAllByRole("columnheader")).toHaveLength(0);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// The four figures are the statement's: on the way until placed, then ready, broken and lost; a cancel leaves a 0 row.
export const FourFiguresPerSku: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const figures = (id: bigint) =>
      ["ready", "ongoing", "broken", "lost"].map((f) => canvas.getByTestId(`stock-${f}-${code(id)}`).textContent);

    await expect(figures(700n)).toEqual(["98", "100", "2", "0"]);
    await expect(figures(708n)).toEqual(["29", "0", "0", "1"]);
    await expect(figures(710n)).toEqual(["0", "0", "0", "0"]);
    // Each figure's heading carries its own icon, so the four do not read alike (owner, 2026-11-18).
    for (const f of ["ready", "ongoing", "broken", "lost"]) {
      await expect(canvas.getByTestId(`stock-figure-icon-${f}`)).toBeVisible();
    }
  },
};

// The switch turns the table into cards — and the view rides the URL, so a refresh opens it again.
export const SwitchesToCards: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("stock-products-view-card"));
    await canvas.findByTestId("stock-products-cards");
    // No flicker: the table already read the pictures, so a card never shows "no picture" before its picture.
    await expect(canvas.getByTestId(`stock-card-image-${code(700n)}`)).not.toHaveAttribute("data-state", "error");
    await expect(canvas.queryByTestId("stock-products-table")).toBeNull();
    await expect(canvas.getByTestId("stock-products-view-card")).toHaveAttribute("aria-pressed", "true");
  },
};

// Cards in a masonry grid (owner: *"tetap pakai masonry grid, dan setiap card ada image produknya"*): each with its
// picture, the package when it has none, dealt to the columns in turn, so the top of the columns reads A to Z.
export const CardsCarryThePicture: Story = {
  render: () => <AsCards />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const grid = await canvas.findByTestId("stock-products-cards", {}, { timeout: 4000 });
    await waitFor(() => expect(canvas.getByTestId(`stock-card-image-${code(700n)}`)).toHaveAttribute("data-state", "fetched"), {
      timeout: 4000,
    });
    await expect(canvas.getByTestId(`stock-card-image-${code(702n)}`)).toHaveAttribute("data-state", "error");

    const byName = allProducts()
      .filter((p) => HELD.includes(p.id))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => `stock-card-${p.productCode}`);
    const tops = [...grid.children].map((column) => column.firstElementChild!.getAttribute("data-testid"));
    await expect(tops).toEqual(byName.slice(0, tops.length));
  },
};

// The picture's box is a FIXED 4:3 whatever its state (owner: *"kasih width x height yang fixed agar tidak ada flicker
// ketika ganti state"*): a fetched picture and a product with none stand exactly as tall, so nothing jumps.
export const ThePictureBoxNeverChangesSize: Story = {
  render: () => <AsCards />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Re-queried each try: the box remounts when its url lands (it is keyed by it).
    const box = (id: bigint) => canvas.getByTestId(`stock-card-image-${code(id)}`);
    await waitFor(() => expect(box(700n)).toHaveAttribute("data-state", "fetched"), { timeout: 4000 });
    await expect(box(702n)).toHaveAttribute("data-state", "error");

    const a = box(700n).getBoundingClientRect();
    const b = box(702n).getBoundingClientRect();
    await expect(Math.abs(a.height - b.height)).toBeLessThan(1);
    await expect(Math.abs(a.height - (a.width * 3) / 4)).toBeLessThan(1);
  },
};

// A card's four figures sit on ONE line, icon and number, and hovering one names it (owner: *"icon nya bikin sebaris,
// dan ketika di hover ada tooltipnya"*).
export const CardFiguresOnOneLineWithTooltips: Story = {
  render: () => <AsCards />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const c = code(700n);
    await canvas.findByTestId(`stock-card-figures-${c}`, {}, { timeout: 4000 });

    const tops = ["ready", "ongoing", "broken", "lost"].map((f) => canvas.getByTestId(`stock-card-${f}-${c}`).getBoundingClientRect().top);
    await expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(4);
    await expect(canvas.getByTestId(`stock-card-ready-${c}`)).toHaveTextContent("98");

    await userEvent.hover(canvas.getByTestId(`stock-card-broken-${c}`));
    await waitFor(() => expect(screen.getByTestId(`stock-card-broken-hint-${c}`)).toBeVisible());
    await expect(screen.getByTestId(`stock-card-broken-hint-${c}`)).toHaveTextContent("Broken: 2");
  },
};

// The search narrows on the server, by name or code.
export const SearchNarrows: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.type(canvas.getByTestId("stock-products-search"), code(708n), { delay: 40 });
    await waitFor(() => expect(canvas.getAllByTestId(/^stock-row-/)).toHaveLength(1));
    await expect(canvas.getByTestId(`stock-row-${code(708n)}`)).toBeVisible();
  },
};

// Adjust opens the stock adjustment on this SKU, and closing it gives the focus back to the row's ⋯.
export const AdjustOpensTheAdjustment: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await menuDialogGivesTheFocusBack(canvas.getByTestId(`row-actions-${code(700n)}`), `adjust-${code(700n)}`);
  },
};

// Only the warehouse's admin adjusts (rusak-dan-hilang-di-gudang-hanya-admin); staff still move.
export const StaffNeverAdjusts: Story = {
  beforeEach: () => asRole(Role.WAREHOUSE_STAFF)(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await openMenuFrom(canvas.getByTestId(`row-actions-${code(700n)}`));
    await expect(screen.getByTestId(`move-${code(700n)}`)).toBeVisible();
    await expect(screen.queryByTestId(`adjust-${code(700n)}`)).toBeNull();
  },
};

// Move opens the rack move on this SKU, and closing it gives the focus back to the row's ⋯.
export const MoveOpensTheRackMove: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await menuDialogGivesTheFocusBack(canvas.getByTestId(`row-actions-${code(700n)}`), `move-${code(700n)}`);
  },
};
