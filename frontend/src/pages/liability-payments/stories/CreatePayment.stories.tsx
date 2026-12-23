import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { teams } from "../../../../.storybook/fixtures";
import { asTeam } from "../../../../.storybook/pageStory";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { holdRpc, type HeldRpc } from "../../../../.storybook/holdRpc";
import i18n from "../../../i18n/config";
import { liabilityClient } from "../../../api/clients";
import { formatRupiah } from "../../../lib/money";
import { toastSays } from "../../../components/feedback/toastStory";
import { toaster } from "../../../components/feedback/Toaster";
import {
  comboboxListTakesAClick,
  comboboxPickSettled,
  layerHears,
} from "../../../components/chrome/layerStory";
import { pickAccountFrom } from "../../../components/pickers/financialAccountStory";
import { userEvent } from "../../../lib/userEventStory";
import {
  GUDANG_CABANG,
  GUDANG_PUSAT,
  KENANGA,
  MELATI,
  PAGE_META,
  asAnggrekOwner,
  asMelatiCs,
  inTheFrame,
  listed,
  onAPhone,
  openStatus,
  owedAsks,
  rowIds,
} from "./kit";

// *BUAT PEMBAYARAN* ON MY PAYMENT (owner, each-payment-tab-splits-by-status's 🔄: *"and in my payment, add feature add
// payment with show up with modal"*, then *"not add payment but create payment"*; the mock accepted as drawn). A centred
// modal — a bottom sheet on a phone — whose FIRST field picks the team: only the teams this team owes, each with what it
// owes, read from the SERVER (LiabilityPositionList with `owed_only` — each play checks it was asked so); then the team
// page's own payment form, one component (features/liability/MakePaymentDialog). Toko Melati owes Gudang Pusat
// Rp 4.750.000 and Toko Kenanga Rp 300.000; Gudang Cabang owes Melati, so it is never offered (stories/kit.tsx).

const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);
// The team field is the shared TeamSelect (the-liability-popups-pick-a-team-with-team-select): its options are named by
// team CODE, as every TeamSelect's are.
const optionOf = (id: bigint) => `team-select-option-${teams.find((team) => team.id === id)!.teamCode}`;

const AtPayments = inTheFrame();
const AtAccepted = inTheFrame("/liability/payments?status=accepted");
const OnAPhone = onAPhone();

const meta = {
  title: "Pages/Every Team/Liability/Payments/Create Payment",
  ...PAGE_META,
  render: () => <AtPayments />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens the modal from the header's button and waits for its team field. */
async function openAdd(canvasElement: HTMLElement) {
  const canvas = await listed(canvasElement);
  const add = canvas.getByTestId("liability-payments-add");
  await waitFor(() => expect(add).toBeEnabled());
  await userEvent.click(add);
  const team = await screen.findByTestId("record-team");
  await waitFor(() => expect(team).toBeVisible());
  // The layer arms a frame after it opens — a list opened before it would not take the click (layerStory).
  await layerHears(screen.queryByTestId("record-payment-dialog") ?? screen.getByTestId("record-payment-sheet"));
  return { canvas, team };
}

/** Picks a team in the modal's first field — the TeamSelect's input opens its list, inline in the modal. */
async function pickFromTeamField(team: HTMLElement, teamId: bigint) {
  await userEvent.click(within(team).getByRole("combobox"));
  const option = await screen.findByTestId(optionOf(teamId));
  const list = option.closest<HTMLElement>('[data-part="content"]')!;
  await comboboxListTakesAClick(list);
  await userEvent.click(option);
  await comboboxPickSettled(list);
}

/** Picks the team in the modal's first field, and waits for its helper to say what is owed. */
async function pickTeam(team: HTMLElement, teamId: bigint) {
  await pickFromTeamField(team, teamId);
  await waitFor(() => expect(screen.getByTestId("record-team-help")).toHaveTextContent(formatRupiah(4_750_000)));
}

/** Fills the rest as the team page's form asks: the amount, the account it left, a slip. */
async function fillTheForm(amount: string) {
  await userEvent.type(screen.getByTestId("record-amount"), amount, { delay: 40 });
  const account = screen.getByTestId("record-from-account");
  await waitFor(() => expect(account).not.toBeDisabled());
  await pickAccountFrom("record-from-account", 1301n);
  await userEvent.upload(
    screen.getByTestId("record-proof-input") as HTMLInputElement,
    new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "transfer-bca.png", { type: "image/png" }),
  );
  await waitFor(() => expect(screen.getByTestId("record-proof-list")).toHaveTextContent("transfer-bca.png"));
}

