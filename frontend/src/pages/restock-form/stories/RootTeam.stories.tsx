import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { noAccountForStory } from "../../../../.storybook/financialAccountStub";
import { LocationProbe, asTeam, markerWithSearch, pickTeam, routedPage } from "../../../../.storybook/pageStory";
import { asPlatformOnly } from "../../../../.storybook/sessionScenario";
import { restockClient } from "../../../api/clients";
import { comboboxPickSettled, escapeFrom } from "../../../components/chrome/layerStory";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { RestockFormPage } from "../index";
import { BERAS, type Canvas, FORM_META, loaded } from "./kit";

// RESTOCK FORM — FROM THE ROOT TEAM (backlog #199, a-root-restock-picks-the-selling-team). The root team buys nothing of
// its own, so Root and the System Administrator pick the SELLING team first — TeamSelect, narrowed to the selling
// teams, as the root team's order form (the-root-team-order-pickers-are-accepted) — and the form stays hidden until they
// do; then it is that team's own form (its products, accounts…) and raises the restock FOR it. The pick rides the
// address (`?team=12`), so *Restok* on a product page in the root team's *Produk* scope opens the form already on its
// team, the product on its first line. Inside a selling team there is no picker. The page's stories are grouped by the
// part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Restock/Form/RootTeam",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const MELATI = 12n; // SL-01 — the team the stories pick
const GULA = 73n; // Toko Kenanga's (SL-02) own product
const BCA_OPS = 1301n; // Toko Melati's BCA Operasional

const routes = [
  {
    path: "/inventories/restock/new",
    element: (
      <>
        <RestockFormPage key="create" />
        <LocationProbe hidden />
      </>
    ),
  },
  markerWithSearch("/products", "at-products"),
  markerWithSearch("/products/:productId", "at-product-page"),
];

const AtTheForm = routedPage(routes, "/inventories/restock/new");
// Beras's page in the root team's Produk scope, on Toko Melati, opened the form — Gudang Pusat and 3 picked there.
const FromAScopedProductPage = routedPage(routes, {
  pathname: "/inventories/restock/new",
  search: `?product=${BERAS}&warehouse=11&qty=3&team=${MELATI}`,
  state: { from: `/products/${BERAS}?team=${MELATI}` },
});

/** Root, a member of the root team only, standing in it. */
function asRootOnTheRootTeam() {
  asPlatformOnly(Role.ROOT, [])();
  asTeam(1n)();
}

/** The System Administrator, the same. */
function asAdministratorOnTheRootTeam() {
  asPlatformOnly(Role.ADMINISTRATOR, [])();
  asTeam(1n)();
}

async function pickSellingTeam(canvas: Canvas, code: string) {
  await pickTeam(await canvas.findByTestId("restock-form-team-picker", {}, { timeout: 5000 }), code);
}

async function addressIs(canvas: Canvas, search: string) {
  await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(search), { timeout: 4000 });
}

/** The products the open picker offers — then closed again. */
async function pickerOffers(canvas: Canvas, present: bigint, absent: bigint) {
  await userEvent.click(canvas.getByTestId("restock-pick-products"));
  const row = await screen.findByTestId(`product-picker-option-${present}`, {}, { timeout: 5000 });
  await waitFor(() => expect(row).toBeVisible());
  await expect(screen.queryByTestId(`product-picker-option-${absent}`)).toBeNull();
  // Esc once the picker hears it (escapeFrom): pressed before its layer armed, the Esc went to the page and the picker
  // stayed open — red under the batched late-frame probe (#409).
  await escapeFrom(screen.getByTestId("product-picker-dialog"));
  await waitFor(() => expect(screen.queryByTestId("product-picker-dialog")).toBeNull());
}

/** Every restock of `teamId` carrying this resi, as the stub's server holds them now. */
async function restocksWithResi(teamId: bigint, resi: string) {
  const res = await restockClient.restockRequestList({ teamId, page: { page: 1, limit: 100 } });
  const rows = res.items.flatMap((it) => (it.d.case === "restockRequest" ? Object.values(it.d.value.mapData) : []));

  return rows.filter((r) => r.receipt === resi);
}

/** Nothing picked: the picker and its help alone — no form, since the form is the picked team's. */
export const RootTeamPicksTheTeamFirst: Story = {
  name: "Root team: pick the team first",
  render: () => <AtTheForm />,
  beforeEach: asRootOnTheRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("restock-form-pick-team")).toBeVisible(), { timeout: 5000 });
    const picker = within(canvas.getByTestId("restock-form-team-picker")).getByRole("combobox");
    await expect(picker).toHaveAttribute("placeholder", "Pick a selling team");
    await expect(canvas.getByTestId("restock-form-team-help")).toHaveTextContent("The restock is raised for this team");
    await expect(canvas.queryByTestId("restock-create-page")).toBeNull();
    await expect(canvas.queryByTestId("restock-pick-products")).toBeNull();
    await expect(canvas.queryByTestId("submit-restock")).toBeNull();
  },
};

