import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { addShopForStory, closeShopForStory } from "../../../../.storybook/shopStub";
import { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { At, SHOP_DETAIL_META, asMelatiOwner, loaded } from "./kit";

// SHOP DETAIL — Aktivitas Toko (the-shop-page-has-the-order-pages-section-nav): under Akun Toko, a row per page that
// already narrows to one shop — Pesanan, Entri Toko, Impor Laporan — each opening it with `?shop=<id>`; a row only where
// the person's MENU offers that page (nav.ts), no card and no nav item when it offers none; a closed shop keeps it. The
// page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Shops/Detail/Activity",
  ...SHOP_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The rows on screen, in order. */
function rowsOf(card: HTMLElement): string[] {
  return [...card.querySelectorAll<HTMLElement>("[data-testid^='shop-activity-row-']")].map((row) =>
    row.dataset.testid!.replace("shop-activity-row-", ""),
  );
}

/** The team's owner: three rows, each a bold name, a muted line and an outline Buka with its arrow. */
export const OwnerSeesThreeRows: Story = {
  name: "Owner sees three rows",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const card = await canvas.findByTestId("shop-activity-card", {}, { timeout: 3000 });
    await expect(card).toHaveTextContent(i18n.t("shops.activity.title"));
    await expect(rowsOf(card)).toEqual(["orders", "entries", "imports"]);
    for (const key of ["orders", "entries", "imports"]) {
      const row = canvas.getByTestId(`shop-activity-row-${key}`);
      await expect(row).toHaveTextContent(i18n.t(`shops.activity.${key}.name`));
      await expect(row).toHaveTextContent(i18n.t(`shops.activity.${key}.hint`));
      const open = canvas.getByTestId(`shop-activity-${key}`);
      await expect(open).toHaveTextContent(i18n.t("shops.activity.open"));
      await expect(open.querySelector("svg")).not.toBeNull();
    }
    await expect(canvas.getByTestId("section-nav-activity")).toBeInTheDocument();
  },
};

/** Pesanan opens the order list on this shop. */
export const OpensOrdersOnTheShop: Story = {
  name: "Pesanan opens its list",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(await canvas.findByTestId("shop-activity-orders", {}, { timeout: 3000 }));
    await waitFor(() => expect(canvas.getByTestId("at-orders")).toBeInTheDocument());
    await expect(canvas.getByTestId("location-search")).toHaveTextContent(/^\?shop=21$/);
  },
};

/** Entri Toko opens the shop entries on this shop. */
export const OpensEntriesOnTheShop: Story = {
  name: "Entri Toko opens its list",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(await canvas.findByTestId("shop-activity-entries", {}, { timeout: 3000 }));
    await waitFor(() => expect(canvas.getByTestId("at-shop-entries")).toBeInTheDocument());
    await expect(canvas.getByTestId("location-search")).toHaveTextContent(/^\?shop=21$/);
  },
};

/** Impor Laporan opens the statement imports on this shop. */
export const OpensImportsOnTheShop: Story = {
  name: "Impor Laporan opens its list",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(await canvas.findByTestId("shop-activity-imports", {}, { timeout: 3000 }));
    await waitFor(() => expect(canvas.getByTestId("at-imports")).toBeInTheDocument());
    await expect(canvas.getByTestId("location-search")).toHaveTextContent(/^\?shop=21$/);
  },
};

/** A CS: the menu offers the orders and the imports (cs-and-up-import-daily) but not Entri Toko, a manager's page — so
 * neither does the card. */
export const CsSeesNoShopEntries: Story = {
  name: "CS without shop entries",
  beforeEach: () => {
    asMelatiOwner();
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const card = await canvas.findByTestId("shop-activity-card", {}, { timeout: 3000 });
    await expect(rowsOf(card)).toEqual(["orders", "imports"]);
    await expect(canvas.queryByTestId("shop-activity-entries")).toBeNull();
  },
};

/** A role the settlement menu offers nothing to: Pesanan alone. */
export const NoSettlementRoleSeesOrdersOnly: Story = {
  name: "No settlement, orders only",
  beforeEach: () => {
    asMelatiOwner();
    asRole(Role.UNSPECIFIED)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const card = await canvas.findByTestId("shop-activity-card", {}, { timeout: 3000 });
    await expect(rowsOf(card)).toEqual(["orders"]);
    await expect(canvas.getByTestId("section-nav-activity")).toBeInTheDocument();
  },
};

const AtWarehouseHeld = At(91);

/** A team whose menu offers none of the three (a warehouse's: its orders are /warehouse-orders, no settlement) — no
 * card, and no Aktivitas in the nav. Stub-only: a shop held by Gudang Pusat, so the page has something to draw. */
export const NoPageNoCardNoNavItem: Story = {
  name: "None offered, no card",
  render: () => <AtWarehouseHeld />,
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_OWNER)();
    addShopForStory({ id: 91n, teamId: 11n, name: "Gudang Toko", shopCode: "GUD-SHP", marketplace: Marketplace.SHOPEE });
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("section-nav-details")).toBeInTheDocument(), { timeout: 3000 });
    await expect(canvas.getByTestId("shop-detail-name")).toHaveTextContent("Gudang Toko");
    await expect(canvas.queryByTestId("shop-activity-card")).toBeNull();
    await expect(canvas.queryByTestId("section-nav-activity")).toBeNull();
    const items = [...canvas.getByTestId("section-nav").querySelectorAll<HTMLElement>("[data-section]")];
    await expect(items.map((item) => item.dataset.section)).toEqual(["details", "withdrawal", "access"]);
  },
};

/** A closed shop keeps the card — its orders and statements still exist — and its rows still open on it. */
export const ClosedShopKeepsTheCard: Story = {
  name: "Closed shop keeps it",
  beforeEach: () => {
    asMelatiOwner();
    closeShopForStory(21n);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("shop-closed-banner")).toBeInTheDocument(), { timeout: 3000 });
    const card = canvas.getByTestId("shop-activity-card");
    await expect(rowsOf(card)).toEqual(["orders", "entries", "imports"]);
    await expect(canvas.getByTestId("section-nav-activity")).toBeInTheDocument();

    await userEvent.click(canvas.getByTestId("shop-activity-imports"));
    await waitFor(() => expect(canvas.getByTestId("at-imports")).toBeInTheDocument());
    await expect(canvas.getByTestId("location-search")).toHaveTextContent(/^\?shop=21$/);
  },
};