/**
 * 13 · THE BUTTON — *Buat Pembayaran* in the header, left of the period, on *Pembayaran Saya* only: it leaves with the
 * tab and comes back with it. A manager's (here Melati's Owner).
 */
export const TheButton: Story = {
  name: "The button — My Payment only",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    const add = canvas.getByTestId("liability-payments-add");
    await expect(add).toHaveTextContent(tr("liabilityDetail.makePayment"));
    await waitFor(() => expect(add).toBeEnabled());

    await userEvent.click(canvas.getByTestId("liability-payments-tab-other"));
    await waitFor(() => expect(canvas.queryByTestId("liability-payments-add")).toBeNull());
    await userEvent.click(canvas.getByTestId("liability-payments-tab-mine"));
    await waitFor(() => expect(canvas.getByTestId("liability-payments-add")).toBeVisible());
    (document.activeElement as HTMLElement | null)?.blur();
  },
};

/**
 * 14 · THE TEAM STEP — the modal opens on its first field, the team: the shared TeamSelect offering only the two teams
 * Melati owes, from the server's `owed_only` read, in its order, each with its type badge and what Melati owes it —
 * Gudang Cabang, which owes Melati, is not one. Nothing else can be sent yet — the slip waits for the team it is shared
 * with.
 */
export const TheTeamStep: Story = {
  name: "The modal — pick the team",
  play: async ({ canvasElement }) => {
    const { team } = await openAdd(canvasElement);
    // The SERVER was asked for the teams Melati owes — the filter, never a cut of every pair.
    await expect(owedAsks().length).toBeGreaterThan(0);
    const dialog = screen.getByTestId("record-payment-dialog");
    await expect(dialog).toHaveTextContent(tr("liabilityDetail.makePayment"));
    await expect(dialog).toHaveTextContent(tr("liabilityDetail.recordDescriptionPick"));
    await expect(screen.getByTestId("record-submit")).toBeDisabled();
    await expect(screen.getByTestId("record-proof-input")).toBeDisabled();

    await userEvent.click(within(team).getByRole("combobox"));
    const gudang = await screen.findByTestId(optionOf(GUDANG_PUSAT));
    await waitFor(() => expect(gudang).toBeVisible());
    // Inside the modal, never portalled out of it — a list outside the dialog could not be clicked.
    await expect(dialog).toContainElement(gudang);
    await expect(gudang).toHaveTextContent("Gudang Pusat");
    // What Melati owes it, a positive figure — -balance of Melati's side of the pair.
    await expect(screen.getByTestId(`record-team-owed-${GUDANG_PUSAT}`)).toHaveTextContent(
      tr("liabilityDetail.recordTeamOwed", { amount: formatRupiah(4_750_000) }),
    );
    await expect(gudang).toContainElement(screen.getByTestId(`record-team-owed-${GUDANG_PUSAT}`));
    // Its kind — the list mixes warehouses and selling teams: a warehouse its icon and its code under its name
    // (a-picker-option-leads-with-its-kind), a selling team its type badge.
    await expect(within(gudang).getByTestId(/^team-select-code-/)).toBeVisible();
    await expect(within(gudang).queryByText("Warehouse")).toBeNull();
    await expect(within(screen.getByTestId(optionOf(KENANGA))).getByText("Selling")).toBeVisible();
    await expect(screen.getByTestId(optionOf(KENANGA))).toHaveTextContent(
      tr("liabilityDetail.recordTeamOwed", { amount: formatRupiah(300_000) }),
    );
    await expect(screen.queryByTestId(optionOf(GUDANG_CABANG))).toBeNull();
    // Exactly the two, in the server's order.
    await expect(within(dialog).getAllByTestId(/^team-select-option-/).map((o) => o.dataset.testid)).toEqual([
      optionOf(GUDANG_PUSAT),
      optionOf(KENANGA),
    ]);
  },
};