/** The picker offers the selling teams alone — no warehouse, no root team. */
export const RootTeamPicksASellingTeamOnly: Story = {
  name: "Root team: selling teams only",
  render: () => <AtTheForm />,
  beforeEach: asRootOnTheRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = await canvas.findByTestId("restock-form-team-picker", {}, { timeout: 5000 });
    await userEvent.click(within(field).getByRole("combobox"));

    await waitFor(() => expect(screen.queryAllByTestId("team-select-option-SL-01").length).toBeGreaterThan(0));
    const codes = screen.queryAllByTestId(/^team-select-option-/).map((o) => o.dataset.testid!.replace("team-select-option-", ""));
    await expect([...new Set(codes)].sort()).toEqual(["SL-01", "SL-02", "SL-03"]);
  },
};

/** A team picked: its own form under the picker, the pick in the address; another team is another catalogue. */
export const RootTeamPickedATeam: Story = {
  name: "Root team: a team picked",
  render: () => <AtTheForm />,
  beforeEach: asRootOnTheRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await pickSellingTeam(canvas, "SL-01");
    await waitFor(() => expect(canvas.getByTestId("restock-create-page")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("restock-form-pick-team")).toBeNull();
    await waitFor(() => expect(within(canvas.getByTestId("restock-form-team-picker")).getByRole("combobox")).toHaveValue("Toko Melati"));
    await addressIs(canvas, `?team=${MELATI}`);
    await pickerOffers(canvas, BERAS, GULA);

    // Toko Kenanga: its own catalogue, not Melati's.
    await pickSellingTeam(canvas, "SL-02");
    await addressIs(canvas, "?team=13");
    await waitFor(() => expect(within(canvas.getByTestId("restock-form-team-picker")).getByRole("combobox")).toHaveValue("Toko Kenanga"));
    await pickerOffers(canvas, GULA, BERAS);
  },
};

/** The restock is raised FOR the picked team (12) — never as the root team (1) — and, opened with nothing to return to,
 * Buat lands on that team's Produk in the root team's scope: no switch. */
export const RootTeamRaisesForThePickedTeam: Story = {
  name: "Root team: raised for the picked team",
  render: () => <AtTheForm />,
  beforeEach: asRootOnTheRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const resi = "JNE-ROOT-0001";

    await pickSellingTeam(canvas, "SL-01");
    await loaded(canvasElement, "restock-create-page");

    await userEvent.click(canvas.getByTestId("restock-pick-products"));
    const row = await screen.findByTestId(`product-picker-option-${BERAS}`, {}, { timeout: 5000 });
    await waitFor(() => expect(row).toBeVisible());
    await userEvent.click(row);
    await userEvent.click(await screen.findByTestId("product-picker-confirm"));
    await waitFor(() => expect(screen.queryByTestId("product-picker-dialog")).toBeNull());

    await fillIn(canvas.getByTestId("restock-total-price-0"), "650000");
    await pickTeam(canvas.getByTestId("restock-warehouse"), "WH-01");

    // Each pick settled before the next field (pickOption, comboboxPickSettled): a list hands the focus back to its
    // field a frame after the pick, and the resi typed meanwhile lost keys to it — the restock then carried another
    // resi, red under the late-frame probes (#409).
    // The account is a search select now: its list never takes the focus, so the pick settles as a combobox's.
    await userEvent.click(canvas.getByTestId("restock-finance-account"));
    const account = await canvas.findByTestId(`restock-finance-account-option-${BCA_OPS}`, {}, { timeout: 4000 });
    await waitFor(() => expect(account).toBeVisible());
    const accounts = account.closest<HTMLElement>('[data-part="content"]') ?? account;
    await userEvent.click(account);
    await comboboxPickSettled(accounts);

    await userEvent.click(within(canvas.getByTestId("restock-courier")).getByRole("combobox"));
    const courier = await screen.findByTestId("shipment-channel-option-jne", {}, { timeout: 4000 });
    await waitFor(() => expect(courier).toBeVisible());
    const couriers = courier.closest<HTMLElement>('[data-part="content"]') ?? courier;
    await userEvent.click(courier);
    await comboboxPickSettled(couriers);

    const receipt = canvas.getByTestId("restock-receipt");
    await fillIn(receipt, resi);
    await waitFor(() => expect(receipt).toHaveValue(resi));
    await waitFor(() => expect(canvas.getByTestId("submit-restock")).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("submit-restock"));

    await canvas.findByTestId("at-products", {}, { timeout: 5000 });
    await expect(canvas.getByTestId("location-search")).toHaveTextContent(`?team=${MELATI}`);
    await expect(await restocksWithResi(MELATI, resi)).toHaveLength(1);
    await expect(await restocksWithResi(1n, resi)).toHaveLength(0);
  },
};

