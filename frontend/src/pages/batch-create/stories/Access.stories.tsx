import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { asTeam, pickTeam } from "../../../../.storybook/pageStory";
import { createdBatchOpenLossScenario } from "../../../../.storybook/restockStub";
import { asPlatformOnly, asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { BERAS, pickProducts } from "../../restock-form/stories/kit";
import { BATCH_CREATE_META, MELATI, pickGudangPusat, threeBerasLost } from "./kit";

const meta = {
  title: "Pages/Selling/Products/Batches/Create/Access",
  ...BATCH_CREATE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * NOT THE SELLING ADMIN'S (⚠ my spec, `canCreateBatch`) — the Admin typing the address lands on Produk ▸ Batch: the form
 * is the Owner's and up's, as the button is. (The Owner's side: every other story.)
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
