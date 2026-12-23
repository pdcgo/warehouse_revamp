import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { productPlacesForStory } from "../../../../.storybook/batchStub";
import { asTeam } from "../../../../.storybook/pageStory";
import { PRODUCT_TAG, productTagScenario } from "../../../../.storybook/productTagScenario";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { besideTheSidebarOnADesktop, loaded, routedAt, tr } from "./kit";
import { testsAt } from "../../../../.storybook/testViewport";

// THE WAREHOUSE PRODUCT PAGE — THE PRODUCT'S TAGS, READ-ONLY (backlog #148, live: the-team-code-and-product-tags-
// prototype-is-accepted). A warehouse holding the product's stock sees its tags (products-have-their-own-tag-list, 🔄 who
// sees) — as chips, all of them, in the subject card beside its picture (#446, README ⚠8); it changes none (only the
// owning team's writers do — a warehouse writes no product, only-a-selling-team-owns-a-catalogue). The page reads the
// product by id (ProductByIds, which carries no tags), so the chips come from ONE ProductTagsByIds beside the page's other
// reads (productTagStub.ts: the team's own products and the ones it holds; anything else absent). Gudang Pusat (11) holds
// Minyak (700).

const GUDANG_PUSAT = 11n;

const AtMinyak = routedAt(700);
const AtGula = routedAt(73);

const meta = {
  title: "Pages/Warehouse/Products/Detail/Tags",
  component: AtMinyak,
  parameters: { signedIn: true, dataRouter: true },
  decorators: [besideTheSidebarOnADesktop],
  globals: testsAt("desktop1440"),
  beforeEach: () => {
    asTeam(GUDANG_PUSAT)();
    asRole(Role.WAREHOUSE_STAFF)();
    productPlacesForStory({ "700": [[41n, 4n]], "73": [[41n, 5n]] });
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** In the subject card, every tag as a chip — need_reprint_code first, locked — and nothing to change them with. One read
 *  for them: ProductTagsByIds, asked for this product alone. */
export const TheTagsReadOnly: Story = {
  name: "Tags, read-only",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const tags = within(await canvas.findByTestId("wp-tags", {}, { timeout: 5000 }));

    await expect(canvas.getByTestId("warehouse-product-page")).toHaveTextContent("SL-03-ANG-001");
    await expect(within(canvas.getByTestId("warehouse-product-card")).getByTestId("wp-tags")).toBeVisible();

    await expect(tags.getAllByTestId(/^wp-tags-\d+$/).map((el) => el.textContent)).toEqual(["need_reprint_code", "Laris", "Promo Lebaran"]);
    await expect(tags.getByTestId(`wp-tags-${PRODUCT_TAG.reprint}-lock`)).toBeInTheDocument();
    await expect(tags.queryByTestId(`wp-tags-${PRODUCT_TAG.laris}-remove`)).toBeNull();
    await expect(tags.queryByTestId("wp-tags-more")).toBeNull();
    await expect(productTagScenario.byIdsCalls).toEqual([[700n]]);
  },
};

/** A product with no tags draws no chip — the card says it has none (*Belum ada tag*). */
export const NoTags: Story = {
  name: "No tags — said",
  render: () => <AtGula />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(productTagScenario.byIdsCalls).toEqual([[73n]]));
    await new Promise((resolve) => setTimeout(resolve, 200));

    await expect(canvas.queryByTestId("wp-tags")).toBeNull();
    await expect(canvas.getByTestId("wp-tags-none")).toHaveTextContent(tr("warehouseProduct.noTags"));
  },
};

/** On a phone the chips wrap inside the card. */
export const OnAPhone: Story = {
  name: "Phone",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const tags = await canvas.findByTestId("wp-tags", {}, { timeout: 5000 });

    await expect(tags.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
  },
};