/** *Restok* on a product page in the root team's scope: the form opens on that page's team — the picker set, the
 * product on its first line at the quantity and warehouse picked there. */
export const RootTeamFromAScopedProductPage: Story = {
  name: "Root team: from a scoped product page",
  render: () => <FromAScopedProductPage />,
  beforeEach: asRootOnTheRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-create-page");

    await waitFor(() => expect(canvas.getByTestId("restock-line-0")).toHaveTextContent("Beras Pandan Wangi 5kg"), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("restock-qty-0")).toHaveValue("3");
    await waitFor(() => expect(within(canvas.getByTestId("restock-form-team-picker")).getByRole("combobox")).toHaveValue("Toko Melati"));
    await expect(canvas.queryByTestId("restock-form-pick-team")).toBeNull();
    await waitFor(() => expect(within(canvas.getByTestId("restock-warehouse")).getByRole("combobox")).toHaveValue("Gudang Pusat"));
  },
};

/** …and Back returns to the scoped product page that opened it, its pick kept. */
export const RootTeamBackToTheScopedProductPage: Story = {
  name: "Root team: back to the scoped product page",
  render: () => <FromAScopedProductPage />,
  beforeEach: asRootOnTheRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-create-page");
    await waitFor(() => expect(canvas.getByTestId("restock-line-0")).toBeVisible(), { timeout: 5000 });

    await userEvent.click(canvas.getByTestId("restock-create-back"));
    await canvas.findByTestId("at-product-page", {}, { timeout: 5000 });
    await expect(canvas.getByTestId("location-search")).toHaveTextContent(`?team=${MELATI}`);
  },
};

/** Another team picked on a preset form starts it again: the last team's product is not this one's, so the line goes
 * (a-restock-carries-only-the-teams-own-products); the pick alone stays in the address, and Back still returns to the
 * page that opened the form. */
export const RootTeamAnotherTeamDropsThePreset: Story = {
  name: "Root team: another team drops the preset",
  render: () => <FromAScopedProductPage />,
  beforeEach: asRootOnTheRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-create-page");
    await waitFor(() => expect(canvas.getByTestId("restock-line-0")).toBeVisible(), { timeout: 5000 });

    await pickSellingTeam(canvas, "SL-02");
    await addressIs(canvas, "?team=13");
    await expect(canvas.getByTestId("location-search").textContent).toBe("?team=13");
    await waitFor(() => expect(canvas.getByTestId("restock-no-products")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("restock-line-0")).toBeNull();

    await userEvent.click(canvas.getByTestId("restock-create-back"));
    await canvas.findByTestId("at-product-page", {}, { timeout: 5000 });
  },
};

/** The account box's helper link opens the PICKED team's accounts (`?team=12`, the root team's money scope) — not the
 * root team's own. */
export const RootTeamAccountLinkCarriesThePick: Story = {
  name: "Root team: the account link carries the pick",
  render: () => <FromAScopedProductPage />,
  beforeEach: () => {
    asRootOnTheRootTeam();
    noAccountForStory(MELATI);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-create-page");

    const link = await canvas.findByTestId("restock-finance-account-open", {}, { timeout: 5000 });
    await expect(link.closest("a") ?? link).toHaveAttribute("href", `/financial-accounts?team=${MELATI}`);
  },
};

/** The System Administrator, the root team's other role that passes every team's scope: the same picker and form. */
export const AdministratorPicksTheTeamToo: Story = {
  name: "Administrator: the same picker",
  render: () => <AtTheForm />,
  beforeEach: asAdministratorOnTheRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("restock-form-pick-team")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("restock-create-page")).toBeNull();

    await pickSellingTeam(canvas, "SL-01");
    await waitFor(() => expect(canvas.getByTestId("restock-create-page")).toBeVisible(), { timeout: 5000 });
    await addressIs(canvas, `?team=${MELATI}`);
  },
};

/** Inside a selling team nothing changed: no picker, its own form at once, and its account link as it was. */
export const SellingTeamHasNoPicker: Story = {
  name: "Selling team: no picker",
  render: () => <AtTheForm />,
  beforeEach: () => {
    noAccountForStory(MELATI);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "restock-create-page");

    await expect(canvas.queryByTestId("restock-form-team-picker")).toBeNull();
    await expect(canvas.queryByTestId("restock-form-pick-team")).toBeNull();
    const link = await canvas.findByTestId("restock-finance-account-open", {}, { timeout: 5000 });
    await expect(link.closest("a") ?? link).toHaveAttribute("href", "/financial-accounts");
  },
};
