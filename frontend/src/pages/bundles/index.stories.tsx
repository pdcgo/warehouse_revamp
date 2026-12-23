import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { TEH, TEPUNG, bundleFixture } from "../../../.storybook/bundleFixtures";
import { FORMER_USER_ID, users } from "../../../.storybook/fixtures";
import { bundleCreatedByForStory } from "../../../.storybook/bundleStub";
import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { withProductState } from "../../../.storybook/productScenario";
import { asRole } from "../../../.storybook/sessionScenario";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { openRowSheet, pickRowMenuItem, rowMenuOrder } from "../../components/chrome/rowMenuStory";
import { userEvent } from "../../lib/userEventStory";
import { BundlesPage } from "./index";
import { aWordIsOneRead } from "../../components/chrome/settledSearchStory";
import { bundleClient } from "../../api/clients";

// ⚠ PROTOTYPE for design_accept — the bundle pass (docs/business/product/product_bundle.md, product_bundle_decision.md).
//
// A selling team's picking recipes. The stub (bundleStub.ts) plays the decided rules: names may repeat, a CS changes
// only her own, a borrowed product locked or archived by its owner leaves the line in place and unavailable.

const ANI = users[0]!.id; // the signed-in person
const BUDI = users[1]!.id;

const HEMAT_ANI = bundleFixture("Paket Hemat", ANI);
const HEMAT_BUDI = bundleFixture("Paket Hemat", BUDI);
const DAPUR = bundleFixture("Paket Dapur");
const SARAPAN = bundleFixture("Paket Sarapan");
const THREE_PACK = bundleFixture("Kopi Robusta 3-pack");
const KENANGA = bundleFixture("Paket Kenanga"); // team 13's — never on Melati's list

const MELATI = 12n;

function standingAs(role: Role, teamId = MELATI) {
  return () => {
    asTeam(teamId)();
    asRole(role)();
  };
}

const meta = {
  title: "Pages/Selling/Products/Bundles/List",
  component: BundlesPage,
  parameters: { signedIn: true },
  beforeEach: standingAs(Role.SELLING_OWNER),
} satisfies Meta<typeof BundlesPage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId(`bundle-row-${HEMAT_ANI.id}`, {}, { timeout: 4000 });
  return canvas;
}

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

export const Default: Story = {};

// A FORMER USER (erase-keeps-the-row): a bundle made by somebody since erased still names its maker — "Former user
// #69", never the synthetic username `erased69`.
export const MadeByAFormerUser: Story = {
  beforeEach: () => bundleCreatedByForStory(DAPUR.id, FORMER_USER_ID),
  play: async ({ canvasElement }) => {
    const row = (await loaded(canvasElement)).getByTestId(`bundle-row-${DAPUR.id}`);

    await waitFor(() => expect(row).toHaveTextContent("Former user #69"));
    await expect(row).not.toHaveTextContent("erased69");
  },
};

// A PHONE READS EACH BUNDLE AS A BLOCK (a-phone-reads-each-line-as-a-block): its name with the row's ⋯ beside it, what is
// in it. No headings, so the sort is the Filter sheet's.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(within(canvas.getByTestId("bundles-table")).queryAllByRole("columnheader")).toHaveLength(0);
    // The names arrive with ProductByIds, a beat after the rows.
    await waitFor(() => expect(canvas.getByTestId(`bundle-row-${HEMAT_ANI.id}-lines`)).toHaveTextContent("2 × Gula Pasir 1kg"));

    await userEvent.click(canvas.getByTestId("bundles-filter-open"));
    const sheet = await screen.findByTestId("bundles-filter-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await expect(within(sheet).getByTestId("bundle-sort-select")).toBeVisible();
  },
};

// A team with no bundles says so.
export const NoBundlesYet: Story = {
  beforeEach: standingAs(Role.SELLING_OWNER, 15n),
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(within(canvasElement).getByTestId("bundles-empty")).toBeVisible(), { timeout: 4000 });
  },
};

