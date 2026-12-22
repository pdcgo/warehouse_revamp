import { expect, test } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME } from "../global-setup";
import { login as tokenOf, root, signInAs } from "../shared/metric_ground";
import { login as signInPage, orderGround, type OrderGround } from "../shared/order_ground";
import { api } from "../shared/restock_helpers";
import {
  BALANCE,
  INCOME,
  LAST_MONTH,
  LAST_MONTH_IN_THIS_YEAR,
  M,
  NEXT,
  NO_SOURCE,
  PASSWORD,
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
  ok,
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

// ── regression: Laba Rugi's Biaya marketplace takes an order's marketplace deductions (#504) ───────────────────────────
//
// docs/business/settlement/context_decision.md#an-order-carries-its-marketplace-deductions (🔄 2026-12-21, owner "A") and
// docs/business/financial_report/context_decision.md#the-financial-report-is-laba-rugi-and-neraca (🔄 #504): for an order
// pushed WITH the marketplace's breakdown, Penjualan counts its subtotal and Biaya marketplace the deductions the
// marketplace named, so Penjualan less Biaya marketplace is what it pays out (Order C: 100.000 − 12.000 = 88.000); an
// order placed and cancelled adds nothing; an order without a breakdown reads as before. Settlement serves the take as
// ONE figure — SettlementAnalyticService.SettlementDeductionTotal (settlement_analytic.proto: Σ the folded deductions of
// the team over a window of posted days, in the marketplace's sign, 0 never −0; MetricData's readers).
// No acceptance row covers Laporan Keuangan's figures (the hand-off's *Acceptance thens: none*): every step is a
// `regression:` the acceptance marker cannot match.
//
// The ground: orderGround "FD" (root its owner — a selling team, its warehouse charging a Rp 1.500 floor per order, a
// Shopee shop, 50 units at Rp 0 so HPP stays 0) and a selling OWNER on the shop, who pushes each draft and places each
// order with its own token (a draft is its AUTHOR's, OrderCreate.order_draft_id the caller's). All of it today, in turn:
//   D — breakdown 100.000 · Biaya Platform −8.000 · Biaya Layanan −4.000 · Pajak −0,5 (total 87.999,5); then cancelled.
//   C — breakdown 100.000 · Voucher & Subsidi +2.000 · Biaya Platform −8.000 · Biaya Gratis Ongkir XTRA 0 · Biaya
//       Layanan −6.000 (total 88.000).
//   B — no breakdown; the buyer paid 102.000.
//   then C paid out (Dana cair 88.000), and Z — breakdown 100.000 · Voucher & Subsidi +2.000 · Biaya Layanan −2.000
//       (total 100.000: its deductions NET to nothing).
//
// #505 (owner "A", 2026-12-21 — the same decision's 🔄 and financial_report#the-financial-report-prototype-is-accepted's
// 🔄): the Neraca's Piutang marketplace counts what the marketplace WILL PAY for an order not paid out — its subtotal
// plus the signed deductions (C: 88.000, not 100.000); an order without a breakdown at its sale, as before. With #504
// the Neraca then meets for such an order: Piutang marketplace = Utang antar tim (the warehouse's fee) + Laba periode
// ini, Selisih 0 (the FD seat has no Kas, no stock value, nothing else). Settlement serves it as
// SettlementService.OrderSettlementAwaitingAsOf's second sum `total_deduction_total` — the Belum cair tab's own
// `total_deduction_total` at today, its twin (settlement.proto) — so each read is compared with the tab's totals too;
// a net-zero breakdown must read as the tab does: 0, never −0. Steps of #505 are tagged (#505).
test.describe("regression: Laba Rugi's Biaya marketplace takes an order's marketplace deductions (#504)", () => {
  test.describe.configure({ mode: "serial", timeout: 180_000 });

  type Deduction = { name: string; code: string; amount: number };
  type Breakdown = { subTotal: number; deductions: Deduction[]; total: number };

  const DEDUCTIONS = "settlement.v1.SettlementAnalyticService/SettlementDeductionTotal";
  const SUB_TOTAL = 100_000;
  // A fraction (amounts come in 1/100 000 rupiah — the-backend-never-rounds-money): taken exactly.
  const BREAKDOWN_D: Breakdown = {
    subTotal: SUB_TOTAL,
    deductions: [
      { name: "Biaya Platform", code: "PLATFORM_FEES", amount: -8_000 },
      { name: "Biaya Layanan", code: "SERVICE_FEES", amount: -4_000 },
      { name: "Pajak", code: "TAX", amount: -0.5 },
    ],
    total: 87_999.5,
  };
  const BREAKDOWN_C: Breakdown = {
    subTotal: SUB_TOTAL,
    deductions: [
      { name: "Voucher & Subsidi", code: "VOUCHER_SUBSIDY", amount: 2_000 },
      { name: "Biaya Platform", code: "PLATFORM_FEES", amount: -8_000 },
      { name: "Biaya Gratis Ongkir XTRA", code: "FSS_FEES", amount: 0 },
      { name: "Biaya Layanan", code: "SERVICE_FEES", amount: -6_000 },
    ],
    total: 88_000,
  };
  const PAID = { d: 105_000, c: 105_000, b: 102_000, z: 100_000 };
  // Z's breakdown nets to nothing: the marketplace pays its subtotal, and its two deduction rows sum to 0 (#505).
  const BREAKDOWN_Z: Breakdown = {
    subTotal: SUB_TOTAL,
    deductions: [
      { name: "Voucher & Subsidi", code: "VOUCHER_SUBSIDY", amount: 2_000 },
      { name: "Biaya Layanan", code: "SERVICE_FEES", amount: -2_000 },
    ],
    total: SUB_TOTAL,
  };
  // The ground's warehouse floor — what the team owes its warehouse per order: Biaya gudang.
  const FEE = 1_500;
  /** What the marketplace keeps of a breakdown, in its own sign: −12.000 for C. */
  const kept = (b: Breakdown) => b.deductions.reduce((sum, d) => sum + d.amount, 0);

  /** S's Laba Rugi after orders whose sale, marketplace take and warehouse fees are these — HPP 0, nothing else booked. */
  const after = (sales: number, take: number, fees: number) =>
    amountsOf(SELLING_LABA_RUGI, {
      PENJUALAN: sales,
      JUMLAH_PENDAPATAN: sales,
      LABA_KOTOR: sales,
      BIAYA_MARKETPLACE: take,
      BIAYA_GUDANG: fees,
      JUMLAH_BEBAN: take + fees,
      LABA_BERSIH: sales - take - fees,
    });
  const NOTHING = amountsOf(SELLING_LABA_RUGI, {});

  let g: OrderGround;
  const ground = { username: "", csUsername: "", whUsername: "", courier: "", d: "", c: "", b: "", z: "" };
  const token = { owner: "", cs: "", whAdmin: "" };
  const ref = (k: string) => `E2E-FD-${k.toUpperCase()}-${g.suffix}`;

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(240_000);
    const rootPage = await browser.newPage();
    await signInPage(rootPage, ROOT_USERNAME, ROOT_PASSWORD);
    g = await orderGround(rootPage, "FD");
    ground.username = `e2efdown${g.suffix}`;
    ground.csUsername = `e2efdcs${g.suffix}`;
    ground.whUsername = `e2efdwadm${g.suffix}`;

    const person = async (teamId: string, username: string, role: string, name: string) =>
      String(
        (await api(rootPage, "user.v1.UserService/CreateUser", { teamId, username, password: PASSWORD, name: `FD ${name} ${g.suffix}`, role }))
          .user.id,
      );
    const ownerId = await person(g.sellerId, ground.username, "ROLE_SELLING_OWNER", "owner");
    await api(rootPage, "selling.v1.ShopService/ShopUserAdd", { teamId: g.sellerId, shopId: g.shopId, userId: ownerId });
    await person(g.sellerId, ground.csUsername, "ROLE_SELLING_CS", "cs");
    await person(g.warehouseId, ground.whUsername, "ROLE_WAREHOUSE_ADMIN", "warehouse admin");

    // The courier the app maps the platform's text to — JNE, seeded in every database.
    const channels = (await api(rootPage, "shipment.v1.ShipmentChannelService/ShipmentChannelList", {
      dataRequest: ["SHIPMENT_CHANNEL_LIST_DATA_TYPE_CHANNEL"],
      page: { page: 1, limit: 100 },
    })) as { items: { channel?: { mapData: Record<string, { code: string }> } }[] };
    const map = channels.items.find((item) => item.channel)?.channel?.mapData ?? {};
    const jne = Object.entries(map).find(([, channel]) => channel.code === "jne");
    if (!jne) throw new Error("the seeded courier jne is not in the catalogue");
    ground.courier = jne[0];
    await rootPage.close();

    token.owner = await tokenOf(ground.username, PASSWORD);
    token.cs = await tokenOf(ground.csUsername, PASSWORD);
    token.whAdmin = await tokenOf(ground.whUsername, PASSWORD);
  });

  // What the extension's Kirim pushes, then the order placed FROM that draft by its author — the order takes the
  // breakdown from the draft (#495), and Order Placed carries it to settlement (#497).
  async function place(key: keyof typeof PAID, breakdown?: Breakdown): Promise<string> {
    const externalId = ref(key);
    const createdAt = String(Math.floor(Date.now() / 1000) - 60);
    const pushed = await ok(token.owner, "selling.v1.OrderDraftService/OrderDraftPush", {
      teamId: g.sellerId,
      source: "e2e-shopee-extension",
      externalId,
      shopId: g.shopId,
      warehouseId: g.warehouseId,
      customerName: `E2E FD Buyer ${externalId}`,
      customerPhone: `0813${g.suffix}8`,
      shipmentChannelId: ground.courier,
      platformCreatedAtUnix: createdAt,
      platformTotal: PAID[key],
      items: [{ externalSku: `MP-FD-${externalId}`, externalName: "Kaos FD Putih M", quantity: 1, unitPrice: PAID[key] }],
      ...(breakdown ? { incomeBreakdown: breakdown } : {}),
    });
    expect(pushed.created).toBe(true);
    const placed = await ok(token.owner, "selling.v1.OrderService/OrderCreate", {
      idempotencyKey: `e2e-fd-${externalId}`,
      shipmentChannelId: ground.courier,
      teamId: g.sellerId,
      shopId: g.shopId,
      warehouseId: g.warehouseId,
      customerName: `E2E FD Buyer ${externalId}`,
      platformTotal: PAID[key],
      platformCreatedAtUnix: createdAt,
      orderExternalRefId: externalId,
      items: [{ productId: g.productId, productCode: g.code, name: g.productName, quantity: 1 }],
      orderDraftId: String(pushed.draft.id),
    });
    expect(Boolean(placed.order.incomeBreakdown), "the order kept its draft's breakdown — or has none").toBe(Boolean(breakdown));
    // The figures the order froze: no goods cost (HPP 0), the warehouse's floor as its fee (Biaya gudang).
    expect(Number(placed.order.goodsCost ?? 0), "the order's goods cost").toBe(0);
    expect(Number(placed.order.warehouseFee), "the order's warehouse fee").toBe(FEE);

    return String(placed.order.id);
  }

  /** S's Laba Rugi this month, once it stands as `current` (last month: the team did not exist). */
  const thisMonth = (current: Record<string, number>) =>
    settled(token.owner, INCOME, g.sellerId, "GROUP_TYPE_MONTHLY", THIS_MONTH.from, { current, previous: NOTHING });

  /** SettlementDeductionTotal of S over [from, to], as `who` — answered 200: its raw JSON body. */
  async function deductions(who: string, from: string, to: string) {
    const res = await send(who, DEDUCTIONS, { teamId: g.sellerId, from, to });
    expect(res.status, `${DEDUCTIONS} ${from}..${to} → ${JSON.stringify(res.json)}`).toBe(200);

    return res.json;
  }
  const figure = (json: Record<string, unknown>) => Number(json.deductionTotal ?? 0);

  // ── #505: the Neraca, and the Belum cair read behind its Piutang marketplace ──
  const AWAITING = "settlement.v1.SettlementService/OrderSettlementAwaitingAsOf";
  const NO_NERACA = amountsOf(SELLING_NERACA, {});
  /**
   * S's Neraca when the orders not paid out will bring `piutang`, the team owes its warehouse `fees` and the period's
   * Laba bersih is `laba` — no Kas, no stock value, nothing else booked on the FD seat. The sides meet: Selisih 0.
   */
  const neraca = (piutang: number, fees: number, laba: number) =>
    amountsOf(SELLING_NERACA, {
      PIUTANG_MARKETPLACE: piutang,
      JUMLAH_ASET: piutang,
      UTANG_ANTAR_TIM: fees,
      JUMLAH_KEWAJIBAN: fees,
      LABA_PERIODE_INI: laba,
      JUMLAH_EKUITAS: laba,
      SELISIH: 0,
      JUMLAH_KEWAJIBAN_EKUITAS: fees + laba,
    });
  /** S's Neraca at this month's end, once it stands as `current` (last month's end: the team did not exist). */
  const thisMonthsNeraca = (current: Record<string, number>) =>
    settled(token.owner, BALANCE, g.sellerId, "GROUP_TYPE_MONTHLY", THIS_MONTH.from, { current, previous: NO_NERACA });

  /** OrderSettlementAwaitingAsOf of S at `day`'s end, polled until its RAW JSON body is `want` (the events carry it in). */
  async function awaitingAt(day: string, want: Record<string, number>) {
    await expect
      .poll(
        async () => {
          const res = await send(token.owner, AWAITING, { teamId: g.sellerId, day });
          return { status: res.status, body: res.json };
        },
        { timeout: 60_000, intervals: [1_000, 2_000, 3_000], message: `${AWAITING} as of ${day}` },
      )
      .toEqual({ status: 200, body: want });
  }
  /** The Belum cair tab's own two totals, now — the as-of read's twin at today; a +0 is left out, as on the wire. */
  async function awaitingTab(): Promise<Record<string, number>> {
    const json = await ok(token.owner, "settlement.v1.SettlementService/OrderSettlementList", {
      teamId: g.sellerId,
      filter: { tab: "ORDER_SETTLEMENT_LIST_TAB_AWAITING" },
      dataRequest: ["ORDER_SETTLEMENT_LIST_DATA_TYPE_SETTLEMENT"],
      page: { page: 1, limit: 50 },
    });
    const twin: Record<string, number> = {};
    for (const key of ["totalInitialTotal", "totalDeductionTotal"]) if (key in json) twin[key] = json[key];

    return twin;
  }

  /**
   * Waits until the order's own settlement rows hold its `want` create deductions. Settlement posts each line of the
   * breakdown as its own row, one post after another (#497's OrderSaleHandler), so for a moment an order can hold
   * only some of them; a breakdown that nets to nothing (Z) leaves no figure to poll on — the Neraca reads the same
   * before its deductions land and after — so a read of the tab right after it could catch one line in and not the
   * other (a 6-worker full run did: the tab answered `"totalDeductionTotal": 2000`).
   */
  async function deductionRowsPosted(orderId: string, want: number) {
    await expect
      .poll(
        async () => {
          // 404 not_found until the sale's own row opens the order's account (the event is still on its way).
          const res = await send(token.owner, "settlement.v1.SettlementService/OrderSettlementDetail", { teamId: g.sellerId, orderId });
          if (res.status !== 200) return `${res.status} ${JSON.stringify(res.json)}`;

          return ((res.json.entries ?? []) as { settlementType?: string }[]).filter((e) => e.settlementType === "SETTLEMENT_TYPE_DEDUCTION").length;
        },
        { timeout: 60_000, intervals: [500, 1_000, 2_000], message: `order ${orderId}'s create deduction rows` },
      )
      .toBe(want);
  }

  test("selling:owner places D carrying its breakdown — Penjualan takes its subtotal and Biaya marketplace the Rp 12.000,5 the marketplace keeps", async () => {
    ground.d = await place("d", BREAKDOWN_D);
    const s = await thisMonth(after(SUB_TOTAL, -kept(BREAKDOWN_D), FEE));

    await test.step("regression: Penjualan is the subtotal Rp 100.000, never what the buyer paid; Biaya marketplace Rp 12.000,5 — to the half rupiah (#504)", async () => {
      expect(s.current.amounts.PENJUALAN).toBe(SUB_TOTAL);
      expect(s.current.amounts.BIAYA_MARKETPLACE).toBe(12_000.5);
      expect(s.current.amounts.PENJUALAN - s.current.amounts.BIAYA_MARKETPLACE, "what the marketplace pays out").toBe(BREAKDOWN_D.total);
    });

    await test.step("regression: settlement serves the take as one figure in the marketplace's sign — SettlementDeductionTotal −Rp 12.000,5 this month (#504)", async () => {
      expect(figure(await deductions(token.owner, THIS_MONTH.from, THIS_MONTH.to))).toBe(kept(BREAKDOWN_D));
    });

    await test.step("regression: the Neraca's Piutang marketplace is what the marketplace will pay for D — Rp 87.999,5, never its subtotal — and the sides meet: Utang antar tim Rp 1.500 + Laba periode ini Rp 86.499,5, Selisih 0 (#505)", async () => {
      const n = await thisMonthsNeraca(neraca(BREAKDOWN_D.total, FEE, BREAKDOWN_D.total - FEE));
      expect(n.current.amounts.PIUTANG_MARKETPLACE).toBe(87_999.5);
      expect(n.current.amounts.SELISIH).toBe(0);
    });

    await test.step("regression: the Belum cair read as of today carries both sums — Rp 100.000 sold, −Rp 12.000,5 deducted — the tab's own totals; as of yesterday, nothing (#505)", async () => {
      const both = { totalInitialTotal: SUB_TOTAL, totalDeductionTotal: kept(BREAKDOWN_D) };
      await awaitingAt(TODAY, both);
      expect(await awaitingTab(), "the Belum cair tab's totals, now").toEqual(both);
      await awaitingAt(YESTERDAY, {});
    });
  });

  test("selling:owner cancels D — its sale and its deductions both leave the Laba Rugi", async () => {
    await ok(token.owner, "selling.v1.OrderService/OrderCancel", { teamId: g.sellerId, orderId: ground.d });
    await thisMonth(NOTHING);

    await test.step("regression: an order placed and cancelled in the month adds nothing — Penjualan, Biaya marketplace and Laba bersih all 0 (#504)", async () => {
      const s = await read(token.owner, INCOME, g.sellerId, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
      expect([s.current.amounts.PENJUALAN, s.current.amounts.BIAYA_MARKETPLACE, s.current.amounts.LABA_BERSIH]).toEqual([0, 0, 0]);
    });

    await test.step("regression: SettlementDeductionTotal answers 0 — never −0 — when the month's only deductions were reversed (#504)", async () => {
      const json = await deductions(token.owner, THIS_MONTH.from, THIS_MONTH.to);
      // proto3 JSON leaves a +0 out; a −0 would be written `"deductionTotal": -0` (and drawn "-0").
      expect(json).toEqual({});
      expect(Object.is(Number(json.deductionTotal ?? 0), -0)).toBe(false);
    });

    await test.step("regression: with D cancelled nothing awaits — the Neraca holds nothing, and the Belum cair read and its tab answer nothing as of today (#505)", async () => {
      await thisMonthsNeraca(NO_NERACA);
      await awaitingAt(TODAY, {});
      expect(await awaitingTab(), "the Belum cair tab's totals, now").toEqual({});
    });
  });

  test("selling:owner places C carrying its breakdown — Penjualan less Biaya marketplace is the Rp 88.000 the marketplace pays out", async () => {
    ground.c = await place("c", BREAKDOWN_C);
    const want = after(SUB_TOTAL, -kept(BREAKDOWN_C), FEE);
    const s = await thisMonth(want);

    await test.step("regression: Penjualan Rp 100.000 − Biaya marketplace Rp 12.000 = Rp 88.000, the breakdown's total — the zero line takes nothing (#504)", async () => {
      expect(s.current.amounts.PENJUALAN).toBe(SUB_TOTAL);
      expect(s.current.amounts.BIAYA_MARKETPLACE).toBe(12_000);
      expect(s.current.amounts.PENJUALAN - s.current.amounts.BIAYA_MARKETPLACE).toBe(BREAKDOWN_C.total);
      // …and Laba bersih is that payout less the warehouse's fee: 88.000 − 1.500.
      expect(s.current.amounts.LABA_BERSIH).toBe(BREAKDOWN_C.total - FEE);
    });

    await test.step("regression: by DAY — today's Laba Rugi is the same, yesterday's holds nothing (#504)", async () => {
      const day = await read(token.owner, INCOME, g.sellerId, "GROUP_TYPE_DAILY", TODAY);
      expect([day.current.from, day.current.to]).toEqual([TODAY, TODAY]);
      expect(day.current.amounts).toEqual(want);
      expect(day.previous.amounts).toEqual(NOTHING);
    });

    await test.step("regression: by YEAR — this year's Laba Rugi is the same, last year's holds nothing (#504)", async () => {
      const year = await read(token.owner, INCOME, g.sellerId, "GROUP_TYPE_YEARLY", `${Y}-01-01`);
      expect(year.current.amounts).toEqual(want);
      expect(year.previous.amounts).toEqual(NOTHING);
    });

    await test.step("regression: the Neraca's Laba periode ini follows — the month's Laba bersih Rp 86.500 (#504)", async () => {
      const balance = await read(token.owner, BALANCE, g.sellerId, "GROUP_TYPE_MONTHLY", THIS_MONTH.from);
      expect(balance.current.amounts.LABA_PERIODE_INI).toBe(BREAKDOWN_C.total - FEE);
    });

    await test.step("regression: SettlementDeductionTotal −Rp 12.000 over the month and over today; 0 over a window ending yesterday (#504)", async () => {
      expect(figure(await deductions(token.owner, THIS_MONTH.from, THIS_MONTH.to))).toBe(kept(BREAKDOWN_C));
      expect(figure(await deductions(token.owner, TODAY, TODAY))).toBe(kept(BREAKDOWN_C));
      expect(await deductions(token.owner, LAST_MONTH.from, YESTERDAY)).toEqual({});
    });

    const meets = neraca(BREAKDOWN_C.total, FEE, BREAKDOWN_C.total - FEE);
    await test.step("regression: the Neraca meets for C — Piutang marketplace Rp 88.000 (what the marketplace will pay, not the Rp 100.000 subtotal) = Utang antar tim Rp 1.500 + Laba periode ini Rp 86.500; Selisih 0 (#505)", async () => {
      const n = await thisMonthsNeraca(meets);
      expect(n.current.amounts.PIUTANG_MARKETPLACE).toBe(88_000);
      expect(n.current.amounts.SELISIH).toBe(0);
    });

    await test.step("regression: by DAY and by YEAR the Neraca at today's end is the same; yesterday's end and last year's end hold nothing (#505)", async () => {
      for (const [groupBy, from] of [
        ["GROUP_TYPE_DAILY", TODAY],
        ["GROUP_TYPE_YEARLY", `${Y}-01-01`],
      ] as const) {
        const n = await read(token.owner, BALANCE, g.sellerId, groupBy, from);
        expect(n.current.amounts, `${groupBy} — the period's end`).toEqual(meets);
        expect(n.previous.amounts, `${groupBy} — the period before`).toEqual(NO_NERACA);
      }
    });

    await test.step("regression: the Belum cair read as of today — Rp 100.000 sold, −Rp 12.000 deducted (the zero line adds nothing) — the tab's own totals; as of yesterday, nothing (#505)", async () => {
      const both = { totalInitialTotal: SUB_TOTAL, totalDeductionTotal: kept(BREAKDOWN_C) };
      await awaitingAt(TODAY, both);
      expect(await awaitingTab(), "the Belum cair tab's totals, now").toEqual(both);
      await awaitingAt(YESTERDAY, {});
    });
  });

  test("selling:owner places B with no breakdown — Penjualan takes what the buyer paid, Biaya marketplace keeps C's take alone", async () => {
    ground.b = await place("b");
    await thisMonth(after(SUB_TOTAL + PAID.b, -kept(BREAKDOWN_C), 2 * FEE));

    await test.step("regression: an order without a breakdown posts no deduction — SettlementDeductionTotal still −Rp 12.000 (#504)", async () => {
      expect(figure(await deductions(token.owner, THIS_MONTH.from, THIS_MONTH.to))).toBe(kept(BREAKDOWN_C));
    });

    await test.step("regression: an order without a breakdown counts at its sale, as before — Piutang marketplace Rp 88.000 + Rp 102.000 = Rp 190.000 = Utang antar tim Rp 3.000 + Laba periode ini Rp 187.000; Selisih 0 (#505)", async () => {
      const piutang = BREAKDOWN_C.total + PAID.b;
      const n = await thisMonthsNeraca(neraca(piutang, 2 * FEE, piutang - 2 * FEE));
      expect(n.current.amounts.PIUTANG_MARKETPLACE).toBe(190_000);
    });

    await test.step("regression: the Belum cair read as of today — Rp 202.000 sold, C's −Rp 12.000 deducted and nothing for B — the tab's own totals (#505)", async () => {
      const both = { totalInitialTotal: SUB_TOTAL + PAID.b, totalDeductionTotal: kept(BREAKDOWN_C) };
      await awaitingAt(TODAY, both);
      expect(await awaitingTab(), "the Belum cair tab's totals, now").toEqual(both);
    });
  });

  test("SettlementDeductionTotal — read by the settlement metrics' readers; refused for a warehouse, another team, no bearer and a window that is not one", async () => {
    const rootToken = await root();
    const month = { teamId: g.sellerId, from: THIS_MONTH.from, to: THIS_MONTH.to };

    await test.step("regression: the selling owner, its CS and root read S's figure alike — −Rp 12.000 (#504)", async () => {
      for (const [who, t] of [
        ["selling:owner", token.owner],
        ["selling:cs", token.cs],
        ["root:root", rootToken],
      ] as const) {
        expect(figure(await deductions(t, THIS_MONTH.from, THIS_MONTH.to)), who).toBe(kept(BREAKDOWN_C));
      }
    });

    await test.step("regression: refused (permission_denied) — the warehouse's admin on W and on S, S's owner on W (#504)", async () => {
      await refusedWith(token.whAdmin, DEDUCTIONS, { ...month, teamId: g.warehouseId }, 403, "permission_denied");
      await refusedWith(token.whAdmin, DEDUCTIONS, month, 403, "permission_denied");
      await refusedWith(token.owner, DEDUCTIONS, { ...month, teamId: g.warehouseId }, 403, "permission_denied");
    });

    await test.step("regression: no bearer → unauthenticated (#504)", async () => {
      await refusedWith(null, DEDUCTIONS, month, 401, "unauthenticated");
    });

    await test.step("regression: a window that is not one → invalid_argument — from after to, a day that does not exist, no to (#504)", async () => {
      await refusedWith(token.owner, DEDUCTIONS, { ...month, from: THIS_MONTH.to, to: THIS_MONTH.from }, 400, "invalid_argument");
      await refusedWith(token.owner, DEDUCTIONS, { ...month, to: "2026-02-31" }, 400, "invalid_argument");
      await refusedWith(token.owner, DEDUCTIONS, { teamId: g.sellerId, from: THIS_MONTH.from }, 400, "invalid_argument");
    });
  });

  test("selling:owner opens Financial Statements — the Laba Rugi draws Penjualan 202.000, Biaya marketplace 12.000 and Laba bersih 187.000", async ({
    page,
  }) => {
    await signInAs(page, ground.username, PASSWORD, g.sellerId);
    await page.goto("/financial-report");
    await expect(page.getByTestId("statement-laba-rugi")).toBeVisible({ timeout: 30_000 });

    await test.step("regression: this month's column — Penjualan 202.000, Biaya marketplace 12.000, Laba bersih 187.000 (#504)", async () => {
      await expect(page.getByTestId("statement-penjualan-current")).toHaveText("202.000", { timeout: 15_000 });
      await expect(page.getByTestId("statement-biayaMarketplace-current")).toHaveText("12.000");
      await expect(page.getByTestId("statement-biayaGudang-current")).toHaveText("3.000");
      await expect(page.getByTestId("statement-labaBersih-current")).toHaveText("187.000");
    });

    await test.step("regression: the Neraca tab — Piutang marketplace 190.000 (C at the Rp 88.000 it will bring), Laba periode ini 187.000; no Selisih line, the sides meet (#505)", async () => {
      await page.getByTestId("financial-report-tab-neraca").click();
      await expect(page.getByTestId("statement-neraca")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("statement-piutangMarketplace-current")).toHaveText("190.000", { timeout: 15_000 });
      await expect(page.getByTestId("statement-utangAntarTim-current")).toHaveText("3.000");
      await expect(page.getByTestId("statement-labaPeriodeIni-current")).toHaveText("187.000");
      await expect(page.getByTestId("statement-jumlahAset-current")).toHaveText("190.000");
      await expect(page.getByTestId("statement-row-selisih")).toHaveCount(0);
    });
  });

  test("selling:owner records C's payout — C leaves Belum cair, and its deductions leave Piutang marketplace with it", async () => {
    await ok(token.owner, "settlement.v1.SettlementWriteService/SettlementPost", {
      teamId: g.sellerId,
      orderId: ground.c,
      shopId: g.shopId,
      uniqueId: `e2e-fd-payout-c-${g.suffix}`,
      settlementType: "SETTLEMENT_TYPE_FUND",
      sourceType: "SOURCE_TYPE_MANUAL",
      change: BREAKDOWN_C.total,
      occurredOn: TODAY,
      note: "Dana cair",
    });

    await test.step("regression: only B awaits — the Belum cair read as of today answers its Rp 102.000 and no deduction, the tab's own totals (#505)", async () => {
      await awaitingAt(TODAY, { totalInitialTotal: PAID.b });
      expect(await awaitingTab(), "the Belum cair tab's totals, now").toEqual({ totalInitialTotal: PAID.b });
    });

    await test.step("regression: the Neraca's Piutang marketplace is B's Rp 102.000 alone (#505)", async () => {
      await expect
        .poll(async () => (await read(token.owner, BALANCE, g.sellerId, "GROUP_TYPE_MONTHLY", THIS_MONTH.from)).current.amounts.PIUTANG_MARKETPLACE, {
          timeout: 60_000,
          message: "Piutang marketplace at this month's end",
        })
        .toBe(PAID.b);
    });
  });

  test("selling:owner places Z, whose breakdown nets to nothing — Piutang marketplace takes it at its subtotal, and the Belum cair tab leaves its deductions out", async () => {
    ground.z = await place("z", BREAKDOWN_Z);
    await deductionRowsPosted(ground.z, BREAKDOWN_Z.deductions.length);

    await test.step("regression: the Neraca's Piutang marketplace takes Z at its Rp 100.000 — B's Rp 102.000 + Z's = Rp 202.000 (#505)", async () => {
      await expect
        .poll(async () => (await read(token.owner, BALANCE, g.sellerId, "GROUP_TYPE_MONTHLY", THIS_MONTH.from)).current.amounts.PIUTANG_MARKETPLACE, {
          timeout: 60_000,
          message: "Piutang marketplace at this month's end",
        })
        .toBe(PAID.b + SUB_TOTAL);
    });

    await test.step("regression: the Belum cair tab now — Rp 202.000 sold, its deductions' total left out: +0 (#505)", async () => {
      expect(await awaitingTab(), "the Belum cair tab's totals, now").toEqual({ totalInitialTotal: PAID.b + SUB_TOTAL });
    });
  });

  // With B (no breakdown) and Z (deductions netting to nothing) awaiting, the as-of read once answered
  // `"totalDeductionTotal": -0` while the tab it is the twin of leaves it out: its per-order lookup wrote
  // `-SUM(ded.change)`, and in Postgres −(+0) is −0 for a double — B's lookup is NULL, so the outer SUM kept Z's −0
  // (backend/services/settlement_service/settlement_v1/settlement_awaiting_as_of.go, `awaitingDeductionsAsOf`). #505's
  // rework writes `0 - SUM(ded.change)`, as the projection's own column (settlement migration 00016).
  test("selling:owner reads the Belum cair read as of today with B and Z awaiting — Rp 202.000 sold and no deduction: 0, never −0, as the tab", async () => {
    await test.step("regression: B and Z await — the Belum cair read as of today answers Rp 202.000 sold and leaves the deductions out (+0, never −0), as the tab does (#505)", async () => {
      // proto3 JSON leaves a +0 out; a −0 would be written `"totalDeductionTotal": -0`.
      await awaitingAt(TODAY, { totalInitialTotal: PAID.b + SUB_TOTAL });
    });
  });
});
