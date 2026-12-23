import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, inTabTitleFrame, marker, routedPage, tabTitleIs } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { liabilityListCalls } from "../../../.storybook/liabilityScenario";
import { liabilityPeriod } from "../../features/liability/queries";
import { LiabilityLogDirection } from "../../gen/warehouse/liability/v1/liability_pb";
import { teams } from "../../../.storybook/fixtures";
import { account } from "../../../.storybook/financialAccountFixtures";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../lib/userEventStory";
import { LiabilityDetailPage } from "./index";

const WAREHOUSE = teams.find((t) => t.id === 11n)!; // the creditor
const COUNTERPARTY = 12n; //                            Toko Melati, the debtor at 87% of its limit

// The page reads `:counterpartyId` from the route and navigates back to the list, so it needs a real
// router — built once at module scope, or every re-render would reset the history.
const Routed = routedPage(
  [
    { path: "/liability/:counterpartyId", element: <LiabilityDetailPage /> },
    marker("/liability", "at-liability-list"),
  ],
  `/liability/${COUNTERPARTY}`,
);

const meta = {
  title: "Pages/Every Team/Liability/Detail",
  component: LiabilityDetailPage,
  render: () => <Routed />,
  parameters: {
    signedIn: true,
    // The page mounts its own data router, so preview.tsx must stand its MemoryRouter down.
    dataRouter: true,
  },
  // The warehouse's Owner: setting terms is theirs (the-warehouse-admin-equals-the-owner-except-money).
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
} satisfies Meta<typeof LiabilityDetailPage>;

export default meta;
type Story = StoryObj<typeof meta>;

// the-warehouse-admin-equals-the-owner-except-money: the warehouse Admin reads the limit's meter on the team page, and is
// not pointed to where limits are set — setting them is the Owner's.
export const TheWarehouseAdminSetsNoTerms: Story = {
  beforeEach: asRole(Role.WAREHOUSE_ADMIN),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("liability-detail-page")).toBeInTheDocument(), { timeout: 3000 });

    const meter = await canvas.findByTestId("limit-you-set", {}, { timeout: 4000 });
    await expect(within(meter).getByTestId("limit-you-set-meter-pct")).toHaveTextContent("87%");
    await expect(within(meter).queryByTestId("limit-you-set-link")).toBeNull();
  },
};

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("liability-detail-page")).toBeInTheDocument(), {
    timeout: 3000,
  });
  return canvas;
}

// THE DATE RANGE LIVES IN THE URL (a-lists-filters-live-in-the-url) — opened at `?range=7d` the picker reads it; a new
// window is written back.
const AtFilteredUrl = routedPage(
  [
    { path: "/liability/:counterpartyId", element: <><LiabilityDetailPage /><LocationProbe /></> },
    marker("/liability", "at-liability-list"),
  ],
  `/liability/${COUNTERPARTY}?range=7d`,
);

export const FiltersLiveInTheUrl: Story = {
  render: () => <AtFilteredUrl />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const location = canvas.getByTestId("location-search");
    const range = canvas.getByTestId("liability-detail-range");

    await expect(range).toHaveTextContent("Last 7 days");

    // ⛔ THE RANGE IS THE SERVER'S (backlog #34). It used to narrow the 50 rows loaded, so a range reaching past page 1
    // showed only what page 1 held. The ledger read carries the window as Jakarta days, and the rows are what came
    // back: yesterday's fee is in it, the payment of 12 days ago is not.
    const week = liabilityPeriod({ kind: "relative", days: 7 });
    await waitFor(() => expect(liabilityListCalls.logs.at(-1)).toMatchObject({ from: week.from, to: week.to }));
    await expect(await canvas.findByTestId("liability-detail-entry-501")).toBeInTheDocument();
    await expect(canvas.queryByTestId("liability-detail-entry-511")).toBeNull();
    // The header's balance is still the WHOLE pair's.
    await expect(canvas.getByTestId("liability-detail-balance")).toHaveTextContent("8.700.000");

    await userEvent.click(range);
    const month = await screen.findByTestId("liability-detail-range-quick-1m");
    await waitFor(() => expect(month).toBeVisible());
    await userEvent.click(month);
    await waitFor(() => expect(location).toHaveTextContent("range=1m"));

    // A new window is a new read, and the payment's row is back.
    const lastMonth = liabilityPeriod({ kind: "relative", months: 1 });
    await waitFor(() => expect(liabilityListCalls.logs.at(-1)).toMatchObject({ from: lastMonth.from, to: lastMonth.to }));
    await expect(await canvas.findByTestId("liability-detail-entry-511")).toBeInTheDocument();
  },
};

