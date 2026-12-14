import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { asRole } from "../../../.storybook/sessionScenario";
import { liabilityPaymentScenario, type ScenarioPayment } from "../../../.storybook/liabilityScenario";
import { daysAgo } from "../../../.storybook/fixtures";
import { openRowMenu, openRowSheet, pickRowMenuItem } from "../../components/chrome/rowMenuStory";
import { toastSays } from "../../components/feedback/toastStory";
import { toaster } from "../../components/feedback/Toaster";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { LiabilityPaymentsPage } from "./index";

// KEWAJIBAN ▸ PEMBAYARAN (/liability/payments) — the payments with EVERY team, tabs *My Payment* / *Other Team Payment*
// (owner, liability-is-its-own-menu-of-three; the prototype accepted as drawn, owner "A"). The stub serves the fixtures'
// three payments between Gudang Pusat (11) and Toko Melati (12) — 601 Gudang Pusat → Melati accepted, 602 Melati → Gudang
// Pusat PENDING (the sidebar's 1), 603 refused — plus, per story, payments with the other teams below.

const GUDANG_PUSAT = 11n;
const MELATI = 12n;

const pay = (row: Pick<ScenarioPayment, "id" | "payerTeamId" | "creditorTeamId" | "amount" | "status" | "note">, ago: number): ScenarioPayment => ({
  ...row,
  recordedBy: 64n,
  recordedIsOverride: false,
  confirmedBy: row.status === 2 ? 2n : 0n,
  createdAtUnix: daysAgo(ago),
  confirmedAtUnix: row.status === 2 ? daysAgo(ago) + 3_600n : 0n,
  documentIds: [`doc-${row.id}`],
  reason: "",
  fromAccountId: 0n,
  toAccountId: 0n,
});

// Payments with the OTHER teams — none pending TO Gudang Pusat, so its count stays the fixtures' 1.
const OTHER_PAIRS: ScenarioPayment[] = [
  pay({ id: 705n, payerTeamId: 13n, creditorTeamId: 11n, amount: 1_000_000, status: 2, note: "Transfer BCA" }, 4),
  pay({ id: 706n, payerTeamId: 14n, creditorTeamId: 11n, amount: 1_500_000, status: 2, note: "Transfer BRI" }, 8),
  // Gudang Pusat's own pending payment to Kenanga — a warehouse's pending payment waits for its creditor, and it has
  // nothing to take back (no ⋯).
  pay({ id: 704n, payerTeamId: 11n, creditorTeamId: 13n, amount: 120_000, status: 1, note: "Ganti barang rusak" }, 2),
  // Melati's to Kenanga — taken back before Kenanga decided.
  pay({ id: 707n, payerTeamId: 12n, creditorTeamId: 13n, amount: 300_000, status: 5, note: "Fee produk" }, 6),
];

const AtPayments = routedPage(
  [
    { path: "/liability/payments", element: <LiabilityPaymentsPage /> },
    marker("/liability/:counterpartyId", "at-pair-detail"),
  ],
  "/liability/payments",
);

const meta = {
  title: "Pages/Every Team/Liability/Payments",
  component: LiabilityPaymentsPage,
  render: () => <AtPayments />,
  parameters: { signedIn: true, dataRouter: true },
  globals: { viewport: { value: "desktop1440" } },
  // Gudang Pusat's Owner — the creditor of the one waiting payment.
  beforeEach: () => {
    asTeam(GUDANG_PUSAT)();
    asRole(Role.WAREHOUSE_OWNER)();
    liabilityPaymentScenario.extra = OTHER_PAIRS.map((p) => ({ ...p }));
  },
} satisfies Meta<typeof LiabilityPaymentsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const rowIds = (canvasElement: HTMLElement) =>
  Array.from(canvasElement.querySelectorAll("[data-testid^='liability-payments-row-']"))
    .map((el) => el.getAttribute("data-testid")!)
    .filter((id) => /^liability-payments-row-\d+$/.test(id))
    .map((id) => id.replace("liability-payments-row-", ""));

