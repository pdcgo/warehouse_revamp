import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import i18n from "../../../i18n/config";
import { formatRupiah } from "../../../lib/money";
import {
  FROM_THE_CASH_BOX,
  GUDANG_PUSAT,
  MELATI_BCA,
  OLD_REFUSED,
  PAGE_META,
  UNNAMED_ACCOUNT_BY_ROOT,
  asGudangPusatOwner,
  inTheFrame,
  listed,
  onAPhone,
  openPopup,
  teamPageInTheFrame,
  withPayments,
} from "./kit";

// A PAYMENT'S DETAIL, IN A POPUP (owner, a-payment-opens-in-a-popup: *"data in payment detail not to complex, use
// popup"*; the mock accepted as drawn). A click on a payment's row opens it — on Kewajiban ▸ Pembayaran and on the team
// page's two payment items (one row component, PaymentRows). The row's team NAME stays a link to the team page; Terima
// and ⋯ keep their own clicks. Inside: the amount and its badge, who paid whom, the account it left (by name and
// number, as the payment list serves it), the note, the slips small, and a short history — recorded, then accepted /
// rejected / cancelled, each with who and when (`decided_*`, every decision's stamp), a refusal with its reason. The
// row's acts at its foot, by the same rules. A phone gets it as a bottom sheet.

const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);

const AtPayments = inTheFrame();
const AtRejected = inTheFrame("/liability/payments?status=rejected");
const OnAPhone = onAPhone();
const MelatiAtGudangPusat = teamPageInTheFrame(GUDANG_PUSAT);

const meta = {
  title: "Pages/Every Team/Liability/Payments/Payment Popup",
  ...PAGE_META,
  render: () => <AtPayments />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The popup's steps, top to bottom — by their test ids. */
const steps = (layer: HTMLElement) =>
  Array.from(layer.querySelectorAll("[data-testid^='payment-detail-step-']"))
    .map((el) => el.getAttribute("data-testid")!)
    .filter((id) => !id.endsWith("-by"));

/** Opens payment `id`'s popup from Pembayaran's row — a click on its status badge, inside the row. */
async function openFromPayments(canvasElement: HTMLElement, id: number, phone = false) {
  const canvas = await listed(canvasElement);
  const badge = await canvas.findByTestId(`liability-payments-status-${id}`);
  return openPopup(badge, phone);
}

/**
 * WAITING FOR THIS TEAM — Gudang Pusat opens Toko Melati's Rp 2.000.000 from *Pembayaran Tim Lain*: Menunggu,
 * Melati → Gudang Pusat, paid from Melati's BCA by name AND number, both slips small, recorded by Gita (the System
 * Administrator, *by Root team*), then *Menunggu Gudang Pusat menerimanya*. At its foot the row's two acts.
 */
export const WaitingForYou: Story = {
  name: "Waiting for you — Terima · Tolak",
  beforeEach: asGudangPusatOwner,
  play: async ({ canvasElement }) => {
    const layer = await openFromPayments(canvasElement, 602);
    const popup = within(layer);

    await expect(popup.getByTestId("payment-detail-amount")).toHaveTextContent(formatRupiah(2_000_000));
    await expect(popup.getByTestId("payment-detail-status")).toHaveTextContent(tr("liabilityDetail.statusRecorded"));
    await expect(popup.getByTestId("payment-detail-route")).toHaveTextContent(/Toko Melati.*Gudang Pusat/);
    await expect(popup.getByTestId("payment-detail-from-account")).toHaveTextContent(
      `${MELATI_BCA.name} · ${MELATI_BCA.accountNumber}`,
    );
    await expect(popup.getByTestId("payment-detail-note")).toHaveTextContent("Transfer Mandiri");
    await waitFor(() => expect(popup.getAllByRole("img")).toHaveLength(2));
    await expect(steps(layer)).toEqual(["payment-detail-step-recorded", "payment-detail-step-waiting"]);
    await expect(popup.getByTestId("payment-detail-step-recorded-by")).toHaveTextContent("Gita Ramadhani");
    await expect(popup.getByTestId("payment-detail-step-waiting")).toHaveTextContent(
      tr("liabilityPayments.detailWaiting", { name: "Gudang Pusat" }),
    );
    await expect(popup.getByTestId("payment-detail-accept")).toHaveTextContent(tr("liabilityDetail.confirmLabel"));
    await expect(popup.getByTestId("payment-detail-reject")).toHaveTextContent(tr("liabilityDetail.rejectLabel"));
    await expect(popup.queryByTestId("payment-detail-cancel")).toBeNull();
    (document.activeElement as HTMLElement | null)?.blur();
  },
};

/**
 * THIS TEAM'S OWN, WAITING — Toko Melati opens the same payment from *Pembayaran Saya*: the history ends waiting for
 * Gudang Pusat, and the foot holds the payer's one act, Batalkan Pembayaran.
 */
export const YoursWaiting: Story = {
  name: "Yours, waiting — Batalkan",
  play: async ({ canvasElement }) => {
    const layer = await openFromPayments(canvasElement, 602);
    const popup = within(layer);

    await expect(popup.getByTestId("payment-detail-cancel")).toHaveTextContent(tr("liabilityDetail.cancelConfirm"));
    await expect(popup.queryByTestId("payment-detail-accept")).toBeNull();
    await expect(popup.queryByTestId("payment-detail-reject")).toBeNull();
    (document.activeElement as HTMLElement | null)?.blur();
  },
};

/**
 * ACCEPTED — Melati's Rp 2.500.000 to Gudang Pusat: recorded by Dewi, accepted by Budi an hour later. Two slips —
 * the bank's PDF cannot draw small, so it is a tile. Nothing to do: the foot only shuts it.
 */
export const Accepted: Story = {
  name: "Accepted — two slips, no act",
  play: async ({ canvasElement }) => {
    const layer = await openFromPayments(canvasElement, 612);
    const popup = within(layer);

    await expect(popup.getByTestId("payment-detail-status")).toHaveTextContent(tr("liabilityDetail.statusConfirmed"));
    await expect(steps(layer)).toEqual(["payment-detail-step-recorded", "payment-detail-step-decided"]);
    await expect(popup.getByTestId("payment-detail-step-decided-by")).toHaveTextContent("Budi Santoso");
    await waitFor(() => expect(popup.getAllByRole("img")).toHaveLength(1));
    await expect(popup.getByTestId("payment-detail-close")).toBeVisible();
    await expect(popup.queryByTestId("payment-detail-accept")).toBeNull();
    await expect(popup.queryByTestId("payment-detail-cancel")).toBeNull();
    (document.activeElement as HTMLElement | null)?.blur();
  },
};

/**
 * REJECTED, WITH ITS REASON — Toko Kenanga's Rp 150.000 to Melati, which Dewi refused: her name and the time, and the
 * reason under it in red — the payer has to read it to know what to send again.
 */
export const Rejected: Story = {
  name: "Rejected — its reason",
  render: () => <AtRejected />,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await userEvent.click(canvas.getByTestId("liability-payments-tab-other"));
    const layer = await openFromPayments(canvasElement, 614);
    const popup = within(layer);

    await expect(popup.getByTestId("payment-detail-status")).toHaveTextContent(tr("liabilityDetail.statusRejected"));
    await expect(popup.getByTestId("payment-detail-route")).toHaveTextContent(/Toko Kenanga.*Toko Melati/);
    await expect(popup.getByTestId("payment-detail-step-decided-by")).toHaveTextContent("Dewi Lestari");
    await expect(popup.getByTestId("payment-detail-reason")).toHaveTextContent(
      tr("liabilityPayments.detailReason", { reason: "Bukti transfer tidak terbaca" }),
    );
    await expect(popup.getByTestId("payment-detail-close")).toBeVisible();
    (document.activeElement as HTMLElement | null)?.blur();
  },
};

