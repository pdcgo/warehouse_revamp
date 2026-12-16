import { expect, test } from "@playwright/test";
import { root } from "../shared/metric_ground";
import {
  BALANCE,
  INCOME,
  LAST_MONTH,
  LAST_MONTH_IN_THIS_YEAR,
  M,
  NEXT,
  NO_SOURCE,
  ROOT_LABA_RUGI,
  SELLING_LABA_RUGI,
  SELLING_NERACA,
  S_LABA_RUGI_LAST_MONTH,
  S_LABA_RUGI_THIS_MONTH,
  S_NERACA_LAST_MONTH,
  S_NERACA_THIS_MONTH,
  type Statement,
  type Story,
  THIS_MONTH,
  TODAY,
  WAREHOUSE_LABA_RUGI,
  WAREHOUSE_NERACA,
  W_LABA_RUGI_THIS_MONTH,
  W_NERACA_THIS_MONTH,
  Y,
  amountsOf,
  pad,
  read,
  seedStory,
  send,
  settled,
} from "../shared/financial_report_ground";

// LAPORAN KEUANGAN'S SERVER READ, END TO END (#450 — financial_report_service, the backend only; the page that draws
// it, #451, is financial_report/report_wants_to_open_laporan_keuangan.spec.ts). docs/business/financial_report/context_decision.md:
//   · the-financial-report-is-laba-rugi-and-neraca — a team's LABA RUGI and NERACA for a month or a year, beside the
//     period before; every line read LIVE from the service that owns it (no central book, no copy); *who reads it* =
//     the Biaya audience (selling owner/admin, warehouse owner/admin, the root team's Root/Administrator — never CS,
//     never warehouse staff);
//   · a-neraca-that-does-not-balance-shows-its-selisih — the Selisih is always sent, 0 when the sides meet;
//   · the-financial-report-prototype-is-accepted — the rows, their order and the one totals rule (Jumlah …, Laba Kotor,
//     Laba Bersih, Jumlah Kewajiban dan Ekuitas), *belum ada sumber* rows sent as `noSource` and counted 0.
// The line → source map is docs/services/financial_report_service/rpc.md#the-source-map.
//
// API calls per role (the hand-off's thens), against the REAL server: every figure here was written by a real RPC of
// the owning service and, where the app moves it by an event (the restock's and the expense's account rows, the sale's
// settlement rows and their fold, the order's warehouse fee in liability), carried through the e2e's Pub/Sub — the
// path the Go acceptance test (backend/cmd/app_development/financial_report_acceptance_test.go) hands over by calling
// the listeners itself. So a statement is POLLED until it stands.
//
// THE STORY (S selling, W its warehouse — both the spec's own) and its expected statements are
// shared/financial_report_ground.ts's, seeded here under the tag FR (codes FR?<SUFFIX>, usernames e2efr…).

/** An RPC that must be refused with `code` (HTTP `status`). */
async function refusedWith(token: string | null, method: string, body: unknown, status: number, code: string) {
  const res = await send(token, method, body);
  expect(res.status, `${method} ${JSON.stringify(body)} → ${JSON.stringify(res.json)}`).toBe(status);
  expect(res.json.code, `${method} ${JSON.stringify(body)}`).toBe(code);
}

const ground = {} as Story;

