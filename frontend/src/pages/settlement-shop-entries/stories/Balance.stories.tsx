import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { shopEntriesCalls } from "../../../../.storybook/shopEntriesStub";
import { SHOP_ENTRIES_PATH } from "../../../features/settlement/shopEntries";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { SettlementType } from "../../../gen/warehouse/settlement/v1/settlement_pb";
import { formatRupiah } from "../../../lib/money";
import { SettlementShopEntriesPage } from "../index";

// THE SHOP BALANCE (shop-entries-show-the-shop-balance, backlog #289) — Entri Toko's Saldo: a column right of Amount,
// each row's own shop's money after it (the-log-keeps-an-order-balance-and-a-shop-balance: every row of the shop but the
// estimate, an order's payout included — so it moves between two entries when an order's money came in between), and a
// card beside Entries · Received · Withdrawn — the picked shop's balance today, or every shop's summed — that the kind,
// the window and the search never narrow; its line says so.
//
// The stub's book (.storybook/shopEntriesStub.ts) with its orders' money (ORDER_MONEY): Melati Official (21) 2.508.000
// after 7107, 1.008.000 after 7108, then an order's 350.000 came in — 1.158.000 / 1.343.000 / 1.407.000 after 7101 / 7102
// / 7103; shop 25 325.000 / 323.765,5 after 7104 / 7105; shop 22 −5.000 after 7109 (45 days ago), 157.000 after 7106.
// Today: 21 1.407.000, 25 323.765,5, 22 157.000 — every shop 1.887.765,5. Made-up data.

// formatRupiah uses a no-break space; toHaveTextContent normalises whitespace, so the expectation is normalised too.
const norm = (s: string) => s.replace(/\s/g, " ");

const EVERY_SHOP = 1_887_765.5;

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
    ],
    `${SHOP_ENTRIES_PATH}${search}`,
  );

const meta = {
  title: "Pages/Selling/Settlement/Shop Entries/Balance",
  component: SettlementShopEntriesPage,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: [asTeam(12n), asRole(Role.SELLING_OWNER)],
  render: at(),
} satisfies Meta<typeof SettlementShopEntriesPage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement, count = 8) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("shop-entries-count")).toHaveTextContent(String(count)), { timeout: 4000 });
  return canvas;
}

/** EACH ROW CARRIES ITS OWN SHOP'S BALANCE, right of Amount — and it moved between 7108 and 7101 by an order's money. */
export const EachRowCarriesItsShopsBalance: Story = {
  name: "Each row carries its own shop's balance",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // The column sits right of Amount.
    const headers = within(canvas.getByTestId("shop-entries-table"))
      .getAllByRole("columnheader")
      .map((h) => h.textContent);
    await expect(headers[headers.indexOf("Amount") + 1]).toBe("Balance");

    const want: Array<[string, number]> = [
      ["7103", 1_407_000],
      ["7102", 1_343_000],
      ["7101", 1_158_000],
      // 7108 then an order's 350.000 then 7101: the two entries differ by more than 7101's own −200.000.
      ["7108", 1_008_000],
      ["7107", 2_508_000],
      // Melati TikTok's rows carry ITS balance — rows of several shops never add up in the column.
      ["7105", 323_765.5],
      ["7104", 325_000],
      ["7106", 157_000],
    ];
    for (const [id, balance] of want) {
      await expect(canvas.getByTestId(`shop-entry-balance-${id}`)).toHaveTextContent(norm(formatRupiah(balance)));
    }
  },
};

/** THE CARD, NO SHOP PICKED: every shop the team reads, summed — today's balance, and its line says so. */
export const TheCardSumsEveryShop: Story = {
  name: "The card sums every shop when none is picked",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("shop-entries-balance")).toHaveTextContent(norm(formatRupiah(EVERY_SHOP)));

    const card = canvas.getByTestId("shop-entries-balance-card");
    await expect(card).toHaveTextContent("Balance");
    await expect(card).toHaveTextContent("Today, every shop — not narrowed by kind, period or search");
    // Beside the three, last.
    await expect(canvas.getByTestId("shop-entries-summary").lastElementChild).toBe(card);
  },
};

/** THE CARD, ONE SHOP PICKED: that shop's balance, and the line names it. */
export const OneShopsBalance: Story = {
  name: "One shop picked: the card is that shop's",
  render: at("?shop=21"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, 5);
    await expect(canvas.getByTestId("shop-entries-balance")).toHaveTextContent(norm(formatRupiah(1_407_000)));
    await expect(canvas.getByTestId("shop-entries-balance-card")).toHaveTextContent(
      "Today, this shop — not narrowed by kind, period or search",
    );
    await expect(canvas.getByTestId("shop-entry-balance-7103")).toHaveTextContent(norm(formatRupiah(1_407_000)));
    await expect(shopEntriesCalls.at(-1)?.filter?.shopId).toBe(21n);
  },
};

/** THE KIND AND THE SEARCH NARROW THE ROWS AND THE OTHER CARDS — NEVER SALDO, which stays today's balance. */
export const AFilterLeavesTheCardUnchanged: Story = {
  name: "A kind and a search leave the card unchanged",
  render: at("?kind=withdrawal&q=BCA"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, 2);
    await expect(canvas.getByTestId("shop-entries-withdrawn")).toHaveTextContent(norm(formatRupiah(1_700_000)));
    await expect(canvas.getByTestId("shop-entries-balance")).toHaveTextContent(norm(formatRupiah(EVERY_SHOP)));

    // The request did carry both filters — the server answered the card regardless.
    const sent = shopEntriesCalls.at(-1)?.filter;
    await expect(sent?.settlementTypes).toEqual([SettlementType.WITHDRAWAL]);
    await expect(sent?.q).toBe("BCA");
    // Each withdrawal's own Saldo is still its shop's after it.
    await expect(canvas.getByTestId("shop-entry-balance-7101")).toHaveTextContent(norm(formatRupiah(1_158_000)));
  },
};

/** A WINDOW LEAVES IT TOO — three months back holds 7109, whose shop was below zero after it: red, as a loss reads. */
export const AWindowLeavesTheCardAndANegativeReadsRed: Story = {
  name: "A longer window leaves the card; a negative balance reads red",
  render: at("?shop=22&range=3m"),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, 2);
    await expect(canvas.getByTestId("shop-entries-balance")).toHaveTextContent(norm(formatRupiah(157_000)));

    const negative = canvas.getByTestId("shop-entry-balance-7109");
    await expect(negative).toHaveTextContent(norm(formatRupiah(-5_000)));
    await expect(getComputedStyle(negative).color).not.toBe(
      getComputedStyle(canvas.getByTestId("shop-entry-balance-7106")).color,
    );
  },
};

/** ON A PHONE: each block ends with its Saldo, and the card spans the last row — never alone in half a row. */
export const OnAPhone: Story = {
  name: "On a phone",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("shop-entries-table")).toHaveAttribute("data-layout", "blocks");
    await expect(canvas.getByTestId("shop-entry-balance-7108")).toHaveTextContent(`Balance ${norm(formatRupiah(1_008_000))}`);

    const card = canvas.getByTestId("shop-entries-balance-card");
    await expect(canvas.getByTestId("shop-entries-summary").lastElementChild).toBe(card);
    await expect(getComputedStyle(card).gridColumnEnd).toBe("-1");
  },
};
