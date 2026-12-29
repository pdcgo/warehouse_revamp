package main

import (
	"context"
	"errors"
	"testing"
	"time"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_period"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	financial_report_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	team_v1 "github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
)

// THE FINANCIAL REPORT'S SEAMS, one adapter at a time (financial_report_deps.go), on fakes of the owning handlers — no
// database but the team's. Each adapter is pinned on three things:
//
//   - the request it builds is one the handler's OWN rules accept — protovalidate on the exact message, since a handler
//     called in-process gets no validation interceptor;
//   - it CARRIES: each field of the answer lands on its own port field, unchanged in sign (every value distinct, so a
//     swap or a flip shows), and a span-capped source is chunked — flows summed, a position from the last chunk;
//   - a handler's error comes back as it is, never a zero.

// frsTeam is the team every fake is asked about.
const frsTeam uint64 = 9_450_201

// frsLong is Laba ditahan's kind of window: the books' start to a period's eve — seven calendar years.
var frsLong = financial_report_v1.Window{From: financial_report_v1.BooksStart, To: "2026-10-31"}

// frsLongChunks is frsLong cut into ≤ 1-year chunks, as every analytic metric is asked.
var frsLongChunks = []financial_report_v1.Window{
	{From: "2020-01-01", To: "2020-12-31"},
	{From: "2021-01-01", To: "2021-12-31"},
	{From: "2022-01-01", To: "2022-12-31"},
	{From: "2023-01-01", To: "2023-12-31"},
	{From: "2024-01-01", To: "2024-12-31"},
	{From: "2025-01-01", To: "2025-12-31"},
	{From: "2026-01-01", To: "2026-10-31"},
}

var errFrsSource = connect.NewError(connect.CodeUnavailable, errors.New("the owning service is down"))

// frsValid fails the test when the owning handler's rules would refuse the request.
func frsValid(t *testing.T, msg proto.Message) {
	t.Helper()

	err := protovalidate.Validate(msg)
	if err != nil {
		t.Fatalf("the adapter builds a request the handler's own rules refuse: %v\n%v", err, msg)
	}
}

// frsSameError fails the test unless the adapter returned the handler's error itself.
func frsSameError(t *testing.T, err error) {
	t.Helper()

	if !errors.Is(err, errFrsSource) || connect.CodeOf(err) != connect.CodeUnavailable {
		t.Fatalf("err = %v, want the handler's own Unavailable passed through", err)
	}
}

// frsDay parses a test day.
func frsDay(t *testing.T, day string) time.Time {
	t.Helper()

	parsed, err := time.Parse(time.DateOnly, day)
	if err != nil {
		t.Fatalf("%q: %v", day, err)
	}

	return parsed
}

// The chunks: contiguous, in order, covering the window exactly, each within its source's cap — a metric's 366 days,
// ExpenseDaily's / LiabilityDaily's 20 years — and a window that is not one is passed whole for the handler to refuse.
func TestFinancialReportDeps_ChunksKeepEachSourcesCap(t *testing.T) {
	cases := []struct {
		name   string
		window financial_report_v1.Window
		years  int
		want   []financial_report_v1.Window
	}{
		{"the long window, a year at a time", frsLong, frMetricYears, frsLongChunks},
		{"a month is one chunk", financial_report_v1.Window{From: "2026-02-01", To: "2026-02-28"}, frMetricYears,
			[]financial_report_v1.Window{{From: "2026-02-01", To: "2026-02-28"}}},
		{"a leap year is one chunk of 366 days", financial_report_v1.Window{From: "2024-01-01", To: "2024-12-31"}, frMetricYears,
			[]financial_report_v1.Window{{From: "2024-01-01", To: "2024-12-31"}}},
		{"a window across New Year splits at it", financial_report_v1.Window{From: "2024-03-15", To: "2025-02-10"}, frMetricYears,
			[]financial_report_v1.Window{{From: "2024-03-15", To: "2024-12-31"}, {From: "2025-01-01", To: "2025-02-10"}}},
		{"the long window at the yearly grain is one call", frsLong, frDailyYears, []financial_report_v1.Window{frsLong}},
		{"past 20 years the yearly grain splits", financial_report_v1.Window{From: "2020-01-01", To: "2045-06-30"}, frDailyYears,
			[]financial_report_v1.Window{{From: "2020-01-01", To: "2039-12-31"}, {From: "2040-01-01", To: "2045-06-30"}}},
		{"a backwards window is passed whole", financial_report_v1.Window{From: "2026-03-01", To: "2026-02-28"}, frMetricYears,
			[]financial_report_v1.Window{{From: "2026-03-01", To: "2026-02-28"}}},
		{"a window that is not two days is passed whole", financial_report_v1.Window{From: "2026-02-31", To: "2026-03-01"}, frMetricYears,
			[]financial_report_v1.Window{{From: "2026-02-31", To: "2026-03-01"}}},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := frChunks(tc.window, tc.years)

			if len(got) != len(tc.want) {
				t.Fatalf("chunks = %v, want %v", got, tc.want)
			}

			for i := range got {
				if got[i] != tc.want[i] {
					t.Fatalf("chunk %d = %v, want %v (all: %v)", i, got[i], tc.want[i], got)
				}
			}
		})
	}

	// Every chunk of every well-formed case keeps its source's cap.
	for _, w := range frChunks(financial_report_v1.Window{From: "2020-01-01", To: "2045-06-30"}, frMetricYears) {
		err := san_metric.CheckRange(frsDay(t, w.From), frsDay(t, w.To))
		if err != nil {
			t.Fatalf("metric chunk %v: %v", w, err)
		}
	}

	for _, w := range frChunks(financial_report_v1.Window{From: "2020-01-01", To: "2075-06-30"}, frDailyYears) {
		err := san_period.CheckSpan(frsDay(t, w.From), frsDay(t, w.To), san_period.Year)
		if err != nil {
			t.Fatalf("yearly chunk %v: %v", w, err)
		}
	}
}

