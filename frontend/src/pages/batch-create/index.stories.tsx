import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, marker, pickTeam, routedPage } from "../../../.storybook/pageStory";
import { asPlatformOnly, asRole, sessionScenario } from "../../../.storybook/sessionScenario";
import { createdBatchOpenLossScenario, newestRestockForStory, openLossForStory } from "../../../.storybook/restockStub";
import { restockWriteScenario } from "../../../.storybook/restockWriteScenario";
import { toaster } from "../../components/feedback/Toaster";
import { fillIn } from "../../components/inputs/fillInStory";
import { typeNumber } from "../../components/inputs/numberInputStory";
import { RestockKind, RestockRequestStatus } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../i18n/config";
import { userEvent } from "../../lib/userEventStory";
import { BERAS, KECAP, TEPUNG, loaded, pickProducts } from "../restock-form/stories/kit";
import { BatchCreatePage } from "./index";

// BUAT BATCH — the selling Owner's form (the-selling-owner-creates-a-batch, point 5 part 2, A): the restock form trimmed,
// LIVE on the server's create (#561): RestockRequestCreate with `kind` CREATE_BATCH, and the open-loss notice read from
// CreatedBatchOpenLosses — both the restock stub's (restockStub.ts), which records what was sent and asked.
//
// Toko Melati (12), its Owner; its catalogue Beras 74, Tepung 75, Kecap 76; Gudang Pusat is WH-01 (11). A story that wants
// the notice says the loss itself: 3 of Toko Melati's Beras lost in Gudang Pusat, not claimed back (openLossForStory).
// The accepted mock's lines: Beras 24 × Rp 62.000, Tepung 40 × Rp 11.500, Kecap 30 × Rp 18.000 — Rp 2.488.000 of goods.

const MELATI = 12n;
const GUDANG_PUSAT = 11n;

/** 3 of Toko Melati's Beras lost in Gudang Pusat, still open — a story's `beforeEach`. */
const threeBerasLost = () => openLossForStory(MELATI, GUDANG_PUSAT, BERAS, 3);

// Built ONCE, at module scope — a router built inside `render` is a fresh history on every re-render (pageStory.tsx).
// `/products/batches/new` is the live route (router.tsx's BatchCreateRoute, which picks the page for a selling team).
const Routed = routedPage(
  [
    { path: "/products/batches/new", element: <BatchCreatePage /> },
    marker("/products/batches", "at-batch-list"),
  ],
  "/products/batches/new",
);

const meta = {
  title: "Pages/Selling/Products/Batches/Create",
  component: Routed,
  // No "padded" layout: a page story is framed by its shell's gutter (a-page-story-has-its-shells-gutter).
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(MELATI)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;

/** Gudang Pusat (WH-01) — the field's dropdown on a desktop, its drawer on a phone (a-phones-pickers-are-drawers). */
async function pickGudangPusat(canvas: Canvas) {
  const field = canvas.getByTestId("restock-warehouse");
  if (within(field).queryByRole("combobox")) return pickTeam(field, "WH-01");

  await userEvent.click(within(field).getByTestId("team-select"));
  const option = await screen.findByTestId("team-select-option-WH-01", {}, { timeout: 4000 });
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
  await waitFor(() => expect(screen.queryByTestId("team-select-sheet")).toBeNull(), { timeout: 4000 });
}

/** The accepted mock's three lines, in Gudang Pusat. */
async function fillTheMocksLines(canvas: Canvas) {
  await pickProducts(canvas, [BERAS, TEPUNG, KECAP]);
  await pickGudangPusat(canvas);

  const lines: [string, string][] = [
    ["24", "62000"],
    ["40", "11500"],
    ["30", "18000"],
  ];
  for (const [i, [count, price]] of lines.entries()) {
    await typeNumber(canvas.getByTestId(`restock-qty-${i}`), count);
    await fillIn(canvas.getByTestId(`restock-unit-price-${i}`), price);
  }
}

/** The RestockRequestCreate calls the stub took since the story began. */
const creates = () => restockWriteScenario.writes.filter((w) => w.rpc === "RestockRequestCreate");

/**
 * THE FORM AS IT OPENS — *Buat Batch* with its line on what it is; Supplier, Produk, Gudang; the summary of goods, the
 * note and *Buat Batch*. NO *Pembayaran dan Paket*: no paying account, no Order ID, no courier, no resi, no shipping.
 */
export const Default: Story = {
  name: "Default",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "create-batch-page");

    await expect(canvas.getByRole("heading", { name: i18n.t("restock.createBatch.title") })).toBeVisible();
    await expect(canvas.getByTestId("create-batch-subtitle")).toHaveTextContent(i18n.t("restock.createBatch.subtitle"));
    for (const gone of ["restock-finance-account", "restock-invoice-ref", "restock-receipt", "restock-shipping-cost"]) {
      await expect(canvas.queryByTestId(gone)).toBeNull();
    }
    await expect(canvas.getByTestId("restock-warehouse")).toBeVisible();
    await expect(canvas.getByTestId("restock-note")).toHaveAttribute("placeholder", i18n.t("restock.createBatch.notePlaceholder"));
    await expect(canvas.queryByTestId("restock-summary-courier-note")).toBeNull();

    const submit = canvas.getByTestId("submit-create-batch");
    await expect(submit).toHaveTextContent(i18n.t("restock.createBatch.action"));
    await expect(submit).toBeDisabled();
    await expect(canvas.queryByTestId("submit-restock")).toBeNull();
    // Nothing on the form yet: the open losses are not asked.
    await expect(createdBatchOpenLossScenario.asks).toEqual([]);
  },
};

