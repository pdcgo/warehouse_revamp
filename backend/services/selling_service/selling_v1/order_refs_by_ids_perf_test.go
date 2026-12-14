//go:build perfaudit

package selling_v1_test

import (
	"strconv"
	"testing"
	"time"

	"connectrpc.com/connect"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// OrderRefsByIds over perfOrderRows' 50 000 orders (five selling teams, 10 000 each): a settlement-list page of 50 of the
// team's own orders, 50 ids of which a fifth are its own (the rest another team's — left out), and the largest page the
// list answers, 200 — one primary-key read each time, whatever the count.
func TestPerf_OrderRefsByIds(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

	shopIDs := make([]uint64, 0, 10)
	for i := range 10 {
		shopIDs = append(shopIDs, insertShop(t, db, 2, "Toko "+strconv.Itoa(i), "TOKO-"+strconv.Itoa(i), "shopee"))
	}

	rows := perfOrderRows(50_000, shopIDs)
	for i := range rows {
		rows[i].OrderExternalRefID = "SP-" + strconv.Itoa(i)
	}

	san_perf.SeedRows(t, db, rows)

	svc := newService(t, db)
	ctx := t.Context()

	// Row r belongs to team 2 + r % 5: every fifth row from 25 000 is team 2 + 25 000 % 5's own.
	own := make([]uint64, 0, 200)
	for i := 0; len(own) < 200; i++ {
		own = append(own, rows[25_000+i*5].ID)
	}

	mixed := make([]uint64, 0, 50)
	for i := range 50 {
		mixed = append(mixed, rows[30_000+i].ID)
	}

	team := rows[25_000].TeamID

	calls := map[string][]uint64{
		"OrderRefsByIds 50 own":          own[:50],
		"OrderRefsByIds 50, a fifth own": mixed,
		"OrderRefsByIds 200 own":         own,
	}

	for name, ids := range calls {
		run := func() error {
			_, err := svc.OrderRefsByIds(ctx, connect.NewRequest(&sellingv1.OrderRefsByIdsRequest{
				TeamId: team, OrderIds: ids,
			}))

			return err
		}

		err := run()
		if err != nil {
			t.Fatalf("%s warm-up: %v", name, err)
		}

		walls := make([]time.Duration, 0, 5)

		for range 5 {
			probe.Reset()

			wall, dbTime := probe.Measure(func() { err = run() })
			if err != nil {
				t.Fatalf("%s: %v", name, err)
			}

			if probe.Count() != 1 {
				t.Fatalf("%s: %d statements, want 1", name, probe.Count())
			}

			walls = append(walls, wall)
			t.Logf("%s wall=%v db=%v queries=%d", name, wall, dbTime, probe.Count())
		}

		t.Logf("%s MEDIAN wall %v", name, san_perf.Median(walls))

		for _, q := range probe.Queries() {
			t.Log(san_perf.Explain(t, db, q.SQL))
		}
	}
}
