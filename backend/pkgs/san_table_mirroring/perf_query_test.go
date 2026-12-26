//go:build perfaudit

package san_table_mirroring

import (
	"context"
	"strings"
	"testing"
	"time"
)

// TestPerf_TrackWithQuery measures a tracked query no identifier can narrow: a window function over
// 50.000 orders (the shape a-tracked-query-is-read-once-per-run measured paged at ≈3.7 s). A run reads
// the query ONCE through a cursor, so its cost must not grow with the number of fetches: the first run
// is timed with fetches of 1.000 and again, from scratch, with fetches of 100 — ten times the fetches —
// and the two must stay close. It also reads both cursor statements' plans: the window is computed once,
// and no statement re-runs the view per row (a SubPlan).
func TestPerf_TrackWithQuery(t *testing.T) {
	db, schema := scratch(t)

	const rows = 50000

	table := schema + ".orders"
	exec(t, db, `CREATE TABLE `+table+` (id bigint PRIMARY KEY, shop_id int NOT NULL, amount numeric NOT NULL, at timestamptz NOT NULL)`)
	exec(t, db, `INSERT INTO `+table+` SELECT g, g % 40, (g * 7919) % 100000, now() - g * interval '1 minute' FROM generate_series(1, ?) AS g`, rows)
	exec(t, db, `ANALYZE `+table)

	type ranked struct {
		ID     int64
		ShopID int64
		Amount float64
		Rnk    int64
	}

	q := &TrackedQuery{
		Name:            schema + ".ranked_orders",
		Query:           `SELECT id, shop_id, amount, rank() OVER (PARTITION BY shop_id ORDER BY amount DESC, id) AS rnk FROM ` + table,
		IdentifierField: []string{"id"},
	}

	var buffer []Change[ranked]

	batched := func(ctx context.Context, c Change[ranked]) error {
		buffer = append(buffer, c)
		if len(buffer) < 1000 {
			return nil
		}

		err := AckAll(db, buffer)
		buffer = buffer[:0]

		return err
	}

	oneByOne := func(ctx context.Context, c Change[ranked]) error { return c.Ack(db) }

	timed := func(label string, handler func(ctx context.Context, c Change[ranked]) error) (int, time.Duration) {
		start := time.Now()
		sent := 0

		err := TrackWithQuery[ranked](context.Background(), db, q, func(ctx context.Context, c Change[ranked]) error {
			sent++

			return handler(ctx, c)
		})
		if err == nil && len(buffer) > 0 {
			err = AckAll(db, buffer)
			buffer = buffer[:0]
		}

		if err != nil {
			t.Fatalf("%s: %v", label, err)
		}

		took := time.Since(start)
		t.Logf("%-44s %7d sent in %v", label, sent, took.Round(time.Millisecond))

		return sent, took
	}

	old := pageSize

	t.Cleanup(func() { pageSize = old })

	// The first run with fetches of 100, then the query dropped and tracked again from nothing with
	// fetches of 1.000: the same work, ten times fewer fetches.
	pageSize = 100

	sent, small := timed("first run, fetches of 100, AckAll per 1.000", batched)
	if sent != rows {
		t.Fatalf("first run sent %d, want %d", sent, rows)
	}

	err := TrackWithQueryDrop(context.Background(), db, q.Name)
	if err != nil {
		t.Fatal(err)
	}

	pageSize = 1000

	sent, large := timed("first run, fetches of 1.000, AckAll per 1.000", batched)
	if sent != rows {
		t.Fatalf("first run again sent %d, want %d", sent, rows)
	}

	if small > 3*large {
		t.Errorf("ten times the fetches took %v against %v: a fetch re-runs the query", small, large)
	}

	exec(t, db, `ANALYZE `+schema+`_track.ranked_orders_view_track`)

	if sent, _ := timed("nothing changed", oneByOne); sent != 0 {
		t.Fatalf("nothing changed, but %d sent", sent)
	}

	// One shop's amounts move: every order of that shop whose rank moved comes modified.
	exec(t, db, `UPDATE `+table+` SET amount = amount + 1 WHERE id % 100 = 0`)

	if sent, _ := timed("1% of amounts changed, Ack one by one", oneByOne); sent == 0 {
		t.Fatal("1% of amounts changed, but nothing was sent")
	}

	exec(t, db, `DELETE FROM `+table+` WHERE id % 100 = 1`)

	if sent, _ := timed("1% deleted (ranks shift too), Ack one by one", oneByOne); sent < rows/100 {
		t.Fatalf("1%% deleted: %d sent, want at least %d", sent, rows/100)
	}

	qr, err := resolveQuery(db, q)
	if err != nil {
		t.Fatal(err)
	}

	// The view's rank() is one WindowAgg at most; the deleted statement adds its own count(*) OVER ()
	// (Postgres drops the view's unused rank() inside the anti-join, so it may show only that one).
	windows := map[string]int{"changed": 1, "deleted": 2}

	for name, statement := range map[string]string{"changed": changedQueryStatement(qr), "deleted": deletedQueryStatement(qr)} {
		var plan []string

		err = db.
			Raw(`EXPLAIN ` + statement).
			Scan(&plan).
			Error
		if err != nil {
			t.Fatal(err)
		}

		joined := strings.Join(plan, "\n")
		t.Logf("%s plan:\n%s", name, joined)

		if strings.Contains(joined, "SubPlan") {
			t.Errorf("the %s statement runs a subquery per row", name)
		}

		if n := strings.Count(joined, "WindowAgg"); n > windows[name] {
			t.Errorf("the %s statement has %d WindowAgg nodes, want at most %d: the window is computed more than once", name, n, windows[name])
		}
	}
}