// ⛔ EACH VIEW IS ITS OWN SERVER PAGE (backlog #34). The cuts were one read each, narrowed here — so a cut's pager
// counted the whole ledger. Each view sends its direction, and draws what came back; *Balance after* stays the true
// running balance of the whole ledger on a cut. (The payment views it also read left the page —
// the-team-page-links-its-payments-to-pembayaran.)
export const EachTabReadsItsOwnServerPage: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await canvas.findByTestId("liability-detail-entry-501");
    await expect(liabilityListCalls.logs.at(-1)?.direction).toBe(LiabilityLogDirection.UNSPECIFIED);

    await userEvent.click(canvas.getByTestId("liability-detail-tab-payable"));
    await waitFor(() => expect(liabilityListCalls.logs.at(-1)?.direction).toBe(LiabilityLogDirection.PAYABLE));
    const payable = canvas.getByTestId("liability-detail-payable");
    await waitFor(() =>
      expect(within(payable).getAllByTestId(/^liability-detail-entry-/).map((r) => r.dataset.testid)).toEqual(
        [503, 508, 509].map((id) => `liability-detail-entry-${id}`),
      ),
    );
    // The broken-goods payable left 7.470.000 — the whole ledger's balance after it, not a sum of the cut.
    await expect(within(payable).getByTestId("liability-detail-balance-after-503")).toHaveTextContent("Rp 7.470.000");

  },
};

// The three things `team_balance_design.md` §Detail Pair Team Balance asks this page for. The browser tab names the
// counterparty (the-browser-tab-names-the-page-and-its-record).
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await tabTitleIs("Toko Melati · PDC Warehouse");

    // 1. "Its show general summarize" — the pair's position, split into the two directions. Never a
    //    bare signed number: direction is words and separate figures.
    await expect(canvas.getByTestId("liability-detail-balance")).toBeInTheDocument();

    // 3. "its show change balance log" — the ledger. ALL is the FIRST tab and the one it opens on
    //    (the-team-balance-screens-are-accepted), with its rows: the stub once served the wrong slice and every ledger
    //    drew empty, which only a ROW proves against.
    const all = await canvas.findByTestId("liability-detail-tab-all");
    await expect(all.parentElement!.querySelector('[role="tab"]')).toBe(all);
    await expect(all).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("liability-detail-tab-receivable")).toBeInTheDocument();
    await expect(canvas.getByTestId("liability-detail-tab-payable")).toBeInTheDocument();
    await expect(await canvas.findByTestId("liability-detail-entry-501")).toHaveTextContent("Order fee · order #9001");

    // The figures are the order list's cards (a-list-summary-is-the-order-lists-card-strip): the position leads, in
    // words under its figure, and the pages grow as they are opened (every-list-pages-with-the-growing-pager).
    await expect(canvas.getByTestId("liability-detail-position")).toHaveAttribute("data-emphasis", "true");
    await expect(canvas.getByTestId("liability-detail-direction")).toHaveTextContent("They owe you");
    await expect(within(canvas.getByTestId("liability-detail-all")).getByTestId("liability-detail-all-pager")).toBeInTheDocument();

    // 2. "Its show change limit history log" — back on the page as *Perubahan batas*, the pair's own limit log
    //    (the-team-page-links-its-payments-to-pembayaran; TheLimitIsAStatCardAndItsLogIsBack).
    await expect(canvas.getByTestId("liability-detail-tab-limits")).toBeInTheDocument();
  },
};

