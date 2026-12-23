import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { asTeam, markerWithSearch, routedPage } from "../../../../.storybook/pageStory";
import { productsNow } from "../../../../.storybook/productScenario";
import { asRole, sessionScenario } from "../../../../.storybook/sessionScenario";
import { teamCodeScenario } from "../../../../.storybook/teamCodeStub";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import {
  MELATI,
  asAdministratorOnTheRootTeam,
  asRootAlsoInMelati,
  asRootOnTheRootTeam,
  at,
  melatiListed,
  pickSellingTeam,
  rootProductsRoutes,
} from "./rootTeamKit";

// PRODUCTS — THE ROOT TEAM'S PRODUK (backlog #179, the-root-team-picks-a-selling-team-to-manage-its-products, built as
// the-root-team-products-prototype-is-accepted drew it). Root, on the root team, picks a selling team and manages its
// products from there: the picker in a bar over the page, the picked team's own list, archive, product page and form
// under it — the live screens, scoped to the picked team by features/team/RootTeamScope.tsx. The pick rides every
// address (`?team=12`) through ONE helper, useScopedPath. The menu and the screens in the app's frame are
// ./RootTeamShell.stories.tsx; what both share, ./rootTeamKit.tsx.

const routes = [
  rootProductsRoutes(),
  markerWithSearch("/orders/new", "at-order-form"),
  markerWithSearch("/inventories/restock/new", "at-restock-form"),
];
const AtProducts = routedPage(routes, "/products");
const AtMelati = routedPage(routes, "/products?team=12");
const AtAProductWithNoPick = routedPage(routes, "/products/74");
const AtAWarehouse = routedPage(routes, "/products?team=11");
// Toko Anggrek's Minyak (700) — stock in two warehouses, so its page offers Buat Pesanan.
const AtAnggreksMinyak = routedPage(routes, "/products/700?team=15");

const meta = {
  title: "Pages/Root/Products",
  component: AtProducts,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: asRootOnTheRootTeam,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Before a pick: the page's title and lead, the picker in its bar — the selling teams only, the name alone — and the
 * prompt where the list will be. No list is drawn: the root team owns no products. */
export const BeforeAPick: Story = {
  name: "Before a pick",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("root-products-heading", {}, { timeout: 5000 })).toHaveTextContent("Products");
    await expect(canvas.getByText("Any selling team's catalogue — pick the team whose products you manage.")).toBeVisible();
    await expect(canvas.getByTestId("root-products-pick-team")).toHaveTextContent(
      "Pick a selling team to see and manage its products.",
    );
    const picker = within(canvas.getByTestId("root-products-team-picker")).getByRole("combobox");
    await expect(picker).toHaveAttribute("placeholder", "Pick a selling team");
    await expect(canvas.queryByTestId("root-products-acting-as")).toBeNull();
    await expect(canvas.queryByTestId("products-page")).toBeNull();
    await at(canvasElement, "/products");
  },
};

/** Picking Toko Melati opens ITS list exactly as inside it — its title and badge, Arsip, Produk Baru, its six products —
 * under the bar that now says Root acts there as a non-member; the pick is in the URL. */
export const PickingATeam: Story = {
  name: "Picking a team",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("root-products-pick-team", {}, { timeout: 5000 });

    await pickSellingTeam(canvasElement, "SL-01");

    await melatiListed(canvasElement);
    await at(canvasElement, "/products?team=12");
    await expect(canvas.getByTestId("products-page")).toHaveTextContent("Toko Melati");
    await expect(canvas.getByTestId("open-create-product")).toBeVisible();
    await expect(canvas.getByTestId("open-archived-products")).toBeVisible();
    await expect(canvas.getByTestId("root-products-acting-as")).toHaveTextContent(
      "Not a member of this team — acting as Root.",
    );
    await expect(canvas.queryByTestId("root-products-pick-team")).toBeNull();
    await expect(within(canvas.getByTestId("root-products-team-picker")).getByRole("combobox")).toHaveValue("Toko Melati");
  },
};

/** The picker lists the SELLING teams alone — no warehouse, and no root team (it owns no products). */
export const OnlySellingTeams: Story = {
  name: "Only selling teams",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByTestId("root-products-team-picker", {}, { timeout: 5000 });
    await userEvent.click(within(field).getByRole("combobox"));

    await waitFor(() => expect(screen.queryAllByTestId("team-select-option-SL-01").length).toBeGreaterThan(0));
    const codes = screen.queryAllByTestId(/^team-select-option-/).map((o) => o.dataset.testid!.replace("team-select-option-", ""));
    await expect([...new Set(codes)].sort()).toEqual(["SL-01", "SL-02", "SL-03"]);
  },
};

/** Opened with the pick in its address (a refresh, a pasted link): the same team's list, no pick needed. */
export const AfterAPick: Story = {
  name: "After a pick",
  render: () => <AtMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await melatiListed(canvasElement);

    await expect(canvas.getByTestId("root-products-acting-as")).toBeVisible();
    await at(canvasElement, "/products?team=12");
  },
};

