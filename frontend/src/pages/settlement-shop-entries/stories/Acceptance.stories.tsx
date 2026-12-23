import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { reverseShopEntryForStory, withShopEntriesBook } from "../../../../.storybook/shopEntriesStub";
import { SHOP_ENTRIES_PATH, type ShopEntry, type ShopEntryImport } from "../../../features/settlement/shopEntries";
import { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { SettlementType, SourceType } from "../../../gen/warehouse/settlement/v1/settlement_pb";
import { formatDayShort } from "../../../lib/datetime";
import { jakartaToday } from "../../../lib/jakartaDay";
import { userEvent } from "../../../lib/userEventStory";
import { SettlementShopEntriesPage } from "../index";

// THE SHOP ENTRIES' `frontend` ACCEPTANCE GIVENS — docs/acceptances/settlement/shop_entry.md 2, 5, 6 and 10, each story
// named after its id, as selling:owner (the screen draws the same for selling:admin). Every given's own book, served by
// `.storybook/shopEntriesStub.ts`: the stub's shop 21 (Melati Official, Shopee) stands for `Shop 1` and 25 (Melati TikTok)
// for `Shop 2` — the shop stub's names, which a story cannot rename.

const SHOP_1 = 21n;
const SHOP_2 = 25n;
const norm = (s: string) => s.replace(/\s/g, " ");

const at = (search = "") =>
  routedPage(
    [
      {
        path: SHOP_ENTRIES_PATH,
        element: (
          <>
            <SettlementShopEntriesPage />
            <LocationProbe />
          </>
        ),
      },
      marker("/settlement/imports/:fileId", "at-import-file"),
    ],
    `${SHOP_ENTRIES_PATH}${search}`,
  );

const statement = (over: Partial<ShopEntryImport>): ShopEntryImport => ({
  fileId: 905n,
  platform: Marketplace.SHOPEE,
  periodFrom: jakartaToday(),
  periodTo: jakartaToday(),
  sheet: "Rincian Transaksi",
  description: "",
  orderRef: "",
  reason: "shop_line",
  foundOrderIds: [],
  uploadedBy: 62n,
  uploadedByName: "Budi Santoso",
  uploadedByIsOverride: false,
  ...over,
});

const entry = (over: Partial<ShopEntry> & Pick<ShopEntry, "id" | "shopId" | "settlementType" | "change">): ShopEntry => ({
  teamId: 12n,
  sourceType: SourceType.IMPORTER,
  occurredOn: jakartaToday(),
  postedOn: jakartaToday(),
  note: "",
  actorId: 62n,
  actorName: "Budi Santoso",
  isOverride: false,
  reversesId: 0n,
  reversedById: 0n,
  ...over,
});

const meta = {
  title: "Pages/Selling/Settlement/Shop Entries/Acceptance",
  component: SettlementShopEntriesPage,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: [asTeam(12n), asRole(Role.SELLING_OWNER)],
  render: at(),
} satisfies Meta<typeof SettlementShopEntriesPage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function rows(canvasElement: HTMLElement, count: number) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent(String(count)), { timeout: 4000 });
  return canvas;
}

/**
 * shop_entry 2 — `selling:owner` wants to see money not tied to an order (withdrawal Rp 300.000 imported on Shop 1 · shop
 * ads fee Rp 20.000 on Shop 1 · imported row with no order: payout Rp 75.000 on Shop 1), opens Settlement ▸ Shop Entries →
 * the unmatched row shows its Order ID with order not found.
 */
export const ShopEntry2UnmatchedRowShowsItsOrderId: Story = {
  name: "2 · unmatched row shows its order id",
  beforeEach: () =>
    withShopEntriesBook([
      entry({ id: 7201n, shopId: SHOP_1, settlementType: SettlementType.WITHDRAWAL, change: -300_000, import: statement({ sheet: "Penarikan Dana" }) }),
      entry({ id: 7202n, shopId: SHOP_1, settlementType: SettlementType.EXTERNAL_ADS_FEE, change: -20_000, import: statement({ description: "Iklan toko" }) }),
      entry({ id: 7203n, shopId: SHOP_1, settlementType: SettlementType.FUND, change: 75_000, import: statement({ orderRef: "2611SHOP1X", reason: "no_order" }) }),
    ]),
  play: async ({ canvasElement }) => {
    const canvas = await rows(canvasElement, 3);
    await expect(canvas.getByTestId("shop-entry-ref-7203")).toHaveTextContent("Ref 2611SHOP1X · no order found");
    // The rows with a statement line of their own read it, never "no order found".
    await expect(canvas.getByTestId("shop-entry-ref-7202")).not.toHaveTextContent("no order found");
  },
};

/**
 * shop_entry 5 — `selling:owner` wants to see money not tied to an order (payout Rp 40.000 on Shop 1 · entry belongs to
 * 3 Nov · learned 10 Nov), opens Settlement ▸ Shop Entries → shown on 10 Nov with "for 3 Nov".
 */
export const ShopEntry5ShownOnTheLearnedDayForItsOwnDay: Story = {
  name: "5 · shown on the learned day, for its own day",
  render: at("?range=2026-11-01..2026-11-30"),
  beforeEach: () =>
    withShopEntriesBook([
      entry({ id: 7501n, shopId: SHOP_1, settlementType: SettlementType.FUND, change: 40_000, postedOn: "2026-11-10", occurredOn: "2026-11-03", import: statement({}) }),
    ]),
  play: async ({ canvasElement }) => {
    const canvas = await rows(canvasElement, 1);
    const row = canvas.getByTestId("shop-entry-7501");
    await expect(row).toHaveTextContent(norm(formatDayShort("2026-11-10")));
    await expect(row).toHaveTextContent(norm(`for ${formatDayShort("2026-11-03")}`));
  },
};

