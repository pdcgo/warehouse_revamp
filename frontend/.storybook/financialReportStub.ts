import { create } from "@bufbuild/protobuf";
import { Code, type ServiceImpl } from "@connectrpc/connect";

import { GroupType } from "../src/gen/warehouse/analytic_base/v1/analytic_pb";
import {
  FinancialReportFigureSchema,
  FinancialReportLine,
  type FinancialReportPeriod,
  FinancialReportPeriodSchema,
  type FinancialReportService,
} from "../src/gen/warehouse/financial_report/v1/financial_report_pb";
import { TeamType } from "../src/gen/warehouse/team/v1/team_pb";
import { jakartaToday } from "../src/lib/jakartaDay";
import { thisMonth } from "../src/lib/period";
import { type ReportPeriod, periodRange, previousPeriod } from "../src/pages/financial-report/period";
import { EMPTY_BOOK, type FiguresFor, SAMPLE_BOOKS } from "../src/pages/financial-report/sample";
import { LINE_KEY, type StatementKind, statementRows, statementTotals } from "../src/pages/financial-report/statement";
import { financialReportRefusal } from "./refusalStub";
import { teams } from "./fixtures";

// LAPORAN KEUANGAN's READ, as financial_report_service answers it (#450 — FinancialReportIncomeStatement and
// FinancialReportBalanceSheet), played from the made-up book the #449 prototype was accepted on
// (src/pages/financial-report/sample.ts): Toko Melati (12), Gudang Pusat (11), Toko Kenanga (13, its Neraca off by a
// Selisih) and a new team, Toko Anggrek (15), with nothing recorded. Every other team — the root team included — has
// recorded nothing either.
//
// THE WIRE SHAPE IS THE SERVER'S: the team's type, the asked period and the one before (`from`, `to`, `recorded`), and
// EVERY row of that team type's statement carrying a figure, totals included, in the order drawn — computed by the
// statements' own rule (statementTotals, which the server mirrors in rows.go). A no-source line is sent marked, its
// amount 0. A period after this Jakarta month is refused, as the handler refuses it; a team that does not exist is
// NotFound.

/** Row key → the proto's line (LINE_KEY turned round). */
const LINE_OF: Record<string, FinancialReportLine> = Object.fromEntries(
  Object.entries(LINE_KEY).map(([line, key]) => [key, Number(line) as FinancialReportLine]),
);

// The root team's id (TeamContext's ROOT_TEAM_ID) — written out: TeamContext reads the API clients, which in Storybook
// are built on this very transport, and importing it from here would load them before the transport exists.
const ROOT_TEAM_ID = 1n;

function teamTypeOf(teamId: bigint): TeamType {
  if (teamId === ROOT_TEAM_ID) return TeamType.ROOT;
  const team = teams.find((t) => t.id === teamId);
  if (!team) throw financialReportRefusal("team not found", Code.NotFound, { case: "teamNotFound", value: {} });

  return team.type;
}

/** The asked period — a request's grain and first day, refused past this month as the handler refuses it. */
function periodOf(groupBy: GroupType, from: string): ReportPeriod {
  const now = thisMonth();
  if (groupBy === GroupType.YEARLY) {
    if (from.slice(0, 4) > now.slice(0, 4)) {
      throw financialReportRefusal("the year starts after this year — nothing is recorded there yet", Code.InvalidArgument, {
        case: "yearAfterThisYear",
        value: {},
      });
    }
    return { grain: "year", key: from.slice(0, 4) };
  }
  // A DAY, as #455 teaches the read (harian-is-a-period-beside-bulanan-and-tahunan): the day and the day before, refused
  // past today.
  if (groupBy === GroupType.DAILY) {
    if (from.slice(0, 10) > jakartaToday()) {
      throw financialReportRefusal("the day is after today — nothing is recorded there yet", Code.InvalidArgument, {
        case: "dayAfterToday",
        value: {},
      });
    }
    return { grain: "day", key: from.slice(0, 10) };
  }
  if (from.slice(0, 7) > now) {
    throw financialReportRefusal("the month starts after this month — nothing is recorded there yet", Code.InvalidArgument, {
      case: "monthAfterThisMonth",
      value: {},
    });
  }

  return { grain: "month", key: from.slice(0, 7) };
}

/** One column: every figure-carrying row of the statement, or `recorded: false` with every figure 0. */
function columnOf(book: FiguresFor, teamType: TeamType, kind: StatementKind, period: ReportPeriod): FinancialReportPeriod {
  const rows = statementRows(teamType, kind).filter((row) => row.kind !== "heading");
  const held = book(period);
  const totals = held ? statementTotals(statementRows(teamType, kind), held[kind]) : {};

  return create(FinancialReportPeriodSchema, {
    ...periodRange(period),
    recorded: held !== null,
    figures: rows.map((row) =>
      create(FinancialReportFigureSchema, {
        line: LINE_OF[row.key],
        amount: totals[row.key] ?? 0,
        noSource: row.kind === "line" && row.noSource === true,
      }),
    ),
  });
}

function answer(kind: StatementKind, req: { teamId: bigint; groupBy: GroupType; from: string }) {
  const teamType = teamTypeOf(req.teamId);
  const book = SAMPLE_BOOKS[req.teamId.toString()] ?? EMPTY_BOOK;
  const period = periodOf(req.groupBy, req.from);

  return {
    teamType,
    current: columnOf(book, teamType, kind, period),
    previous: columnOf(book, teamType, kind, previousPeriod(period)),
  };
}

export const financialReportService: Partial<ServiceImpl<typeof FinancialReportService>> = {
  financialReportIncomeStatement: (req) => answer("labaRugi", req),
  financialReportBalanceSheet: (req) => answer("neraca", req),
};
