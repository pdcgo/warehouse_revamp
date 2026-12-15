import type { ReactNode } from "react";
import { Box, Flex } from "@chakra-ui/react";
import { Outlet } from "react-router-dom";
import type { RouteObject } from "react-router-dom";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";
import { create } from "@bufbuild/protobuf";

import { LocationProbe, asTeam, marker, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import {
  liabilityListCalls,
  liabilityPairScenario,
  liabilityPaymentScenario,
  type ScenarioPayment,
  type ScenarioPosition,
} from "../../../../.storybook/liabilityScenario";
import { account } from "../../../../.storybook/financialAccountFixtures";
import { daysAgo } from "../../../../.storybook/fixtures";
import { documentClient } from "../../../api/clients";
import { GetDownloadUrlResponseSchema } from "../../../gen/warehouse/document/v1/document_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { Sidebar } from "../../../layouts/desktop/Sidebar";
import { layerHears } from "../../../components/chrome/layerStory";
import { LiabilityDetailPage } from "../../liability-detail/index";
import { LiabilityPaymentsPage } from "../index";

// KEWAJIBAN ▸ PEMBAYARAN'S STORIES — what the page's story files share (stories-are-grouped-by-the-part-of-the-screen):
// the routes (the bare page, or inside the app's desktop frame with the real sidebar, Pembayaran lit), who reads, the
// payments each part is drawn on, and the helpers that read the page.
//
// Beside the fixtures' three payments between Gudang Pusat (11) and Toko Melati (12) — 601 Gudang Pusat → Melati
// accepted, 602 Melati → Gudang Pusat WAITING (the sidebar's 1), 603 Melati → Gudang Pusat refused — two sets:
//   OTHER_PAIRS (704–707) — the rows and their acts (index, Rows);
//   SAMPLE_PAYMENTS (611–616) — the status tabs, Buat Pembayaran and the popup (each-payment-tab-splits-by-status,
//   a-payment-opens-in-a-popup), the accepted mock's own rows:
//     Toko Melati's *Pembayaran Saya*:      613 cancelled · 612 accepted · 611 accepted · 603 rejected · 602 waiting
//     Gudang Pusat's *Pembayaran Tim Lain*: 616 cancelled · 615 accepted · 612 accepted · 603 rejected · 602 waiting
//     Toko Melati's *Pembayaran Tim Lain*:  614 rejected · 601 accepted — and nothing cancelled (the empty status tab)
// Ids stay under 700, the id the stub gives a newly recorded payment, so one recorded in a story lands on top (newest
// first, as the server's `id DESC`).
// ⚠ None is a payment WAITING for the team a story reads as: the sidebar's count is read before the stub adds these.

export const GUDANG_PUSAT = 11n;
export const MELATI = 12n;
export const KENANGA = 13n;
export const GUDANG_CABANG = 14n;
export const ANGGREK = 15n;

// ── The rows' payments (OTHER_PAIRS) ───────────────────────────────────────────────────────────────────────────────

const plain = (
  row: Pick<ScenarioPayment, "id" | "payerTeamId" | "creditorTeamId" | "amount" | "status" | "note">,
  ago: number,
): ScenarioPayment => ({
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

/** Payments with the OTHER teams — none pending TO Gudang Pusat, so its count stays the fixtures' 1. */
export const OTHER_PAIRS: ScenarioPayment[] = [
  plain({ id: 705n, payerTeamId: 13n, creditorTeamId: 11n, amount: 1_000_000, status: 2, note: "Transfer BCA" }, 4),
  plain({ id: 706n, payerTeamId: 14n, creditorTeamId: 11n, amount: 1_500_000, status: 2, note: "Transfer BRI" }, 8),
  // Gudang Pusat's own pending payment to Kenanga — a warehouse's pending payment waits for its creditor, and it has
  // nothing to take back (no ⋯).
  plain({ id: 704n, payerTeamId: 11n, creditorTeamId: 13n, amount: 120_000, status: 1, note: "Ganti barang rusak" }, 2),
  // Melati's to Kenanga — taken back before Kenanga decided.
  plain({ id: 707n, payerTeamId: 12n, creditorTeamId: 13n, amount: 300_000, status: 5, note: "Fee produk" }, 6),
];

// ── The mock's payments (SAMPLE_PAYMENTS) ──────────────────────────────────────────────────────────────────────────

// THE PEOPLE (the fixtures' users): each team's manager who records its payments and decides the ones it receives.
const ANI = 61n; // Gudang Cabang
const BUDI = 62n; // Gudang Pusat
const DEWI = 64n; // Toko Melati
const EKO = 65n; // Toko Kenanga
/** Gita Ramadhani — the System Administrator, acting from outside a team (an override). */
export const GITA = 67n;
const PERSON_OF: Record<string, bigint> = {
  [GUDANG_PUSAT.toString()]: BUDI,
  [MELATI.toString()]: DEWI,
  [KENANGA.toString()]: EKO,
  [GUDANG_CABANG.toString()]: ANI,
};
const personOf = (team: bigint) => PERSON_OF[team.toString()] ?? 0n;

// THE PAYING ACCOUNTS — the financial account fixtures', so the stub names them as the server does.
export const MELATI_BCA = account("BCA Operasional");
export const KENANGA_JAGO = account("Jago Kenanga");
export const MELATI_CASH = account("Kas Melati");

/**
 * A payment as the server serves it after the decider's stamp: `decided_*` for EVERY decision — the creditor accepting
 * or refusing it, the payer taking it back — and `confirmed_*` for an acceptance alone.
 */
const pay = (
  row: Pick<ScenarioPayment, "id" | "payerTeamId" | "creditorTeamId" | "amount" | "status" | "note"> & {
    reason?: string;
    slips?: string[];
    /** The paying account; 0 a payment recorded before the account was asked. */
    from?: bigint;
    /** Seconds after it was recorded that it was decided. */
    decidedAfter?: bigint;
  } & Partial<Pick<ScenarioPayment, "fromAccountName" | "fromAccountNumber">>,
  ago: number,
): ScenarioPayment => {
  const decided = row.status !== 1;
  const recordedAt = daysAgo(ago);
  const decidedAt = decided ? recordedAt + (row.decidedAfter ?? 3_600n) : 0n;
  const decider = row.status === 5 ? row.payerTeamId : row.creditorTeamId;

  return {
    id: row.id,
    payerTeamId: row.payerTeamId,
    creditorTeamId: row.creditorTeamId,
    amount: row.amount,
    status: row.status,
    note: row.note,
    recordedBy: personOf(row.payerTeamId),
    recordedIsOverride: false,
    confirmedBy: row.status === 2 ? personOf(row.creditorTeamId) : 0n,
    createdAtUnix: recordedAt,
    confirmedAtUnix: row.status === 2 ? decidedAt : 0n,
    decidedBy: decided ? personOf(decider) : 0n,
    decidedAtUnix: decidedAt,
    decidedIsOverride: false,
    documentIds: row.slips ?? [`doc-${row.id}`],
    reason: row.reason ?? "",
    fromAccountId: row.from ?? 0n,
    toAccountId: 0n,
    ...(row.fromAccountName !== undefined ? { fromAccountName: row.fromAccountName } : {}),
    ...(row.fromAccountNumber !== undefined ? { fromAccountNumber: row.fromAccountNumber } : {}),
  };
};

export const SAMPLE_PAYMENTS: ScenarioPayment[] = [
  // Melati paid Kenanga for a month of its products — accepted.
  pay({ id: 611n, payerTeamId: MELATI, creditorTeamId: KENANGA, amount: 450_000, status: 2, note: "Fee produk Oktober", from: MELATI_BCA.id }, 9),
  // Melati paid Gudang Pusat its November bill — accepted by Budi an hour later; two slips, the second the bank's PDF.
  pay(
    {
      id: 612n,
      payerTeamId: MELATI,
      creditorTeamId: GUDANG_PUSAT,
      amount: 2_500_000,
      status: 2,
      note: "Tagihan November — BCA",
      slips: ["doc-612", "doc-612-pdf"],
      from: MELATI_BCA.id,
    },
    5,
  ),
  // Melati sent Kenanga the wrong figure and took it back before Kenanga decided.
  pay({ id: 613n, payerTeamId: MELATI, creditorTeamId: KENANGA, amount: 300_000, status: 5, note: "Salah nominal", from: MELATI_BCA.id, decidedAfter: 1_800n }, 3),
  // Kenanga paid Melati back for goods returned — Melati could not read the slip.
  pay(
    {
      id: 614n,
      payerTeamId: KENANGA,
      creditorTeamId: MELATI,
      amount: 150_000,
      status: 4,
      note: "Retur barang",
      reason: "Bukti transfer tidak terbaca",
      from: KENANGA_JAGO.id,
      decidedAfter: 5_400n,
    },
    7,
  ),
  // Gudang Cabang paid Gudang Pusat for a stock transfer — accepted. Its account is one the fixtures do not hold, so the
  // row names it itself.
  pay(
    {
      id: 615n,
      payerTeamId: GUDANG_CABANG,
      creditorTeamId: GUDANG_PUSAT,
      amount: 1_200_000,
      status: 2,
      note: "Transfer stok — BRI",
      from: 1360n,
      fromAccountName: "BRI Gudang Cabang",
      fromAccountNumber: "0021447788",
    },
    6,
  ),
  // Kenanga's payment to Gudang Pusat, taken back by Kenanga before Gudang Pusat decided.
  pay({ id: 616n, payerTeamId: KENANGA, creditorTeamId: GUDANG_PUSAT, amount: 750_000, status: 5, note: "Biaya gudang Oktober", from: KENANGA_JAGO.id, decidedAfter: 900n }, 4),
];

// ── The popup's harder facts — each added only by the story that draws it ─────────────────────────────────────────

/**
 * 617 · AN OLD PAYMENT — recorded before *Paid from* was asked (`from_account_id` 0) and refused before the decider's
 * stamp existed (`decided_*` 0 / 0): its outcome is known, who and when were never recorded.
 */
export const OLD_REFUSED = pay(
  { id: 617n, payerTeamId: MELATI, creditorTeamId: GUDANG_PUSAT, amount: 900_000, status: 4, note: "Tagihan Agustus", reason: "Nominal tidak sesuai" },
  40,
);
OLD_REFUSED.decidedBy = 0n;
OLD_REFUSED.decidedAtUnix = 0n;

/** 618 · PAID FROM AN ACCOUNT THE LIST COULD NOT NAME — and accepted by Gita, the System Administrator (an override). */
export const UNNAMED_ACCOUNT_BY_ROOT = pay(
  { id: 618n, payerTeamId: MELATI, creditorTeamId: KENANGA, amount: 200_000, status: 2, note: "Fee produk September", from: 1399n },
  30,
);
UNNAMED_ACCOUNT_BY_ROOT.decidedBy = GITA;
UNNAMED_ACCOUNT_BY_ROOT.decidedIsOverride = true;

/** 619 · PAID FROM THE CASH BOX — an account with no number. */
export const FROM_THE_CASH_BOX = pay(
  { id: 619n, payerTeamId: MELATI, creditorTeamId: GUDANG_PUSAT, amount: 100_000, status: 2, note: "Tunai", from: MELATI_CASH.id },
  20,
);

// ── The slips' pictures ───────────────────────────────────────────────────────────────────────────────────────────

/** A transfer slip as the bank's app shows it — the payment's own figure and the team it went to. */
function slipPicture(bank: string, amount: string, to: string, ref: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="560" viewBox="0 0 360 560">
<rect width="360" height="560" fill="#f8fafc"/>
<rect width="360" height="72" fill="#1d4ed8"/>
<text x="24" y="46" font-family="Arial" font-size="24" font-weight="bold" fill="#fff">${bank}</text>
<circle cx="180" cy="150" r="38" fill="#10b981"/>
<path d="M162 150 l12 12 l24 -26" stroke="#fff" stroke-width="7" fill="none"/>
<text x="180" y="230" text-anchor="middle" font-family="Arial" font-size="20" font-weight="bold" fill="#0f172a">Transfer Berhasil</text>
<text x="180" y="280" text-anchor="middle" font-family="Arial" font-size="30" font-weight="bold" fill="#0f172a">${amount}</text>
<text x="24" y="350" font-family="Arial" font-size="15" fill="#64748b">Penerima</text>
<text x="24" y="374" font-family="Arial" font-size="17" fill="#0f172a">${to}</text>
<text x="24" y="420" font-family="Arial" font-size="15" fill="#64748b">No. Referensi</text>
<text x="24" y="444" font-family="Arial" font-size="17" fill="#0f172a">${ref}</text>
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Each slip the popup shows small, by document id — a bank's PDF (`doc-612-pdf`) cannot draw small, so it is a tile. */
const SAMPLE_SLIPS: Record<string, string> = {
  "doc-601": slipPicture("BCA", "Rp 500.000", "Toko Melati", "TRF601BCA"),
  "doc-602a": slipPicture("Mandiri", "Rp 2.000.000", "CV Gudang Pusat", "MDR602TRF"),
  "doc-602b": slipPicture("Mandiri", "Rp 2.000.000", "CV Gudang Pusat", "MDR602MUT"),
  "doc-603": slipPicture("BNI", "Rp 750.000", "CV Gudang Pusat", "BNI603TRF"),
  "doc-611": slipPicture("BCA", "Rp 450.000", "Toko Kenanga", "TRF611BCA"),
  "doc-612": slipPicture("BCA", "Rp 2.500.000", "CV Gudang Pusat", "TRF612BCA"),
  "doc-612-pdf": "data:application/pdf;base64,JVBERi0xLjQK",
  "doc-613": slipPicture("BCA", "Rp 300.000", "Toko Kenanga", "TRF613BCA"),
  "doc-614": slipPicture("Jago", "Rp 150.000", "Toko Melati", "JGO614TRF"),
  "doc-615": slipPicture("BRI", "Rp 1.200.000", "CV Gudang Pusat", "BRI615TRF"),
  "doc-616": slipPicture("Jago", "Rp 750.000", "CV Gudang Pusat", "JGO616TRF"),
};

// ── What Toko Melati owes ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * WHAT TOKO MELATI OWES — its own pairs in the stub, so the server's rule lets a payment through and the positions read
 * with `owed_only` lists them: Gudang Pusat Rp 4.750.000 and Toko Kenanga Rp 300.000. One pair OWES Melati (Gudang
 * Cabang) — `owed_only` leaves it out.
 */
export const MELATI_POSITIONS: ScenarioPosition[] = [
  { counterpartyId: GUDANG_PUSAT, balance: -4_750_000, oldestUnsettledAtUnix: daysAgo(20), awaitingConfirmation: 0 },
  { counterpartyId: KENANGA, balance: -300_000, oldestUnsettledAtUnix: daysAgo(20), awaitingConfirmation: 0 },
  { counterpartyId: GUDANG_CABANG, balance: 650_000, oldestUnsettledAtUnix: daysAgo(15), awaitingConfirmation: 0 },
];

// ── Who reads ─────────────────────────────────────────────────────────────────────────────────────────────────────

// The client's own GetDownloadUrl, kept before any story spies on it — a story whose meta AND own beforeEach both set
// the reader spies twice, and a second spy calling "the real one" through the first would call itself.
const realGetDownloadUrl = documentClient.getDownloadUrl.bind(documentClient);

/**
 * Who reads the mock's payments — each sets the team and the role, lays SAMPLE_PAYMENTS and Melati's pairs in the stub,
 * and answers the slips' GetDownloadUrl with their pictures (a spy, undone after the story).
 */
const reads = (teamId: bigint, role: Role) => () => {
  asTeam(teamId)();
  asRole(role)();
  liabilityPaymentScenario.extra = SAMPLE_PAYMENTS.map((p) => ({ ...p, documentIds: [...p.documentIds] }));
  liabilityPairScenario.positionsOf[MELATI.toString()] = MELATI_POSITIONS.map((p) => ({ ...p }));
  const real = realGetDownloadUrl;
  const slips = spyOn(documentClient, "getDownloadUrl").mockImplementation(async (req, options) => {
    const url = SAMPLE_SLIPS[req.documentId ?? ""];
    return url ? create(GetDownloadUrlResponseSchema, { url, expiresAtUnix: 0n, public: false }) : real(req, options);
  });

  return () => slips.mockRestore();
};

/** Toko Melati's Owner — a selling team that pays: *Pembayaran Saya* is its page, it owes two teams. */
export const asMelatiOwner = reads(MELATI, Role.SELLING_OWNER);
/** Toko Melati's CS — reads its payments, records none. */
export const asMelatiCs = reads(MELATI, Role.SELLING_CS);
/** Gudang Pusat's Owner — the creditor: one payment waits for it, so the page opens on *Pembayaran Tim Lain*. */
export const asGudangPusatOwner = reads(GUDANG_PUSAT, Role.WAREHOUSE_OWNER);
/** Toko Anggrek's Owner — a new selling team that owes nobody (no pair of its own) and has paid nobody. */
export const asAnggrekOwner = () => {
  const undo = reads(ANGGREK, Role.SELLING_OWNER)();
  // The fixtures' Gudang Pusat pairs have Anggrek owing it; a team that owes nobody has no pair at all.
  liabilityPairScenario.positionsOf[ANGGREK.toString()] = [];
  return undo;
};

/** Adds a story's own payments to the mock's (a `beforeEach` after the reader's). */
export const withPayments = (...payments: ScenarioPayment[]) => () => {
  liabilityPaymentScenario.extra = [...liabilityPaymentScenario.extra, ...payments.map((p) => ({ ...p }))];
};

/** The rows' reader — Gudang Pusat's Owner, the creditor of the one waiting payment, with OTHER_PAIRS. */
export const asRowsReader = () => {
  asTeam(GUDANG_PUSAT)();
  asRole(Role.WAREHOUSE_OWNER)();
  liabilityPaymentScenario.extra = OTHER_PAIRS.map((p) => ({ ...p }));
};

// ── The routes ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The bare page at `/liability/payments`, a team link landing on a marker. */
export const AtPayments = routedPage(
  [
    { path: "/liability/payments", element: <LiabilityPaymentsPage /> },
    marker("/liability/:counterpartyId", "at-pair-detail"),
  ],
  "/liability/payments",
);

// THE APP'S DESKTOP FRAME — DesktopLayout's: the sidebar, the main column with the page gutter.
function Frame() {
  return (
    <Flex minH="100dvh">
      <Sidebar />
      <Flex direction="column" flex="1" minW="0">
        <Box as="main" flex="1" overflowX="clip" p="page">
          <Outlet />
        </Box>
      </Flex>
    </Flex>
  );
}

function PhoneGutter({ children }: { children: ReactNode }) {
  return <Box p="card">{children}</Box>;
}

const pages = (wrap: (page: ReactNode) => ReactNode): RouteObject[] => [
  {
    path: "/liability/payments",
    element: wrap(
      <>
        <LiabilityPaymentsPage />
        {/* The address, for the plays — off the picture. */}
        <LocationProbe hidden />
      </>,
    ),
  },
  marker("/liability/:counterpartyId", "at-pair-detail"),
];

/** Pembayaran in the app's frame, opened at `entry` (its path and query). */
export const inTheFrame = (entry = "/liability/payments") =>
  routedPage([{ path: "/", element: <Frame />, children: pages((page) => page) }], entry);

/** Pembayaran on a phone — no sidebar (the phone's shell has none), the phone shell's gutter around it. */
export const onAPhone = (entry = "/liability/payments") => routedPage(pages((page) => <PhoneGutter>{page}</PhoneGutter>), entry);

/** THE TEAM PAGE (`/liability/<counterparty>`) in the app's frame — its payment rows open the same popup. */
export const teamPageInTheFrame = (counterparty: bigint) =>
  routedPage(
    [{ path: "/", element: <Frame />, children: [{ path: "/liability/:counterpartyId", element: <LiabilityDetailPage /> }] }],
    `/liability/${counterparty}`,
  );

/** Everything in a part's meta but its title (and tags) — the mock's parts, in the app's frame at 1440. */
export const PAGE_META = {
  parameters: {
    signedIn: true,
    // Each story builds its own data router (pageStory.tsx), so the shared MemoryRouter stands down.
    dataRouter: true,
    layout: "fullscreen",
  },
  globals: { viewport: { value: "desktop1440" } },
  beforeEach: asMelatiOwner,
} as const;

/** The rows' meta — the bare page, Gudang Pusat's Owner reading OTHER_PAIRS. */
export const ROWS_META = {
  parameters: { signedIn: true, dataRouter: true },
  globals: { viewport: { value: "desktop1440" } },
  beforeEach: asRowsReader,
} as const;

// ── Reading the page ──────────────────────────────────────────────────────────────────────────────────────────────

/** The payment ids the open tab draws, top to bottom. */
export const rowIds = (canvasElement: HTMLElement) =>
  Array.from(canvasElement.querySelectorAll("[data-testid^='liability-payments-row-']"))
    .map((el) => el.getAttribute("data-testid")!)
    .filter((id) => /^liability-payments-row-\d+$/.test(id))
    .map((id) => id.replace("liability-payments-row-", ""));

/** Waits for the page's first rows. */
export async function listed(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(rowIds(canvasElement).length).toBeGreaterThan(0), { timeout: 8000 });
  return canvas;
}

/** Waits for row `first` — the rows' stories know which one leads. */
export async function listedAt(canvasElement: HTMLElement, first: number) {
  const canvas = within(canvasElement);
  await canvas.findByTestId(`liability-payments-row-${first}`, {}, { timeout: 5000 });
  return canvas;
}

/** The status tab that is open, by its test id's word. */
export const openStatus = (canvasElement: HTMLElement) =>
  canvasElement.querySelector("[data-testid^='liability-payments-status-'][aria-selected='true']")?.getAttribute("data-testid");

/** The address's query as the page wrote it. */
export const search = (canvasElement: HTMLElement) => within(canvasElement).getByTestId("location-search").textContent ?? "";

/** What the page last asked the payment list for — its filter as the stub received it. */
export const lastPaymentAsk = () => liabilityListCalls.payments.at(-1);

/** Every positions read that asked for the teams this team owes (`owed_only`) — Buat Pembayaran's. */
export const owedAsks = () => liabilityListCalls.positions.filter((f) => f?.owedOnly === true);

/**
 * Opens a payment's popup by clicking its ROW — on a part away from the team link, the slip and the acts — and waits
 * for it: the centred popup, or a phone's bottom sheet.
 */
export async function openPopup(target: HTMLElement, phone = false) {
  await userEvent.click(target);
  const layer = await screen.findByTestId(phone ? "payment-detail-sheet" : "payment-detail");
  await waitFor(() => expect(layer).toBeVisible());
  await layerHears(layer);
  return layer;
}
