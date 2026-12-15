import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { LocationProbe, routedPage } from "../../../../.storybook/pageStory";
import { ROOT_MONEY_SCOPE } from "../../../features/financialAccount/rootTeamMoney";
import { RootTeamScope } from "../../../features/team/RootTeamScope";
import { FinancialReportPage } from "../index";
import { MELATI, actingAs, asRootOnTheRootTeam, asTheAdministrator, pickTeam, pickerReads } from "../../financial-accounts/stories/rootTeamKit";
import { REPORT_META, TeamType, bookAddsUp, statementShown } from "./kit";

// THE ROOT TEAM'S LAPORAN KEUANGAN (the-financial-report-is-laba-rugi-and-neraca, *who reads it*: the root team's Root
// and Administrator for their own money, and a team picked as on the other reports). The page sits in the root team's
// money family (RootTeamScope, ROOT_MONEY_SCOPE — router.tsx): its OWN statement by default — the warehouse's lines
// without Jasa gudang (the accept's ⚠ not-drawn row) — or, after a pick, the picked team's, exactly as inside it, under
// the *Not a member — acting as Root.* strip.
//
// ⚠ my spec (#451): read through the root team, a line links only to a page of that family (Akun, Laporan Akun, Biaya,
// this page) and carries the pick — any other page (Penyelesaian, Analitik, Kewajiban, Produk) would read the root team
// itself, so those lines are drawn without a link.

const routes = [
  {
    element: (
      <>
        <RootTeamScope spec={ROOT_MONEY_SCOPE} />
        <LocationProbe hidden />
      </>
    ),
    children: [{ path: "financial-report", element: <FinancialReportPage /> }],
  },
];
const AtItsOwn = routedPage(routes, "/financial-report");
const AtMelatis = routedPage(routes, "/financial-report?team=12");
const AtMelatisDay = routedPage(routes, "/financial-report?team=12&grain=day&range=2026-12-12..2026-12-12");

const meta = {
  title: "Pages/Every Team/Financial Report/Root team",
  ...REPORT_META,
  beforeEach: () => {
    const restore = REPORT_META.beforeEach();
    asRootOnTheRootTeam();
    return restore;
  },
  render: () => <AtItsOwn />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** ITS OWN — the warehouse's Laba Rugi without Jasa gudang; its costs link to its own Biaya. */
export const ItsOwnStatement: Story = {
  name: "Root — its own statement",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.ROOT, "laba-rugi");

    const order = Array.from(canvasElement.querySelectorAll("[data-testid^='statement-row-']")).map((row) =>
      row.getAttribute("data-testid")!.replace("statement-row-", ""),
    );
    await expect(order).toEqual([
      "pendapatan",
      "pendapatanLain",
      "jumlahPendapatan",
      "beban",
      "gaji",
      "operasional",
      "lainnya",
      "stokHilang",
      "jumlahBeban",
      "labaBersih",
    ]);
    await expect(canvas.getByTestId("statement-link-gaji")).toHaveAttribute("href", "/expenses?month=2026-12&kind=2");
    await expect(canvas.queryByTestId("statement-footnote-warehouseCourier")).toBeNull();
  },
};

/** …its Neraca: the warehouse's lines; Piutang and Utang antar tim drawn WITHOUT a link (Kewajiban is no root page). */
export const ItsOwnNeraca: Story = {
  name: "Root — its own Neraca",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.ROOT, "neraca");

    await expect(canvas.queryByTestId("statement-row-persediaan")).toBeNull();
    await expect(canvas.getByTestId("statement-row-piutangAntarTim")).toBeVisible();
    await expect(canvas.queryByTestId("statement-link-piutangAntarTim")).toBeNull();
    await expect(canvas.queryByTestId("statement-link-utangAntarTimBarang")).toBeNull();
    await expect(canvas.getByTestId("statement-link-modal")).toHaveAttribute("href", "/financial-accounts");
    await expect(canvas.getByTestId("statement-footnote-asOf")).toBeVisible();
  },
};

