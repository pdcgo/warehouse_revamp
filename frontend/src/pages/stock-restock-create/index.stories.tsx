import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, marker, pickTeam, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { products } from "../../../.storybook/fixtures";
import { STOCK_TEAM, STOCK_WAREHOUSE } from "../../../.storybook/stockFixtures";
import { lastStockRestock } from "../../../.storybook/stockStub";
import { documentShares } from "../../../.storybook/documentShares";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { StockRestockCreatePage } from "./index";

// stock_thoni's New Restock (docs/business/stock_thoni/restock_flow.md, "Transaksi restock dibuat"), in the restock form's
// look. Toko Anggrek (15)'s CS records goods for Gudang Pusat. The stub (stockStub.ts) plays kunci resi: JNE0012345678 is
// held by #601 (on the way); JNE0099990000 is free again because #604 was cancelled.

const Routed = routedPage(
  [
    { path: "/stock/restock/new", element: <StockRestockCreatePage /> },
    marker("/stock/restock/:txId", "at-restock-detail"),
    marker("/stock/restock", "at-restock-list"),
  ],
  "/stock/restock/new",
);

const meta = {
  title: "Pages/Stock/Restock Create",
  component: StockRestockCreatePage,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(STOCK_TEAM)();
    asRole(Role.SELLING_CS)();
  },
  render: () => <Routed />,
} satisfies Meta<typeof StockRestockCreatePage>;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = ReturnType<typeof within>;

const MINYAK = 700n; // Minyak Goreng Sawit 2L — Satuan
const TEPUNG = 702n; // Tepung Terigu Serbaguna 1kg — Satuan
const NUSANTARA = 36n; // PT Tekstil Nusantara
const NUSANTARA_SHOPEE = 373n; // its Shopee store, "Tekstil Nusantara ID"

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("stock-restock-create-page", {}, { timeout: 4000 });
  return canvas;
}

/** Tick products in the picker dialog and confirm — it portals, so its rows are on `screen`. */
async function pickProducts(canvas: Canvas, ids: bigint[]) {
  await userEvent.click(canvas.getByTestId("restock-pick-products"));
  for (const id of ids) {
    const row = await screen.findByTestId(`product-picker-option-${id}`, {}, { timeout: 4000 });
    await waitFor(() => expect(row).toBeVisible());
    await userEvent.click(row);
  }
  await userEvent.click(await screen.findByTestId("product-picker-confirm"));
  await waitFor(() => expect(screen.queryByTestId("product-picker-dialog")).toBeNull());
}

/**
 * Connect a supplier — and its store, or none — in the SupplierChannelPicker whose testId is `prefix` (it portals, so it
 * is on `screen`). The restock form's own stories do it the same way.
 */
async function connectSupplier(prefix: string, search: string, supplierId: bigint, storeId?: bigint) {
  await userEvent.click(screen.getByTestId(`${prefix}-trigger`));
  const dialog = within(await screen.findByTestId(`${prefix}-dialog`, {}, { timeout: 4000 }));
  await userEvent.type(dialog.getByTestId(`${prefix}-search`), search, { delay: 20 });
  await userEvent.click(await dialog.findByTestId(`${prefix}-supplier-${supplierId}`, {}, { timeout: 4000 }));
  await userEvent.click(await dialog.findByTestId(storeId === undefined ? `${prefix}-no-store` : `${prefix}-store-${storeId}`, {}, { timeout: 4000 }));
  await waitFor(() => expect(dialog.getByTestId(`${prefix}-confirm`)).toBeEnabled(), { timeout: 4000 });
  await userEvent.click(dialog.getByTestId(`${prefix}-confirm`));
  await waitFor(() => expect(screen.queryByTestId(`${prefix}-dialog`)).toBeNull());
}

async function pickOption(field: HTMLElement, optionTestId: string) {
  await userEvent.click(within(field).getByRole("combobox"));
  // A select may portal its own list, so the same option can exist more than once — take the open one.
  const visible = () => screen.queryAllByTestId(optionTestId).find((o) => o.checkVisibility());
  await waitFor(() => expect(visible()).toBeDefined(), { timeout: 4000 });
  await userEvent.click(visible()!);
}

/**
 * Two lines bought from PT Tekstil Nusantara's Shopee store via the supplier for all: 10 × Minyak for Rp 150.000, 4 × Tepung
 * for Rp 50.000.
 */
async function fill(canvasElement: HTMLElement, receipt: string) {
  const canvas = await loaded(canvasElement);

  await pickProducts(canvas, [MINYAK, TEPUNG]);
  await connectSupplier("restock-all-supplier-picker", "Tekstil", NUSANTARA, NUSANTARA_SHOPEE);
  await userEvent.type(canvas.getByTestId("restock-qty-0"), "10", { delay: 40 });
  await userEvent.type(canvas.getByTestId("restock-total-0"), "150000", { delay: 20 });
  await userEvent.type(canvas.getByTestId("restock-qty-1"), "4", { delay: 40 });
  await userEvent.type(canvas.getByTestId("restock-total-1"), "50000", { delay: 20 });

  await pickTeam(canvas.getByTestId("restock-warehouse"), "WH-01");

  // semua-rekening-aktif-tim-boleh-membayar: BCA Anggrek is the team's only active account (Kas Anggrek is archived), so
  // it is already picked.
  await waitFor(() => expect(canvas.getByTestId("restock-payment")).toHaveTextContent("BCA Anggrek"));

  await pickOption(canvas.getByTestId("restock-courier"), "shipment-channel-option-jne");
  await userEvent.type(canvas.getByTestId("restock-receipt"), receipt, { delay: 20 });
  await userEvent.type(canvas.getByTestId("restock-shipping-fee"), "20000", { delay: 20 });

  return canvas;
}

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("restock-no-products")).toBeVisible();
  },
};