// ── settlement ───────────────────────────────────────────────────────────────────────────────────────────────────────

type frsSettlement struct {
	t            *testing.T
	err          error
	deductionErr error
	metric       []*settlementv1.MetricDataRequest
	deductions   []*settlementv1.SettlementDeductionTotalRequest
	awaiting     []*settlementv1.OrderSettlementAwaitingAsOfRequest
}

func (f *frsSettlement) MetricData(_ context.Context, req *connect.Request[settlementv1.MetricDataRequest]) (*connect.Response[settlementv1.MetricDataResponse], error) {
	frsValid(f.t, req.Msg)
	f.metric = append(f.metric, req.Msg)

	if f.err != nil {
		return nil, f.err
	}

	// Each chunk answers the same figures — every field its own value, a fee kept NEGATIVE as settlement signs it.
	return connect.NewResponse(&settlementv1.MetricDataResponse{MetricDatas: []*settlementv1.MetricData{
		{M: &settlementv1.MetricData_SettlementSummary{SettlementSummary: &settlementv1.SettlementMetric{Sales: 1_000}}},
		{M: &settlementv1.MetricData_TypesSummary{TypesSummary: &settlementv1.SettlementTypeMetric{
			ExternalAdsFee: -1, AffiliateFee: -2, MarketplaceAdjustment: -3, ShipmentAdjustment: -4, LogisticReimbursement: 5,
			PlatformReimbursement: 6, MarketplaceProgram: 7, Other: -8, SystemAdjustment: -9, Fund: 100,
		}}},
	}}), nil
}

func (f *frsSettlement) SettlementDeductionTotal(_ context.Context, req *connect.Request[settlementv1.SettlementDeductionTotalRequest]) (*connect.Response[settlementv1.SettlementDeductionTotalResponse], error) {
	frsValid(f.t, req.Msg)
	f.deductions = append(f.deductions, req.Msg)

	if f.err != nil {
		return nil, f.err
	}

	if f.deductionErr != nil {
		return nil, f.deductionErr
	}

	// In the marketplace's sign, as settlement answers it: what it keeps is NEGATIVE.
	return connect.NewResponse(&settlementv1.SettlementDeductionTotalResponse{DeductionTotal: -77}), nil
}

func (f *frsSettlement) OrderSettlementAwaitingAsOf(_ context.Context, req *connect.Request[settlementv1.OrderSettlementAwaitingAsOfRequest]) (*connect.Response[settlementv1.OrderSettlementAwaitingAsOfResponse], error) {
	frsValid(f.t, req.Msg)
	f.awaiting = append(f.awaiting, req.Msg)

	if f.err != nil {
		return nil, f.err
	}

	return connect.NewResponse(&settlementv1.OrderSettlementAwaitingAsOfResponse{TotalInitialTotal: 42_000, TotalDeductionTotal: -5_000}), nil
}

