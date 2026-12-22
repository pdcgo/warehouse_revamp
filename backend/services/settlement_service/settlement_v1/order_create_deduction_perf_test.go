//go:build perfaudit

// Performance audit for OrderSaleHandler after #497 (the audit-rpc-performance skill) —
// the-create-deductions-are-sourced-order-create-deduction: a placement WITH the marketplace's breakdown posts its
// Estimasi and then one `deduction` row per non-zero line, each its own post (the order's lock, the idempotency read,
// the shop's lock, the insert, the two account writes); a cancel reads the order's create deductions by
// `settlement_logs_order_idx (order_id, id)` and reverses each.
//
// What it measures, on one process and one seed, interleaved so drift hits both sides alike:
//   - the placement WITHOUT a breakdown (today's path — it must issue exactly the statements it did before),
//   - the placement WITH Shopee's real shape: ten top lines, six of them non-zero (#494's probe: Biaya Platform, Biaya
//     Gratis Ongkir XTRA, Biaya Layanan, Biaya Promosi, Pajak, Voucher & Subsidi — the rest at 0),
//   - the cancel of an order without deductions (one more statement: the read of its deductions, by the index),
//   - the cancel of an order with its six.
//
// Seed: one team, 10 000 order accounts over 100 shops, each with its opening row and a payout.
//
// ⚠ BATCHED. Go's monotonic clock on Windows ticks in ~0.5 ms steps, below one call's cost, so every sample times
// dedPerfBatch calls and divides.
//
//	go test -tags perfaudit -run TestPerf_OrderDeduction -v ./backend/services/settlement_service/settlement_v1/
package settlement_v1_test

