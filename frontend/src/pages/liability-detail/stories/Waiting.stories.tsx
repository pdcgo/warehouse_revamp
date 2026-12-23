import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, besideTheOpenSidebar, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { liabilityPaymentScenario } from "../../../../.storybook/liabilityScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { LiabilityDetailPage } from "../index";
import { testsAt } from "../../../../.storybook/testViewport";

// THE TWO WAITING-PAYMENT CARDS AND THE LIMIT AS A CARD (the-team-page-links-its-payments-to-pembayaran — owner: *"add
// stat my pending payment and payment need accepted. and it link to payment and automatically filter by team"*; *"in
// liabiliry detail, make credit limit as stat"*; *"A"* — the links land on Menunggu):
//
//   [ Posisi bersih ] [ Piutang ] [ Hutang ] [ Batas kredit yang Anda tetapkan · Ubah › ]   ← the pair's strip
//   [ Pembayaran saya menunggu · Lihat › ]  [ Menunggu persetujuan Anda · Lihat › ]          ← count + total, the SERVER's
//
//   | story                       | rule                                                                                 |
//   | --------------------------- | ------------------------------------------------------------------------------------ |
//   | TheCreditorsCards           | Gudang Pusat at Melati: 1 waits for its accept (Rp 2.000.000), none of its own       |
//   | ALinkLandsOnPembayaran      | *Lihat ›* → Pembayaran, its tab, Menunggu and this team, in the address             |
//   | TheDebtorsCards             | Melati at Gudang Pusat: its own 602 waits; the limit set on it is a card too         |
//   | BothWaysWaiting             | a payment waiting each way — both cards count                                        |
//   | APairWithNoLimit            | Gudang Pusat at Anggrek: the default row, no ceiling — *Unlimited*, words not a bar  |
//   | At1024 / Phone              | every figure whole beside the open sidebar at 1024, and on a phone                   |
//   | InIndonesian                | the owner's words                                                                    |

const GUDANG_PUSAT = 11n;
const MELATI = 12n;
const ANGGREK = 15n;

const pairPage = (counterparty: bigint) =>
  routedPage(
    [
      { path: "/liability/:counterpartyId", element: <LiabilityDetailPage /> },
      marker("/liability", "at-liability-list"),
      // Where a card's link lands — the address, for the plays.
      { path: "/liability/payments", element: <><div data-testid="at-payments" /><LocationProbe /></> },
    ],
    `/liability/${counterparty}`,
  );

const GudangPusatAtMelati = pairPage(MELATI);
const MelatiAtGudangPusat = pairPage(GUDANG_PUSAT);
const GudangPusatAtAnggrek = pairPage(ANGGREK);

const meta = {
  title: "Pages/Every Team/Liability/Detail/Waiting",
  component: LiabilityDetailPage,
  render: () => <GudangPusatAtMelati />,
  parameters: { signedIn: true, dataRouter: true },
  globals: testsAt("desktop1440"),
  beforeEach: () => {
    asTeam(GUDANG_PUSAT)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
} satisfies Meta<typeof LiabilityDetailPage>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;

const asMelati = () => {
  asTeam(MELATI)();
  asRole(Role.SELLING_OWNER)();
};

/** The page with its cards — the waiting pair's figures answered. */
async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("liability-detail-waiting")).toBeInTheDocument(), { timeout: 5000 });
  await waitFor(() => expect(canvas.getByTestId("liability-detail-position")).toHaveTextContent("Rp"), { timeout: 5000 });
  return canvas;
}

/** One waiting card: its total and its count line. */
async function card(canvas: Canvas, side: "mine" | "theirs", amount: string, count: string) {
  const el = canvas.getByTestId(`liability-detail-waiting-${side}`);
  await waitFor(() => expect(el).toHaveTextContent(amount));
  await expect(canvas.getByTestId(`liability-detail-waiting-${side}-count`)).toHaveTextContent(count);
  return el;
}

const href = (canvas: Canvas, side: "mine" | "theirs") =>
  canvas.getByTestId(`liability-detail-waiting-${side}-link`).getAttribute("href");