/** A PICKED TEAM — Toko Melati's statement as inside it; its links carry the pick, and leave out what is outside the family. */
export const APickedTeam: Story = {
  name: "Root — Toko Melati picked",
  render: () => <AtMelatis />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await actingAs(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");

    await expect(canvas.getByTestId("financial-report-team")).toHaveTextContent("Toko Melati");
    await expect(canvas.getByTestId("statement-link-iklan")).toHaveAttribute("href", "/expenses?month=2026-12&kind=1&team=12");
    await expect(canvas.getByTestId("statement-link-ongkosKirim")).toHaveAttribute(
      "href",
      "/financial-accounts/report?range=2026-12-01..2026-12-31&team=12",
    );
    await expect(canvas.getByTestId("financial-report-cash-flow")).toHaveAttribute("href", "/financial-accounts/report?team=12");
    // Penyelesaian, Analitik and Kewajiban would read the root team, not Toko Melati: no link.
    await expect(canvas.queryByTestId("statement-link-penjualan")).toBeNull();
    await expect(canvas.queryByTestId("statement-link-hpp")).toBeNull();
    await expect(canvas.queryByTestId("statement-link-biayaGudang")).toBeNull();
    await expect(canvas.getByTestId("statement-row-penjualan")).toBeVisible();
  },
};

/**
 * A PICKED TEAM ON A DAY (harian-is-a-period-beside-bulanan-and-tahunan, *As drawn* 16 — not drawn in #454): its rows
 * per day, as on Bulanan; Biaya and Laporan Akun open on the same day — both carrying the pick.
 */
export const APickedTeamOnADay: Story = {
  name: "Root — Toko Melati picked, on Harian",
  render: () => <AtMelatisDay />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await actingAs(canvasElement);
    await statementShown(canvasElement, "laba-rugi");
    await bookAddsUp(canvasElement, TeamType.SELLING, "laba-rugi");

    await expect(canvas.getByTestId("financial-report-grain-day")).toHaveAttribute("data-state", "checked");
    await expect(canvas.getByTestId("statement-link-iklan")).toHaveAttribute("href", "/expenses?range=2026-12-12..2026-12-12&kind=1&team=12");
    await expect(canvas.getByTestId("statement-link-ongkosKirim")).toHaveAttribute(
      "href",
      "/financial-accounts/report?range=2026-12-12..2026-12-12&team=12",
    );
    await expect(canvas.queryByTestId("statement-link-penjualan")).toBeNull();
  },
};

/** The picker on this page opens THIS page for the new team. */
export const PickingATeamStaysHere: Story = {
  name: "Root — a pick stays on Laporan Keuangan",
  play: async ({ canvasElement }) => {
    await statementShown(canvasElement, "laba-rugi");
    await pickTeam(canvasElement, "SL-01");
    await pickerReads(canvasElement, "Toko Melati");
    // The only route here is /financial-report: the pick opened THIS page for Toko Melati (ROOT_MONEY_SCOPE's home).
    await waitFor(() => expect(within(canvasElement).getByTestId("location-search").textContent).toBe(`?team=${MELATI}`), {
      timeout: 5000,
    });
    await statementShown(canvasElement, "laba-rugi");
    await expect(within(canvasElement).getByTestId("financial-report-team")).toHaveTextContent("Toko Melati");
  },
};

/** The System Administrator reads it the same way. */
export const TheAdministrator: Story = {
  name: "Administrator — Toko Melati picked",
  beforeEach: asTheAdministrator,
  render: () => <AtMelatis />,
  play: async ({ canvasElement }) => {
    await actingAs(canvasElement, "System Administrator");
    await statementShown(canvasElement, "laba-rugi");
    await expect(within(canvasElement).getByTestId("financial-report-team")).toHaveTextContent("Toko Melati");
  },
};
