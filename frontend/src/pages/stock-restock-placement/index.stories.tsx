import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { STOCK_WAREHOUSE } from "../../../.storybook/stockFixtures";
import { cropToTheGreen, halvesPng } from "../../components/inputs/imageCropStory";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { StockRestockPlacementPage } from "./index";

// stock_thoni's placement (docs/business/stock_thoni/restock_flow.md, "Penempatan Rak"), in the restock accept page's look.
// Gudang Pusat (11) places #602 — arrived, 40 × sku 704 (item 6021) and 24 × sku 706 (item 6022), shipping Rp 20.000 and
// Rp 5.000 extra over 64 units. Its racks are A-01 … A-1 (501–506); Gudang Cabang's A-01 (511) is never offered.

const routes = [
  { path: "/stock/restock/:txId/placement", element: <StockRestockPlacementPage /> },
  marker("/stock/restock/:txId", "at-restock-detail"),
];
const Routed = routedPage(routes, "/stock/restock/602/placement");
const RoutedOngoing = routedPage(routes, "/stock/restock/601/placement");

const meta = {
  title: "Pages/Stock/Restock Placement",
  component: StockRestockPlacementPage,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(STOCK_WAREHOUSE)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
  render: () => <Routed />,
} satisfies Meta<typeof StockRestockPlacementPage>;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("placement-line-6021", {}, { timeout: 4000 });
  return canvas;
}

/** Pick a rack by name in one row's select — every select portals its own list, so take the open one. */
async function pickRack(canvas: Canvas, selectTestId: string, name: string) {
  await waitFor(() => expect(canvas.getByTestId(selectTestId)).toHaveAttribute("data-ready"), { timeout: 4000 });
  await userEvent.click(within(canvas.getByTestId(selectTestId)).getByRole("combobox"));
  const id = `${selectTestId}-option-${name}`;
  const visible = () => screen.queryAllByTestId(id).find((o) => o.checkVisibility());
  await waitFor(() => expect(visible()).toBeDefined(), { timeout: 4000 });
  await userEvent.click(visible()!);
}

/** Both lines' first (good) rows onto a rack. */
async function rackBoth(canvas: Canvas) {
  await pickRack(canvas, "placement-rack-6021-0", "A-01");
  await pickRack(canvas, "placement-rack-6022-0", "B-01");
}

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

// Every line opens as one good row holding all it was sent — only its rack is still to pick.
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("placement-qty-6021-0")).toHaveValue("40");
    await expect(canvas.getByTestId("placement-unbalanced-6021")).toHaveTextContent("Pick a rack");
    // floor(800.000 / 40), floor(20.000 / 64), floor(5.000 / 64).
    await expect(canvas.getByTestId("placement-unit-cost-6021")).toHaveTextContent("Rp 20.000 + shipping Rp 312 + extra shipping Rp 78");
    await expect(canvas.getByTestId("placement-submit")).toBeDisabled();
  },
};

// A phone: one row of header, Place as its icon, the progress under it, each line stacked.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("placement-progress")).toBeVisible();
    await expect(canvas.getByTestId("placement-submit")).toBeDisabled();
  },
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// Only an ARRIVED restock is placed — #601 is still on the way, so the page says so instead of offering a form.
export const ARestockNotArrivedCannotBePlaced: Story = {
  render: () => <RoutedOngoing />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId("placement-not-arrived", {}, { timeout: 4000 })).toHaveTextContent("#601");
    await expect(canvas.queryByTestId("placement-submit")).toBeNull();
  },
};

// A rack comes from THIS warehouse: the six of Gudang Pusat, never Gudang Cabang's A-01.
export const OnlyThisWarehousesRacks: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("placement-rack-6021-0")).toHaveAttribute("data-ready"), { timeout: 4000 });
    await userEvent.click(within(canvas.getByTestId("placement-rack-6021-0")).getByRole("combobox"));
    const open = () => screen.queryAllByRole("listbox").find((l) => l.checkVisibility());
    await waitFor(() => expect(open()).toBeDefined(), { timeout: 4000 });
    await waitFor(() => expect(within(open()!).getAllByRole("option")).toHaveLength(6));
  },
};

