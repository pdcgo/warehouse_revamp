import type { ReactNode } from "react";
import { Box, Flex } from "@chakra-ui/react";
import { Outlet } from "react-router-dom";
import type { RouteObject } from "react-router-dom";
import { expect, screen, waitFor, within } from "storybook/test";

import { moveTheClock } from "../../../../.storybook/heldClock";
import { LocationProbe, asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import { Sidebar } from "../../../layouts/desktop/Sidebar";
import { userEvent } from "../../../lib/userEventStory";
import { FinancialReportPage } from "../index";
import { type StatementRow, statementRows } from "../statement";
import { testsAt } from "../../../../.storybook/testViewport";

// LAPORAN KEUANGAN's STORIES — what their files share: the REAL page (./index.tsx) at /financial-report inside the app's
// desktop frame with the real Sidebar, its read answered by Storybook's stub of financial_report_service
// (.storybook/financialReportStub.ts) from the made-up book the #449 prototype was accepted on (../sample.ts) — so each
// play drives the live screen over the real wire shape, and the pictures read as the accepted ones (01–18). The clock
// stands on 15 December 2026, the book's last month.

/** Gudang Pusat — a warehouse, trading since January 2025; November 2026 a loss. */
export const WAREHOUSE_ID = 11n;
/** Toko Melati — a selling team since March 2025, a book that balances. */
export const SELLING_ID = 12n;
/** Toko Kenanga — its Aset exceed Kewajiban + Ekuitas by Rp 12.500.000 (Nov: Rp 8.000.000): the Selisih. */
export const UNBALANCED_ID = 13n;
/** Toko Anggrek — "a new team": nothing recorded anywhere. */
export const NEW_TEAM_ID = 15n;

/** This month, as every story reads it — the made-up book's last month (sample.ts SAMPLE_THIS_MONTH). */
export const IN_DECEMBER = "2026-12-15T05:00:00Z";

const as = (teamId: bigint, role: Role) => () => {
  asTeam(teamId)();
  asRole(role)();
};
/** A selling team's Owner — a manager: the line is theirs. */
export const asSellingOwner = as(SELLING_ID, Role.SELLING_OWNER);
/** A warehouse's Owner. */
export const asWarehouseOwner = as(WAREHOUSE_ID, Role.WAREHOUSE_OWNER);
export const asUnbalancedOwner = as(UNBALANCED_ID, Role.SELLING_OWNER);
export const asNewTeamOwner = as(NEW_TEAM_ID, Role.SELLING_OWNER);

/** The page as the router mounts it, and the address for the plays — off the picture (srOnly). */
export const reportRoute = (): RouteObject => ({
  path: "financial-report",
  element: (
    <>
      <FinancialReportPage />
      <LocationProbe hidden />
    </>
  ),
});

// THE APP'S DESKTOP FRAME — DesktopLayout's, its real sidebar.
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

/** Where a line's link lands — a marker saying the path and the query it carried. */
export function Landed() {
  return (
    <Box data-testid="at-rows-page">
      <LocationProbe />
    </Box>
  );
}

/** The page inside the app's frame, opened at `entry` (a path with its query). */
export const inTheFrame = (entry: string) =>
  routedPage([{ path: "/", element: <Frame />, children: [reportRoute(), { path: "*", element: <Landed /> }] }], entry);

/** The page on a phone — no sidebar (the phone's shell has none), the phone shell's gutter around it. */
export const onAPhone = (entry: string) =>
  routedPage(
    [
      { path: "/financial-report", element: <PhoneGutter><FinancialReportPage /></PhoneGutter> },
      { path: "*", element: <Landed /> },
    ],
    entry,
  );

function PhoneGutter({ children }: { children: ReactNode }) {
  return <Box p="card">{children}</Box>;
}

/** Everything in a file's meta but its title and render: signed in as Toko Melati's Owner, on 15 December 2026. */
export const REPORT_META = {
  parameters: {
    signedIn: true,
    // Each story builds its own data router (pageStory.tsx), so the shared MemoryRouter stands down.
    dataRouter: true,
    layout: "fullscreen",
  },
  globals: testsAt("desktop1440"),
  beforeEach: () => {
    asSellingOwner();
    return moveTheClock(IN_DECEMBER);
  },
} as const;

// ── Reading the statement ─────────────────────────────────────────────────────────────────────────────────────────

/** A figure as drawn — `186.450.000`, `−4.621.000` — back to a number; a line with no source (or not drawn) is 0. */
export function figureOf(canvasElement: HTMLElement, key: string, column: "current" | "previous"): number {
  const cell = canvasElement.querySelector(`[data-testid="statement-${key}-${column}"]`);
  if (!cell) return 0;
  const text = (cell.textContent ?? "").trim();
  if (text === "—") return Number.NaN;

  return Number(text.replace(/\./g, "").replace("−", "-"));
}

/** The statement's table has drawn — its first line's figure is on screen. */
export async function statementShown(canvasElement: HTMLElement, tab: "laba-rugi" | "neraca") {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId(`statement-${tab}`)).toBeVisible(), { timeout: 5000 });
}

