import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { newestRestockForStory } from "../../../../.storybook/restockStub";
import { restockWriteScenario } from "../../../../.storybook/restockWriteScenario";
import { sessionScenario } from "../../../../.storybook/sessionScenario";
import { toaster } from "../../../components/feedback/Toaster";
import { fillIn } from "../../../components/inputs/fillInStory";
import { RestockKind, RestockRequestStatus } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { BERAS, KECAP, TEPUNG, pickProducts } from "../../restock-form/stories/kit";
import { BATCH_CREATE_META, MELATI, fillTheMocksLines, loaded, pickGudangPusat } from "./kit";

const meta = {
  title: "Pages/Selling/Products/Batches/Create/Save",
  ...BATCH_CREATE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The RestockRequestCreate calls the stub took since the story began. */
const creates = () => restockWriteScenario.writes.filter((w) => w.rpc === "RestockRequestCreate");

/** A unit price is asked of every line — the first thing missing until it is typed. */
export const AUnitPriceIsRequired: Story = {
  name: "A unit price is required",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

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
    const canvas = await loaded(canvasElement);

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
    const canvas = await loaded(canvasElement);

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