func TestFinancialReportDeps_Settlement(t *testing.T) {
	ctx := context.Background()

	t.Run("the summary: a year at a time, every field summed onto its own port field, signed as settlement signs it", func(t *testing.T) {
		fake := &frsSettlement{t: t}
		adapter := &financialReportSettlement{settlement: fake}

		got, err := adapter.SettlementSummary(ctx, frsTeam, frsLong)
		if err != nil {
			t.Fatalf("SettlementSummary: %v", err)
		}

		want := financial_report_v1.SettlementSummary{
			Sales: 7_000, ExternalAdsFee: -7, AffiliateFee: -14, MarketplaceAdjustment: -21, ShipmentAdjustment: -28,
			LogisticReimbursement: 35, PlatformReimbursement: 42, MarketplaceProgram: 49, Other: -56, SystemAdjustment: -63,
			// Asked once, never summed per chunk: −77, not 7 × −77.
			OrderCreateDeduction: -77,
		}
		if got != want {
			t.Fatalf("summary = %+v\nwant      %+v", got, want)
		}

		if len(fake.metric) != len(frsLongChunks) {
			t.Fatalf("asked %d times, want one per chunk (%d)", len(fake.metric), len(frsLongChunks))
		}

		for i, req := range fake.metric {
			r := req.GetFilters()[0].GetDateRangeFilter()
			if req.GetTeamId() != frsTeam || r.GetDateMin() != frsLongChunks[i].From || r.GetDateMax() != frsLongChunks[i].To {
				t.Fatalf("request %d = team %d %s..%s, want team %d %v", i, req.GetTeamId(), r.GetDateMin(), r.GetDateMax(), frsTeam, frsLongChunks[i])
			}
		}

		// The create deductions: ONE call over the whole window — the read has no span cap.
		if len(fake.deductions) != 1 {
			t.Fatalf("deductions asked %d times, want once over the whole window", len(fake.deductions))
		}

		if req := fake.deductions[0]; req.GetTeamId() != frsTeam || req.GetFrom() != frsLong.From || req.GetTo() != frsLong.To {
			t.Fatalf("deductions request = %v, want team %d %v", req, frsTeam, frsLong)
		}
	})

	t.Run("Belum cair: the day and the team carried, both totals as answered", func(t *testing.T) {
		fake := &frsSettlement{t: t}
		adapter := &financialReportSettlement{settlement: fake}

		// The deductions carried in settlement's sign, never netted here — lines.go sums them (#505).
		got, err := adapter.OrderSettlementAwaitingAsOf(ctx, frsTeam, "2026-11-30")
		if err != nil || got.TotalInitialTotal != 42_000 || got.TotalDeductionTotal != -5_000 {
			t.Fatalf("awaiting = %+v, %v — want 42000 and −5000", got, err)
		}

		if req := fake.awaiting[0]; req.GetTeamId() != frsTeam || req.GetDay() != "2026-11-30" {
			t.Fatalf("request = %v", req)
		}
	})

	t.Run("an error is passed through, never a zero", func(t *testing.T) {
		adapter := &financialReportSettlement{settlement: &frsSettlement{t: t, err: errFrsSource}}

		_, err := adapter.SettlementSummary(ctx, frsTeam, frsLong)
		frsSameError(t, err)

		_, err = adapter.OrderSettlementAwaitingAsOf(ctx, frsTeam, "2026-11-30")
		frsSameError(t, err)

		// The metric answered, the deductions failed: the summary fails whole — never the metric's figures with a 0.
		adapter = &financialReportSettlement{settlement: &frsSettlement{t: t, deductionErr: errFrsSource}}

		got, err := adapter.SettlementSummary(ctx, frsTeam, frsLong)
		frsSameError(t, err)

		if got != (financial_report_v1.SettlementSummary{}) {
			t.Fatalf("summary on a failed deductions read = %+v, want the zero value with the error", got)
		}
	})
}

// ── expense ──────────────────────────────────────────────────────────────────────────────────────────────────────────

type frsExpense struct {
	t    *testing.T
	err  error
	asks []*expensev1.ExpenseDailyRequest
}

func (f *frsExpense) ExpenseDaily(_ context.Context, req *connect.Request[expensev1.ExpenseDailyRequest]) (*connect.Response[expensev1.ExpenseDailyResponse], error) {
	frsValid(f.t, req.Msg)
	f.asks = append(f.asks, req.Msg)

	if f.err != nil {
		return nil, f.err
	}

	return connect.NewResponse(&expensev1.ExpenseDailyResponse{Totals: &expensev1.ExpenseTotals{
		ByKind:   map[int32]float64{1: 10, 4: -3},
		ByType:   map[int32]float64{14: -5, 15: 2},
		MoneyIn:  5,
		Total:    999,
		Spending: 888,
		Capital:  777,
	}}), nil
}

