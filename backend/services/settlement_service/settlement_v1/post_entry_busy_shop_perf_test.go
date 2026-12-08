//go:build perfaudit

// THE LOCK COST ON A BUSY SHOP (the-log-keeps-an-order-balance-and-a-shop-balance): every post now also locks its
// shop's `shop_settlements` row — an order row after the order's own — so a shop's statement import and its order
// events, which never queued on each other before (each order row locked only its order), now queue on one row. This
// measures that queue on the shape the decision names: ONE import of 1 500 rows (1 200 order rows over 400 orders,
// 300 shop rows) posted row by row, as the importer posts, while order events (each a placement of a new order on the
// same shop) post from four callers at once. COMMITTING on the pool — the production shape, BEGIN and COMMIT included.
//
// It reads only PostEntry and the clock, so the same file runs on the tree before the change: the slice's report gives
// both sides on one machine, one seed.
//
//	go test -tags perfaudit -run TestPerf_BusyShop -v ./backend/services/settlement_service/settlement_v1/
package settlement_v1_test

import (
	"context"
	"fmt"
	"slices"
	"sync"
	"testing"
	"time"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

const (
	busyTeam        uint64 = 903
	busyShop        uint64 = 9_030
	busyFirstOrder  uint64 = 9_000_000
	busyImportRows         = 1_500
	busyEventCalls         = 4
	busyEventsEach         = 150
	busyRounds             = 3
	busySeedLogRows        = 50_000
)

// busyPrimary answers every shop's primary CS at once — safe for concurrent callers, no network.
type busyPrimary struct{}

func (busyPrimary) PrimaryUser(context.Context, uint64, uint64, uint64) (uint64, error) {
	return shopPrimaryCS, nil
}

// busyImportRow is the import's row r of a round: four in five name an order (a payout, then a fee and an
// adjustment, over 400 orders), one in five the shop (a fee or a withdrawal).
func busyImportRow(round, r int) settlement_v1.PostInput {
	in := settlement_v1.PostInput{
		TeamID:     busyTeam,
		ShopID:     busyShop,
		UniqueID:   fmt.Sprintf("busy-imp-%d-%d", round, r),
		SourceType: settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
		OccurredOn: "2026-09-01",
	}

	if r%5 == 4 {
		in.SettlementType = settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL
		in.Change = -1_000

		return in
	}

	in.OrderID = busyFirstOrder + uint64(round)*100_000 + uint64(r%400)

	switch (r / 400) % 3 {
	case 0:
		in.SettlementType = settlementv1.SettlementType_SETTLEMENT_TYPE_FUND
		in.Change = 90_000
	case 1:
		in.SettlementType = settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE
		in.Change = -2_500
	default:
		in.SettlementType = settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT
		in.Change = -500
	}

	return in
}

func percentile(sorted []time.Duration, p float64) time.Duration {
	if len(sorted) == 0 {
		return 0
	}

	return sorted[int(float64(len(sorted)-1)*p)]
}

func TestPerf_BusyShop_AnImportBesideOrderEvents(t *testing.T) {
	h := san_race.New(t, impPerfCommitTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, busyPrimary{}, nil, nil, nil)
	ctx := context.Background()

	// A realistic log under the writes: 50 000 rows of other shops of the team, so the inserts meet full indexes. The
	// tree after the change names two balance columns, the tree before it one.
	err := db.Exec(`
INSERT INTO settlement_logs (order_id, shop_id, team_id, actor_id, source_type, settlement_type, change, order_balance, shop_balance, unique_id, occurred_on)
SELECT 8000000 + g, 9100 + g % 200, ?, 62, 'importer', 'fund', 1000, 1000, 1000, 'busy-seed-' || g, DATE '2026-08-01' + (g % 30)
FROM generate_series(1, ?) AS g`, busyTeam, busySeedLogRows).Error
	if err != nil {
		err = db.Exec(`
INSERT INTO settlement_logs (order_id, shop_id, team_id, actor_id, source_type, settlement_type, change, balance, unique_id, occurred_on)
SELECT 8000000 + g, 9100 + g % 200, ?, 62, 'importer', 'fund', 1000, 1000, 'busy-seed-' || g, DATE '2026-08-01' + (g % 30)
FROM generate_series(1, ?) AS g`, busyTeam, busySeedLogRows).Error
	}

	if err != nil {
		t.Fatalf("seed the log: %v", err)
	}

	err = db.Exec(`ANALYZE settlement_logs`).Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	for round := range busyRounds {
		var (
			wg       sync.WaitGroup
			mu       sync.Mutex
			eventLat []time.Duration
			failures []error
		)

		start := time.Now()

		var importWall time.Duration

		wg.Add(1)

		go func() {
			defer wg.Done()

			begin := time.Now()

			for r := range busyImportRows {
				_, err := svc.PostEntry(ctx, busyImportRow(round, r))
				if err != nil {
					mu.Lock()
					failures = append(failures, fmt.Errorf("import row %d: %w", r, err))
					mu.Unlock()
				}
			}

			importWall = time.Since(begin)
		}()

		for c := range busyEventCalls {
			wg.Add(1)

			go func() {
				defer wg.Done()

				for e := range busyEventsEach {
					orderID := busyFirstOrder + uint64(round)*100_000 + 50_000 + uint64(c*busyEventsEach+e)

					begin := time.Now()

					_, err := svc.PostEntry(ctx, settlement_v1.PostInput{
						TeamID:         busyTeam,
						ShopID:         busyShop,
						OrderID:        orderID,
						UniqueID:       fmt.Sprintf("busy-evt-%d-%d", round, orderID),
						SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
						SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER,
						Change:         -100_000,
						OccurredOn:     "2026-09-01",
					})

					took := time.Since(begin)

					mu.Lock()
					eventLat = append(eventLat, took)

					if err != nil {
						failures = append(failures, fmt.Errorf("event %d: %w", orderID, err))
					}
					mu.Unlock()
				}
			}()
		}

		wg.Wait()

		wall := time.Since(start)

		if len(failures) > 0 {
			t.Fatalf("round %d: %d posts failed, first: %v", round, len(failures), failures[0])
		}

		slices.Sort(eventLat)

		t.Logf("round %d: import of %d rows %v (%.2f ms/row) · %d order events p50 %v p95 %v max %v · wall %v",
			round, busyImportRows, importWall.Round(time.Millisecond),
			float64(importWall.Microseconds())/1000/busyImportRows,
			len(eventLat), percentile(eventLat, 0.5).Round(10*time.Microsecond),
			percentile(eventLat, 0.95).Round(10*time.Microsecond), eventLat[len(eventLat)-1].Round(10*time.Microsecond),
			wall.Round(time.Millisecond))
	}
}