// No card's figure is cut — the pair's, the limits' and the waiting ones: each line fits, both ways.
async function figuresAreWhole(canvas: Canvas) {
  const cards = [
    ...canvas.getByTestId("liability-detail-summary").children,
    ...canvas.getByTestId("liability-detail-waiting").children,
  ] as HTMLElement[];
  await expect(cards.length).toBeGreaterThanOrEqual(5);
  for (const el of cards) {
    for (const line of Array.from(el.querySelectorAll("p"))) {
      await expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth + 1);
      await expect(line.scrollHeight).toBeLessThanOrEqual(line.clientHeight + 1);
    }
  }
  const page = canvas.getByTestId("liability-detail-page");
  await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth + 1);
}

/**
 * 01 · THE CREDITOR — Gudang Pusat at Toko Melati: Melati's 2.000.000 (602) waits for its accept; nothing of its own
 * waits. The cards sit under the pair's strip, which holds the limit Gudang Pusat set as its fourth card.
 */
export const TheCreditorsCards: Story = {
  name: "The creditor's cards",
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await card(canvas, "theirs", "Rp 2.000.000", "1 payment");
    await card(canvas, "mine", "Rp 0", "0 payments");
    await expect(canvas.getByTestId("liability-detail-waiting-theirs")).toHaveTextContent("Waiting for your accept");
    await expect(canvas.getByTestId("liability-detail-waiting-mine")).toHaveTextContent("My payments waiting");
    await expect(href(canvas, "theirs")).toBe(`/liability/payments?tab=other&status=waiting&team=${MELATI}`);
    await expect(href(canvas, "mine")).toBe(`/liability/payments?tab=mine&status=waiting&team=${MELATI}`);

    // Under the pair's strip — which carries the limit as a card.
    const strip = canvas.getByTestId("liability-detail-summary").getBoundingClientRect();
    await expect(strip.bottom).toBeLessThanOrEqual(canvas.getByTestId("liability-detail-waiting").getBoundingClientRect().top);
    await expect(canvas.getByTestId("liability-detail-summary")).toContainElement(
      await canvas.findByTestId("limit-you-set", {}, { timeout: 4000 }),
    );
    await figuresAreWhole(canvas);
  },
};

/** 02 · A CARD'S LINK — *Lihat ›* on *Menunggu persetujuan Anda* opens Pembayaran Tim Lain · Menunggu, filtered by Melati. */
export const ALinkLandsOnPembayaran: Story = {
  name: "A card's link lands on Pembayaran",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await card(canvas, "theirs", "Rp 2.000.000", "1 payment");

    await userEvent.click(canvas.getByTestId("liability-detail-waiting-theirs-link"));
    await expect(await canvas.findByTestId("at-payments")).toBeInTheDocument();
    const query = new URLSearchParams(canvas.getByTestId("location-search").textContent ?? "");
    await expect(Object.fromEntries(query)).toEqual({ tab: "other", status: "waiting", team: MELATI.toString() });
  },
};

/** 03 · THE DEBTOR — Toko Melati at Gudang Pusat: its own 602 waits; the limit Gudang Pusat set on it is a card. */
export const TheDebtorsCards: Story = {
  name: "The debtor's cards",
  render: () => <MelatiAtGudangPusat />,
  decorators: [besideTheOpenSidebar],
  beforeEach: asMelati,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await card(canvas, "mine", "Rp 2.000.000", "1 payment");
    await card(canvas, "theirs", "Rp 0", "0 payments");
    await expect(href(canvas, "mine")).toBe(`/liability/payments?tab=mine&status=waiting&team=${GUDANG_PUSAT}`);
    const onYou = await canvas.findByTestId("limit-on-you", {}, { timeout: 4000 });
    await expect(canvas.getByTestId("liability-detail-summary")).toContainElement(onYou);
    await figuresAreWhole(canvas);
  },
};

/** 04 · BOTH WAYS — Gudang Pusat's own claim to Melati (601, made pending) waits too: both cards count one. */
export const BothWaysWaiting: Story = {
  name: "Waiting both ways",
  beforeEach: () => {
    liabilityPaymentScenario.statusOf["601"] = 1;
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await card(canvas, "theirs", "Rp 2.000.000", "1 payment");
    await waitFor(() => expect(canvas.getByTestId("liability-detail-waiting-mine-count")).toHaveTextContent("1 payment"));
    await expect(canvas.getByTestId("liability-detail-waiting-mine")).not.toHaveTextContent("Rp 0");
  },
};

