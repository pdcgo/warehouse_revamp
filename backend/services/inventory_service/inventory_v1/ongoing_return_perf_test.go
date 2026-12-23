//go:build perfaudit

package inventory_v1_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// The returns on the way's two listeners (backlog #517) against a year of returns: 100 000 rows already in
// `inventory_ongoing_returns`, half of them ended — and a year of Return Stock rows (perfReturnStockYear, #522). A
// redelivery and a move along the way stay ONE statement on the primary key (or none); a delivery that makes something
// known folds it into Return Stock in the same transaction (return-stock-is-the-owners-fourteen-fields): the mark of a
// new order is the row, the take's lock, its created rows and the naming of the take's door rows (4); the accept with
// the courier's ask is the row, the lock and its COD (3).
//
//	go test -tags perfaudit -p 1 -run TestPerf_OngoingReturn -v ./backend/services/inventory_service/inventory_v1/
func TestPerf_OngoingReturn(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	perfReturnStockYear(t, db)

	err := db.Exec(`
INSERT INTO inventory_ongoing_returns (order_id, team_id, warehouse_id, take_transaction_id, marked_at, ended_at)
SELECT 80000000 + g, 1 + g % 50, 1 + g % 7, 90000000 + g, now() - (g % 365) * interval '1 day',
       CASE WHEN g % 2 = 0 THEN now() - (g % 365) * interval '1 day' + interval '3 days' END
FROM generate_series(1, 100000) g`).Error
	if err != nil {
		t.Fatalf("seed: %v", err)
	}

	db.Exec(`ANALYZE inventory_ongoing_returns`)

	svc := inventory_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil, nil)
	at := timestamppb.New(time.Now())

	const rounds = 200

	type pass struct {
		name string
		run  func(order uint64) error
	}

	mark := func(order uint64) error {
		return svc.OrderStatusChanged(context.Background(), at, &eventsv1.OrderStatusChanged{
			TeamId: 7, OrderId: order, FromStatus: "shipped", ToStatus: "return", TakeTransactionId: order + 1,
			ReturnWarehouseId: 3, ShopId: 71, CreatedByUserId: 701,
		})
	}
	accept := func(order uint64) error {
		return svc.OrderReturnAccepted(context.Background(), at, &eventsv1.OrderReturnAccepted{
			TeamId: 7, OrderId: order, CourierCharge: 5_000,
		})
	}
	along := func(order uint64) error {
		return svc.OrderStatusChanged(context.Background(), at, &eventsv1.OrderStatusChanged{
			TeamId: 7, OrderId: order, FromStatus: "packed", ToStatus: "shipping",
		})
	}

	for _, p := range []pass{
		{"the mark of a new order", mark},
		{"the mark redelivered", mark},
		{"the accept of a marked order", accept},
		{"the accept redelivered", accept},
		{"a move along the way", along},
	} {
		walls := make([]time.Duration, 0, rounds)
		queries := 0

		for i := range rounds {
			order := uint64(81_000_000 + i)

			probe.Reset()

			wall, _ := probe.Measure(func() {
				err := p.run(order)
				if err != nil {
					t.Fatalf("%s: %v", p.name, err)
				}
			})

			walls = append(walls, wall)

			// The statements a delivery runs — the test's own transaction makes the listener's a SAVEPOINT, which
			// production runs as its BEGIN, so it is not one of them.
			statements := 0

			for _, q := range probe.Queries() {
				if !strings.HasPrefix(q.SQL, "SAVEPOINT") && !strings.HasPrefix(q.SQL, "RELEASE") {
					statements++
				}

				if i == 0 {
					t.Logf("  %s: %.110s", p.name, strings.Join(strings.Fields(q.SQL), " "))
				}
			}

			queries = max(queries, statements)
		}

		t.Logf("%-30s median %v over %d, at most %d statement(s) a delivery", p.name, san_perf.Median(walls), rounds, queries)

		want := map[string]int{
			"the mark of a new order":      4,
			"the mark redelivered":         1,
			"the accept of a marked order": 3,
			"the accept redelivered":       1,
			"a move along the way":         0,
		}[p.name]

		if queries != want {
			t.Fatalf("%s: %d statements a delivery, want %d", p.name, queries, want)
		}
	}

	plan := san_perf.Explain(t, db, `SELECT * FROM inventory_ongoing_returns WHERE order_id = 81000000`)
	t.Logf("the conflict probe's row lookup:\n%s", plan)

	plan = san_perf.Explain(t, db, `UPDATE inventory_return_reports SET shop_id = 1 WHERE take_transaction_id = 81000001
		AND (team_id, shop_id, user_id) IS DISTINCT FROM (7, 1, 1)`)
	t.Logf("the mark's naming of the take's rows:\n%s", plan)
}