// A phone is one column: the products, the warehouse, the payment and parcel, then the money and Create.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvasElement.querySelector("[data-columns='1']")).not.toBeNull();
    await expect(canvas.getByTestId("restock-submit")).toBeVisible();
  },
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// Periksa item terlampir: only THIS team's products are offered — every row in the picker is Toko Anggrek's.
export const OnlyThisTeamsProductsAreOffered: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("restock-pick-products"));

    const list = await screen.findByTestId("product-picker-list", {}, { timeout: 4000 });
    await waitFor(() => expect(within(list).getAllByTestId(/^product-picker-option-\d+$/).length).toBeGreaterThan(0));
    const owners = within(list)
      .getAllByTestId(/^product-picker-option-\d+$/)
      .map((row) => products.find((x) => `product-picker-option-${x.id}` === row.getAttribute("data-testid"))?.teamId);
    await expect(owners.every((team) => team === STOCK_TEAM)).toBe(true);
  },
};

// Nothing is sent until every part is there: Create stays off, and the line over it names the first thing missing.
export const CreateWaitsForEveryPart: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("restock-submit")).toBeDisabled();
    await expect(canvas.getByTestId("restock-form-missing")).toHaveTextContent("Pick at least one product");

    await pickProducts(canvas, [MINYAK]);
    await waitFor(() => expect(canvas.getByTestId("restock-form-missing")).toHaveTextContent("Type each product's count"));
    await expect(canvas.getByTestId("restock-submit")).toBeDisabled();
  },
};

// The supplier for all products reaches every line that has not picked its own; the summary adds up as it is typed.
// Created, the page opens the new restock. JNE0099990000 belonged to #604, which was cancelled — so it is free.
export const AFilledFormLandsOnTheRestock: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement, "JNE0099990000");

    await expect(canvas.getByTestId("restock-line-0-supplier-follows")).toBeVisible();
    await expect(canvas.getByTestId("restock-line-1-supplier-follows")).toBeVisible();
    // A line names its store under the supplier, and the store is what it sends.
    await expect(canvas.getByTestId("restock-line-0-supplier-shown")).toHaveTextContent("Tekstil Nusantara ID");
    await expect(canvas.getByTestId("summary-units")).toHaveTextContent("14");
    await expect(canvas.getByTestId("summary-items-total")).toHaveTextContent("Rp 200.000");
    await expect(canvas.getByTestId("summary-grand-total")).toHaveTextContent("Rp 220.000");
    await expect(canvas.getByTestId("restock-per-piece-0")).toHaveTextContent("Rp 15.000");

    await waitFor(() => expect(canvas.getByTestId("restock-submit")).toBeEnabled());
    await userEvent.click(canvas.getByTestId("restock-submit"));
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });
    await expect(lastStockRestock().items.map((i) => i.supplierChannelId)).toEqual([NUSANTARA_SHOPEE, NUSANTARA_SHOPEE]);
    await expect(lastStockRestock().receiptImageUrl).toBeUndefined();
  },
};

// "No store — bought offline" is a real choice: the line says so, and sends no store.
export const ALineBoughtOfflineSendsNoStore: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement, "JNE0099990001");
    await connectSupplier("restock-line-1-supplier-picker", "Linen", 37n);

    await expect(canvas.getByTestId("restock-line-1-supplier-shown")).toHaveTextContent("No store");
    await waitFor(() => expect(canvas.getByTestId("restock-submit")).toBeEnabled());
    await userEvent.click(canvas.getByTestId("restock-submit"));
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });
    await expect(lastStockRestock().items.map((i) => i.supplierChannelId)).toEqual([NUSANTARA_SHOPEE, undefined]);
  },
};

// Foto resi: a PRIVATE document, shared with the chosen warehouse BEFORE the create (the stub refuses a photo the
// warehouse cannot read), then sent as `receipt_image_url`.
export const AReceiptPhotoIsSharedWithTheWarehouseFirst: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement, "JNE0099990002");

    const input = canvasElement.querySelector<HTMLInputElement>('[data-testid="restock-receipt-photo"] input[type="file"]');
    await expect(input).not.toBeNull();
    await userEvent.upload(input as HTMLInputElement, new File(["resi"], "resi.jpg", { type: "image/jpeg" }), { applyAccept: false });
    await canvas.findByTestId("order-receipt-attached", {}, { timeout: 4000 });

    await waitFor(() => expect(canvas.getByTestId("restock-submit")).toBeEnabled());
    await userEvent.click(canvas.getByTestId("restock-submit"));
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });

    const photo = lastStockRestock().receiptImageUrl;
    await expect(photo).toBeTruthy();
    await expect(documentShares).toContainEqual({ documentId: photo, withTeamId: STOCK_WAREHOUSE });
  },
};

// kunci resi: a receipt held by a restock that is not cancelled is refused, said under the receipt field, and Create stays
// off until another receipt is typed.
export const AHeldReceiptIsRefusedOnItsField: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await fill(canvasElement, "JNE0012345678");

    await waitFor(() => expect(canvas.getByTestId("restock-submit")).toBeEnabled());
    await userEvent.click(canvas.getByTestId("restock-submit"));

    const taken = await canvas.findByTestId("restock-receipt-taken", {}, { timeout: 4000 });
    await expect(taken).toHaveTextContent("already used by restock #601");
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
    await expect(canvas.getByTestId("restock-submit")).toBeDisabled();

    await userEvent.type(canvas.getByTestId("restock-receipt"), "9", { delay: 20 });
    await waitFor(() => expect(canvas.queryByTestId("restock-receipt-taken")).toBeNull());
    await expect(canvas.getByTestId("restock-submit")).toBeEnabled();
  },
};