/**
 * 05 · A PAIR WITH NO LIMIT — Gudang Pusat at Toko Anggrek, which has no row of its own: the default terms apply and set
 * no ceiling, so the card says *Unlimited* in words (never a bar of nothing) and that the default is in use.
 */
export const APairWithNoLimit: Story = {
  name: "A pair with no limit",
  render: () => <GudangPusatAtAnggrek />,
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const limit = await canvas.findByTestId("limit-you-set", {}, { timeout: 4000 });
    await waitFor(() => expect(limit).toHaveTextContent("Unlimited"));
    await expect(within(limit).queryByTestId("limit-you-set-meter-pct")).toBeNull();
    await expect(within(limit).getByTestId("limit-you-set-inherited")).toBeVisible();
    await card(canvas, "theirs", "Rp 0", "0 payments");
    await figuresAreWhole(canvas);
  },
};

/** 06 · AT 1024 beside the open sidebar — the narrowest desktop: four figures and two cards, none cut. */
export const At1024: Story = {
  name: "At 1024",
  globals: { viewport: { value: "desktop1024" } },
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await card(canvas, "theirs", "Rp 2.000.000", "1 payment");
    await canvas.findByTestId("limit-you-set", {}, { timeout: 4000 });
    await figuresAreWhole(canvas);

    // The two waiting cards share one row.
    const mine = canvas.getByTestId("liability-detail-waiting-mine").getBoundingClientRect();
    const theirs = canvas.getByTestId("liability-detail-waiting-theirs").getBoundingClientRect();
    await expect(Math.abs(mine.top - theirs.top)).toBeLessThan(2);

    // With the limit among the figures, the strip is two across — Hutang and the limit share the second row, never the
    // limit alone beside an empty two thirds — and every card is the waiting cards' width.
    const payable = canvas.getByTestId("liability-detail-payable-card").getBoundingClientRect();
    const limit = canvas.getByTestId("limit-you-set").getBoundingClientRect();
    await expect(Math.abs(limit.top - payable.top)).toBeLessThan(2);
    await expect(limit.left).toBeGreaterThan(payable.right);
    await expect(Math.abs(limit.width - theirs.width)).toBeLessThan(2);
  },
};

/** 07 · A PHONE — the cards two to a row, every figure whole. */
export const Phone: Story = {
  name: "Phone",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await card(canvas, "theirs", "Rp 2.000.000", "1 payment");
    await canvas.findByTestId("limit-you-set", {}, { timeout: 4000 });
    await figuresAreWhole(canvas);

    const mine = canvas.getByTestId("liability-detail-waiting-mine").getBoundingClientRect();
    const theirs = canvas.getByTestId("liability-detail-waiting-theirs").getBoundingClientRect();
    await expect(Math.abs(mine.top - theirs.top)).toBeLessThan(2);
  },
};

/** 08 · IN INDONESIAN — *Pembayaran saya menunggu*, *Menunggu persetujuan Anda*, *Lihat ›*, *Batas kredit yang Anda tetapkan*. */
export const InIndonesian: Story = {
  name: "In Indonesian",
  globals: { ...testsAt("desktop1440"), locale: "id" },
  decorators: [besideTheOpenSidebar],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("liability-detail-waiting-mine")).toHaveTextContent("Pembayaran saya menunggu");
    await expect(canvas.getByTestId("liability-detail-waiting-theirs")).toHaveTextContent("Menunggu persetujuan Anda");
    await expect(canvas.getByTestId("liability-detail-waiting-theirs-link")).toHaveTextContent("Lihat");
    await waitFor(() => expect(canvas.getByTestId("liability-detail-waiting-theirs-count")).toHaveTextContent("1 pembayaran"));
    await expect(await canvas.findByTestId("limit-you-set", {}, { timeout: 4000 })).toHaveTextContent(
      "Batas kredit yang Anda tetapkan",
    );
  },
};
