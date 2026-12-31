import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { batchAsCreatedForStory } from "../../../../.storybook/batchStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { SELLING_BATCHES_META, loaded } from "./kit";

// PRODUK ▸ BATCH — WHERE A BATCH IS CREATED, AND HOW A CREATED ONE READS (the-selling-owner-creates-a-batch, point 5 parts 1
// and 3, A): *Buat Batch* at the right of the title for the selling Owner and up, its icon alone on a phone; after Terima
// the batch's Asal reads *Buat Batch #N* over the teal badge.
//
// `createBatchTo` is the button's way, as the route passes it. The row says it is a created batch from the batch's origin
// (`StockBatch.origin`): Minyak Goreng's 7003 in Gudang Pusat is read as one through the stub (batchAsCreatedForStory —
// origin CREATE_BATCH, its record 7003, its number in this stub, no resi), *Buat Batch #7003*; undone by the stub's reset
// before the next story. Toko Anggrek (team 15), read by its Owner.

const CREATED = 7003n;

const meta = {
  title: "Pages/Selling/Products/Batches/List/Create Batch",
  ...SELLING_BATCHES_META,
  beforeEach: () => {
    SELLING_BATCHES_META.beforeEach();
    batchAsCreatedForStory(CREATED, CREATED);
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE OWNER'S LIST — *Buat Batch* at the right of the title, the brand fill with its plus (the *Restok Baru* look), level
 * with the title; it opens the form. Batch 7003, a created one, reads *Buat Batch #7003* over the teal badge in its Asal.
 */
export const Default: Story = {
  name: "Default · Buat Batch and a created batch",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const button = canvas.getByTestId("open-create-batch");
    await expect(button).toHaveTextContent(i18n.t("restock.createBatch.action"));
    await expect(button.querySelector("svg")).not.toBeNull();
    // At the right of the title, at its top.
    const title = canvas.getByRole("heading", { name: i18n.t("batches.title") }).getBoundingClientRect();
    const at = button.getBoundingClientRect();
    await expect(at.left).toBeGreaterThan(title.right);
    await expect(Math.abs(at.top - title.top)).toBeLessThan(12);

    const source = canvas.getByTestId("selling-batches-source-7003");
    await expect(source).toHaveTextContent(i18n.t("batches.fromCreateBatch", { id: "7003" }));
    const kind = canvas.getByTestId("selling-batches-source-7003-kind");
    await expect(kind).toHaveTextContent(i18n.t("batches.sourceCreateBatch"));
    await expect(kind).toHaveAttribute("data-kind", "create");
    // Every other batch keeps its restock's badge.
    await expect(canvas.getByTestId("selling-batches-source-7002-kind")).toHaveAttribute("data-kind", "restock");
  },
};

/** *Buat Batch* opens the form. */
export const BuatBatchOpensTheForm: Story = {
  name: "Buat Batch opens the form",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("open-create-batch"));
    await canvas.findByTestId("at-create-batch", {}, { timeout: 4000 });
  },
};

/** The created batch opens its record, as *Restok #N* does. */
export const ACreatedBatchOpensItsRecord: Story = {
  name: "A created batch opens its record",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("selling-batches-source-7003"));
    await canvas.findByTestId("at-restock-detail", {}, { timeout: 4000 });
  },
};

/** NOT FOR THE SELLING ADMIN — nor CS, nor the warehouse: the Owner and up only (canCreateBatch). */
export const NotForTheAdmin: Story = {
  name: "Not for the Admin",
  beforeEach: () => {
    asRole(Role.SELLING_ADMIN)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("open-create-batch")).toBeNull();
  },
};

/** ON A PHONE — the icon alone at the title's right, the brand fill; a created batch's card wears the teal badge. */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const button = await canvas.findByTestId("open-create-batch");
    await expect(button).toHaveAccessibleName(i18n.t("restock.createBatch.action"));
    await expect(button).not.toHaveTextContent(i18n.t("restock.createBatch.action"));
    await waitFor(() =>
      expect(canvas.getByTestId("selling-batches-source-7003")).toHaveTextContent(i18n.t("batches.fromCreateBatch", { id: "7003" })),
    );
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
