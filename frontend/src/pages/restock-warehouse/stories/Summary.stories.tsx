import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { restockCodPaidForStory } from "../../../../.storybook/restockStub";
import { restockReadScenario } from "../../../../.storybook/restockReadScenario";
import { firstOfMonthBack, jakartaDayEndUnix, jakartaDayStartUnix, jakartaToday } from "../../../lib/jakartaDay";
import { routedPage } from "../../../../.storybook/pageStory";
import { RestockWarehousePage } from "../index";
import { WAREHOUSE_META, loaded } from "./kit";

// RESTOCK WAREHOUSE — the card strip — the queue still to do, and the COD this warehouse paid; never the restock's money.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/List/Summary",
  ...WAREHOUSE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// The headline is the queue still to do — ongoing AND arrived — over every restock to this warehouse, not the page.
export const TheHeadlineCountsOngoingAndArrived: Story = {
  name: "Headline count",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // 501 and 506 ongoing, 502 arrived — 504 is lost and 503/507 accepted, so they are not waiting.
    await waitFor(() => expect(canvas.getByTestId("restock-stat-restocks")).toHaveTextContent("3"));
  },
};

// THE WAREHOUSE SEES NO RESTOCK MONEY, ONLY THE COD IT PAID (owner, the-warehouse-sees-the-cod-it-paid)
// — no queue value; the last card is the
// courier's charge it paid this month, summed by the server, unmarked; no row carries a price.
export const TheWarehouseSeesOnlyTheCodItPaid: Story = {
  name: "Only the COD it paid",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const strip = canvas.getByTestId("restock-inbound-summary");

    await expect(strip).not.toHaveTextContent("Queue value");
    const cod = canvas.getByTestId("restock-stat-cod");
    await expect(cod).toHaveTextContent("COD paid");
    await waitFor(() => expect(canvas.getByTestId("restock-stat-cod-value")).toHaveTextContent(/^Rp /));
    await expect(cod).toHaveTextContent(/this month · from \d+ restocks?/);
    await expect(within(cod).queryByTestId(/^not-implemented-/)).toBeNull();
    await expect(strip.lastElementChild).toBe(cod);
    await expect(canvas.getByTestId("restock-inbound-table")).not.toHaveTextContent("Rp");
  },
};

// THE COD IS THIS MONTH'S, AND ONLY WHAT IT PAID (the-warehouse-sees-the-cod-it-paid) — 503 (Rp 5.000) and 507 (Rp 12.000)
// accepted this month carried a courier's charge: Rp 17.000 · 2 restocks. 504's Rp 30.000 was accepted the last second of
// last month, and is not in it. The card asks the server for this JAKARTA month — 00:00 WIB on the 1st through 23:59:59
// WIB today — and nothing narrows it: not the FROM lens, which is the queue's.
export const TheCodIsThisMonthsOnly: Story = {
  name: "COD, this month only",
  beforeEach: () => {
    const now = BigInt(Math.floor(Date.now() / 1000));
    const lastMonthEnd = jakartaDayStartUnix(firstOfMonthBack(jakartaToday(), 0)) - 1n;
    restockCodPaidForStory(503n, 5000, now - 60n);
    restockCodPaidForStory(507n, 12000, now - 120n);
    restockCodPaidForStory(504n, 30000, lastMonthEnd);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("restock-stat-cod-value")).toHaveTextContent("Rp 17.000"));
    await expect(canvas.getByTestId("restock-stat-cod")).toHaveTextContent("this month · from 2 restocks");

    const today = jakartaToday();
    await expect(restockReadScenario.codWindows).toContainEqual({
      teamId: 11n,
      fromUnix: jakartaDayStartUnix(firstOfMonthBack(today, 0)),
      toUnix: jakartaDayEndUnix(today),
    });
  },
};

// EVERY CARD A SMALL ICON TOP-RIGHT AND ITS FIGURE LARGE (owner,
// the-warehouse-restock-cards-carry-an-icon-and-a-large-figure) — the icon at the card's right, on the label's line; every
// figure 20px — the pale blue lead card's too (a-large-strips-figures-are-one-size) — in Lato Black; the labels the
// owner's. The COD card says no more than its month. Under the strip, that the team filter narrows it but the COD (the-warehouse-restock-cards-say-which-filter-narrows-them).
export const IconsAndLargeFigures: Story = {
  name: "Icons and large figures",
  globals: { viewport: { value: "desktop1440" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const labels: Record<string, string> = {
      restocks: "Restocks not finished",
      products: "Products not finished",
      units: "Units not finished",
      oldest: "Longest delivery",
      cod: "COD paid",
    };
    for (const [id, label] of Object.entries(labels)) {
      const card = canvas.getByTestId(`restock-stat-${id}`);
      await expect(card).toHaveTextContent(label);
      const icon = within(card).getByTestId(`restock-stat-${id}-icon`);
      await expect(Math.abs(card.getBoundingClientRect().right - icon.getBoundingClientRect().right)).toBeLessThan(16);
      await expect(icon.getBoundingClientRect().top - card.getBoundingClientRect().top).toBeLessThan(16);
      const size = parseFloat(getComputedStyle(within(card).getByTestId(`restock-stat-${id}-value`)).fontSize);
      await expect(size).toBe(20);
      // …and heavier than the app's bold — Lato Black (owner).
      await expect(getComputedStyle(within(card).getByTestId(`restock-stat-${id}-value`)).fontWeight).toBe("900");
    }

    await expect(canvas.queryByTestId("restock-stat-cod-note")).toBeNull();
    await expect(canvas.getByTestId("restock-stat-cod")).not.toHaveTextContent("owed back");

    const caption = canvas.getByTestId("restock-inbound-summary-caption");
    await expect(caption).toHaveTextContent("The team filter affects these figures, except COD paid.");
    await expect(caption.getBoundingClientRect().top).toBeGreaterThan(
      canvas.getByTestId("restock-inbound-summary").getBoundingClientRect().bottom,
    );
    await expect(caption.getBoundingClientRect().bottom).toBeLessThan(
      canvas.getByTestId("restock-inbound-filter").getBoundingClientRect().top,
    );
  },
};

// THE LONGEST DELIVERY IS PALE RED PAST 3 DAYS (owner,
// the-longest-delivery-is-pale-red-past-three-days) — 502 has waited 4 days: the card in the error tone, as the lead card
// is pale blue.
export const PastThreeDaysIsPaleRed: Story = {
  name: "Longest delivery · pale red past 3 days",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("restock-stat-oldest-value")).toHaveTextContent("4 days"));
    await expect(canvas.getByTestId("restock-stat-oldest")).toHaveAttribute("data-tone", "error");
  },
};