/**
 * 15 · THE FORM — Gudang Pusat picked: the line names it, the field says what Melati owes it, then the team page's own
 * form — the amount, the account it left, the note, the slip — and *Buat Pembayaran* can be sent.
 */
export const TheForm: Story = {
  name: "The modal — the form, ready to send",
  play: async ({ canvasElement }) => {
    const { team } = await openAdd(canvasElement);
    await pickTeam(team, GUDANG_PUSAT);
    await expect(screen.getByTestId("record-payment-dialog")).toHaveTextContent(
      tr("liabilityDetail.recordDescription", { name: "Gudang Pusat" }),
    );
    await fillTheForm("2500000");
    await waitFor(() => expect(screen.getByTestId("record-submit")).toBeEnabled());
  },
};

/**
 * 15b · ANOTHER TEAM — picked after a slip is attached: the slip goes (it was shared with the first team, which the new
 * one could not open), the field's helper says what is owed the new team, and the amount is still not filled in.
 */
export const AnotherTeamDropsTheSlips: Story = {
  name: "The modal — another team drops the slips",
  play: async ({ canvasElement }) => {
    const { team } = await openAdd(canvasElement);
    await pickTeam(team, GUDANG_PUSAT);
    await expect(screen.getByTestId("record-amount")).toHaveValue("");
    await fillTheForm("2500000");

    await pickFromTeamField(team, KENANGA);
    await waitFor(() =>
      expect(screen.getByTestId("record-team-help")).toHaveTextContent(
        tr("liabilityDetail.recordTeamOwed", { amount: formatRupiah(300_000) }),
      ),
    );
    await waitFor(() => expect(screen.queryByTestId("record-proof-list")).toBeNull());
    await expect(screen.getByTestId("record-payment-dialog")).toHaveTextContent(
      tr("liabilityDetail.recordDescription", { name: "Toko Kenanga" }),
    );
    await expect(screen.getByTestId("record-submit")).toBeDisabled();
  },
};

/**
 * 16 · RECORDED — sent from Diterima: the modal shuts, a toast names the team, and the page goes to Semua, where the new
 * payment waits on top, *Menunggu* — the list read again from the server.
 */
export const Recorded: Story = {
  name: "Recorded — on top of Semua, waiting",
  render: () => <AtAccepted />,
  beforeEach: () => {
    toaster.remove();
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(openStatus(canvasElement)).toBe("liability-payments-status-accepted"));
    const { canvas, team } = await openAdd(canvasElement);
    await pickTeam(team, GUDANG_PUSAT);
    await fillTheForm("2500000");
    const submit = screen.getByTestId("record-submit");
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);

    await waitFor(() => expect(screen.queryByTestId("record-payment-dialog")).toBeNull());
    await toastSays(tr("liabilityPayments.addDone", { name: "Gudang Pusat" }));
    await waitFor(() => expect(openStatus(canvasElement)).toBe("liability-payments-status-all"));
    await waitFor(() => expect(rowIds(canvasElement)[0]).toBe("700"));
    await expect(canvas.getByTestId("liability-payments-status-700")).toHaveTextContent(tr("liabilityDetail.statusRecorded"));
    await expect(canvas.getByTestId("liability-payments-team-700")).toHaveTextContent("Gudang Pusat");
  },
};