/**
 * THE ACCEPTED MOCK'S FORM, FILLED — each line Jumlah + **Harga satuan** (a unit price, not a total); the summary the
 * goods only, Rp 2.488.000, no shipping row; under Beras the amber open-loss notice the SERVER named (CreatedBatchOpenLosses):
 * 3 lost in Gudang Pusat are claimed back first, 21 of the 24 become the new batch. Asked for the warehouse and the
 * three products, ids in order. Ready to create.
 */
export const Filled: Story = {
  name: "Filled · open loss under its line",
  beforeEach: threeBerasLost,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "create-batch-page");

    await fillTheMocksLines(canvas);

    // A unit price, not a total — the restock's total box is not drawn.
    await expect(canvas.queryByTestId("restock-total-price-0")).toBeNull();
    await expect(canvas.getByTestId("restock-unit-price-0")).toHaveValue("62.000");

    const notice = await canvas.findByTestId("restock-line-0-open-loss", {}, { timeout: 4000 });
    await expect(within(canvas.getByTestId("restock-line-0")).getByTestId("restock-line-0-open-loss")).toBe(notice);
    await waitFor(() =>
      expect(canvas.getByTestId("restock-line-0-open-loss-text")).toHaveTextContent(
        `${i18n.t("restock.createBatch.openLoss", { count: 3, warehouse: "Gudang Pusat" })} ${i18n.t("restock.createBatch.openLossRest", { count: 21 })}`,
      ),
    );
    // Only the line whose product has an open loss there.
    await expect(canvas.queryByTestId("restock-line-1-open-loss")).toBeNull();
    await expect(canvas.queryByTestId("restock-line-2-open-loss")).toBeNull();
    // Asked of the server for the picked warehouse and the form's products, the ids in order.
    await expect(createdBatchOpenLossScenario.asks.at(-1)).toEqual({
      teamId: MELATI,
      warehouseId: GUDANG_PUSAT,
      productIds: [BERAS, TEPUNG, KECAP],
    });

    // The goods only: no goods/shipping split, the total is the goods.
    await waitFor(() => expect(canvas.getByTestId("restock-summary-total")).toHaveTextContent(/2\.488\.000/));
    await expect(canvas.queryByTestId("restock-summary-shipping")).toBeNull();

    await waitFor(() => expect(canvas.getByTestId("submit-create-batch")).toBeEnabled(), { timeout: 4000 });
  },
};

/** The notice follows the count: 3 lost, 2 typed — both go back to their batch, and this line makes no new batch. */
export const OpenLossTakesTheWholeLine: Story = {
  name: "Open loss takes the whole line",
  beforeEach: threeBerasLost,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "create-batch-page");

    await pickProducts(canvas, [BERAS]);
    // No warehouse picked yet: nothing asked, no loss to name.
    await expect(canvas.queryByTestId("restock-line-0-open-loss")).toBeNull();
    await expect(createdBatchOpenLossScenario.asks).toEqual([]);
    await pickGudangPusat(canvas);
    await typeNumber(canvas.getByTestId("restock-qty-0"), "2");

    await waitFor(() =>
      expect(canvas.getByTestId("restock-line-0-open-loss-text")).toHaveTextContent(i18n.t("restock.createBatch.openLossNone")),
    );
  },
};

/** A unit price is asked of every line — the first thing missing until it is typed. */
export const AUnitPriceIsRequired: Story = {
  name: "A unit price is required",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "create-batch-page");

    await pickProducts(canvas, [TEPUNG]);
    await pickGudangPusat(canvas);

    await expect(canvas.getByTestId("restock-unit-price-required-0")).toBeVisible();
    await waitFor(() =>
      expect(canvas.getByTestId("restock-form-missing")).toHaveTextContent(i18n.t("restock.form.missing.unitPrice")),
    );
    await expect(canvas.getByTestId("submit-create-batch")).toBeDisabled();

    await fillIn(canvas.getByTestId("restock-unit-price-0"), "11500");
    await waitFor(() => expect(canvas.getByTestId("submit-create-batch")).toBeEnabled(), { timeout: 4000 });
  },
};

/**
 * *BUAT BATCH* CREATES IT ON THE SERVER — RestockRequestCreate with `kind` CREATE_BATCH, no paying account (0), each line
 * at its typed UNIT price, the note; then *Batch dibuat — menunggu Terima di gudang* and back to Produk ▸ Batch. The
 * created batch stands at Tiba (ARRIVED), its lines priced as typed.
 */