import (
	"context"
	"fmt"
	"slices"
	"testing"
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

const (
	dedPerfTeam       uint64 = 904
	dedPerfFirstOrder uint64 = 8_500_000
	dedPerfOrders            = 10_000
	dedPerfShops             = 100
	dedPerfFirstShop  uint64 = 9_300
	dedPerfBatch             = 100
	dedPerfRounds            = 3
	// The measured orders start past the seed.
	dedPerfFirstNew uint64 = 8_600_000
)

// dedPerfLines is Shopee's real shape: ten top lines, six non-zero.
func dedPerfLines() []*eventsv1.OrderPlacedIncomeDeduction {
	return []*eventsv1.OrderPlacedIncomeDeduction{
		{Name: "Subtotal Ongkos Kirim", Code: "SHIPPING_SUBTOTAL", Amount: 0},
		{Name: "Voucher & Subsidi", Code: "REBATE_AND_VOUCHER", Amount: -2_000},
		{Name: "Biaya Platform", Code: "PLATFORM_FEES", Amount: -8_000},
		{Name: "Biaya Gratis Ongkir XTRA", Code: "FSS_FEES", Amount: -4_000},
		{Name: "Biaya Layanan", Code: "SERVICE_FEES", Amount: -3_000},
		{Name: "Biaya Promosi", Code: "PROMOTION_FEES", Amount: -1_000},
		{Name: "Biaya Lainnya", Code: "OTHER_FEES", Amount: 0},
		{Name: "Pajak", Code: "TAX_SUBTOTAL", Amount: -500},
		{Name: "Subtotal Biaya Layanan Tambahan", Code: "VALUE_ADDED_SERVICES_SUBTOTAL", Amount: 0},
		{Name: "Biaya Lainnya 2", Code: "", Amount: 0},
	}
}

func dedPerfPlaced(orderID uint64, withBreakdown bool) *eventsv1.Event {
	placed := &eventsv1.OrderPlaced{
		TeamId: dedPerfTeam, ShopId: dedPerfFirstShop + orderID%dedPerfShops, OrderId: orderID,
		PlatformTotal: 105_000, ActorId: 1,
	}

	if withBreakdown {
		placed.IncomeBreakdown = &eventsv1.OrderPlacedIncome{SubTotal: 100_000, Deductions: dedPerfLines(), Total: 81_500}
	}

	return &eventsv1.Event{
		EventId:    fmt.Sprintf("order-placed:%d", orderID),
		OccurredAt: timestamppb.New(time.Date(2026, 11, 20, 10, 0, 0, 0, time.UTC)),
		Message:    &eventsv1.Event_OrderPlaced{OrderPlaced: placed},
	}
}

func dedPerfCancelled(orderID uint64) *eventsv1.Event {
	return &eventsv1.Event{
		EventId:    fmt.Sprintf("order-cancelled:%d", orderID),
		OccurredAt: timestamppb.New(time.Date(2026, 11, 21, 10, 0, 0, 0, time.UTC)),
		Message: &eventsv1.Event_OrderCancelled{OrderCancelled: &eventsv1.OrderCancelled{
			TeamId: dedPerfTeam, ShopId: dedPerfFirstShop + orderID%dedPerfShops, OrderId: orderID, ActorId: 2,
		}},
	}
}

func dedPerfMedian(walls []time.Duration) time.Duration {
	sorted := slices.Clone(walls)
	slices.Sort(sorted)

	return sorted[len(sorted)/2]
}

// THE PLACEMENT AND THE CANCEL, WITH AND WITHOUT A BREAKDOWN: per-call wall time and statements, interleaved.
func TestPerf_OrderDeduction_OrderSaleHandler(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	handler := svc.OrderSaleHandler()
	ctx := context.Background()

	day := time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC)
	logs := make([]settlement_service_models.SettlementLog, 0, dedPerfOrders*2)
	accounts := make([]settlement_service_models.OrderSettlement, 0, dedPerfOrders)
	shops := make([]settlement_service_models.ShopSettlement, 0, dedPerfShops)

	for o := 0; o < dedPerfOrders; o++ {
		orderID := dedPerfFirstOrder + uint64(o)
		shopID := dedPerfFirstShop + uint64(o%dedPerfShops)

		logs = append(logs,
			settlement_service_models.SettlementLog{
				OrderID: &orderID, ShopID: shopID, TeamID: dedPerfTeam, ActorID: 1, SourceType: "order",
				SettlementType: "initial_total", Change: -100_000, OrderBalance: orderBalanceOf(-100_000),
				UniqueID: fmt.Sprintf("perf497-open-%d", orderID), OccurredOn: day.AddDate(0, 0, o%28),
				PostedOn: day.AddDate(0, 0, o%28),
			},
			settlement_service_models.SettlementLog{
				OrderID: &orderID, ShopID: shopID, TeamID: dedPerfTeam, ActorID: 1, SourceType: "importer",
				SettlementType: "fund", Change: 90_000, OrderBalance: orderBalanceOf(-10_000),
				UniqueID: fmt.Sprintf("perf497-fund-%d", orderID), OccurredOn: day.AddDate(0, 0, o%28+3),
				PostedOn: day.AddDate(0, 0, o%28+3),
			})

		accounts = append(accounts, settlement_service_models.OrderSettlement{
			OrderID: orderID, TeamID: dedPerfTeam, ShopID: shopID, InitialTotal: 100_000, LastBalance: -10_000,
		})
	}

	for s := 0; s < dedPerfShops; s++ {
		shops = append(shops, settlement_service_models.ShopSettlement{
			ShopID: dedPerfFirstShop + uint64(s), TeamID: dedPerfTeam, LastBalance: 90_000 * dedPerfOrders / dedPerfShops,
		})
	}

	san_perf.SeedRows(t, db, &logs)
	san_perf.SeedRows(t, db, &accounts)
	san_perf.SeedRows(t, db, &shops)

	// Pay for schema reflection and the pool before anything is measured.
	err := handler(ctx, dedPerfPlaced(dedPerfFirstNew, true))
	if err != nil {
		t.Fatalf("warm-up: %v", err)
	}

	err = handler(ctx, dedPerfCancelled(dedPerfFirstNew))
	if err != nil {
		t.Fatalf("warm-up cancel: %v", err)
	}

	next := dedPerfFirstNew + 1

	type side struct {
		name    string
		breaks  bool
		walls   []time.Duration
		queries float64
		cancels []time.Duration
		cQuery  float64
	}

	sides := []*side{{name: "no breakdown"}, {name: "breakdown, 6 of 10 lines", breaks: true}}

	for round := 0; round < dedPerfRounds; round++ {
		for _, s := range sides {
			orders := make([]uint64, dedPerfBatch)
			for i := range orders {
				orders[i] = next
				next++
			}

			probe.Reset()
			start := time.Now()

			for _, orderID := range orders {
				err = handler(ctx, dedPerfPlaced(orderID, s.breaks))
				if err != nil {
					t.Fatalf("%s: place %d: %v", s.name, orderID, err)
				}
			}

			s.walls = append(s.walls, time.Since(start)/dedPerfBatch)
			s.queries = float64(probe.Count()) / dedPerfBatch

			probe.Reset()
			start = time.Now()

			for _, orderID := range orders {
				err = handler(ctx, dedPerfCancelled(orderID))
				if err != nil {
					t.Fatalf("%s: cancel %d: %v", s.name, orderID, err)
				}
			}

			s.cancels = append(s.cancels, time.Since(start)/dedPerfBatch)
			s.cQuery = float64(probe.Count()) / dedPerfBatch
		}
	}

	for _, s := range sides {
		t.Logf("%-26s placement %v (median of %v) · %.1f statements · cancel %v (median of %v) · %.1f statements",
			s.name, dedPerfMedian(s.walls), s.walls, s.queries, dedPerfMedian(s.cancels), s.cancels, s.cQuery)
	}

	// THE CANCEL'S ONE NEW STATEMENT on an order without deductions — today's cancel plus this read — timed alone on the
	// seed, and its plan: it must use the order's index, never a scan of the ledger.
	var reads []time.Duration

	for round := 0; round < dedPerfRounds; round++ {
		start := time.Now()

		for i := 0; i < dedPerfBatch; i++ {
			var rows []settlement_service_models.SettlementLog

			err = db.
				Where("order_id = ? AND settlement_type = ? AND source_type = ?",
					dedPerfFirstOrder+uint64(i*97%dedPerfOrders), "deduction", "order_create_deduction").
				Order("id").
				Find(&rows).
				Error
			if err != nil {
				t.Fatalf("the read: %v", err)
			}
		}

		reads = append(reads, time.Since(start)/dedPerfBatch)
	}

	var plan []string

	err = db.Raw(`EXPLAIN SELECT * FROM settlement_logs WHERE order_id = ? AND settlement_type = 'deduction'
AND source_type = 'order_create_deduction' ORDER BY id`, dedPerfFirstOrder+7).Scan(&plan).Error
	if err != nil {
		t.Fatalf("explain: %v", err)
	}

	t.Logf("the cancel's read of its deductions: %v (median of %v) · plan %v", dedPerfMedian(reads), reads, plan)
}