/** CANCELLED — the payment Melati took back before Kenanga decided: who took it back, and when. */
export const Cancelled: Story = {
  name: "Cancelled — who took it back",
  play: async ({ canvasElement }) => {
    const layer = await openFromPayments(canvasElement, 613);
    const popup = within(layer);

    await expect(popup.getByTestId("payment-detail-status")).toHaveTextContent(tr("liabilityDetail.statusCancelled"));
    await expect(popup.getByTestId("payment-detail-step-decided")).toHaveTextContent(tr("liabilityDetail.statusCancelled"));
    await expect(popup.getByTestId("payment-detail-step-decided-by")).toHaveTextContent("Dewi Lestari");
    (document.activeElement as HTMLElement | null)?.blur();
  },
};

/**
 * AN OLD PAYMENT — recorded before *Paid from* was asked, and refused before the decider's stamp existed: *Dibayar
 * dari* reads *Tidak dicatat*, muted; the refusal shows its outcome and its reason with no name and no time — never
 * guessed.
 */
export const AnOldPayment: Story = {
  name: "An old payment — no account, no stamp",
  beforeEach: withPayments(OLD_REFUSED),
  play: async ({ canvasElement }) => {
    const layer = await openFromPayments(canvasElement, 617);
    const popup = within(layer);

    await expect(popup.getByTestId("payment-detail-from-account")).toHaveTextContent(tr("liabilityPayments.detailPaidFromNone"));
    await expect(popup.getByTestId("payment-detail-step-decided")).toHaveTextContent(tr("liabilityDetail.statusRejected"));
    await expect(popup.getByTestId("payment-detail-step-decided-by")).toHaveTextContent(/^$/);
    await expect(popup.getByTestId("payment-detail-reason")).toHaveTextContent("Nominal tidak sesuai");
    (document.activeElement as HTMLElement | null)?.blur();
  },
};

