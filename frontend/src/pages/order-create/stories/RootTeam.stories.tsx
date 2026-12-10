import { useMemo } from "react";
import { RouterProvider, createMemoryRouter } from "react-router-dom";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { users } from "../../../../.storybook/fixtures";
import { withRefDrafts } from "../../../../.storybook/duplicateRefStub";
import { asTeam, pickTeam } from "../../../../.storybook/pageStory";
import { asPlatformOnly, orderCreateScenario } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import {
  ORDER_CREATE_META,
  routes,
  fillOrderRef,
  fillSellPrice,
  passTheChecks,
  pickCourier,
  pickOrderDate,
  pickProduct,
} from "./kit";

// NEW ORDER, FROM THE ROOT TEAM (root-manages-every-teams-orders-from-the-root-team). The root team holds no shops, so
// Root and the Administrator pick the selling team FIRST — TeamSelect, narrowed to the selling teams — and the form
// stays hidden until they do; then it works exactly as inside that team (its shops, warehouses, stock, credit…) and
// places the order FOR it, an override badged *by Root team*. Another team picked starts the form again. Inside a
// selling team there is no picker. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Outbound/Orders/Form/RootTeam",
  ...ORDER_CREATE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The smallest order Toko Melati places: its own shop, a courier, its own Beras (74), the date, the price, the ref. */
async function fillMelatiOrder(canvasElement: HTMLElement, ref: string) {
  const canvas = within(canvasElement);

  await userEvent.type(canvas.getByTestId("order-create-customer-name"), "Bu Ani", { delay: 40 });
  await userEvent.click(canvas.getByTestId("shop-select"));
  const shop = await canvas.findByTestId("shop-select-option-21");
  await waitFor(() => expect(shop).toBeVisible());
  await userEvent.click(shop);
  await pickCourier(canvasElement);
  await pickProduct(canvasElement, 74n);
  await pickOrderDate(canvasElement);
  await fillSellPrice(canvasElement);
  await fillOrderRef(canvasElement, ref);

  const create = canvas.getByTestId("order-create-save");
  await waitFor(() => expect(create).toBeEnabled(), { timeout: 5000 });

  return create;
}

/** Root, a member of the root team only, standing in it. */
function asRootTeam() {
  asPlatformOnly(Role.ROOT, [])();
  asTeam(1n)();
}

/** Nothing picked: the picker alone — no form, since the form is the picked team's. */
export const RootTeamPicksTheTeamFirst: Story = {
  name: "Root team: pick the team first",
  beforeEach: asRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-create-team-picker")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("order-create-team-help")).toHaveTextContent("The order is placed for this team");
    await expect(canvas.queryByTestId("order-create-page")).toBeNull();
    await expect(canvas.queryByTestId("shop-select")).toBeNull();
  },
};

/** A team picked: the form, under the picker, as inside Toko Melati. */
export const RootTeamPickedATeam: Story = {
  name: "Root team: a team picked",
  beforeEach: asRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await pickTeam(await canvas.findByTestId("order-create-team-picker", {}, { timeout: 5000 }), "SL-01");

    await waitFor(() => expect(canvas.getByTestId("order-create-page")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.getByTestId("order-create-team-picker")).toBeInTheDocument();
  },
};

/** The picked team's shops — Melati's, then Kenanga's alone — and another team starts the form again. */
export const RootTeamGetsThePickedTeamsShops: Story = {
  name: "Root team: the picked team's shops",
  beforeEach: asRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await pickTeam(await canvas.findByTestId("order-create-team-picker", {}, { timeout: 5000 }), "SL-01");
    await userEvent.type(await canvas.findByTestId("order-create-customer-name"), "Bu Ani", { delay: 40 });

    await userEvent.click(canvas.getByTestId("shop-select"));
    await waitFor(() => expect(canvas.getByTestId("shop-select-option-21")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("shop-select-option-24")).toBeNull();
    await userEvent.keyboard("{Escape}");

    // Toko Kenanga: its one shop, and the form as it opens — the name typed for Melati is gone.
    await pickTeam(canvas.getByTestId("order-create-team-picker"), "SL-02");
    await waitFor(() => expect(canvas.getByTestId("order-create-customer-name")).toHaveValue(""), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("shop-select"));
    await waitFor(() => expect(canvas.getByTestId("shop-select-option-24")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("shop-select-option-21")).toBeNull();
  },
};

/** The order is placed FOR the picked team (12) — never as the root team (1). */
export const RootTeamPlacesForThePickedTeam: Story = {
  name: "Root team: placed for the picked team",
  beforeEach: asRootTeam,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await pickTeam(await canvas.findByTestId("order-create-team-picker", {}, { timeout: 5000 }), "SL-01");
    await waitFor(() => expect(canvas.getByTestId("order-create-page")).toBeVisible(), { timeout: 5000 });

    await userEvent.click(await fillMelatiOrder(canvasElement, "SP-ROOT-0001"));
    await passTheChecks();

    await waitFor(() => expect(screen.getByTestId("at-order-detail")).toBeInTheDocument(), { timeout: 5000 });
    await expect(orderCreateScenario.teams).toEqual([12n]);
  },
};