async function listed(canvasElement: HTMLElement, first: number) {
  const canvas = within(canvasElement);
  await canvas.findByTestId(`liability-payments-row-${first}`, {}, { timeout: 5000 });
  return canvas;
}

/**
 * A WAREHOUSE, ONE PAYMENT WAITING: the page opens on *Other Team Payment* — every team's payments to it, newest first,
 * the Team column naming who paid — and the waiting one carries its step, *Accept*, beside its ⋯.
 */
export const AWarehouseOpensOnWhatWaits: Story = {
  name: "Warehouse — other team payment, one waiting",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, 602);

    await expect(canvas.getByTestId("liability-payments-tab-other")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("liability-payments-tab-other-count")).toHaveTextContent("1");
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["706", "705", "603", "602"]));
    await waitFor(() => expect(canvas.getByTestId("liability-payments-team-602")).toHaveTextContent("Toko Melati"));
    await expect(canvas.getByTestId("liability-payments-team-705")).toHaveTextContent("Toko Kenanga");
    await expect(canvas.getByTestId("liability-payments-status-602")).toHaveTextContent("Pending");
    await expect(canvas.getByTestId("liability-payments-step-602")).toBeVisible();
    await expect(canvas.getByTestId("liability-payments-reason-603")).toBeVisible();
    // A decided payment has nothing left to do — no step, no ⋯.
    await expect(canvas.queryByTestId("liability-payments-actions-705")).toBeNull();
    await expect(canvas.queryByTestId("liability-payments-step-705")).toBeNull();
    await expect(canvas.getByTestId("liability-payments-awaiting")).toBeVisible();
  },
};

/** …its ⋯: *Accept Payment*, then *Reject Payment* — never Cancel, it is not this team's payment to take back. */
export const TheWaitingRowsMenu: Story = {
  name: "Warehouse — the waiting row's menu",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, 602);

    const { menu } = await openRowMenu(canvas.getByTestId("liability-payments-row-602"), "liability-payments-row-menu-602");
    await expect(within(menu).getByTestId("liability-payments-accept-602")).toBeVisible();
    await expect(within(menu).getByTestId("liability-payments-reject-602")).toBeVisible();
    await expect(within(menu).queryByTestId("liability-payments-cancel-602")).toBeNull();
  },
};

/** *Accept* opens the team page's own Accept dialog — the account the money landed in, then final. */
export const AcceptOpensTheAcceptDialog: Story = {
  name: "Warehouse — Accept opens the accept dialog",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, 602);

    await userEvent.click(canvas.getByTestId("liability-payments-step-602"));
    await waitFor(() => expect(screen.getByTestId("liability-detail-confirm-submit")).toBeVisible());
  },
};

/** *Reject* from the ⋯ opens the reject dialog — the reason the payer will read. */
export const RejectOpensTheRejectDialog: Story = {
  name: "Warehouse — Reject opens the reject dialog",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, 602);

    const { menu } = await openRowMenu(canvas.getByTestId("liability-payments-row-602"), "liability-payments-row-menu-602");
    await pickRowMenuItem(menu, "liability-payments-reject-602");
    await waitFor(() => expect(screen.getByTestId("liability-detail-reject-submit")).toBeVisible());
  },
};

/** A row opens the team page of its pair. */
export const ARowOpensItsTeamPage: Story = {
  name: "Warehouse — a row opens its team page",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, 602);

    await userEvent.click(canvas.getByTestId("liability-payments-team-705"));
    await expect(await canvas.findByTestId("at-pair-detail")).toBeInTheDocument();
  },
};

/** *My Payment*: what Gudang Pusat paid every team — its pending one to Kenanga waits there, with nothing to take back. */
export const AWarehousesOwnPayments: Story = {
  name: "Warehouse — my payment",
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, 602);

    await userEvent.click(canvas.getByTestId("liability-payments-tab-mine"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["704", "601"]));
    await expect(canvas.getByTestId("liability-payments-status-704")).toHaveTextContent("Pending");
    await expect(canvas.queryByTestId("liability-payments-actions-704")).toBeNull();
    await expect(canvas.queryByTestId("liability-payments-step-704")).toBeNull();
  },
};