// …PLAIN AT 3 DAYS OR LESS — Dari set to Toko Kenanga (13), whose one restock on its way (506) left a day ago.
const FromKenanga = routedPage(
  [{ path: "/inventories/restock", element: <RestockWarehousePage /> }],
  "/inventories/restock?from=13",
);

export const ADayIsPlain: Story = {
  name: "Longest delivery · plain at 3 days or less",
  render: () => <FromKenanga />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("restock-stat-oldest-value")).toHaveTextContent("1 day"), {
      timeout: 4000,
    });

    await expect(canvas.getByTestId("restock-stat-oldest")).not.toHaveAttribute("data-tone");
  },
};

// …AND PLAIN WITH NONE — Dari set to a team with nothing on its way: no oldest, "—", the card's usual grey.
const FromATeamWithNothingWaiting = routedPage(
  [{ path: "/inventories/restock", element: <RestockWarehousePage /> }],
  "/inventories/restock?from=99",
);

export const NothingWaitingIsPlain: Story = {
  name: "Longest delivery · plain with none",
  render: () => <FromATeamWithNothingWaiting />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("restock-stat-restocks-value")).toHaveTextContent("0"), { timeout: 4000 });

    await expect(canvas.getByTestId("restock-stat-oldest-value")).toHaveTextContent("—");
    await expect(canvas.getByTestId("restock-stat-oldest")).not.toHaveAttribute("data-tone");
  },
};

// THE CARDS' WORDS (owner, 2026-12-15, the-warehouse-restock-cards-say-not-finished) — the three queue cards share one note; the units' figure says pcs, outside
// the figure itself; the longest delivery's date reads *since …*.
export const TheCardsWords: Story = {
  name: "The cards' words",
  globals: { viewport: { value: "desktop1440" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const id of ["restocks", "products", "units"]) {
      await expect(canvas.getByTestId(`restock-stat-${id}-note`)).toHaveTextContent(
        /^on their way or waiting to be put away$/,
      );
    }
    await waitFor(() => expect(canvas.getByTestId("restock-stat-units-value")).toHaveTextContent(/^\d+$/));
    const unit = canvas.getByTestId("restock-stat-units-unit");
    await expect(unit).toHaveTextContent(/^pcs$/);
    // After the figure, on its line, and smaller.
    const value = canvas.getByTestId("restock-stat-units-value");
    await expect(unit.getBoundingClientRect().left).toBeGreaterThan(value.getBoundingClientRect().right - 1);
    await expect(parseFloat(getComputedStyle(unit).fontSize)).toBeLessThan(parseFloat(getComputedStyle(value).fontSize));

    const oldest = canvas.getByTestId("restock-stat-oldest");
    const date = within(oldest).getByTestId("restock-stat-oldest-date");
    await expect(date.parentElement!.textContent).toBe(`since ${date.textContent}`);
    await waitFor(() => expect(canvas.getByTestId("restock-stat-cod")).toHaveTextContent(/this month · from \d+ restocks?/));
  },
};

// ON A PHONE THE CARDS ARE SMALL, AND NOT FINISHED LEADS (the-phones-restock-list-is-compact,
// an-odd-strip-stands-its-lead-tall) — it stands at the left over two rows, the products over the units at its right, the
// other two side by side under it, all of them no taller than a third of the screen.
export const OnAPhoneTheCardsAreSmall: Story = {
  name: "Phone — small, the lead card tall at the left",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const at = (id: string) => canvas.getByTestId(`restock-stat-${id}`).getBoundingClientRect();
    const strip = canvas.getByTestId("restock-inbound-summary").getBoundingClientRect();

    await waitFor(() => expect(Math.abs(at("restocks").top - at("products").top)).toBeLessThan(2));
    await expect(at("restocks").right).toBeLessThan(at("products").left);
    await expect(Math.abs(at("restocks").bottom - at("units").bottom)).toBeLessThan(2);
    await expect(at("units").top).toBeGreaterThanOrEqual(at("products").bottom);
    await expect(at("oldest").top).toBeGreaterThanOrEqual(at("restocks").bottom);
    await expect(Math.abs(at("oldest").top - at("cod").top)).toBeLessThan(2);
    await expect(Math.abs(at("oldest").width - at("cod").width)).toBeLessThan(2);
    await expect(strip.height).toBeLessThan(window.innerHeight / 3);
  },
};