// Only a selling team has bundles — a warehouse sees the sentence, and no New Bundle.
export const AWarehouseTeam: Story = {
  beforeEach: standingAs(Role.WAREHOUSE_ADMIN, 11n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("bundles-selling-only")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("open-create-bundle")).toBeNull();
  },
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// bundle-names-may-repeat: two "Paket Hemat", and what is in them is what tells them apart — so it is on every row.
export const TwoBundlesOneName: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId(`bundle-row-${HEMAT_ANI.id}`)).toHaveTextContent("Paket Hemat");
    await expect(canvas.getByTestId(`bundle-row-${HEMAT_BUDI.id}`)).toHaveTextContent("Paket Hemat");
    await waitFor(() =>
      expect(canvas.getByTestId(`bundle-row-${HEMAT_ANI.id}-lines`)).toHaveTextContent(
        "1 × Beras Pandan Wangi 5kg · 2 × Gula Pasir 1kg",
      ),
    );
    await expect(canvas.getByTestId(`bundle-row-${HEMAT_BUDI.id}-lines`)).toHaveTextContent(
      "2 × Beras Pandan Wangi 5kg · 1 × Minyak Goreng Sawit 2L — Satuan",
    );
    // Who made each — the other thing that tells them apart.
    await waitFor(() => expect(canvas.getByTestId(`bundle-row-${HEMAT_BUDI.id}-creator`)).toHaveTextContent("Budi Santoso"));
  },
};

// The team's own bundles, and nobody else's.
export const OnlyThisTeamsBundles: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId(`bundle-row-${KENANGA.id}`)).toBeNull();
  },
};

// The search reaches INTO a bundle: "which one has the Gula in it?" is asked as often as its name.
export const SearchesByAProductInIt: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // Pasted, not typed: the search is debounced, and under load a keystroke delayed past it settles a prefix first —
    // "gu" also drops Budi's Paket Hemat but keeps Paket Dapur (Tepung Terigu), so the wait below passed on it and the
    // Dapur check read the prefix's rows. One input event: the only term the list settles on is "gula".
    await userEvent.click(canvas.getByTestId("bundle-search"));
    await userEvent.paste("gula");

    await waitFor(() => expect(canvas.queryByTestId(`bundle-row-${HEMAT_BUDI.id}`)).toBeNull());
    await expect(canvas.getByTestId(`bundle-row-${HEMAT_ANI.id}`)).toBeVisible();
    await expect(canvas.queryByTestId(`bundle-row-${DAPUR.id}`)).toBeNull();
  },
};

// The list's own order is the last change first; the name heading sorts A to Z first.
export const SortsByName: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const rows = () => within(canvas.getByTestId("bundles-table")).getAllByRole("row").slice(1);

    await expect(rows()[0]).toHaveAttribute("data-testid", `bundle-row-${HEMAT_ANI.id}`);

    await userEvent.click(canvas.getByTestId("bundle-sort-name"));
    await waitFor(() => expect(rows()[0]).toHaveAttribute("data-testid", `bundle-row-${THREE_PACK.id}`));
  },
};

// a-borrowed-product-never-blocks-its-owner: Toko Anggrek locked its Tepung — Paket Dapur keeps the line, and says one
// product of it can no longer be used.
export const ALockedBorrowedLine: Story = {
  beforeEach: () => {
    standingAs(Role.SELLING_OWNER)();
    withProductState(TEPUNG, { crossLocked: true })();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId(`bundle-row-${DAPUR.id}-lines`)).toHaveTextContent("Tepung Terigu Serbaguna 1kg"));
    await expect(await canvas.findByTestId(`bundle-row-${DAPUR.id}-lines-unavailable`)).toHaveTextContent("1 unavailable");
    await expect(canvas.queryByTestId(`bundle-row-${HEMAT_ANI.id}-lines-unavailable`)).toBeNull();
  },
};

// An archived product keeps its name on the line, marked.
export const AnArchivedLine: Story = {
  beforeEach: () => {
    standingAs(Role.SELLING_OWNER)();
    withProductState(TEH, { archived: true })();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() =>
      expect(canvas.getByTestId(`bundle-row-${SARAPAN.id}-lines`)).toHaveTextContent("Teh Hijau Celup 25s — Satuan (archived)"),
    );
    await expect(canvas.getByTestId(`bundle-row-${SARAPAN.id}-lines-unavailable`)).toBeVisible();
  },
};