// The rows add up to EXACTLY what was sent: 30 of 40 leaves 10 to place, and Place waits, naming the line.
export const TheRowsMustAddUpToWhatWasSent: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await rackBoth(canvas);
    await waitFor(() => expect(canvas.getByTestId("placement-submit")).toBeEnabled());

    const qty = canvas.getByTestId("placement-qty-6021-0");
    await userEvent.clear(qty);
    await userEvent.type(qty, "30", { delay: 40 });

    await waitFor(() => expect(canvas.getByTestId("placement-unbalanced-6021")).toHaveTextContent("10 still to place"));
    await expect(canvas.getByTestId("placement-submit")).toBeDisabled();
    await expect(canvas.getByTestId("placement-ready-line-missing")).toHaveTextContent("do not add up");
  },
};

// A lost row has no rack: 2 lost leaves the good row holding 38, and the line balances once the good row has its rack.
export const ALostRowNeedsNoRack: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("placement-add-lost-6021"));
    await expect(canvas.queryByTestId("placement-rack-6021-1")).toBeNull();
    await userEvent.type(canvas.getByTestId("placement-qty-6021-1"), "2", { delay: 40 });

    await waitFor(() => expect(canvas.getByTestId("placement-qty-6021-0")).toHaveValue("38"));
    await rackBoth(canvas);
    await waitFor(() => expect(canvas.getByTestId("placement-balanced-6021")).toHaveTextContent("40 placed"));
    await expect(canvas.getByTestId("placement-lost-6021")).toHaveTextContent("2");
    await expect(canvas.getByTestId("placement-submit")).toBeEnabled();
  },
};

// A broken row needs a rack, as a good one does — the line waits for it.
export const ABrokenRowNeedsARack: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await rackBoth(canvas);
    await userEvent.click(canvas.getByTestId("placement-add-broken-6021"));
    await userEvent.type(canvas.getByTestId("placement-qty-6021-1"), "2", { delay: 40 });

    await waitFor(() => expect(canvas.getByTestId("placement-unbalanced-6021")).toHaveTextContent("Pick a rack"));
    await expect(canvas.getByTestId("placement-submit")).toBeDisabled();

    await pickRack(canvas, "placement-rack-6021-1", "A-02");
    await waitFor(() => expect(canvas.getByTestId("placement-balanced-6021")).toBeVisible());
    await expect(canvas.getByTestId("placement-broken-6021")).toHaveTextContent("2");
  },
};

// The broken goods' photo is cropped on its preview, and the rest of the row stays as it was typed.
export const CropABrokenPhoto: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("placement-add-broken-6021"));
    await userEvent.type(canvas.getByTestId("placement-qty-6021-1"), "2", { delay: 40 });
    await userEvent.upload(canvas.getByTestId("placement-photo-6021-1-input"), await halvesPng("sobek.png", 1200, 800));

    await cropToTheGreen("placement-photo-6021-1");
    const shown = canvas.getByTestId("placement-photo-6021-1-shown");
    await waitFor(() => expect(shown).toHaveTextContent("sobek.jpg"));
    await expect(canvas.getByTestId("placement-qty-6021-1")).toHaveValue("2");
  },
};

// Place confirms with the count, then RestockPlace approves the restock and the page goes back to it.
export const PlacingLandsOnTheRestock: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await rackBoth(canvas);
    await waitFor(() => expect(canvas.getByTestId("placement-submit")).toBeEnabled());
    await userEvent.click(canvas.getByTestId("placement-submit"));

    await expect(await screen.findByTestId("placement-confirm-count")).toHaveTextContent("64 good, 0 broken, 0 lost.");
    await userEvent.click(await screen.findByRole("button", { name: "Place" }));
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });
  },
};