/** The Jakarta day `n` days from TODAY, YYYY-MM-DD. */
function dayFrom(n: number): string {
  const d = new Date(`${TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);

  return d.toISOString().slice(0, 10);
}
const YESTERDAY = dayFrom(-1);
const TOMORROW = dayFrom(1);

test.describe("financial_report_service: Laba Rugi and Neraca, each line read from the service that owns it (#450)", () => {
  test.describe.configure({ mode: "serial", timeout: 180_000 });

  test("Setup: S's account last month, its restock, its order and its Listrik this month — W stores and charges", async () => {
    Object.assign(ground, await seedStory("FR"));
  });

  test("selling:owner — S's Laba Rugi this month, beside last month: every row in the drawn order, each from its owning service", async () => {
    const p = ground.people;
    const s = await settled(p.sOwner.token, INCOME, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from, {
      current: S_LABA_RUGI_THIS_MONTH,
      previous: S_LABA_RUGI_LAST_MONTH,
    });

    await test.step("then: the selling rows, in the order drawn — Admin & komisi sent as no source", async () => {
      expect(s.teamType).toBe("TEAM_TYPE_SELLING");
      for (const c of [s.current, s.previous]) {
        expect(c.rows).toEqual(SELLING_LABA_RUGI);
        expect(c.noSource).toEqual(NO_SOURCE.sellingLabaRugi);
      }
    });

    await test.step("then: the columns are this month and the month before, both recorded", async () => {
      expect([s.current.from, s.current.to, s.current.recorded]).toEqual([THIS_MONTH.from, THIS_MONTH.to, true]);
      expect([s.previous.from, s.previous.to, s.previous.recorded]).toEqual([LAST_MONTH.from, LAST_MONTH.to, true]);
    });
  });

  test("selling:owner — S's Neraca at this month's end, beside last month's: it balances, Selisih 0, Laba ditahan = last month's profit", async () => {
    const p = ground.people;
    const s = await settled(p.sOwner.token, BALANCE, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from, {
      current: S_NERACA_THIS_MONTH,
      previous: S_NERACA_LAST_MONTH,
    });

    await test.step("then: the selling rows, in the order drawn — Saldo marketplace and Utang pemasok sent as no source", async () => {
      expect(s.teamType).toBe("TEAM_TYPE_SELLING");
      for (const c of [s.current, s.previous]) {
        expect(c.rows).toEqual(SELLING_NERACA);
        expect(c.noSource).toEqual(NO_SOURCE.sellingNeraca);
      }
    });

    await test.step("then: Laba periode ini is the same month's Laba Bersih, and Jumlah Kewajiban dan Ekuitas = Jumlah Aset", async () => {
      const income = await read(p.sOwner.token, INCOME, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
      expect(s.current.amounts.LABA_PERIODE_INI).toBe(income.current.amounts.LABA_BERSIH);
      expect(s.previous.amounts.LABA_PERIODE_INI).toBe(income.previous.amounts.LABA_BERSIH);
      expect(s.current.amounts.JUMLAH_KEWAJIBAN_EKUITAS).toBe(s.current.amounts.JUMLAH_ASET);
    });

    await test.step("then: the columns are this month's end and last month's end", async () => {
      expect([s.current.from, s.current.to, s.current.recorded]).toEqual([THIS_MONTH.from, THIS_MONTH.to, true]);
      expect([s.previous.from, s.previous.to, s.previous.recorded]).toEqual([LAST_MONTH.from, LAST_MONTH.to, true]);
    });
  });

  test("selling:owner — YEARLY: this year beside last year, Laba ditahan from the years before", async () => {
    const p = ground.people;
    const yearFrom = `${Y}-01-01`;

    // Last month's 10.000 falls in this year — except in January, when it is last year's.
    const thisYear = LAST_MONTH_IN_THIS_YEAR
      ? amountsOf(SELLING_LABA_RUGI, {
          PENJUALAN: 50_000,
          PENDAPATAN_LAIN: 10_000,
          JUMLAH_PENDAPATAN: 60_000,
          HPP: 20_000,
          LABA_KOTOR: 40_000,
          BIAYA_GUDANG: 2_000,
          OPERASIONAL: 30_000,
          JUMLAH_BEBAN: 32_000,
          LABA_BERSIH: 8_000,
        })
      : S_LABA_RUGI_THIS_MONTH;
    const lastYear = LAST_MONTH_IN_THIS_YEAR ? amountsOf(SELLING_LABA_RUGI, {}) : S_LABA_RUGI_LAST_MONTH;

    const income = await settled(p.sOwner.token, INCOME, ground.seller, "GROUP_TYPE_YEARLY", yearFrom, {
      current: thisYear,
      previous: lastYear,
    });
    expect([income.current.from, income.current.to]).toEqual([yearFrom, `${Y}-12-31`]);
    expect([income.previous.from, income.previous.to]).toEqual([`${Y - 1}-01-01`, `${Y - 1}-12-31`]);
    // Last year S had nothing (the account opened last month) unless last month WAS last year.
    expect(income.previous.recorded).toBe(!LAST_MONTH_IN_THIS_YEAR);

    const balance = await read(p.sOwner.token, BALANCE, ground.seller, "GROUP_TYPE_YEARLY", yearFrom);
    expect(balance.current.amounts, "the Neraca at this year's end").toEqual({
      ...S_NERACA_THIS_MONTH,
      LABA_DITAHAN: LAST_MONTH_IN_THIS_YEAR ? 0 : 10_000,
      LABA_PERIODE_INI: LAST_MONTH_IN_THIS_YEAR ? 8_000 : -2_000,
    });
  });

  test("warehouse:owner — W's Laba Rugi and Neraca: Jasa gudang = the fee it earns, Piutang antar tim = what S owes, no Persediaan", async () => {
    const p = ground.people;
    const nothing = (rows: string[]) => amountsOf(rows, {});

    const income = await settled(p.wOwner.token, INCOME, ground.warehouse, "GROUP_TYPE_MONTHLY", THIS_MONTH.from, {
      current: W_LABA_RUGI_THIS_MONTH,
      previous: nothing(WAREHOUSE_LABA_RUGI),
    });
    expect(income.teamType).toBe("TEAM_TYPE_WAREHOUSE");
    expect(income.current.rows).toEqual(WAREHOUSE_LABA_RUGI);
    expect(income.current.noSource).toEqual([]);
    // W did not exist last month: nothing recorded, the page draws — for the column.
    expect([income.current.recorded, income.previous.recorded]).toEqual([true, false]);

    const balance = await settled(p.wOwner.token, BALANCE, ground.warehouse, "GROUP_TYPE_MONTHLY", THIS_MONTH.from, {
      current: W_NERACA_THIS_MONTH,
      previous: nothing(WAREHOUSE_NERACA),
    });
    expect(balance.teamType).toBe("TEAM_TYPE_WAREHOUSE");
    expect(balance.current.rows).toEqual(WAREHOUSE_NERACA);
    expect([balance.current.recorded, balance.previous.recorded]).toEqual([true, false]);
  });

  test("Who reads it: owner and admin of the team, the root team, the admin team's monitor — never CS, warehouse staff or another team", async () => {
    const p = ground.people;
    const rootToken = await root();
    const month = (teamId: string) => ({ teamId, groupBy: "GROUP_TYPE_MONTHLY", from: THIS_MONTH.from });
    const both = [INCOME, BALANCE];

    // The answer each statement gives its own owner — every allowed reader reads exactly that.
    const sOf: Record<string, Statement> = {};
    const wOf: Record<string, Statement> = {};
    for (const rpc of both) {
      sOf[rpc] = await read(p.sOwner.token, rpc, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
      wOf[rpc] = await read(p.wOwner.token, rpc, ground.warehouse, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
    }

    await test.step("then: S's admin, root and the admin team's monitor read S's statements as its owner does", async () => {
      for (const [who, token] of [
        ["selling:admin", p.sAdmin.token],
        ["root:root", rootToken],
        ["admin:owner (monitor)", p.monitor.token],
      ] as const) {
        for (const rpc of both) {
          expect(await read(token, rpc, ground.seller, "GROUP_TYPE_MONTHLY", THIS_MONTH.from), `${who} · ${rpc}`).toEqual(sOf[rpc]);
        }
      }
    });

    await test.step("then: W's admin, root and the monitor read W's statements as its owner does", async () => {
      for (const [who, token] of [
        ["warehouse:admin", p.wAdmin.token],
        ["root:root", rootToken],
        ["admin:owner (monitor)", p.monitor.token],
      ] as const) {
        for (const rpc of both) {
          expect(await read(token, rpc, ground.warehouse, "GROUP_TYPE_MONTHLY", THIS_MONTH.from), `${who} · ${rpc}`).toEqual(wOf[rpc]);
        }
      }
    });

    await test.step("then: root reads its own team as ROOT — the warehouse's rows without Jasa gudang", async () => {
      const income = await read(rootToken, INCOME, "1", "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
      expect(income.teamType).toBe("TEAM_TYPE_ROOT");
      expect(income.current.rows).toEqual(ROOT_LABA_RUGI);
      const balance = await read(rootToken, BALANCE, "1", "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
      expect(balance.teamType).toBe("TEAM_TYPE_ROOT");
      expect(balance.current.rows).toEqual(WAREHOUSE_NERACA);
    });

    await test.step("then: refused (permission_denied) — CS, warehouse staff, another team's owner, the monitor on the root team and on its own admin team", async () => {
      for (const [who, token, teamId] of [
        ["selling:cs on S", p.sCs.token, ground.seller],
        ["warehouse:staff on W", p.wStaff.token, ground.warehouse],
        ["W's owner on S", p.wOwner.token, ground.seller],
        ["S's owner on W", p.sOwner.token, ground.warehouse],
        ["the monitor on the root team", p.monitor.token, "1"],
        ["the monitor on its own admin team", p.monitor.token, ground.adminTeam],
      ] as const) {
        for (const rpc of both) {
          await test.step(`${who} · ${rpc.split("/")[1]}`, async () => {
            await refusedWith(token, rpc, month(teamId), 403, "permission_denied");
          });
        }
      }
    });

    await test.step("then: no bearer → unauthenticated; a team that does not exist → not_found", async () => {
      for (const rpc of both) {
        await refusedWith(null, rpc, month(ground.seller), 401, "unauthenticated");
        await refusedWith(rootToken, rpc, month("987654321"), 404, "not_found");
      }
    });
  });

  // #455 — harian-is-a-period-beside-bulanan-and-tahunan (docs/business/financial_report/context_decision.md): DAILY is a
  // period — `current` = d..d, `previous` = d−1..d−1, the Neraca at the END of each; on a day Laba periode ini is that
  // day's own Laba Bersih and Laba ditahan every earlier day's. The story: last month's rows on the 5th and the 10th,
  // EVERYTHING of this month today — so today reads as this month, and yesterday holds nothing of its own.
  test("selling:owner — DAILY: today beside yesterday — today's Laba Rugi is this month's, yesterday's Neraca stands as last month's end", async () => {
    const p = ground.people;
    const nothing = amountsOf(SELLING_LABA_RUGI, {});

    const income = await settled(p.sOwner.token, INCOME, ground.seller, "GROUP_TYPE_DAILY", TODAY, {
      current: S_LABA_RUGI_THIS_MONTH,
      previous: nothing,
    });
    await test.step("then: the columns are today and yesterday, both recorded (the account held rows)", async () => {
      expect([income.current.from, income.current.to]).toEqual([TODAY, TODAY]);
      expect([income.previous.from, income.previous.to]).toEqual([YESTERDAY, YESTERDAY]);
      expect(income.current.recorded).toBe(true);
      expect(income.previous.recorded).toBe(true);
      expect(income.current.rows, "the selling rows, in the order drawn").toEqual(SELLING_LABA_RUGI);
    });

    const balance = await read(p.sOwner.token, BALANCE, ground.seller, "GROUP_TYPE_DAILY", TODAY);
    await test.step("then: the Neraca at today's end is this month's — Laba ditahan every earlier day's, Laba periode ini today's", async () => {
      expect([balance.current.from, balance.current.to]).toEqual([TODAY, TODAY]);
      expect(balance.current.amounts).toEqual(S_NERACA_THIS_MONTH);
    });
    await test.step("then: the Neraca at yesterday's end is last month's end — its profit all in Laba ditahan, nothing in Laba periode ini", async () => {
      expect([balance.previous.from, balance.previous.to]).toEqual([YESTERDAY, YESTERDAY]);
      expect(balance.previous.amounts).toEqual({ ...S_NERACA_LAST_MONTH, LABA_DITAHAN: 10_000, LABA_PERIODE_INI: 0 });
    });
  });

  test("warehouse:owner — DAILY: W's day is its month — Jasa gudang today, nothing yesterday", async () => {
    const p = ground.people;
    await settled(p.wOwner.token, INCOME, ground.warehouse, "GROUP_TYPE_DAILY", TODAY, {
      current: W_LABA_RUGI_THIS_MONTH,
      previous: amountsOf(WAREHOUSE_LABA_RUGI, {}),
    });
    const balance = await read(p.wOwner.token, BALANCE, ground.warehouse, "GROUP_TYPE_DAILY", TODAY);
    expect(balance.current.amounts).toEqual(W_NERACA_THIS_MONTH);
  });

  test("DAILY — who reads a day: S's admin, root, the monitor; refused for CS, warehouse staff and another team's owner", async () => {
    const p = ground.people;
    const body = { teamId: ground.seller, groupBy: "GROUP_TYPE_DAILY", from: TODAY };
    for (const [who, token] of [
      ["selling:admin", p.sAdmin.token],
      ["root", await root()],
      ["the admin team's monitor", p.monitor.token],
    ] as const) {
      await test.step(`then: ${who} reads S's day as its owner does`, async () => {
        for (const rpc of [INCOME, BALANCE]) {
          const res = await send(token, rpc, body);
          expect(res.status, `${who} · ${rpc} → ${JSON.stringify(res.json)}`).toBe(200);
        }
      });
    }
    for (const [who, token] of [
      ["selling:cs", p.sCs.token],
      ["warehouse:staff", p.wStaff.token],
      ["warehouse:owner (another team)", p.wOwner.token],
    ] as const) {
      await test.step(`then: ${who} is refused S's day (permission_denied)`, async () => {
        for (const rpc of [INCOME, BALANCE]) await refusedWith(token, rpc, body, 403, "permission_denied");
      });
    }
  });

  test("A period the page never asks for is refused: no grain, a day after today, a day that does not exist, a from that is not the period's first day, a month still to come", async () => {
    const p = ground.people;
    const nextMonth = `${NEXT.y}-${pad(NEXT.m)}-01`;

    for (const rpc of [INCOME, BALANCE]) {
      for (const [what, body] of [
        ["no group_by", { teamId: ground.seller, from: THIS_MONTH.from }],
        ["DAILY tomorrow", { teamId: ground.seller, groupBy: "GROUP_TYPE_DAILY", from: TOMORROW }],
        ["DAILY on a day that does not exist", { teamId: ground.seller, groupBy: "GROUP_TYPE_DAILY", from: "2026-02-31" }],
        ["MONTHLY from the 2nd", { teamId: ground.seller, groupBy: "GROUP_TYPE_MONTHLY", from: `${Y}-${pad(M)}-02` }],
        ["YEARLY from a month's 1st", { teamId: ground.seller, groupBy: "GROUP_TYPE_YEARLY", from: `${Y}-${pad(M === 1 ? 2 : M)}-01` }],
        ["MONTHLY from next month", { teamId: ground.seller, groupBy: "GROUP_TYPE_MONTHLY", from: nextMonth }],
        ["MONTHLY from a day that does not exist", { teamId: ground.seller, groupBy: "GROUP_TYPE_MONTHLY", from: "2026-13-01" }],
      ] as const) {
        await test.step(`${rpc.split("/")[1]} · ${what}`, async () => {
          await refusedWith(p.sOwner.token, rpc, body, 400, "invalid_argument");
        });
      }
    }
  });
});