/** Arsip carries the pick in its OWN link — the archive opens on Toko Melati, and its way back returns to the same
 * team's list. */
export const TheArchiveKeepsThePick: Story = {
  name: "Archive keeps the pick",
  render: () => <AtMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await melatiListed(canvasElement);

    await userEvent.click(canvas.getByTestId("open-archived-products"));
    await canvas.findByTestId("products-archive-page", {}, { timeout: 5000 });
    await at(canvasElement, "/products/archived?team=12");
    await expect(canvas.getByTestId("root-products-acting-as")).toBeVisible();

    await userEvent.click(canvas.getByTestId("products-archive-back"));
    await melatiListed(canvasElement);
    await at(canvasElement, "/products?team=12");
  },
};

/** A row opens the product's own page, in the picked team, under the same bar — its address keeps the pick — and the
 * back arrow returns to the list with the same pick. The page's Riwayat is read in Toko Melati. */
export const AProductPage: Story = {
  name: "A product page",
  render: () => <AtMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await melatiListed(canvasElement);
    teamCodeScenario.logReads.length = 0;

    await userEvent.click(canvas.getByTestId("product-row-SL-01-BERAS-5K"));
    await waitFor(() => expect(canvas.getByTestId("product-detail-name")).toHaveTextContent("Beras Pandan Wangi 5kg"), {
      timeout: 8000,
    });
    await at(canvasElement, "/products/74?team=12");
    await expect(canvas.getByTestId("root-products-acting-as")).toBeVisible();
    await expect(within(canvas.getByTestId("root-products-team-picker")).getByRole("combobox")).toHaveValue("Toko Melati");
    await waitFor(() => expect(teamCodeScenario.logReads.length).toBeGreaterThan(0), { timeout: 5000 });
    await expect(teamCodeScenario.logReads.every((read) => read.teamId === MELATI)).toBe(true);

    await userEvent.click(canvas.getByTestId("product-detail-back"));
    await melatiListed(canvasElement);
    await at(canvasElement, "/products?team=12");
  },
};

/** Produk Baru opens the form in the picked team — its address keeps the pick, its code composed under Toko Melati's
 * team code — and Back returns to the same list. */
export const TheNewProductForm: Story = {
  name: "New product form",
  render: () => <AtMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await melatiListed(canvasElement);

    await userEvent.click(canvas.getByTestId("open-create-product"));
    await canvas.findByTestId("product-edit-page", {}, { timeout: 5000 });
    await at(canvasElement, "/products/new?team=12");
    await waitFor(() => expect(canvas.getByTestId("product-edit-sku-prefix")).toHaveTextContent("SL-01-"));
    await expect(canvas.getByTestId("root-products-acting-as")).toBeVisible();

    await userEvent.click(canvas.getByTestId("product-edit-back"));
    await melatiListed(canvasElement);
    await at(canvasElement, "/products?team=12");
  },
};

/** ONE ROOT WRITE — an edit save, from the product's page: the form's address keeps the pick, the save lands in Toko
 * Melati's catalogue (the stub finds the product only under the team the request names), and the form knows it was
 * opened from the product's page WITH the pick — it returns there, not to the list. */
export const ARootEditSave: Story = {
  name: "A Root edit save",
  render: () => <AtMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await melatiListed(canvasElement);

    await userEvent.click(canvas.getByTestId("product-row-SL-01-GULA-AREN"));
    await waitFor(() => expect(canvas.getByTestId("product-detail-name")).toHaveTextContent("Gula Aren Cair 500ml"), {
      timeout: 8000,
    });
    await userEvent.click(canvas.getByTestId("product-detail-edit"));
    await canvas.findByTestId("product-edit-page", {}, { timeout: 5000 });
    await at(canvasElement, "/products/9171/edit?team=12");
    const name = canvas.getByTestId("product-edit-name");
    await waitFor(() => expect(name).toHaveValue("Gula Aren Cair 500ml"));

    await userEvent.clear(name);
    await fillIn(name, "Gula Aren Cair 1L");
    await userEvent.click(canvas.getByTestId("product-edit-save"));

    await waitFor(() => expect(canvas.getByTestId("product-detail-name")).toHaveTextContent("Gula Aren Cair 1L"), {
      timeout: 8000,
    });
    await at(canvasElement, "/products/9171?team=12");
    const saved = productsNow().find((p) => p.id === 9171n)!;
    await expect(saved.teamId).toBe(MELATI);
    await expect(saved.name).toBe("Gula Aren Cair 1L");
    await expect(canvas.getByTestId("root-products-acting-as")).toBeVisible();
  },
};

/** Buat Pesanan from the picked team's product page opens the root team's order form ON that team — the form keeps its
 * selling team in the same `?team=` (root-manages-every-teams-orders-from-the-root-team). Restok the same, below. */