func TestFinancialReportDeps_Expense(t *testing.T) {
	ctx := context.Background()

	t.Run("the long window is one yearly call, the totals carried as expense signs them", func(t *testing.T) {
		fake := &frsExpense{t: t}

		got, err := (&financialReportExpense{expense: fake}).ExpenseDaily(ctx, frsTeam, frsLong)
		if err != nil {
			t.Fatalf("ExpenseDaily: %v", err)
		}

		if len(fake.asks) != 1 {
			t.Fatalf("asked %d times, want once", len(fake.asks))
		}

		req := fake.asks[0]
		if req.GetTeamId() != frsTeam || req.GetFilter().GetFrom() != frsLong.From || req.GetFilter().GetTo() != frsLong.To ||
			req.GetGroupBy() != analytic_basev1.GroupType_GROUP_TYPE_YEARLY || req.GetFilter().GetKind() != 0 || req.GetFilter().GetShopId() != 0 {
			t.Fatalf("request = %v, want the team, the window, YEARLY, every kind and shop", req)
		}

		if got.ByKind[1] != 10 || got.ByKind[4] != -3 || got.ByType[14] != -5 || got.ByType[15] != 2 || got.MoneyIn != 5 ||
			len(got.ByKind) != 2 || len(got.ByType) != 2 {
			t.Fatalf("totals = %+v, want the answer carried", got)
		}
	})

	t.Run("past 20 years: two calls, the maps summed key by key", func(t *testing.T) {
		fake := &frsExpense{t: t}

		got, err := (&financialReportExpense{expense: fake}).ExpenseDaily(ctx, frsTeam, financial_report_v1.Window{From: "2020-01-01", To: "2045-06-30"})
		if err != nil {
			t.Fatalf("ExpenseDaily: %v", err)
		}

		if len(fake.asks) != 2 || got.ByKind[1] != 20 || got.ByKind[4] != -6 || got.ByType[14] != -10 || got.ByType[15] != 4 || got.MoneyIn != 10 {
			t.Fatalf("%d calls, totals %+v — want 2, every figure doubled", len(fake.asks), got)
		}
	})

	t.Run("an error is passed through", func(t *testing.T) {
		_, err := (&financialReportExpense{expense: &frsExpense{t: t, err: errFrsSource}}).ExpenseDaily(ctx, frsTeam, frsLong)
		frsSameError(t, err)
	})
}

// ── liability ────────────────────────────────────────────────────────────────────────────────────────────────────────

type frsLiability struct {
	t         *testing.T
	err       error
	daily     []*liabilityv1.LiabilityDailyRequest
	positions []*liabilityv1.LiabilityPositionAsOfRequest
}

func (f *frsLiability) LiabilityDaily(_ context.Context, req *connect.Request[liabilityv1.LiabilityDailyRequest]) (*connect.Response[liabilityv1.LiabilityDailyResponse], error) {
	frsValid(f.t, req.Msg)
	f.daily = append(f.daily, req.Msg)

	if f.err != nil {
		return nil, f.err
	}

	return connect.NewResponse(&liabilityv1.LiabilityDailyResponse{Totals: &liabilityv1.LiabilityDailyTotals{
		BySource: map[int32]float64{2: -1_000, 9: -300},
		Net:      -1_300,
	}}), nil
}

func (f *frsLiability) LiabilityPositionAsOf(_ context.Context, req *connect.Request[liabilityv1.LiabilityPositionAsOfRequest]) (*connect.Response[liabilityv1.LiabilityPositionAsOfResponse], error) {
	frsValid(f.t, req.Msg)
	f.positions = append(f.positions, req.Msg)

	if f.err != nil {
		return nil, f.err
	}

	return connect.NewResponse(&liabilityv1.LiabilityPositionAsOfResponse{TotalReceivable: 700, TotalPayable: 400}), nil
}

