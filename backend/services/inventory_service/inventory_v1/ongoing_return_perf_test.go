//go:build perfaudit

package inventory_v1_test

import (
	"context"
	"testing"
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// The returns on the way's two listeners (backlog #517) against a year of returns: 100 000 rows already in
// `inventory_ongoing_returns`, half of them ended. Each delivery must be ONE statement on the primary key — the mark of a
// new order, the end of a marked one, and a redelivery of each — whatever the table holds.
//
//	go test -tags perfaudit -p 1 -run TestPerf_OngoingReturn -v ./backend/services/inventory_service/inventory_v1/
func TestPerf_OngoingReturn(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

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
			ReturnWarehouseId: 3,
		})
	}
	accept := func(order uint64) error {
		return svc.OrderReturnAccepted(context.Background(), at, &eventsv1.OrderReturnAccepted{TeamId: 7, OrderId: order})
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
			queries = max(queries, probe.Count())
		}

		t.Logf("%-30s median %v over %d, at most %d statement(s) a delivery", p.name, san_perf.Median(walls), rounds, queries)

		want := 1
		if p.name == "a move along the way" {
			want = 0
		}

		if queries != want {
			t.Fatalf("%s: %d statements a delivery, want %d", p.name, queries, want)
		}
	}

	plan := san_perf.Explain(t, db, `SELECT * FROM inventory_ongoing_returns WHERE order_id = 81000000`)
	t.Logf("the conflict probe's row lookup:\n%s", plan)
}