/**
 * A SELLING TEAM, NOTHING WAITING: it opens on *My Payment* — what it paid every team — and its own pending payment's ⋯
 * holds *Cancel Payment* (a selling team's Owner and Admin take a pending claim back); confirmed, the row reads Cancelled.
 */
export const ASellingTeamCancelsItsPendingPayment: Story = {
  name: "Selling — my payment, cancel the pending one",
  beforeEach: () => {
    asTeam(MELATI)();
    asRole(Role.SELLING_OWNER)();
    toaster.remove();
  },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, 602);

    await expect(canvas.getByTestId("liability-payments-tab-mine")).toHaveAttribute("aria-selected", "true");
    await expect(canvas.queryByTestId("liability-payments-tab-other-count")).toBeNull();
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["707", "603", "602"]));
    // Its own payment carries no step — taking it back is not the next step, it is in the ⋯.
    await expect(canvas.queryByTestId("liability-payments-step-602")).toBeNull();

    const { menu } = await openRowMenu(canvas.getByTestId("liability-payments-row-602"), "liability-payments-row-menu-602");
    await expect(within(menu).queryByTestId("liability-payments-accept-602")).toBeNull();
    await pickRowMenuItem(menu, "liability-payments-cancel-602");
    const confirm = await screen.findByTestId("confirm-action");
    await waitFor(() => expect(confirm).toBeVisible());
    await userEvent.click(confirm);
    await toastSays("Payment cancelled");

    await waitFor(() => expect(canvas.getByTestId("liability-payments-status-602")).toHaveTextContent("Cancelled"));
    await waitFor(() => expect(canvas.queryByTestId("liability-payments-actions-602")).toBeNull());
  },
};

/** A selling team's CS reads the payments and is offered nothing on them. */
export const ASellingCsReadsOnly: Story = {
  name: "Selling CS — reads only",
  beforeEach: () => {
    asTeam(MELATI)();
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, 602);

    await expect(canvas.queryByTestId("liability-payments-actions-602")).toBeNull();
  },
};

/** AN EMPTY TAB says so with the list's hint — Toko Anggrek (15) has paid nobody and been paid by nobody. */
export const AnEmptyTab: Story = {
  name: "Selling — an empty tab",
  beforeEach: () => {
    asTeam(15n)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("liability-payments-empty", {}, { timeout: 5000 })).toHaveTextContent(
      "You have not recorded a payment in this range.",
    );
    await expect(canvas.getByTestId("liability-payments-tab-mine")).toHaveAttribute("aria-selected", "true");
  },
};

/** Between 1024 and 1440 the step leaves the row — the ⋯ alone holds Accept (a-rows-button-shows-only-from-1440). */
export const At1024TheMenuHoldsAccept: Story = {
  name: "Warehouse — 1024, the ⋯ alone",
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, 602);

    await expect(canvas.queryByTestId("liability-payments-step-602")).toBeNull();
    const { menu } = await openRowMenu(canvas.getByTestId("liability-payments-row-602"), "liability-payments-row-menu-602");
    await expect(within(menu).getByTestId("liability-payments-accept-602")).toBeVisible();
  },
};

/** A PHONE: each payment a block — amount and status, the team, when and the note, who recorded it — Accept and ⋯ at its foot. */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await listed(canvasElement, 602);

    await expect(canvas.getByTestId("liability-payments-list")).toHaveAttribute("data-layout", "blocks");
    await expect(canvas.getByTestId("liability-payments-step-602")).toBeVisible();
    const dots = canvas.getByTestId("liability-payments-actions-602");
    await expect(dots).toBeVisible();
    const sheet = await openRowSheet(dots, "liability-payments-row-menu-602");
    await expect(within(sheet).getByTestId("liability-payments-reject-602")).toBeVisible();
  },
};