func TestFinancialReportDeps_Liability(t *testing.T) {
	ctx := context.Background()

	t.Run("the legs by source: yearly, every counterparty, signed as the ledger signs them", func(t *testing.T) {
		fake := &frsLiability{t: t}

		got, err := (&financialReportLiability{liability: fake}).LiabilityDaily(ctx, frsTeam, frsLong)
		if err != nil {
			t.Fatalf("LiabilityDaily: %v", err)
		}

		req := fake.daily[0]
		if len(fake.daily) != 1 || req.GetTeamId() != frsTeam || req.GetFilter().GetFrom() != frsLong.From ||
			req.GetFilter().GetTo() != frsLong.To || req.GetFilter().GetCounterpartyId() != 0 ||
			req.GetGroupBy() != analytic_basev1.GroupType_GROUP_TYPE_YEARLY {
			t.Fatalf("requests = %v", fake.daily)
		}

		if got.BySource[2] != -1_000 || got.BySource[9] != -300 || len(got.BySource) != 2 {
			t.Fatalf("by source = %v", got.BySource)
		}

		got, err = (&financialReportLiability{liability: fake}).LiabilityDaily(ctx, frsTeam, financial_report_v1.Window{From: "2020-01-01", To: "2045-06-30"})
		if err != nil || got.BySource[2] != -2_000 || got.BySource[9] != -600 {
			t.Fatalf("past 20 years: %v, %v — want each source summed over two calls", got.BySource, err)
		}
	})

	t.Run("the positions at a day's end, both carried as positive magnitudes", func(t *testing.T) {
		fake := &frsLiability{t: t}

		got, err := (&financialReportLiability{liability: fake}).LiabilityPositionAsOf(ctx, frsTeam, "2026-12-31")
		if err != nil || got.TotalReceivable != 700 || got.TotalPayable != 400 {
			t.Fatalf("position = %+v, %v", got, err)
		}

		if req := fake.positions[0]; req.GetTeamId() != frsTeam || req.GetDay() != "2026-12-31" {
			t.Fatalf("request = %v", req)
		}
	})

	t.Run("an error is passed through", func(t *testing.T) {
		adapter := &financialReportLiability{liability: &frsLiability{t: t, err: errFrsSource}}

		_, err := adapter.LiabilityDaily(ctx, frsTeam, frsLong)
		frsSameError(t, err)

		_, err = adapter.LiabilityPositionAsOf(ctx, frsTeam, "2026-12-31")
		frsSameError(t, err)
	})
}

// ── selling (orders) ─────────────────────────────────────────────────────────────────────────────────────────────────

type frsOrders struct {
	t    *testing.T
	err  error
	asks []*sellingv1.OrderGoodsCostTotalRequest
}

func (f *frsOrders) OrderGoodsCostTotal(_ context.Context, req *connect.Request[sellingv1.OrderGoodsCostTotalRequest]) (*connect.Response[sellingv1.OrderGoodsCostTotalResponse], error) {
	frsValid(f.t, req.Msg)
	f.asks = append(f.asks, req.Msg)

	if f.err != nil {
		return nil, f.err
	}

	return connect.NewResponse(&sellingv1.OrderGoodsCostTotalResponse{
		CreatedGoodsCost: 300_000, CancelGoodsCost: 40_000, ReturnArrivedGoodsCost: 7_000,
	}), nil
}

func TestFinancialReportDeps_Orders(t *testing.T) {
	ctx := context.Background()

	t.Run("one call for the whole long window — the read has no span cap — each goods sum on its own field", func(t *testing.T) {
		fake := &frsOrders{t: t}

		got, err := (&financialReportOrders{orders: fake}).OrderGoods(ctx, frsTeam, frsLong)
		if err != nil {
			t.Fatalf("OrderGoods: %v", err)
		}

		want := financial_report_v1.OrderGoods{Created: 300_000, Cancelled: 40_000, ReturnArrived: 7_000}
		if got != want {
			t.Fatalf("goods = %+v, want %+v", got, want)
		}

		if req := fake.asks[0]; len(fake.asks) != 1 || req.GetTeamId() != frsTeam || req.GetFrom() != frsLong.From || req.GetTo() != frsLong.To {
			t.Fatalf("requests = %v, want one over the whole window", fake.asks)
		}
	})

	t.Run("an error is passed through", func(t *testing.T) {
		_, err := (&financialReportOrders{orders: &frsOrders{t: t, err: errFrsSource}}).OrderGoods(ctx, frsTeam, frsLong)
		frsSameError(t, err)
	})
}

// ── inventory ────────────────────────────────────────────────────────────────────────────────────────────────────────

type frsInventory struct {
	t    *testing.T
	err  error
	asks []*inventoryv1.MetricDataRequest
	// transitErr fails the in-transit read alone; transit are its requests.
	transitErr error
	transit    []*inventoryv1.WarehouseTransferInTransitAsOfRequest
	// createdErr fails the created batches' read alone; created are its requests.
	createdErr error
	created    []*inventoryv1.CreatedBatchValueAsOfRequest
}

func (f *frsInventory) MetricData(_ context.Context, req *connect.Request[inventoryv1.MetricDataRequest]) (*connect.Response[inventoryv1.MetricDataResponse], error) {
	frsValid(f.t, req.Msg)
	f.asks = append(f.asks, req.Msg)

	if f.err != nil {
		return nil, f.err
	}

	return connect.NewResponse(&inventoryv1.MetricDataResponse{MetricDatas: []*inventoryv1.MetricData{
		{M: &inventoryv1.MetricData_ReadySummary{ReadySummary: &inventoryv1.InventoryReadyMetric{OnHandValue: 9_000}}},
	}}), nil
}