// ── THE ALL TAB (the-team-balance-screens-are-accepted) ─────────────────────────────────────────────────────────────
//
// The Receivable and Payable cuts split by the SIGN of a movement, so a payment and a reversal land in the other cut
// and *Balance after* skips rows. All is the whole running ledger, in its order, first and the default — every row of
// the pair, whichever way it went, with the balance it left.
export const TheAllTabRunsTheWholeLedger: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const all = await canvas.findByTestId("liability-detail-all");

    // Eleven movements, newest first — the fees, the broken-goods payable, the found reversal and the payment.
    await waitFor(() => expect(within(all).getAllByTestId(/^liability-detail-entry-/)).toHaveLength(11));
    await expect(within(all).getAllByTestId(/^liability-detail-entry-/).map((r) => r.dataset.testid)).toEqual(
      [501, 502, 503, 504, 505, 506, 507, 508, 509, 510, 511].map((id) => `liability-detail-entry-${id}`),
    );

    // The payable row and the payment, each with its balance after — both missing from the Receivable cut's run.
    await expect(within(all).getByTestId("liability-detail-entry-503")).toHaveTextContent("−Rp 450.000");
    await expect(within(all).getByTestId("liability-detail-balance-after-503")).toHaveTextContent("Rp 7.470.000");
    await expect(within(all).getByTestId("liability-detail-entry-511")).toHaveTextContent("Payment #601");
    await expect(within(all).getByTestId("liability-detail-balance-after-511")).toHaveTextContent("Rp 7.865.000");

    // The cuts are unchanged: Receivable leaves the payable movement out.
    await userEvent.click(canvas.getByTestId("liability-detail-tab-receivable"));
    const receivable = canvas.getByTestId("liability-detail-receivable");
    await waitFor(() => expect(within(receivable).getByTestId("liability-detail-entry-501")).toBeVisible());
    await expect(within(receivable).queryByTestId("liability-detail-entry-503")).toBeNull();
  },
};

// ── WHO RECORDED EACH ROW (the-team-balance-recorded-by-is-accepted) ────────────────────────────────────────────────
//
// The ledger names who caused each movement (`LiabilityLog.actor_id`) and the payments who recorded each claim
// (`LiabilityPayment.recorded_by`) — a Recorded by column on a desktop, a muted "Recorded by …" line on a phone, the
// Expenses list's accepted shape — with the "by Root team" badge on the row Root or the System Administrator wrote from
// outside the team (`is_override` / `recorded_is_override`). The people are fixtures.ts' liabilityEntries/Payments: 502
// was Fajar (a Root) from outside the warehouse, 602 Gita (the Administrator) from outside Melati.

const badgesIn = (el: HTMLElement) => within(el).queryAllByTestId("root-team-badge");

// THE LEDGER: who caused each movement, in its own column between the cause and the amount — the courier's charge at
// restock #7001 was signed for by Fajar, a Root, from outside the warehouse, so it alone carries the badge.
export const TheLedgerNamesWhoRecordedEachRow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const table = await within(canvas.getByTestId("liability-detail-all")).findByTestId("liability-ledger-table");

    await expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Date",
      "What caused it",
      "Recorded by",
      "Amount",
      "Balance after",
    ]);

    await waitFor(() => expect(within(table).getByTestId("liability-detail-by-501")).toHaveTextContent("Eko Prasetyo"));
    await expect(within(table).getByTestId("liability-detail-by-511")).toHaveTextContent("Dewi Lestari");

    const override = within(table).getByTestId("liability-detail-by-502");
    await expect(override).toHaveTextContent("Fajar Nugroho");
    await expect(within(override).getByTestId("root-team-badge")).toHaveTextContent("by Root team");

    // The badge is on the override row ONLY.
    await expect(badgesIn(table)).toHaveLength(1);
    await expect(badgesIn(within(table).getByTestId("liability-detail-entry-501"))).toHaveLength(0);
  },
};

// ── MAKE PAYMENT IS THE DEBTOR'S (the-debtor-claims-the-creditor-decides) ──────────────────────────────────────────

// ⛔ THE CREDITOR IS NOT OFFERED IT. Toko Melati owes Gudang Pusat 8.700.000, so Gudang Pusat may ask to be paid and
// accept or reject what Melati sends — never record a payment of its own; the server refuses one as FailedPrecondition.
export const TheCreditorIsNotOfferedMakePayment: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("liability-detail-balance")).toHaveTextContent("8.700.000"));
    await expect(await canvas.findByTestId("liability-detail-request-payment")).toBeInTheDocument();
    await expect(canvas.queryByTestId("liability-detail-make-payment")).toBeNull();
  },
};

// A PAIR THAT OWES NOTHING OFFERS NO PAYMENT: Toko Kenanga's page for Toko Melati — nothing ever moved between them, so
// it is square, and neither Make Payment nor Request Payment is offered.
const KenangaAtMelati = routedPage(
  [
    { path: "/liability/:counterpartyId", element: <LiabilityDetailPage /> },
    marker("/liability", "at-liability-list"),
  ],
  `/liability/${COUNTERPARTY}`,
);