/** 17 · A TEAM THAT OWES NOBODY — Toko Anggrek: the button is there but off, its line saying why. */
export const OwesNobody: Story = {
  name: "Owes nobody — the button off",
  beforeEach: asAnggrekOwner,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const add = await canvas.findByTestId("liability-payments-add", {}, { timeout: 8000 });
    await waitFor(() => expect(canvas.getByTestId("liability-payments-add-none")).toHaveTextContent(tr("liabilityPayments.addNothingOwed")));
    await expect(add).toBeDisabled();
    await expect(await canvas.findByTestId("liability-payments-empty")).toHaveTextContent(tr("liabilityPayments.emptyMine"));
  },
};

/**
 * 18 · A PHONE — the button is the header's ＋ icon; the modal is a bottom sheet, Batal | Buat Pembayaran as two
 * halves under the thumb. Gudang Pusat picked.
 */
export const PhoneSheet: Story = {
  name: "Phone · the bottom sheet",
  render: () => <OnAPhone />,
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const { team } = await openAdd(canvasElement);
    await expect(screen.getByTestId("record-payment-sheet")).toBeInTheDocument();
    await expect(screen.queryByTestId("record-payment-dialog")).toBeNull();
    await pickTeam(team, GUDANG_PUSAT);
    await expect(screen.getByTestId("record-cancel")).toBeVisible();
  },
};

// The teams' read, held for one story — released by its play, restored after it.
let heldPositions: HeldRpc | undefined;

/**
 * 19 · WHILE THE TEAMS LOAD — the server has not answered which teams Melati owes yet: the button waits, off, and no
 * line says it owes nobody; the answer turns it on.
 */
export const WhileTheTeamsLoad: Story = {
  name: "While the teams load — the button waits",
  beforeEach: () => {
    heldPositions = holdRpc(liabilityClient, "liabilityPositionList");
    return () => heldPositions?.restore();
  },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    const add = canvas.getByTestId("liability-payments-add");
    await expect(add).toBeDisabled();
    await expect(canvas.queryByTestId("liability-payments-add-none")).toBeNull();

    heldPositions?.release();
    await waitFor(() => expect(canvas.getByTestId("liability-payments-add")).toBeEnabled(), { timeout: 5000 });
    await expect(canvas.queryByTestId("liability-payments-add-none")).toBeNull();
  },
};

/** 20 · IN ENGLISH — one name for the act on both pages: *Create Payment*, the button, the title and the send button. */
export const InEnglish: Story = {
  name: "In English — Create Payment",
  play: async ({ canvasElement }) => {
    const { canvas } = await openAdd(canvasElement);
    await expect(canvas.getByTestId("liability-payments-add")).toHaveTextContent("Create Payment");
    const dialog = screen.getByTestId("record-payment-dialog");
    await expect(within(dialog).getByRole("heading", { name: "Create Payment" })).toBeVisible();
    await expect(screen.getByTestId("record-submit")).toHaveTextContent("Create Payment");
  },
};

/**
 * 21 · A CS IS OFFERED NONE — recording is a manager's (LiabilityPaymentRecord's role set): no button, no line — and the
 * teams it owes are never even asked for.
 */
export const ACsIsOfferedNone: Story = {
  name: "Selling CS — no Create Payment",
  beforeEach: asMelatiCs,
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["613", "612", "611", "603", "602"]));
    await expect(canvas.queryByTestId("liability-payments-add")).toBeNull();
    await expect(canvas.queryByTestId("liability-payments-add-none")).toBeNull();
    await expect(owedAsks()).toEqual([]);
  },
};

/** 22 · THE ADMIN TEAM MONITORING Melati reads only: no button, and the teams it owes are never asked for. */
export const AMonitorIsOfferedNone: Story = {
  name: "Monitor — no Create Payment",
  beforeEach: [asAdminTeam(), asTeam(MELATI)],
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement);
    await expect(canvas.getByTestId("liability-payments-tab-mine")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.queryByTestId("liability-payments-add")).toBeNull();
    await expect(owedAsks()).toEqual([]);
  },
};