export const TheOrderFormKeepsThePick: Story = {
  name: "Order form keeps the pick",
  render: () => <AtAnggreksMinyak />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("product-detail-name")).toBeVisible(), { timeout: 8000 });
    await waitFor(() => expect(canvas.getByTestId("product-detail-order")).toBeEnabled(), { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("product-detail-order"));
    const dialog = await screen.findByTestId("start-order-dialog");
    await waitFor(() => expect(within(dialog).getByTestId("start-order-continue")).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(within(dialog).getByTestId("start-order-continue"));

    await canvas.findByTestId("at-order-form", {}, { timeout: 5000 });
    await expect(canvas.getByTestId("location-search").textContent).toMatch(/^\?product=700&warehouse=\d+&qty=1&team=15$/);
  },
};

/** Restok from the picked team's product page opens the root team's restock form ON that team (backlog #199,
 * a-root-restock-picks-the-selling-team) — the same `?team=` beside the product, its warehouse and quantity — so the
 * form starts on that team with the product on its first line (pages/restock-form/stories/RootTeam.stories.tsx). */
export const TheRestockFormKeepsThePick: Story = {
  name: "Restock form keeps the pick",
  render: () => <AtAnggreksMinyak />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("product-detail-name")).toBeVisible(), { timeout: 8000 });

    await userEvent.click(canvas.getByTestId("product-detail-restock"));
    const dialog = await screen.findByTestId("start-restock-dialog");
    // A restock lands in ONE warehouse, asked here (the-order-and-restock-start-on-the-page): Gudang Pusat.
    await userEvent.click(await within(dialog).findByTestId("start-warehouse-11", {}, { timeout: 5000 }));
    await waitFor(() => expect(within(dialog).getByTestId("start-restock-continue")).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(within(dialog).getByTestId("start-restock-continue"));

    await canvas.findByTestId("at-restock-form", {}, { timeout: 5000 });
    await expect(canvas.getByTestId("location-search").textContent).toBe("?product=700&warehouse=11&qty=1&team=15");
  },
};

/** A product's address WITHOUT a pick (typed by hand, an old link): nothing of any team is read — the page's prompt. */
export const AProductWithNoPick: Story = {
  name: "A product with no pick",
  render: () => <AtAProductWithNoPick />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("root-products-pick-team")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("product-detail-name")).toBeNull();
    await expect(canvas.queryByTestId("product-detail-loading")).toBeNull();
    await at(canvasElement, "/products/74");
  },
};

/** An address naming a team that owns no catalogue (a warehouse, hand-typed): the prompt, never that team's screen. */
export const NotASellingTeam: Story = {
  name: "Not a selling team",
  render: () => <AtAWarehouse />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("root-products-pick-team")).toBeVisible(), { timeout: 8000 });
    await expect(canvas.queryByTestId("warehouse-products-page")).toBeNull();
    await expect(canvas.queryByTestId("products-page")).toBeNull();
  },
};

/** The System Administrator, the root team's other role that passes every team's scope, the same — the bar names them. */
export const TheAdministrator: Story = {
  name: "The Administrator",
  beforeEach: asAdministratorOnTheRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("root-products-pick-team", {}, { timeout: 5000 });

    await pickSellingTeam(canvasElement, "SL-01");

    await melatiListed(canvasElement);
    await expect(canvas.getByTestId("root-products-acting-as")).toHaveTextContent(
      "Not a member of this team — acting as System Administrator.",
    );
    await expect(canvas.getByTestId("open-create-product")).toBeVisible();
  },
};

/** ⚠ build detail: Root who also holds a role in the picked team acts there as that member — the list, the picker, and
 * no *Not a member* words. */
export const RootWhoIsAMember: Story = {
  name: "Root who is a member",
  beforeEach: asRootAlsoInMelati,
  render: () => <AtMelati />,
  play: async ({ canvasElement }) => {
    const canvas = await melatiListed(canvasElement);

    await expect(canvas.getByTestId("root-products-team-picker")).toBeVisible();
    await expect(canvas.queryByTestId("root-products-acting-as")).toBeNull();
  },
};

/** Any other team's Produk is what it was: a selling team's own list, no bar, and its links carry no pick. */
export const ASellingTeamUnchanged: Story = {
  name: "A selling team unchanged",
  // The meta's beforeEach (Root on the root team alone) ran first: every team's member again, as Toko Anggrek's Owner.
  beforeEach: () => {
    sessionScenario.memberOf = null;
    asRole(Role.SELLING_OWNER)();
    asTeam(15n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("products-page", {}, { timeout: 8000 });

    await expect(canvas.queryByTestId("root-products-page")).toBeNull();
    await expect(canvas.queryByTestId("root-products-scope-bar")).toBeNull();
    await userEvent.click(canvas.getByTestId("open-create-product"));
    await canvas.findByTestId("product-edit-page", {}, { timeout: 5000 });
    await at(canvasElement, "/products/new");
  },
};