func (f *frsInventory) WarehouseTransferInTransitAsOf(
	_ context.Context,
	req *connect.Request[inventoryv1.WarehouseTransferInTransitAsOfRequest],
) (*connect.Response[inventoryv1.WarehouseTransferInTransitAsOfResponse], error) {
	frsValid(f.t, req.Msg)
	f.transit = append(f.transit, req.Msg)

	if f.transitErr != nil {
		return nil, f.transitErr
	}

	return connect.NewResponse(&inventoryv1.WarehouseTransferInTransitAsOfResponse{InTransitCount: 3, InTransitValue: 250}), nil
}

func (f *frsInventory) CreatedBatchValueAsOf(
	_ context.Context,
	req *connect.Request[inventoryv1.CreatedBatchValueAsOfRequest],
) (*connect.Response[inventoryv1.CreatedBatchValueAsOfResponse], error) {
	frsValid(f.t, req.Msg)
	f.created = append(f.created, req.Msg)

	if f.createdErr != nil {
		return nil, f.createdErr
	}

	return connect.NewResponse(&inventoryv1.CreatedBatchValueAsOfResponse{CreatedCount: 4, CreatedValue: 37_500.5}), nil
}

func TestFinancialReportDeps_Inventory(t *testing.T) {
	ctx := context.Background()

	t.Run("the day as the window, the team as the goods' owner, all three positions carried", func(t *testing.T) {
		fake := &frsInventory{t: t}

		got, err := (&financialReportInventory{inventory: fake}).InventoryValueAsOf(ctx, frsTeam, "2026-11-30")
		if err != nil || got.OnHandValue != 9_000 || got.InTransitValue != 250 || got.CreatedBatchValue != 37_500.5 {
			t.Fatalf("value = %+v, %v — want 9000 on hand, 250 in transit, 37500.5 created", got, err)
		}

		req := fake.asks[0]

		var day *analytic_basev1.DateRangeFilter

		var owner uint64

		for _, f := range req.GetFilters() {
			if r := f.GetDateRangeFilter(); r != nil {
				day = r
			}

			if team := f.GetTeamFilter(); team != nil {
				owner = team.GetTeamId()
			}
		}

		if req.GetTeamId() != frsTeam || owner != frsTeam || day.GetDateMin() != "2026-11-30" || day.GetDateMax() != "2026-11-30" {
			t.Fatalf("request = %v, want the team as reader AND owner, the day alone", req)
		}

		if len(req.GetMetricIds()) != 1 || req.GetMetricIds()[0] != "metrics/inventory/ready" {
			t.Fatalf("metrics = %v — want Ready stock alone (in transit left the Transfer metric)", req.GetMetricIds())
		}

		if len(fake.transit) != 1 || fake.transit[0].GetTeamId() != frsTeam || fake.transit[0].GetDay() != "2026-11-30" {
			t.Fatalf("in-transit requests = %v, want one for the team at the day", fake.transit)
		}

		if len(fake.created) != 1 || fake.created[0].GetTeamId() != frsTeam || fake.created[0].GetDay() != "2026-11-30" {
			t.Fatalf("created-batch requests = %v, want one for the team at the day", fake.created)
		}
	})

	t.Run("an unset in-transit value reads 0", func(t *testing.T) {
		fake := &frsInventoryUnset{}

		got, err := (&financialReportInventory{inventory: fake}).InventoryValueAsOf(ctx, frsTeam, "2026-11-30")
		if err != nil || got.InTransitValue != 0 || got.OnHandValue != 0 || got.CreatedBatchValue != 0 {
			t.Fatalf("value = %+v, %v", got, err)
		}
	})

	t.Run("an error is passed through", func(t *testing.T) {
		_, err := (&financialReportInventory{inventory: &frsInventory{t: t, err: errFrsSource}}).InventoryValueAsOf(ctx, frsTeam, "2026-11-30")
		frsSameError(t, err)
	})

	t.Run("the in-transit read's error is passed through", func(t *testing.T) {
		_, err := (&financialReportInventory{inventory: &frsInventory{t: t, transitErr: errFrsSource}}).InventoryValueAsOf(ctx, frsTeam, "2026-11-30")
		frsSameError(t, err)
	})

	t.Run("the created batches' read's error is passed through", func(t *testing.T) {
		_, err := (&financialReportInventory{inventory: &frsInventory{t: t, createdErr: errFrsSource}}).InventoryValueAsOf(ctx, frsTeam, "2026-11-30")
		frsSameError(t, err)
	})
}