/**
 * AN ACCOUNT THE LIST COULD NOT NAME, DECIDED BY ROOT — *Dibayar dari* is a muted dash; Gita (the System Administrator)
 * accepted it from outside Kenanga, so the decision carries the shared *by Root team* badge, as the recorded line does.
 */
export const AnUnnamedAccountDecidedByRoot: Story = {
  name: "An unnamed account, decided by Root team",
  beforeEach: withPayments(UNNAMED_ACCOUNT_BY_ROOT),
  play: async ({ canvasElement }) => {
    const layer = await openFromPayments(canvasElement, 618);
    const popup = within(layer);

    await expect(popup.getByTestId("payment-detail-from-account")).toHaveTextContent(/^—$/);
    const decided = popup.getByTestId("payment-detail-step-decided-by");
    await waitFor(() => expect(decided).toHaveTextContent("Gita Ramadhani"));
    await expect(within(decided).getByTestId("root-team-badge")).toBeVisible();
    // The record itself was Dewi's own — no badge on it.
    await expect(within(popup.getByTestId("payment-detail-step-recorded-by")).queryByTestId("root-team-badge")).toBeNull();
    (document.activeElement as HTMLElement | null)?.blur();
  },
};

/** FROM THE CASH BOX — an account with no number reads by its name alone. */
export const FromTheCashBox: Story = {
  name: "Paid from the cash box — its name alone",
  beforeEach: withPayments(FROM_THE_CASH_BOX),
  play: async ({ canvasElement }) => {
    const layer = await openFromPayments(canvasElement, 619);
    await expect(within(layer).getByTestId("payment-detail-from-account")).toHaveTextContent(/^Kas Melati$/);
    (document.activeElement as HTMLElement | null)?.blur();
  },
};

/** AN ACT FROM THE POPUP — Terima Pembayaran shuts the popup and opens the row's own accept dialog. */
export const AnActFromThePopup: Story = {
  name: "An act from the popup — Terima",
  beforeEach: asGudangPusatOwner,
  play: async ({ canvasElement }) => {
    const layer = await openFromPayments(canvasElement, 602);
    await userEvent.click(within(layer).getByTestId("payment-detail-accept"));
    await waitFor(() => expect(screen.queryByTestId("payment-detail")).toBeNull());
    await expect(await screen.findByTestId("liability-detail-confirm-submit")).toBeInTheDocument();
  },
};

/** A SLIP, FULL SIZE — a click on a small slip opens it at the preview's width. */
export const ASlipFullSize: Story = {
  name: "A slip, full size",
  play: async ({ canvasElement }) => {
    const layer = await openFromPayments(canvasElement, 612);
    const slip = await within(layer).findByTestId("payment-detail-proof-doc-612");
    await waitFor(() => expect(within(slip).getByRole("img")).toBeVisible());
    await userEvent.click(slip);
    const preview = await screen.findByTestId("image-preview");
    await waitFor(() => expect(preview).toBeVisible());
    await expect(within(preview).getByTestId("image-preview-image")).toBeVisible();
  },
};

/** A PHONE — the popup is a bottom sheet; its acts are two halves under the thumb. */
export const Phone: Story = {
  name: "Phone · the bottom sheet",
  render: () => <OnAPhone />,
  globals: { viewport: { value: "mobile2" } },
  beforeEach: asGudangPusatOwner,
  play: async ({ canvasElement }) => {
    const layer = await openFromPayments(canvasElement, 602, true);
    const popup = within(layer);
    await expect(screen.queryByTestId("payment-detail")).toBeNull();
    await expect(popup.getByTestId("payment-detail-accept")).toBeVisible();
    await expect(popup.getByTestId("payment-detail-reject")).toBeVisible();
    (document.activeElement as HTMLElement | null)?.blur();
  },
};

/**
 * THE TEAM PAGE — Melati at Gudang Pusat's page, *Pembayaran saya*: its payment rows open the same popup (one row
 * component). Here the accepted Rp 2.500.000.
 */
export const OnTheTeamPage: Story = {
  name: "The team page — the same popup",
  render: () => <MelatiAtGudangPusat />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId("liability-detail-tab-mine", {}, { timeout: 8000 }));
    const badge = await canvas.findByTestId("liability-detail-payment-status-612", {}, { timeout: 8000 });
    const layer = await openPopup(badge);
    const popup = within(layer);

    await expect(popup.getByTestId("payment-detail-amount")).toHaveTextContent(formatRupiah(2_500_000));
    await expect(popup.getByTestId("payment-detail-route")).toHaveTextContent(/Toko Melati.*Gudang Pusat/);
    await expect(popup.getByTestId("payment-detail-step-decided-by")).toHaveTextContent("Budi Santoso");
    (document.activeElement as HTMLElement | null)?.blur();
  },
};