// the-creator-or-an-admin-edits-a-bundle: a CS gets Edit and Delete on her own bundles only — the row's ⋯ menu
// (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click); another's row opens no menu.
export const ACsChangesOnlyHerOwn: Story = {
  beforeEach: standingAs(Role.SELLING_CS),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const menu = await openRowSheet(within(canvas.getByTestId(`bundle-row-${HEMAT_ANI.id}`)).getByTestId(`bundle-actions-${HEMAT_ANI.id}`), `bundle-row-menu-${HEMAT_ANI.id}`);
    await expect(within(menu).getByTestId(`edit-bundle-${HEMAT_ANI.id}`)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId(`bundle-row-menu-${HEMAT_ANI.id}`)).toBeNull());

    await userEvent.pointer({ keys: "[MouseRight]", target: canvas.getByTestId(`bundle-row-${HEMAT_BUDI.id}`).querySelector("td")! });
    await new Promise((r) => setTimeout(r, 300));
    await expect(screen.queryByTestId(`bundle-row-menu-${HEMAT_BUDI.id}`)).toBeNull();
    await expect(screen.queryByTestId(`edit-bundle-${HEMAT_BUDI.id}`)).toBeNull();
    await expect(screen.queryByTestId(`delete-bundle-${HEMAT_BUDI.id}`)).toBeNull();
    // She may still make one.
    await expect(canvas.getByTestId("open-create-bundle")).toBeVisible();
  },
};

// …and an Owner or Admin changes every bundle of the team.
export const AnAdminChangesEvery: Story = {
  beforeEach: standingAs(Role.SELLING_ADMIN),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const menu = await openRowSheet(within(canvas.getByTestId(`bundle-row-${HEMAT_BUDI.id}`)).getByTestId(`bundle-actions-${HEMAT_BUDI.id}`), `bundle-row-menu-${HEMAT_BUDI.id}`);
    await expect(rowMenuOrder(menu)).toEqual([
      `bundle-row-menu-${HEMAT_BUDI.id}-title`,
      `edit-bundle-${HEMAT_BUDI.id}`,
      `bundle-row-menu-${HEMAT_BUDI.id}-rule`,
      `delete-bundle-${HEMAT_BUDI.id}`,
    ]);
  },
};

// Delete confirms, then the bundle is gone — a hard delete (the-order-keeps-only-product-lines).
export const DeleteConfirms: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const menu = await openRowSheet(within(canvas.getByTestId(`bundle-row-${THREE_PACK.id}`)).getByTestId(`bundle-actions-${THREE_PACK.id}`), `bundle-row-menu-${THREE_PACK.id}`);
    await pickRowMenuItem(menu, `delete-bundle-${THREE_PACK.id}`);
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(screen.getByText(/Orders already made keep their products/)).toBeVisible();
    await userEvent.click(confirm);

    await waitFor(() => expect(canvas.queryByTestId(`bundle-row-${THREE_PACK.id}`)).toBeNull());
  },
};

// ── Where it goes ───────────────────────────────────────────────────────────────────────────────

const Routed = routedPage(
  [
    { path: "/products/bundles", element: <BundlesPage /> },
    marker("/products/bundles/new", "at-bundle-new"),
    marker("/products/bundles/:bundleId", "at-bundle"),
  ],
  "/products/bundles",
);

// A row opens its bundle — for everyone, read-only where they may not change it.
export const ARowOpensTheBundle: Story = {
  parameters: { dataRouter: true },
  render: () => <Routed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(within(canvas.getByTestId(`bundle-row-${HEMAT_BUDI.id}`)).getByText("Paket Hemat"));
    await waitFor(() => expect(canvas.getByTestId("at-bundle")).toBeVisible(), { timeout: 5000 });
  },
};

export const NewBundleOpensTheForm: Story = {
  parameters: { dataRouter: true },
  render: () => <Routed />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("open-create-bundle"));
    await waitFor(() => expect(canvas.getByTestId("at-bundle-new")).toBeVisible(), { timeout: 5000 });
  },
};

// A TYPED WORD IS ONE READ, AND ITS KEYS DRAW THE SEARCH BOX ALONE (#501,
// the-list-searches-settle-in-their-box-warehouse-first): the box holds the word while it is typed (SettledSearch) and
// hands the list the word once typing pauses — no key draws the strip, so none draws the page or a row, and no prefix
// of the word is ever asked.
export const ATypedWordIsOneRead: Story = {
  name: "A typed word is one read",
  play: async ({ canvasElement }) => {
    await aWordIsOneRead(canvasElement, {
      search: "bundle-search",
      strip: "bundles-filter",
      word: "pake",
      reads: [[bundleClient, "bundleList"]],
    });
  },
};