export const ASquarePairOffersNoPayment: Story = {
  render: () => <KenangaAtMelati />,
  beforeEach: () => {
    asTeam(13n)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("liability-detail-direction")).toHaveTextContent("Square"));
    await expect(await canvas.findByTestId("liability-ledger-empty")).toBeInTheDocument();
    await expect(canvas.queryByTestId("liability-detail-make-payment")).toBeNull();
    await expect(canvas.queryByTestId("liability-detail-request-payment")).toBeNull();
  },
};

// ── THE LIMIT, SHOWN ON THE TEAM — A STAT CARD (the 🔄 *the credit limit is a stat card* under
// the-team-page-links-its-payments-to-pembayaran) ──────────────────────────────────────────────────────────────────────
//
// The limit is a CARD in the pair's strip — the position's cards' shape — so credit_limit.md's *limit shown on the team*
// still holds; where it is set stays Kewajiban ▸ Batas & Ketentuan (owner B, liability-is-its-own-menu-of-three), and
// the pair's own limit log is back on the nav as *Perubahan batas*. 8.700.000 of 10.000.000 is past the 80% warning.
export const TheLimitIsAStatCardAndItsLogIsBack: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("liability-detail-tab-terms")).toBeNull();
    await expect(canvas.queryByTestId("liability-detail-tab-mine")).toBeNull();
    await expect(canvas.queryByTestId("liability-detail-tab-team")).toBeNull();
    await expect(canvas.getAllByRole("tab").map((tab) => tab.dataset.testid)).toEqual([
      "liability-detail-tab-all",
      "liability-detail-tab-receivable",
      "liability-detail-tab-payable",
      "liability-detail-tab-limits",
    ]);

    // A card of the strip, after the three figures — never a loose meter under it.
    const card = await canvas.findByTestId("limit-you-set", {}, { timeout: 4000 });
    await expect(canvas.getByTestId("liability-detail-summary")).toContainElement(card);
    await expect(card).toHaveTextContent("Credit limit you set");
    await expect(card).toHaveTextContent("Rp 10.000.000");
    await expect(within(card).getByTestId("limit-you-set-meter-pct")).toHaveTextContent("87%");
    await expect(within(card).getByTestId("limit-you-set-meter-warn")).toHaveTextContent("Near limit");
    // Its own row — nothing inherited.
    await expect(within(card).queryByTestId("limit-you-set-inherited")).toBeNull();
    // Those who may set limits are pointed to where they are set.
    await expect(within(card).getByTestId("limit-you-set-link")).toHaveAttribute("href", "/liability/limits");

    // Perubahan batas: the pair's limit log.
    await userEvent.click(canvas.getByTestId("liability-detail-tab-limits"));
    await expect(await canvas.findByTestId("liability-detail-limits")).toBeInTheDocument();
  },
};

// ── PROOF IS REQUIRED (a-payment-must-carry-proof) ──────────────────────────────────────────────
//
// §Payment Flow has the payer BRING proof of the transfer and the creditor CHECK IT MANUALLY. A
// payment with nothing attached asks the creditor to accept on the payer's word, which is exactly
// what two-phase confirmation declines to trust — so the send is disabled rather than refused after
// the fact.
//
// Toko Melati — the DEBTOR — pays Gudang Pusat: Make Payment is the team that owes's (the-debtor-claims-the-creditor-decides).
const MelatiAtGudangPusat = routedPage(
  [
    { path: "/liability/:counterpartyId", element: <LiabilityDetailPage /> },
    marker("/liability", "at-liability-list"),
    // Where Buat Pembayaran lands (the-team-page-links-its-payments-to-pembayaran) — the address, for the play.
    { path: "/liability/payments", element: <><div data-testid="at-payments" /><LocationProbe /></> },
  ],
  `/liability/${WAREHOUSE.id}`,
);
const asTheDebtor = () => {
  asTeam(COUNTERPARTY)();
  asRole(Role.SELLING_OWNER)();
};