// shop_entry 6's book: Shop 1 — withdrawal 100.000, ads fees 20.000 and 7.000, payout 60.000; Shop 2 — ads fee 30.000,
// withdrawal 50.000.
const findBook = () =>
  withShopEntriesBook([
    entry({ id: 7601n, shopId: SHOP_1, settlementType: SettlementType.WITHDRAWAL, change: -100_000, import: statement({ sheet: "Penarikan Dana" }) }),
    entry({ id: 7602n, shopId: SHOP_1, settlementType: SettlementType.EXTERNAL_ADS_FEE, change: -20_000, import: statement({}) }),
    entry({ id: 7603n, shopId: SHOP_1, settlementType: SettlementType.EXTERNAL_ADS_FEE, change: -7_000, import: statement({}) }),
    entry({ id: 7604n, shopId: SHOP_1, settlementType: SettlementType.FUND, change: 60_000, import: statement({}) }),
    entry({ id: 7605n, shopId: SHOP_2, settlementType: SettlementType.EXTERNAL_ADS_FEE, change: -30_000, import: statement({ platform: Marketplace.TIKTOK }) }),
    entry({ id: 7606n, shopId: SHOP_2, settlementType: SettlementType.WITHDRAWAL, change: -50_000, import: statement({ platform: Marketplace.TIKTOK }) }),
  ]);

/** What the two filters write — the address a reload opens again. */
const FILTERED = "?shop=21&kind=external_ads_fee";

/**
 * shop_entry 6, the first half — `selling:owner` wants to find a shop's entries (filter shop: Shop 1 · filter kind: ads
 * fee), filters the shop entries → the filters are written into the address, the only thing a reload keeps.
 */
export const ShopEntry6TheFiltersAreWrittenToTheAddress: Story = {
  name: "6 · the filters are written to the address",
  beforeEach: findBook,
  play: async ({ canvasElement }) => {
    const canvas = await rows(canvasElement, 6);

    const field = canvas.getByTestId("shop-entries-shop-filter");
    await userEvent.click(within(field).getByTestId("shop-select"));
    const shop = await within(field).findByTestId("shop-select-option-21");
    await waitFor(() => expect(shop).toBeVisible());
    await userEvent.click(shop);
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("4"));

    await userEvent.click(canvas.getByTestId("shop-entries-kind"));
    const kind = await within(canvasElement).findByTestId("shop-entries-kind-option-external_ads_fee");
    await waitFor(() => expect(kind).toBeVisible());
    await userEvent.click(kind);
    await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent("2"));

    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(FILTERED));
  },
};

/**
 * shop_entry 6, the second half — the page opened again at that address (a reload) → filter kept after reload: Shop 1's
 * two ads fees, the shop and the kind still chosen.
 */
export const ShopEntry6AReloadKeepsTheFilters: Story = {
  name: "6 · a reload keeps the filters",
  render: at(FILTERED),
  beforeEach: findBook,
  play: async ({ canvasElement }) => {
    const canvas = await rows(canvasElement, 2);
    await expect(canvas.getByTestId("shop-entry-7602")).toBeInTheDocument();
    await expect(canvas.getByTestId("shop-entry-7603")).toBeInTheDocument();
    await expect(canvas.queryByTestId("shop-entry-7605")).toBeNull();
    // The shop still chosen — its name once the shop list has loaded.
    await waitFor(() => expect(canvas.getByTestId("shop-entries-shop-filter")).toHaveTextContent("Melati Official"), { timeout: 4000 });
    await expect(canvas.getByTestId("shop-entries-filters-clear")).toBeInTheDocument();
  },
};

/**
 * shop_entry 10 — `selling:owner` wants to undo a wrong shop entry (ads fee Rp 15.000 on Shop 1 · already reversed),
 * reverses the shop entry → cannot reverse it again: the reversed row and its reversal offer no Reverse, while a row not
 * reversed beside them still does.
 */
export const ShopEntry10AReversedEntryCannotBeReversedAgain: Story = {
  name: "10 · a reversed entry cannot be reversed again",
  beforeEach: () => {
    withShopEntriesBook([
      entry({ id: 7701n, shopId: SHOP_1, settlementType: SettlementType.EXTERNAL_ADS_FEE, change: -15_000, sourceType: SourceType.MANUAL, note: "Iklan salah toko" }),
      entry({ id: 7702n, shopId: SHOP_1, settlementType: SettlementType.EXTERNAL_ADS_FEE, change: -7_000, sourceType: SourceType.MANUAL, note: "Iklan" }),
    ]);
    reverseShopEntryForStory(7701n);
  },
  play: async ({ canvasElement }) => {
    const canvas = await rows(canvasElement, 3);
    await expect(canvas.getByTestId("shop-entry-reverse-7702")).toBeInTheDocument();
    await expect(canvas.queryByTestId("shop-entry-reverse-7701")).toBeNull();
    await expect(canvas.getByTestId("shop-entry-reversed-7701")).toHaveTextContent("Reversed");
    await expect(canvas.getByTestId("shop-entry-reversal-9000")).toHaveTextContent("Reverses #7701");
    await expect(canvas.queryByTestId("shop-entry-reverse-9000")).toBeNull();
  },
};
