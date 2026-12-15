import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { marker, routedPage, asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { liabilityPairScenario, liabilityPaymentScenario } from "../../../../.storybook/liabilityScenario";
import { account } from "../../../../.storybook/financialAccountFixtures";
import { daysAgo } from "../../../../.storybook/fixtures";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { LiabilityDetailPage } from "../index";

// THE PAIR PAGE'S PAYMENTS, as docs/acceptances/balance/payment.md's `frontend` givens draw them — each story names its
// acceptance id. Toko Melati (12, selling) owes Gudang Pusat (11, warehouse): the seed's Selling 1 and Warehouse 1.
// Gudang Cabang (14) is a warehouse Melati never traded with.
const GUDANG_PUSAT = 11n;
const MELATI = 12n;
const GUDANG_CABANG = 14n;

const pairPage = (counterparty: bigint) =>
  routedPage(
    [
      { path: "/liability/:counterpartyId", element: <LiabilityDetailPage /> },
      marker("/liability", "at-liability-list"),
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

// My payments, once the given payment's row is drawn with its status — an absent button on an unloaded tab proves nothing.
async function myPaymentRow(canvas: ReturnType<typeof within>, id: number, status: string) {
  await userEvent.click(await canvas.findByTestId("liability-detail-tab-mine"));
  const mine = await canvas.findByTestId("liability-detail-mine");
  await waitFor(() => expect(within(mine).getByTestId(`liability-detail-payment-status-${id}`)).toHaveTextContent(status));
  return mine;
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
 * payment.md 2 — `selling:owner` makes a payment → payment can be cancelled UNTIL ACCEPTED: once Gudang Pusat accepted
 * Melati's 2.000.000 (602) the row reads Accepted and offers no Cancel. The pending half — Cancel offered and taken —
 * is `PairDetail › The Payer Cancels A Pending Payment`.
 */
export const AnAcceptedPaymentCannotBeCancelled: Story = {
  name: "2 · An accepted payment cannot be cancelled",
  beforeEach: () => {
    liabilityPaymentScenario.statusOf["602"] = 2;
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const mine = await myPaymentRow(canvas, 602, "Accepted");

    // Decided — no step and no ⋯ (PaymentRows), so no Cancel anywhere.
    await expect(within(mine).queryByTestId("liability-detail-payment-actions-602")).toBeNull();
  },
};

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
 * proof from its account → payment recorded as pending: My payments holds it, Pending.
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

    const mine = await myPaymentRow(canvas, 700, "Pending");
    await expect(within(mine).getByTestId("liability-detail-payment-700")).toHaveTextContent("30.000");
  },
};

/**
 * payment.md 21 — `warehouse:owner` rejected Melati's payment with a reason → reason shown to the selling team: on
 * Melati's own page, My payments reads the claim Rejected with Gudang Pusat's words.
 */
export const TheRejectReasonReachesThePayer: Story = {
  name: "21 · The reject reason reaches the payer",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const mine = await myPaymentRow(canvas, 603, "Rejected");

    await expect(within(mine).getByTestId("liability-detail-reason-603")).toHaveTextContent(
      "no transfer of this amount reached our account",
    );
  },
};

/**
 * A ROW OPENS ITS PAYMENT'S POPUP on the team page too (a-payment-opens-in-a-popup — the rows opened nothing here
 * before): Melati's refused 750.000 — who refused it and why, at its foot only *Close*.
 */
export const ARowOpensItsPopup: Story = {
  name: "A row opens its payment's popup",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const mine = await myPaymentRow(canvas, 603, "Rejected");

    await userEvent.click(within(mine).getByTestId("liability-detail-payment-status-603"));
    const popup = await screen.findByTestId("payment-detail");
    await waitFor(() => expect(popup).toBeVisible());
    await expect(within(popup).getByTestId("payment-detail-route")).toHaveTextContent(/Toko Melati.*Gudang Pusat/);
    await expect(within(popup).getByTestId("payment-detail-step-decided-by")).toHaveTextContent("Budi Santoso");
    await expect(within(popup).getByTestId("payment-detail-reason")).toHaveTextContent(
      "no transfer of this amount reached our account",
    );
    await expect(within(popup).getByTestId("payment-detail-close")).toBeVisible();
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