export const APaymentCannotBeSentWithoutProof: Story = {
  render: () => <MelatiAtGudangPusat />,
  beforeEach: asTheDebtor,
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);

    // The dialog portals, so it is queried from the document rather than the canvas.
    await userEvent.click(await within(canvasElement).findByTestId("liability-detail-make-payment"));

    const amount = await screen.findByTestId("record-amount");
    await userEvent.type(amount, "500000", { delay: 40 });

    // A valid amount is not enough on its own.
    await waitFor(() => expect(screen.getByTestId("record-submit")).toBeDisabled());

    // ⚠ THE PROOF FIELD IS CHAKRA'S FILE UPLOAD (chakra-first-whenever-it-has-the-component) — a trigger button with its
    // icon, the browser's input hidden behind it, never the native "Choose file · No file chosen" box.
    const pick = screen.getByTestId("record-proof-pick");
    await expect(pick.tagName).toBe("BUTTON");
    await expect(pick).toHaveTextContent("Attach Proof");
    await expect(screen.getByTestId("record-proof-input").closest('[data-scope="file-upload"]')).not.toBeNull();
  },
};

// ── WHICH ACCOUNT (a-team-payment-posts-on-accept) ──────────────────────────────────────────────
//
// A team payment reaches the financial accounts when it is ACCEPTED, as two movements: out of the
// payer's account, into the creditor's. Each side names its own — the payer when recording, the
// creditor when accepting — because each is the only one who knows which bank the money touched.
//
// Both are SENT, and both are required — the stub refuses a request without its account, as the
// contract does, so a story that reaches "sent" proves the pick travelled. The creditor's half is Pembayaran's now
// (its rows and popup — the-team-page-links-its-payments-to-pembayaran).

// The payer's half — Toko Melati, the debtor. Amount and proof are not enough any more: the send waits for the account
// the transfer left, and once it is sent the claim is pending — the balance does not move. Melati has several
// accounts, so the picker does not fill itself in.
const BCA_OPERASIONAL = account("BCA Operasional");