// frsInventoryUnset answers Ready stock with its value unset, nothing in transit and no created batch — as inventory
// answers a team that holds nothing.
type frsInventoryUnset struct{}

func (frsInventoryUnset) MetricData(context.Context, *connect.Request[inventoryv1.MetricDataRequest]) (*connect.Response[inventoryv1.MetricDataResponse], error) {
	return connect.NewResponse(&inventoryv1.MetricDataResponse{MetricDatas: []*inventoryv1.MetricData{
		{M: &inventoryv1.MetricData_ReadySummary{ReadySummary: &inventoryv1.InventoryReadyMetric{}}},
	}}), nil
}

func (frsInventoryUnset) WarehouseTransferInTransitAsOf(
	context.Context,
	*connect.Request[inventoryv1.WarehouseTransferInTransitAsOfRequest],
) (*connect.Response[inventoryv1.WarehouseTransferInTransitAsOfResponse], error) {
	return connect.NewResponse(&inventoryv1.WarehouseTransferInTransitAsOfResponse{}), nil
}

func (frsInventoryUnset) CreatedBatchValueAsOf(
	context.Context,
	*connect.Request[inventoryv1.CreatedBatchValueAsOfRequest],
) (*connect.Response[inventoryv1.CreatedBatchValueAsOfResponse], error) {
	return connect.NewResponse(&inventoryv1.CreatedBatchValueAsOfResponse{}), nil
}

// ── financial_account ────────────────────────────────────────────────────────────────────────────────────────────────

type frsAccounts struct {
	t        *testing.T
	err      error
	held     bool
	summary  []*financial_accountv1.MetricDataRequest
	search   []*financial_accountv1.MetricSearchRequest
	shipping []*financial_accountv1.FinancialAccountShippingTotalRequest
}

func (f *frsAccounts) MetricData(_ context.Context, req *connect.Request[financial_accountv1.MetricDataRequest]) (*connect.Response[financial_accountv1.MetricDataResponse], error) {
	frsValid(f.t, req.Msg)
	f.summary = append(f.summary, req.Msg)

	if f.err != nil {
		return nil, f.err
	}

	// The n-th chunk closes at n × 1000 — so only the LAST chunk's closing balance is the window's.
	n := float64(len(f.summary))

	return connect.NewResponse(&financial_accountv1.MetricDataResponse{MetricDatas: []*financial_accountv1.MetricData{
		{M: &financial_accountv1.MetricData_ChangesSummary{ChangesSummary: &financial_accountv1.AccountChangeMetric{
			OpeningBalance: n*1_000 - 1_000, Capital: -10, AccountOpening: 30, ClosingBalance: n * 1_000, Change: 1_000,
		}}},
	}}), nil
}

func (f *frsAccounts) MetricSearch(_ context.Context, req *connect.Request[financial_accountv1.MetricSearchRequest]) (*connect.Response[financial_accountv1.MetricSearchResponse], error) {
	frsValid(f.t, req.Msg)
	f.search = append(f.search, req.Msg)

	ids := []uint64{}
	if f.held {
		ids = append(ids, 77)
	}

	return connect.NewResponse(&financial_accountv1.MetricSearchResponse{
		Keys: &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: ids}}},
	}), nil
}

func (f *frsAccounts) FinancialAccountShippingTotal(_ context.Context, req *connect.Request[financial_accountv1.FinancialAccountShippingTotalRequest]) (*connect.Response[financial_accountv1.FinancialAccountShippingTotalResponse], error) {
	frsValid(f.t, req.Msg)
	f.shipping = append(f.shipping, req.Msg)

	if f.err != nil {
		return nil, f.err
	}

	return connect.NewResponse(&financial_accountv1.FinancialAccountShippingTotalResponse{Amount: 3_500}), nil
}