/**
 * EVERY SUBTOTAL AND TOTAL ON SCREEN IS THE SUM OF THE LINES ON SCREEN — each computed row the server sent recomputed
 * from the cells drawn (a line with no source counts 0; a Selisih not drawn, 0), in both columns.
 */
export async function totalsAddUp(canvasElement: HTMLElement, rows: StatementRow[], columns: ("current" | "previous")[] = ["current", "previous"]) {
  for (const column of columns) {
    for (const row of rows) {
      if (row.kind !== "subtotal" && row.kind !== "result" && row.kind !== "selisih") continue;
      if (row.kind === "selisih" && !canvasElement.querySelector(`[data-testid="statement-selisih-${column}"]`)) continue;
      const expected = row.sum.reduce((acc, term) => acc + term.sign * figureOf(canvasElement, term.key, column), 0);
      await expect({ row: row.key, column, value: figureOf(canvasElement, row.key, column) }).toEqual({
        row: row.key,
        column,
        value: expected,
      });
    }
  }
}

/** Picks a tab the way a person does. */
export async function openTab(canvasElement: HTMLElement, tab: "laba-rugi" | "neraca") {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByTestId(`financial-report-tab-${tab}`));
  await statementShown(canvasElement, tab);
}

/**
 * THE BOOK ADDS UP — for both columns: the Laba Rugi's Laba Bersih is the Neraca's Laba periode ini, and Jumlah Aset is
 * Jumlah Kewajiban dan Ekuitas; every total on both tabs is the sum of its lines. Reads the tab it does NOT end on first,
 * then ends on `endOn` — the state the story's picture shows.
 */
export async function bookAddsUp(canvasElement: HTMLElement, teamType: TeamType, endOn: "laba-rugi" | "neraca") {
  const first = endOn === "neraca" ? "laba-rugi" : "neraca";
  const read = async (tab: "laba-rugi" | "neraca") => {
    await openTab(canvasElement, tab);
    await totalsAddUp(canvasElement, statementRows(teamType, tab === "neraca" ? "neraca" : "labaRugi"));
    return tab === "neraca"
      ? {
          laba: ["current", "previous"].map((c) => figureOf(canvasElement, "labaPeriodeIni", c as "current")),
          aset: ["current", "previous"].map((c) => figureOf(canvasElement, "jumlahAset", c as "current")),
          bottom: ["current", "previous"].map((c) => figureOf(canvasElement, "jumlahKewajibanEkuitas", c as "current")),
        }
      : { laba: ["current", "previous"].map((c) => figureOf(canvasElement, "labaBersih", c as "current")) };
  };
  const a = await read(first);
  const b = await read(endOn);
  const neraca = endOn === "neraca" ? b : a;
  const labaRugi = endOn === "neraca" ? a : b;

  await expect(labaRugi.laba.every((n) => Number.isFinite(n) && n !== 0)).toBe(true);
  await expect(neraca.laba).toEqual(labaRugi.laba);
  await expect(neraca.bottom).toEqual(neraca.aset);
  // A balanced book draws no Selisih.
  await expect(canvasElement.querySelector('[data-testid="statement-row-selisih"]')).toBeNull();
}

// ── Harian — a day (harian-is-a-period-beside-bulanan-and-tahunan) ───────────────────────────────────────────────────

/** Today, as every story's clock reads it (IN_DECEMBER, in Jakarta). */
export const TODAY = "2026-12-15";

/** The address of one day — `?grain=day&range=<day>..<day>`, plus a tab. */
export const dayAddress = (day: string, tab?: "neraca") =>
  `/financial-report?${tab ? `tab=${tab}&` : ""}grain=day&range=${day}..${day}`;

/** The period buttons, in the order drawn — `["day", "month", "year"]`. */
export function grainsDrawn(canvasElement: HTMLElement): string[] {
  return Array.from(canvasElement.querySelectorAll("[data-testid^='financial-report-grain-']")).map((item) =>
    item.getAttribute("data-testid")!.replace("financial-report-grain-", ""),
  );
}

/** Picks a period button the way a person does. */
export async function pickGrain(canvasElement: HTMLElement, grain: "day" | "month" | "year") {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByTestId(`financial-report-grain-${grain}`));
  await waitFor(() => expect(canvas.getByTestId(`financial-report-grain-${grain}`)).toHaveAttribute("data-state", "checked"));
}

/** Opens the calendar and returns its content, once visible. */
export async function openCalendar(canvasElement: HTMLElement): Promise<HTMLElement> {
  await userEvent.click(within(canvasElement).getByTestId("financial-report-period"));
  const content = await screen.findByTestId("financial-report-period-content");
  await waitFor(() => expect(content).toBeVisible(), { timeout: 5000 });

  return content;
}

/** A day's cell in the open calendar's day grid. */
export function dayCell(content: HTMLElement, day: string): HTMLElement {
  const grid = content.querySelector<HTMLElement>("[data-testid='financial-report-period-days']");
  if (!grid) throw new Error("the calendar shows no day grid");
  const cell = grid.querySelector<HTMLElement>(`[data-part='table-cell-trigger'][data-view='day'][data-value='${day}']:not([data-outside-range])`);
  if (!cell) throw new Error(`no cell for ${day}`);

  return cell;
}

export { TeamType };