export const APaymentNamesTheAccountItWasPaidFrom: Story = {
  render: () => <MelatiAtGudangPusat />,
  beforeEach: asTheDebtor,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(await canvas.findByTestId("liability-detail-make-payment"));

    // The dialog portals, so it is queried from the document rather than the canvas.
    await userEvent.type(await screen.findByTestId("record-amount"), "500000", { delay: 40 });
    await userEvent.upload(
      screen.getByTestId("record-proof-input") as HTMLInputElement,
      new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "transfer.png", { type: "image/png" }),
    );
    await waitFor(() => expect(screen.getByTestId("record-proof-list")).toHaveTextContent("transfer.png"));
    // A second slip goes under the first — the trigger now says so.
    await expect(screen.getByTestId("record-proof-pick")).toHaveTextContent("Attach Another");

    // ⚠ Amount and proof, and still not ready — the account the transfer left is required too.
    const submit = screen.getByTestId("record-submit");
    await waitFor(() => expect(submit).toBeDisabled());

    const trigger = screen.getByTestId("record-from-account");
    await waitFor(() => expect(trigger).not.toBeDisabled());
    await userEvent.click(trigger);
    const option = await screen.findByTestId(`record-from-account-option-${BCA_OPERASIONAL.id}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);

    // Sent — with its account, or the stub would have refused it and the dialog would still be open. (That a pending
    // claim posts nothing is payment.md 3's, a Go test.)
    //
    // ⚠ THIS LINE IS THE REGRESSION TEST for the form's `noValidate`. Before it, the cleared (but
    // required) proof input made the browser swallow the submit, the dialog stayed open, and no
    // story had ever pressed Send to notice.
    await waitFor(() => expect(screen.queryByTestId("record-submit")).not.toBeInTheDocument());
    // …and the app goes to Pembayaran ▸ Pembayaran Saya on Menunggu, filtered by this team — where the new payment waits,
    // on top (the-team-page-links-its-payments-to-pembayaran).
    await expect(await canvas.findByTestId("at-payments")).toBeInTheDocument();
    const query = new URLSearchParams(canvas.getByTestId("location-search").textContent ?? "");
    await expect(Object.fromEntries(query)).toEqual({ tab: "mine", status: "waiting", team: WAREHOUSE.id.toString() });
  },
};

// ── THE DEBTOR'S SIDE OF THE SAME PAIR (the-debtor-sees-the-limits-set-on-it) ───────────────────────────────────────

// The same pair read from the other end: Toko Melati on its page for Gudang Pusat.
const RoutedAsDebtor = routedPage(
  [
    { path: "/liability/:counterpartyId", element: <LiabilityDetailPage /> },
    marker("/liability", "at-liability-list"),
  ],
  `/liability/${WAREHOUSE.id}`,
);

// A LIMIT THAT CAN STOP YOUR ORDERS IS NOT KEPT FROM YOU. Melati sees the limit Gudang Pusat set on it, its debt, and
// the same 80% badge the creditor sees — worded from Melati's side, naming who set it. There is nothing to edit:
// setting it stays Gudang Pusat's.
export const TheDebtorSeesTheLimitSetOnIt: Story = {
  render: () => <RoutedAsDebtor />,
  beforeEach: () => {
    asTeam(COUNTERPARTY)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // A card of the strip, as the creditor's is: the limit, what is used of it, the 80% badge, and who set it.
    const block = await canvas.findByTestId("limit-on-you", {}, { timeout: 4000 });
    await expect(canvas.getByTestId("liability-detail-summary")).toContainElement(block);
    await expect(block).toHaveTextContent("Limit set on you");
    await expect(block).toHaveTextContent("Rp 10.000.000");
    await expect(within(block).getByTestId("limit-on-you-meter-pct")).toHaveTextContent("87%");
    await expect(within(block).getByTestId("limit-on-you-meter-warn")).toHaveTextContent("Near limit");
    await expect(block).toHaveTextContent("Set by Gudang Pusat");
    // Nothing to edit: setting it stays Gudang Pusat's.
    await expect(within(block).queryByTestId("limit-you-set-link")).toBeNull();
  },
};

// ─── the payment request (a-creditor-may-request-payment) ───────────────────────────────────────

// Toko Kenanga (13) owes Gudang Pusat Rp 1.000.000 and has not been asked.
const AtKenanga = routedPage(
  [
    { path: "/liability/:counterpartyId", element: <LiabilityDetailPage /> },
    marker("/liability", "at-liability-list"),
  ],
  "/liability/13",
);

// THE CREDITOR ASKS. Request Payment is confirmed — it is sent to another team — and then the pair says what was asked:
// the amount owed at that moment. Nothing is posted, so the position does not move.
export const TheCreditorAsksADebtorToPay: Story = {
  render: () => <AtKenanga />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("liability-detail-payment-requested")).toBeNull();

    await userEvent.click(await canvas.findByTestId("liability-detail-request-payment"));
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);

    const said = await canvas.findByTestId("liability-detail-payment-requested", {}, { timeout: 3000 });
    await expect(said).toHaveTextContent("Rp 1.000.000");
    await expect(canvas.getByTestId("liability-detail-balance")).toHaveTextContent("1.000.000");
  },
};

// THE DEBTOR SEES IT on the pair detail — who asks, how much, and that it pays through Make Payment. It is owed nothing,
// so it is offered no Request Payment of its own.
const AtGudangPusat = routedPage(
  [
    { path: "/liability/:counterpartyId", element: <LiabilityDetailPage /> },
    marker("/liability", "at-liability-list"),
  ],
  "/liability/11",
);

export const TheDebtorSeesTheRequest: Story = {
  render: () => <AtGudangPusat />,
  beforeEach: () => {
    asTeam(COUNTERPARTY)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const notice = await canvas.findByTestId("liability-detail-payment-request", {}, { timeout: 3000 });
    await expect(notice).toHaveTextContent("Gudang Pusat asks you to pay Rp 8.700.000");
    await expect(canvas.getByTestId("liability-detail-make-payment")).toBeInTheDocument();
    await expect(canvas.queryByTestId("liability-detail-request-payment")).toBeNull();
  },
};

// The request posts nothing, so the warehouse ADMIN may send it too — unlike the terms, which are the Owner's
// (the-warehouse-admin-equals-the-owner-except-money).
export const TheWarehouseAdminMayAskToPay: Story = {
  beforeEach: asRole(Role.WAREHOUSE_ADMIN),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(await canvas.findByTestId("liability-detail-request-payment")).toBeInTheDocument();
    // Melati was already asked — the creditor reads what it asked.
    await expect(await canvas.findByTestId("liability-detail-payment-requested")).toHaveTextContent("Rp 8.700.000");
  },
};

// ── MOBILE (every-page-has-a-mobile-story) — the phone's own arrangement (the-team-balance-phone-layout-is-accepted) ──
//
// Its own phone shell (the-phone-header-is-one-row, a-phone-reads-each-line-as-a-block, a-phone-filters-from-a-sheet):
// the header one row, the cards with the position across the row, every ledger entry a block, the date range in the
// Filter sheet, and the four views on one row of chips.
// Gudang Pusat is the creditor here, so its icon is Request Payment alone — never Make Payment
// (the-debtor-claims-the-creditor-decides).
export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("liability-detail-page")).toHaveAttribute("data-layout", "phone");
    await waitFor(() => expect(canvas.getByTestId("liability-detail-balance")).toHaveTextContent("8.700.000"));

    // One header row: back, the name, the creditor's one icon.
    const header = canvas.getByTestId("liability-detail-header");
    const request = await canvas.findByTestId("liability-detail-request-payment");
    await expect(canvas.queryByTestId("liability-detail-make-payment")).toBeNull();
    await expect(request.getBoundingClientRect().top).toBeLessThan(canvas.getByTestId("liability-detail-back").getBoundingClientRect().bottom);
    await expect(header).toHaveTextContent("Toko Melati");

    // The lead card takes the whole row.
    const position = canvas.getByTestId("liability-detail-position").getBoundingClientRect();
    const receivable = canvas.getByTestId("liability-detail-receivable-card").getBoundingClientRect();
    await expect(position.width).toBeGreaterThan(receivable.width * 1.5);

    // All first, as blocks, each with its balance after.
    const ledger = await within(canvas.getByTestId("liability-detail-all")).findByTestId("liability-ledger-table");
    await expect(ledger).toHaveAttribute("data-layout", "blocks");
    await expect(canvas.getByTestId("liability-detail-balance-after-501")).toHaveTextContent("Balance after Rp 8.700.000");

    // The views sit in ONE row rather than wrap — the other details' chip strip under the header
    // (the-team-page-tabs-are-a-left-nav): every chip on the first one's line.
    const list = canvas.getByTestId("liability-detail-tab-all").parentElement!;
    await expect(list).toHaveAttribute("role", "tablist");
    const top = canvas.getByTestId("liability-detail-tab-all").getBoundingClientRect().top;
    await expect(Math.abs(canvas.getByTestId("liability-detail-tab-limits").getBoundingClientRect().top - top)).toBeLessThan(2);
  },
};

// A PHONE (the-team-balance-recorded-by-is-accepted): each ledger block gains a muted "Recorded by …" line, the badge
// after the name on the override row only; a tap on it reads its sentence.
export const MobileTheLedgerNamesWhoRecordedEachRow: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const ledger = await within(canvas.getByTestId("liability-detail-all")).findByTestId("liability-ledger-table");
    await expect(ledger).toHaveAttribute("data-layout", "blocks");

    await waitFor(() => expect(within(ledger).getByTestId("liability-detail-by-501")).toHaveTextContent("Recorded by Eko Prasetyo"));
    const override = within(ledger).getByTestId("liability-detail-by-502");
    await expect(override).toHaveTextContent("Recorded by Fajar Nugroho");
    await expect(badgesIn(ledger)).toHaveLength(1);

    await userEvent.click(within(override).getByTestId("root-team-badge"));
    const hint = await screen.findByTestId("root-team-badge-hint");
    await waitFor(() => expect(hint).toBeVisible());
    await expect(hint).toHaveTextContent("not one of its members");
  },
};

// The date range opens from the counted Filter button, in a bottom sheet (a-phone-filters-from-a-sheet).
export const MobileFiltersFromASheet: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("liability-detail-range")).toBeNull();
    await userEvent.click(await canvas.findByTestId("liability-detail-filters-open"));
    const sheet = await screen.findByTestId("liability-detail-filters-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await expect(within(sheet).getByTestId("liability-detail-range")).toBeVisible();

    await userEvent.click(within(sheet).getByTestId("liability-detail-filters-done"));
    await waitFor(() => expect(screen.queryByTestId("liability-detail-filters-sheet")).toBeNull());
  },
};

// The debtor's phone: Make Payment is its icon, beside nothing else — it was asked, so it pays.
export const MobileTheDebtorPays: Story = {
  globals: { viewport: { value: "mobile2" } },
  render: () => <MelatiAtGudangPusat />,
  beforeEach: asTheDebtor,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("liability-detail-make-payment")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("liability-detail-request-payment")).toBeNull();
    await expect(await canvas.findByTestId("liability-detail-payment-request")).toHaveTextContent("Gudang Pusat asks you to pay");
    await expect(canvas.getByTestId("liability-detail-direction")).toHaveTextContent("You owe them");
  },
};
