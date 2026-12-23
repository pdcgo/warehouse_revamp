import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, marker, routedPage, asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { liabilityPairScenario } from "../../../../.storybook/liabilityScenario";
import { account } from "../../../../.storybook/financialAccountFixtures";
import { daysAgo } from "../../../../.storybook/fixtures";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { LiabilityDetailPage } from "../index";

// THE PAIR PAGE'S PAYMENTS, as docs/acceptances/balance/payment.md's `frontend` givens draw them — each story names its
// acceptance id. Toko Melati (12, selling) owes Gudang Pusat (11, warehouse): the seed's Selling 1 and Warehouse 1.
// Gudang Cabang (14) is a warehouse Melati never traded with.
//
// The team page lists no payment any more (the-team-page-links-its-payments-to-pembayaran): what is MADE here is Buat
// Pembayaran, and the app then goes to Pembayaran. A payment's own givens — 2 (cancelled until accepted) and 21 (the
// reason reaches the payer) — are read on Pembayaran's rows now (`Payments › Rows`).
const GUDANG_PUSAT = 11n;
const MELATI = 12n;
const GUDANG_CABANG = 14n;

const pairPage = (counterparty: bigint) =>
  routedPage(
    [
      { path: "/liability/:counterpartyId", element: <LiabilityDetailPage /> },
      marker("/liability", "at-liability-list"),
      // Where Buat Pembayaran lands — the address, for the plays.
      { path: "/liability/payments", element: <><div data-testid="at-payments" /><LocationProbe /></> },
    ],
    `/liability/${counterparty}`,
  );

const MelatiAtGudangPusat = pairPage(GUDANG_PUSAT);
const MelatiAtGudangCabang = pairPage(GUDANG_CABANG);
const GudangPusatAtMelati = pairPage(MELATI);

const meta = {
  title: "Pages/Every Team/Liability/Detail/Payments",
  component: LiabilityDetailPage,
  render: () => <MelatiAtGudangPusat />,
  parameters: { signedIn: true, dataRouter: true },
  // Toko Melati's Owner — the payer (`selling:owner`).
  beforeEach: () => {
    asTeam(MELATI)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta<typeof LiabilityDetailPage>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("liability-detail-page")).toBeInTheDocument(), { timeout: 3000 });
  return canvas;
}

// Opens Make Payment and fills what the payer types: the amount and the account the transfer left.
async function fillPayment(canvas: ReturnType<typeof within>, amount: string, fromAccount: bigint) {
  await userEvent.click(await canvas.findByTestId("liability-detail-make-payment"));
  await userEvent.type(await screen.findByTestId("record-amount"), amount, { delay: 40 });

  const trigger = screen.getByTestId("record-from-account");
  await waitFor(() => expect(trigger).not.toBeDisabled());
  await userEvent.click(trigger);
  const option = await screen.findByTestId(`record-from-account-option-${fromAccount}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
}

async function attachProof() {
  await userEvent.upload(
    screen.getByTestId("record-proof-input") as HTMLInputElement,
    new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "transfer.png", { type: "image/png" }),
  );
  await waitFor(() => expect(screen.getByTestId("record-proof-list")).toHaveTextContent("transfer.png"));
}

/**
 * payment.md 5 — `selling:owner` owes nothing to a warehouse (Melati and Gudang Cabang never traded) and wants to make a
 * payment → payment refused: the square pair offers no Make Payment.
 */
export const OwingNothingOffersNoPayment: Story = {
  name: "5 · Owing nothing offers no payment",
  render: () => <MelatiAtGudangCabang />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("liability-detail-direction")).toHaveTextContent("Square"));
    await expect(await canvas.findByTestId("liability-ledger-empty")).toBeInTheDocument();
    await expect(canvas.queryByTestId("liability-detail-make-payment")).toBeNull();
  },
};

const BCA_OPERASIONAL = account("BCA Operasional");

/**
 * payment.md 7 — `selling:owner` owes Gudang Pusat and fills a payment with no proof → cannot make payment: with the
 * amount and the account it left set, Send stays disabled until a proof is attached.
 */
export const NoProofNoPayment: Story = {
  name: "7 · No proof, no payment",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await fillPayment(canvas, "50000", BCA_OPERASIONAL.id);

    const submit = screen.getByTestId("record-submit");
    await waitFor(() => expect(submit).toBeDisabled());

    // …and the proof is the one thing missing.
    await attachProof();
    await waitFor(() => expect(submit).toBeEnabled());
  },
};

const BCA_GUDANG = account("BCA Gudang");

/**
 * payment.md 9 — `warehouse:owner`: Gudang Pusat owes Melati Rp 30.000 after an overpayment, pays Rp 30.000 with one
 * proof from its account → payment recorded as pending: the app goes to Pembayaran ▸ Pembayaran Saya on *Menunggu*,
 * filtered by Melati, where it waits (Pembayaran's own stories read the row there).
 */
export const AWarehousePaysASellingTeam: Story = {
  name: "9 · A warehouse pays a selling team",
  render: () => <GudangPusatAtMelati />,
  beforeEach: () => {
    asTeam(GUDANG_PUSAT)();
    asRole(Role.WAREHOUSE_OWNER)();
    liabilityPairScenario.positionsOf[GUDANG_PUSAT.toString()] = [
      { counterpartyId: MELATI, balance: -30_000, oldestUnsettledAtUnix: daysAgo(2), awaitingConfirmation: 0 },
    ];
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("liability-detail-balance")).toHaveTextContent("30.000"));

    await fillPayment(canvas, "30000", BCA_GUDANG.id);
    await attachProof();

    const submit = screen.getByTestId("record-submit");
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);
    await waitFor(() => expect(screen.queryByTestId("record-submit")).not.toBeInTheDocument());

    await expect(await canvas.findByTestId("at-payments")).toBeInTheDocument();
    const query = new URLSearchParams(canvas.getByTestId("location-search").textContent ?? "");
    await expect(Object.fromEntries(query)).toEqual({ tab: "mine", status: "waiting", team: MELATI.toString() });
  },
};

/**
 * ON A PHONE, *Buat Pembayaran* is a BOTTOM SHEET here too (the #452 accept's README row 15: one form on both pages, *a
 * phone gets a bottom sheet*) — Batal | Buat Pembayaran as two halves under the thumb, never the centred dialog.
 */
export const PhoneCreatePaymentIsASheet: Story = {
  name: "Phone · Create Payment is a bottom sheet",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(await canvas.findByTestId("liability-detail-make-payment", {}, { timeout: 5000 }));
    const sheet = await screen.findByTestId("record-payment-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await expect(screen.queryByTestId("record-payment-dialog")).toBeNull();
    await expect(within(sheet).getByTestId("record-cancel")).toBeVisible();
    await expect(within(sheet).getByTestId("record-submit")).toHaveTextContent("Create Payment");
  },
};