func TestFinancialReportDeps_Accounts(t *testing.T) {
	ctx := context.Background()

	t.Run("the summary: flows summed over the chunks, the closing balance from the last, held rows from its account table", func(t *testing.T) {
		fake := &frsAccounts{t: t, held: true}

		got, err := (&financialReportAccounts{accounts: fake}).AccountSummary(ctx, frsTeam, frsLong)
		if err != nil {
			t.Fatalf("AccountSummary: %v", err)
		}

		want := financial_report_v1.AccountSummary{ClosingBalance: 7_000, Capital: -70, AccountOpening: 210, HeldRows: true}
		if got != want {
			t.Fatalf("summary = %+v, want %+v", got, want)
		}

		if len(fake.summary) != len(frsLongChunks) {
			t.Fatalf("asked %d times, want one per chunk", len(fake.summary))
		}

		for i, req := range fake.summary {
			r := req.GetFilters()[0].GetDateRangeFilter()
			if req.GetTeamId() != frsTeam || r.GetDateMin() != frsLongChunks[i].From || r.GetDateMax() != frsLongChunks[i].To {
				t.Fatalf("request %d = %v, want %v", i, req, frsLongChunks[i])
			}
		}

		last := frsLongChunks[len(frsLongChunks)-1]
		search := fake.search[0].GetFilters()[0].GetDateRangeFilter()

		if len(fake.search) != 1 || fake.search[0].GetTeamId() != frsTeam || search.GetDateMin() != last.From || search.GetDateMax() != last.To ||
			fake.search[0].GetGroupBy() != analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT {
			t.Fatalf("held-rows search = %v, want the ACCOUNT table of the last chunk %v", fake.search, last)
		}
	})

	t.Run("an empty account table: no row held", func(t *testing.T) {
		got, err := (&financialReportAccounts{accounts: &frsAccounts{t: t}}).AccountSummary(ctx, frsTeam, financial_report_v1.Window{From: "2020-01-01", To: "2020-01-31"})
		if err != nil || got.HeldRows {
			t.Fatalf("summary = %+v, %v — want no row held", got, err)
		}
	})

	t.Run("the account-only shipping over the window, as signed (positive = a cost)", func(t *testing.T) {
		fake := &frsAccounts{t: t}

		got, err := (&financialReportAccounts{accounts: fake}).FinancialAccountShippingTotal(ctx, frsTeam, frsLong)
		if err != nil || got.Amount != 3_500 {
			t.Fatalf("shipping = %+v, %v", got, err)
		}

		if req := fake.shipping[0]; len(fake.shipping) != 1 || req.GetTeamId() != frsTeam || req.GetFrom() != frsLong.From || req.GetTo() != frsLong.To {
			t.Fatalf("requests = %v, want one over the whole window (no span cap)", fake.shipping)
		}
	})

	t.Run("an error is passed through", func(t *testing.T) {
		adapter := &financialReportAccounts{accounts: &frsAccounts{t: t, err: errFrsSource}}

		_, err := adapter.AccountSummary(ctx, frsTeam, frsLong)
		frsSameError(t, err)

		_, err = adapter.FinancialAccountShippingTotal(ctx, frsTeam, frsLong)
		frsSameError(t, err)
	})
}

// ── team ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

// The team's type from team_service's TeamByIds: each type as the team holds it; a deleted or unknown team reads
// UNSPECIFIED (the report answers NotFound); a failed read is an error, never a type.
func TestFinancialReportDeps_TeamType(t *testing.T) {
	db := san_testdb.DB(t)

	teams := map[string]*team_service_models.Team{
		"selling":   {Type: "selling", Name: "Laporan Toko", TeamCode: "FRS"},
		"warehouse": {Type: "warehouse", Name: "Laporan Gudang", TeamCode: "FRW"},
		"admin":     {Type: "admin", Name: "Laporan Admin", TeamCode: "FRA"},
		"deleted":   {Type: "selling", Name: "Laporan Hilang", TeamCode: "FRX", Deleted: true},
	}

	for name, team := range teams {
		err := db.Create(team).Error
		if err != nil {
			t.Fatalf("seed %s: %v", name, err)
		}
	}

	reader := NewFinancialReportTeams(team_v1.NewService(db, nil, nil))
	ctx := context.Background()

	for _, tc := range []struct {
		team uint64
		want teamv1.TeamType
	}{
		{teams["selling"].ID, teamv1.TeamType_TEAM_TYPE_SELLING},
		{teams["warehouse"].ID, teamv1.TeamType_TEAM_TYPE_WAREHOUSE},
		{teams["admin"].ID, teamv1.TeamType_TEAM_TYPE_ADMIN},
		{1, teamv1.TeamType_TEAM_TYPE_ROOT},
		{teams["deleted"].ID, teamv1.TeamType_TEAM_TYPE_UNSPECIFIED},
		{9_450_299, teamv1.TeamType_TEAM_TYPE_UNSPECIFIED},
	} {
		got, err := reader.TeamType(ctx, tc.team)
		if err != nil || got != tc.want {
			t.Fatalf("team %d = %v, %v — want %v", tc.team, got, err, tc.want)
		}
	}

	cancelled, cancel := context.WithCancel(ctx)
	cancel()

	got, err := reader.TeamType(cancelled, teams["selling"].ID)
	if err == nil || got != teamv1.TeamType_TEAM_TYPE_UNSPECIFIED {
		t.Fatalf("a failed read = %v, %v — want an error and no type", got, err)
	}
}