/** Inside a selling team nothing changed: no picker, and the order is the session team's own. */
export const SellingTeamHasNoPicker: Story = {
  name: "Selling team: no picker",
  beforeEach: asTeam(12n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-create-page")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("order-create-team-picker")).toBeNull();

    await userEvent.click(await fillMelatiOrder(canvasElement, "SP-SELL-0001"));
    await passTheChecks();

    await waitFor(() => expect(screen.getByTestId("at-order-detail")).toBeInTheDocument(), { timeout: 5000 });
    await expect(orderCreateScenario.teams).toEqual([12n]);
  },
};

// ── A DRAFT FROM THE ROOT TEAM (backlog #186) ──────────────────────────────────────────────────────────────────────────

/** Root's own draft 201 on Melati Official + MEL-9001, in Toko Melati (12) — the duplicate warning links to it. */
const rootsDraftOnTheRef = withRefDrafts({
  draftId: 201n,
  teamId: 12n,
  shopId: 21n,
  ref: "MEL-9001",
  createdAtUnix: 1_756_000_000n,
  source: "ScraperX",
  authorUserId: users[0]!.id,
});

/** The duplicate warning's draft link carries the picked team (`&team=12`), so the new tab opens Melati's form, not the picker. */
export const RootTeamsDraftLinkCarriesThePickedTeam: Story = {
  name: "Root team: a draft link carries the picked team",
  beforeEach: () => {
    asRootTeam();
    rootsDraftOnTheRef();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await pickTeam(await canvas.findByTestId("order-create-team-picker", {}, { timeout: 5000 }), "SL-01");
    await waitFor(() => expect(canvas.getByTestId("order-create-page")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(await fillMelatiOrder(canvasElement, "MEL-9001"));

    const dialog = await screen.findByTestId("duplicate-ref-dialog", {}, { timeout: 5000 });
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(within(dialog).getByTestId("duplicate-ref-draft-link-201")).toHaveAttribute(
      "href",
      "/outbound/orders/new?draft=201&team=12",
    );
  },
};

/** Inside the selling team the same link is as it was — no `team=`. */
export const SellingTeamsDraftLinkHasNoTeam: Story = {
  name: "Selling team: a draft link has no team",
  beforeEach: () => {
    asTeam(12n)();
    rootsDraftOnTheRef();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-create-page")).toBeVisible(), { timeout: 5000 });
    await userEvent.click(await fillMelatiOrder(canvasElement, "MEL-9001"));

    const dialog = await screen.findByTestId("duplicate-ref-dialog", {}, { timeout: 5000 });
    await waitFor(() => expect(dialog).toBeVisible());
    await expect(within(dialog).getByTestId("duplicate-ref-draft-link-201")).toHaveAttribute("href", "/outbound/orders/new?draft=201");
  },
};

// The link's target: the order form with both `draft=` and `team=`, from the root team.
function RoutedFromDraftForMelati() {
  const router = useMemo(() => createMemoryRouter(routes, { initialEntries: ["/order-create?draft=202&team=12"] }), []);

  return <RouterProvider router={router} />;
}

/** `?draft=202&team=12` from the root team: Melati's form, seeded from Melati's draft 202 — the picker keeps the pick. */
export const RootTeamOpensThePickedTeamsDraft: Story = {
  name: "Root team: a draft opens in the picked team's form",
  beforeEach: asRootTeam,
  render: () => <RoutedFromDraftForMelati />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-create-customer-name")).toHaveValue("Pak Mamat"), {
      timeout: 5000,
    });
    await expect(canvas.getByTestId("order-create-team-picker")).toBeInTheDocument();
    await expect(canvas.queryByTestId("order-create-pick-team")).toBeNull();
  },
};