export const CreateSendsTheBatch: Story = {
  name: "Buat Batch sends the create",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await loaded(canvasElement, "create-batch-page");

    await fillTheMocksLines(canvas);
    await fillIn(canvas.getByTestId("restock-note"), "Stok awal saat mulai pakai aplikasi");
    await waitFor(() => expect(canvas.getByTestId("submit-create-batch")).toBeEnabled(), { timeout: 4000 });
    await userEvent.click(canvas.getByTestId("submit-create-batch"));

    await canvas.findByTestId("at-batch-list", {}, { timeout: 4000 });
    await waitFor(() => expect(screen.getByText(i18n.t("restock.createBatch.toastCreated"))).toBeVisible(), { timeout: 5000 });

    await expect(creates()).toHaveLength(1);
    const sent = creates()[0]!;
    await expect(sent).toEqual({
      rpc: "RestockRequestCreate",
      teamId: MELATI,
      kind: RestockKind.CREATE_BATCH,
      financeAccountId: 0n,
      items: [
        { productId: BERAS, count: 24n, priceUnit: 62000 },
        { productId: TEPUNG, count: 40n, priceUnit: 11500 },
        { productId: KECAP, count: 30n, priceUnit: 18000 },
      ],
      note: "Stok awal saat mulai pakai aplikasi",
    });

    // What the server keeps: a created batch, straight at Tiba, its lines at the typed price (total = price × count).
    const stored = newestRestockForStory();
    await expect(stored.kind).toBe(RestockKind.CREATE_BATCH);
    await expect(stored.status).toBe(RestockRequestStatus.ARRIVED);
    await expect(stored.items.map((l) => [l.priceUnit, l.total])).toEqual([
      [62000, 1488000],
      [11500, 460000],
      [18000, 540000],
    ]);
  },
};

/**
 * A REFUSAL IS SAID UNDER THE FORM — the server's own words. Here the person stopped being the team's Owner after the
 * form opened (the selling Admin now), and the server refuses the create (create_batch_owner_only); the form stays.
 */
export const ARefusalIsSaid: Story = {
  name: "A refusal is said",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "create-batch-page");

    await pickProducts(canvas, [TEPUNG]);
    await pickGudangPusat(canvas);
    await fillIn(canvas.getByTestId("restock-unit-price-0"), "11500");
    await waitFor(() => expect(canvas.getByTestId("submit-create-batch")).toBeEnabled(), { timeout: 4000 });

    sessionScenario.role = Role.SELLING_ADMIN;
    await userEvent.click(canvas.getByTestId("submit-create-batch"));

    await waitFor(() =>
      expect(canvas.getByTestId("restock-create-error")).toHaveTextContent(i18n.t("serviceError.inventory.createBatchOwnerOnly")),
    );
    await expect(canvas.getByTestId("create-batch-page")).toBeInTheDocument();
    await expect(canvas.queryByTestId("at-batch-list")).toBeNull();
  },
};

/**
 * ON A PHONE — one column, the subtitle a short line, *Buat Batch* at the screen's foot; still no payment card, the
 * notice under Beras's line.
 */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  beforeEach: threeBerasLost,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "create-batch-page");

    await expect(canvas.getByTestId("create-batch-subtitle")).toHaveTextContent(i18n.t("restock.createBatch.subtitleShort"));
    await fillTheMocksLines(canvas);

    await canvas.findByTestId("restock-line-0-open-loss", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("restock-finance-account")).toBeNull();
    await expect(within(canvas.getByTestId("restock-form-foot")).getByTestId("submit-create-batch")).toBeInTheDocument();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/**
 * NOT THE SELLING ADMIN'S (⚠ my spec, `canCreateBatch`) — the Admin typing the address lands on Produk ▸ Batch: the form
 * is the Owner's and up's, as the button is. (The Owner's side: every story above.)
 */
export const TheAdminLandsOnTheList: Story = {
  name: "Admin lands on the batch list",
  beforeEach: asRole(Role.SELLING_ADMIN),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("at-batch-list", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("create-batch-page")).toBeNull();
  },
};

/**
 * FROM THE ROOT TEAM — Root picks the selling team on the form, as on Buat Restok (a-root-restock-picks-the-selling-team),
 * and the form is then that team's *Buat Batch*: no payment card, its open losses asked for that team.
 */
export const RootPicksTheTeam: Story = {
  name: "Root picks the team",
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [])();
    asTeam(1n)();
    threeBerasLost();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await pickTeam(await canvas.findByTestId("restock-form-team-picker", {}, { timeout: 5000 }), "SL-01");
    await canvas.findByTestId("create-batch-page", {}, { timeout: 5000 });
    await expect(canvas.getByRole("heading", { name: i18n.t("restock.createBatch.title") })).toBeVisible();
    await expect(canvas.queryByTestId("restock-finance-account")).toBeNull();

    await pickProducts(canvas, [BERAS]);
    await pickGudangPusat(canvas);
    await canvas.findByTestId("restock-line-0-open-loss", {}, { timeout: 4000 });
    await expect(createdBatchOpenLossScenario.asks.at(-1)?.teamId).toBe(MELATI);
  },
};
