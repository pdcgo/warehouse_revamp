package settlement_v1_test

import (
	"context"
	"math"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// SETTLEMENT'S CREATE DEDUCTIONS AS ONE FIGURE (#504): SettlementDeductionTotal sums the folded report's `deduction`
// column over a window of `posted_on` days, in the marketplace's sign — the financial report's Biaya marketplace takes
// it, beside the Penjualan the same folded rows give (the-create-deductions-are-sourced-order-create-deduction).

// deductionTotal asks the read for the team over [from, to].
func deductionTotal(t *testing.T, svc *settlement_v1.Service, teamID uint64, from, to string) (float64, error) {
	t.Helper()

	res, err := svc.SettlementDeductionTotal(context.Background(), connect.NewRequest(&settlementv1.SettlementDeductionTotalRequest{
		TeamId: teamID,
		From:   from,
		To:     to,
	}))
	if err != nil {
		return 0, err
	}

	return res.Msg.GetDeductionTotal(), nil
}

// THROUGH THE REAL CHAIN: the worked example's placement (Biaya Platform −8.000, Biaya Layanan −4.000, a subsidy
// +1.500) posts its deductions, the fold counts them on their posted day, and the read answers −10.500 — the
// marketplace's sign, what it keeps negative — beside the headline's `sales`, the subtotal, from the same rows. An order
// without a breakdown adds nothing. The cancel's opposite rows take them back: 0, never −0.
func TestSettlementDeductionTotal_ThePlacementAndItsCancel(t *testing.T) {
	db := san_testdb.DB(t)

	var (
		mu     sync.Mutex
		events []*eventsv1.Event
	)

	record := func(_ context.Context, _ *role_basev1.Identity, event *eventsv1.Event) error {
		mu.Lock()
		defer mu.Unlock()

		events = append(events, event)

		return nil
	}

	taken := func() []*eventsv1.Event {
		mu.Lock()
		defer mu.Unlock()

		out := events
		events = nil

		return out
	}

	svc := settlement_v1.NewService(db, record, nil, nil, nil, nil, nil)
	today := time.Now().In(time.FixedZone("WIB", 7*60*60)).Format(time.DateOnly)

	deliver(t, svc, placedWithBreakdown())

	// Another order of the team, placed WITHOUT a breakdown: its sale opens as before and posts no deduction.
	plain := placedEvent(70_000)
	plain.EventId = "order-placed:5002"
	plain.GetOrderPlaced().OrderId = 5002
	deliver(t, svc, plain)

	fold(t, svc, taken()...)

	got, err := deductionTotal(t, svc, team, today, today)
	if err != nil {
		t.Fatalf("SettlementDeductionTotal: %v", err)
	}

	if !san_money.Equal(got, -dedNet) {
		t.Fatalf("deduction_total = %v, want −%v — the breakdown's net deductions in the marketplace's sign", got, dedNet)
	}

	// The subtotal it is the take of: Penjualan's `sales`, from the same folded rows — together, what the marketplaces
	// will pay out.
	datas, err := metricData(svc, team, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil,
		[]*analytic_basev1.FilterItem{window(today, today)}, metricSettlement)
	if err != nil {
		t.Fatalf("MetricData: %v", err)
	}

	if sales := datas[0].GetSettlementSummary().GetSales(); !san_money.Equal(sales, dedSubTotal+70_000) ||
		!san_money.Equal(sales+got, dedTotal+70_000) {
		t.Fatalf("sales %v with its deductions %v, want %v — what the marketplaces will pay", sales, got, dedTotal+70_000)
	}

	// A window before the placement's posted day reads nothing.
	before, err := deductionTotal(t, svc, team, "2020-01-01", time.Now().In(time.FixedZone("WIB", 7*60*60)).AddDate(0, 0, -1).Format(time.DateOnly))
	if err != nil || before != 0 {
		t.Fatalf("the window before = %v, %v — want 0", before, err)
	}

	deliver(t, svc, cancelledEvent(placedAt.Add(time.Hour)))
	fold(t, svc, taken()...)

	got, err = deductionTotal(t, svc, team, today, today)
	if err != nil {
		t.Fatalf("SettlementDeductionTotal after the cancel: %v", err)
	}

	if got != 0 || math.Signbit(got) {
		t.Fatalf("deduction_total after the cancel = %v (signbit %v), want 0 — the opposite rows net, and never −0",
			got, math.Signbit(got))
	}
}

// dtRow is one shop-day of the folded report holding `deduction` in the LOG's sign — the fold's own output, seeded as
// the report's tests seed it.
func dtRow(t *testing.T, db *gorm.DB, teamID, shopID uint64, day string, deduction float64) {
	t.Helper()

	parsed, err := time.Parse(time.DateOnly, day)
	if err != nil {
		t.Fatal(err)
	}

	err = db.Create(&settlement_service_models.ShopSettlementDailyReport{
		Day: parsed, ShopID: shopID, TeamID: teamID,
		SettlementMetricColumns: settlement_service_models.SettlementMetricColumns{
			Deduction: deduction, Change: deduction, CloseBalance: deduction,
		},
		LastUpdated: parsed,
	}).Error
	if err != nil {
		t.Fatalf("report row %d/%d %s: %v", teamID, shopID, day, err)
	}
}

// THE WINDOW AND THE TEAM: both ends inclusive, every shop of the team, never another team's rows; a window with none
// reads 0; a cancel's opposite (negative in the log) nets inside the window.
func TestSettlementDeductionTotal_TheWindowAndTheTeam(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	dtRow(t, db, team, 30, "2026-03-01", 5_000)
	dtRow(t, db, team, 30, "2026-03-15", 2_000)
	dtRow(t, db, team, 31, "2026-03-15", 1_500)
	dtRow(t, db, team, 31, "2026-03-20", -1_500) // an order cancelled: its deductions' opposite rows
	dtRow(t, db, team, 30, "2026-04-01", 1_000)
	dtRow(t, db, team+1, 40, "2026-03-15", 9_000) // another team's — never read

	cases := []struct {
		name     string
		from, to string
		want     float64
	}{
		{"a month: both ends inclusive, every shop, the cancel netted", "2026-03-01", "2026-03-31", -7_000},
		{"a day", "2026-03-15", "2026-03-15", -3_500},
		{"across the month's end", "2026-03-15", "2026-04-01", -3_000},
		{"a window with nothing", "2026-03-02", "2026-03-14", 0},
		{"Laba ditahan's long window", "2020-01-01", "2026-12-31", -8_000},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := deductionTotal(t, svc, team, tc.from, tc.to)
			if err != nil {
				t.Fatalf("SettlementDeductionTotal: %v", err)
			}

			if !san_money.Equal(got, tc.want) || math.Signbit(got) != math.Signbit(tc.want) {
				t.Fatalf("deduction_total = %v, want %v", got, tc.want)
			}
		})
	}

	other, err := deductionTotal(t, svc, team+1, "2026-03-01", "2026-03-31")
	if err != nil || !san_money.Equal(other, -9_000) {
		t.Fatalf("the other team's own = %v, %v — want −9000", other, err)
	}

	// The root team holds no order: it reads its own rows, none.
	root, err := deductionTotal(t, svc, 1, "2026-03-01", "2026-03-31")
	if err != nil || root != 0 {
		t.Fatalf("the root team = %v, %v — want 0", root, err)
	}
}

// A handler called in-process gets no validation interceptor: a day that is not one and a backwards window are refused
// by the handler itself.
func TestSettlementDeductionTotal_Refusals(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	for _, w := range [][3]string{
		{"2026-02-31", "2026-03-01", "bad_date"},
		{"2026-03-01", "2026-13-01", "bad_date"},
		{"", "2026-03-01", "bad_date"},
		{"2026-03-02", "2026-03-01", "window_backwards"},
	} {
		_, err := deductionTotal(t, svc, team, w[0], w[1])
		if connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Fatalf("%s..%s: err %v, want InvalidArgument", w[0], w[1], err)
		}

		wantRefusal(t, err, w[2])
	}
}
