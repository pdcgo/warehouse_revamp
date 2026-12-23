import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { pickTeam } from "../../../../.storybook/pageStory";
import { ownerStockSample, patchProduct } from "../../../../.storybook/productStub";
import { layerHears } from "../../../components/chrome/layerStory";
import { noOwnerStockRowFor } from "../../../features/products/ownerStockStory";
import { userEvent } from "../../../lib/userEventStory";
import { PRODUCTS_META, loaded, pickProductAct } from "./kit";

// PRODUCTS — the lock in the row (one-lock-three-ways): read there and edited from its popover, a minimum above the
// stock badged as locked now, and the warehouse lens hiding that badge. The page's stories are grouped by the part of
// the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Products/My Product/List/Lock",
  ...PRODUCTS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Open the lock's popover on a row — Change Lock in the row's menu; the Kunci cell itself reads as plain text, no ✎ in it
 * (#208) — and wait for it. It portals, so it is found on `screen`.
 */
async function openLock(canvas: ReturnType<typeof within>, productCode: string) {
  await expect(canvas.getByTestId(`lock-${productCode}`).tagName).not.toBe("BUTTON");
  await pickProductAct(canvas, productCode, `edit-lock-${productCode}`);
  const panel = await screen.findByTestId(`lock-${productCode}-panel`);
  await waitFor(() => expect(panel).toBeVisible());
  // The popover hands the focus to its first control a frame after it opens: a minimum typed before that keeps only its
  // first digit ("Min 5" for 50 on a loaded PC, #383).
  await layerHears(panel);
  return within(panel);
}

/** THE LOCK IS ONE SETTING, THREE WAYS (one-lock-three-ways), read on the row and edited from it — a popover, not a trip
 * into the product, and the row does not open under it. 700 has a minimum of 4; Always keeps it. */
export const TheLockIsEditedInTheRow: Story = {
  name: "Edited in the row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("lock-SL-03-ANG-001")).toHaveTextContent("Min 4 pcs");
    await expect(canvas.getByTestId("lock-SL-03-ANG-002")).toHaveTextContent("Open");

    const panel = await openLock(canvas, "SL-03-ANG-001");
    await expect(panel.getByTestId("lock-SL-03-ANG-001-field-minimum")).toHaveValue("4");
    await userEvent.click(panel.getByTestId("lock-SL-03-ANG-001-field-mode-always"));
    await expect(panel.queryByTestId("lock-SL-03-ANG-001-field-minimum")).toBeNull();
    await userEvent.click(panel.getByTestId("lock-SL-03-ANG-001-save"));

    await waitFor(() => expect(canvas.getByTestId("lock-SL-03-ANG-001")).toHaveTextContent("Always locked"));
    await expect(canvas.queryByTestId("at-product-detail")).toBeNull();

    // Back to the minimum — the 4 was kept.
    const again = await openLock(canvas, "SL-03-ANG-001");
    await userEvent.click(again.getByTestId("lock-SL-03-ANG-001-field-mode-min"));
    await expect(again.getByTestId("lock-SL-03-ANG-001-field-minimum")).toHaveValue("4");
  },
};

/** A minimum above the stock on hand closes the product to other teams NOW — the row says so with a badge. SL-03-ANG-002
 * holds 43 ready; a minimum of 50 is in force. A minimum needs at least 1 to be saved. */
export const AMinimumAboveTheStockLocksItNow: Story = {
  name: "Minimum above the stock",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("lock-SL-03-ANG-002-now")).toBeNull();

    const panel = await openLock(canvas, "SL-03-ANG-002");
    await userEvent.click(panel.getByTestId("lock-SL-03-ANG-002-field-mode-min"));
    await expect(panel.getByTestId("lock-SL-03-ANG-002-save")).toBeDisabled();
    await userEvent.type(panel.getByTestId("lock-SL-03-ANG-002-field-minimum"), "50", { delay: 30 });
    await userEvent.click(panel.getByTestId("lock-SL-03-ANG-002-save"));

    await waitFor(() => expect(canvas.getByTestId("lock-SL-03-ANG-002")).toHaveTextContent("Min 50 pcs"));
    await expect(await canvas.findByTestId("lock-SL-03-ANG-002-now")).toHaveTextContent("Locked");
  },
};

/** Under a warehouse lens the badge is not drawn — the minimum reads the TOTAL stock, and the row then holds one
 * building's. The setting itself still shows. */
export const TheLensHidesTheBadge: Story = {
  name: "Lens hides the badge",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const panel = await openLock(canvas, "SL-03-ANG-002");
    await userEvent.click(panel.getByTestId("lock-SL-03-ANG-002-field-mode-min"));
    await userEvent.type(panel.getByTestId("lock-SL-03-ANG-002-field-minimum"), "50", { delay: 30 });
    await userEvent.click(panel.getByTestId("lock-SL-03-ANG-002-save"));
    await canvas.findByTestId("lock-SL-03-ANG-002-now");

    await pickTeam(canvas.getByTestId("product-warehouse-filter"), "WH-02");
    await waitFor(() => expect(canvas.queryByTestId("lock-SL-03-ANG-002-now")).toBeNull());
    await expect(canvas.getByTestId("lock-SL-03-ANG-002")).toHaveTextContent("Min 50 pcs");
  },
};

/** ACCEPTANCE catalogue 8 — `selling:owner` wants to sell a new product (lock: under minimum stock 10 · stock 0, as every
 * new product) · create product · **marked Locked**. A product never stocked has NO stock row — OwnerStockByIds leaves it
 * out — and the list's read named every product on the page, so its silence is 0, under the minimum: Locked (#267).
 * Tepung (SL-03-ANG-003) at a minimum of 10, its row taken out of the read; its stock cells keep their own rule — no row
 * reads unknown (—), not 0. The list draws no row before that read answers, so its unknown is the lens (above). */
export const ANeverStockedProductUnderItsMinimumIsLocked: Story = {
  name: "Never stocked, under its minimum, on the list",
  beforeEach: () => {
    patchProduct(702n, { reservedStock: 10 });
    return noOwnerStockRowFor(702n);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("lock-SL-03-ANG-003")).toHaveTextContent("Min 10 pcs"));
    await waitFor(() => expect(canvas.getByTestId("lock-SL-03-ANG-003-now")).toHaveTextContent("Locked"));
    await expect(within(canvas.getByTestId("product-row-SL-03-ANG-003")).getAllByTestId("stock-unknown").length).toBeGreaterThan(0);
    // A product with a row keeps reading it: Minyak's 79 stay over its minimum of 4.
    await expect(canvas.queryByTestId("lock-SL-03-ANG-001-now")).toBeNull();
  },
};

/** ACCEPTANCE catalogue 20 — `selling:owner` wants to fix a product's details (lock: minimum stock 5 → 10 · total stock
 * in all warehouses 8) · edit product · **marked Locked**. The given's shape on the fixture's stock: SL-03-ANG-002's
 * minimum sits 3 under the total it holds in every warehouse (open, no badge) and is raised 2 over it — the badge says
 * Locked. */
export const ARaisedMinimumOverTheStockLocksIt: Story = {
  name: "Minimum raised over the stock",
  beforeEach: () => {
    patchProduct(701n, { reservedStock: Number(ownerStockSample(701n, 15n, undefined)!.readyQty) - 3 });
  },
  play: async ({ canvasElement }) => {
    const total = Number(ownerStockSample(701n, 15n, undefined)!.readyQty);
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("lock-SL-03-ANG-002")).toHaveTextContent(`Min ${total - 3} pcs`));
    await expect(canvas.queryByTestId("lock-SL-03-ANG-002-now")).toBeNull();

    const panel = await openLock(canvas, "SL-03-ANG-002");
    const minimum = panel.getByTestId("lock-SL-03-ANG-002-field-minimum");
    await userEvent.clear(minimum);
    await userEvent.type(minimum, String(total + 2), { delay: 30 });
    await userEvent.click(panel.getByTestId("lock-SL-03-ANG-002-save"));

    await waitFor(() => expect(canvas.getByTestId("lock-SL-03-ANG-002")).toHaveTextContent(`Min ${total + 2} pcs`));
    await waitFor(() => expect(canvas.getByTestId("lock-SL-03-ANG-002-now")).toHaveTextContent("Locked"), { timeout: 5000 });
  },
};
