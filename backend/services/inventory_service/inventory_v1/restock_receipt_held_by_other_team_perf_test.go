//go:build perfaudit

package inventory_v1_test

import (
	"fmt"
	"strconv"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// RestockReceiptHeldByOtherTeam over 200 000 restocks of 40 selling teams (one in ten cancelled, a third accepted): a
// resi another team holds, one nobody holds, and one only the asking team holds — the form asks it once per typing
// pause. Timed WITH inventory 00070's `restocks_receipt_any_team_idx` and WITHOUT it (dropped inside a savepoint, brought
// back by rolling back to it), in one process on one seed — and the restock writers that index adds to: a raise (an
// INSERT with a resi), Set Arrived (a status change whose new row is still indexed) and a cancel (whose new row is in
// neither partial index — the control).
func TestPerf_RestockReceiptHeldByOtherTeam(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

	now := time.Now()
	rows := make([]inventory_service_models.Restock, 0, 200_000)

	for i := range 200_000 {
		// The status follows i/40, not i, so every team holds every status.
		status := "ongoing"

		switch {
		case (i/40)%10 == 3:
			status = "cancelled"
		case (i/40)%3 == 1:
			status = "accepted"
		}

		rows = append(rows, inventory_service_models.Restock{
			TeamID:      uint64(2 + i%40),
			WarehouseID: uint64(900 + i%3),
			Status:      status,
			Receipt:     "PERF-JNT-" + strconv.Itoa(i),
			CreatedAt:   now.Add(-time.Duration(i) * time.Minute),
			UpdatedAt:   now,
		})
	}

	san_perf.SeedRows(t, db, &rows)

	svc := newService(t, db)
	ctx := ctxUser(1)

	// rows[100_001]: team 3's, accepted. rows[100_000]: team 2's own, accepted. rows[100_040]: team 2's, ongoing.
	theirs, own, open := rows[100_001], rows[100_000], rows[100_040]
	if theirs.TeamID != 3 || own.TeamID != 2 || open.TeamID != 2 || open.Status != "ongoing" || theirs.Status == "cancelled" {
		t.Fatalf("the seed moved: %+v %+v %+v", theirs, own, open)
	}

	exec := func(sql string) {
		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	// without: the migration's index dropped inside a savepoint, and back once it is rolled back to.
	phase := func(without bool, run func(label string)) {
		label := "WITH 00070"

		if without {
			label = "WITHOUT 00070"

			exec("SAVEPOINT zz_without_00070")
			exec("DROP INDEX restocks_receipt_any_team_idx")
		}

		run(label)

		if without {
			exec("ROLLBACK TO SAVEPOINT zz_without_00070")
		}
	}

	ask := func(team uint64, receipt string) func() error {
		return func() error {
			_, err := svc.RestockReceiptHeldByOtherTeam(ctx, connect.NewRequest(&inventoryv1.RestockReceiptHeldByOtherTeamRequest{
				TeamId: team, Receipt: receipt,
			}))

			return err
		}
	}

	reads := []struct {
		name string
		call func() error
	}{
		{"read · another team holds it", ask(2, " "+strings.ToLower(theirs.Receipt)+" ")},
		{"read · nobody holds it", ask(2, "PERF-JNT-NOBODY")},
		{"read · only this team holds it", ask(2, own.Receipt)},
		// The sibling read over the same resi: the per-team probe a REFUSED raise runs (restock_reference_in_use.go) —
		// planned with and without 00070 too, as a new index may take it over.
		{"sibling · a refused raise names its holder", func() error {
			_, err := svc.RestockRequestCreate(ctx, connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
				TeamId: 2, WarehouseId: 900, Receipt: own.Receipt, Items: refItems(2),
			}))
			if connect.CodeOf(err) == connect.CodeAlreadyExists {
				return nil
			}

			return fmt.Errorf("want AlreadyExists, got %v", err)
		}},
	}

	readPhase := func(label string) {
		for _, c := range reads {
			err := c.call()
			if err != nil {
				t.Fatalf("%s warm-up: %v", c.name, err)
			}

			walls := make([]time.Duration, 0, 7)

			for range 7 {
				probe.Reset()

				wall, dbTime := probe.Measure(func() { err = c.call() })
				if err != nil {
					t.Fatalf("%s: %v", c.name, err)
				}

				walls = append(walls, wall)
				t.Logf("%s · %s wall=%v db=%v queries=%d", label, c.name, wall, dbTime, probe.Count())
			}

			t.Logf("%s · %s MEDIAN wall %v", label, c.name, san_perf.Median(walls))

			for _, q := range probe.Queries() {
				// Only the reads: EXPLAIN ANALYZE runs what it plans, and a refused raise's INSERT would fail the
				// transaction.
				if strings.HasPrefix(q.SQL, "SELECT") {
					t.Log(san_perf.Explain(t, db, q.SQL))
				}
			}
		}
	}

	// Each writer pass is rolled back to a savepoint, so every pass writes the same row.
	writers := []struct {
		name   string
		prefix string
		call   func() error
	}{
		{"write · raise", `INSERT INTO "restocks"`, func() error {
			_, err := svc.RestockRequestCreate(ctx, connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
				TeamId: 2, WarehouseId: 900, Receipt: "PERF-NEW-0001", InvoiceRefId: "PERF-INV-0001", Items: refItems(2),
			}))

			return err
		}},
		{"write · set arrived", `UPDATE "restocks"`, func() error {
			_, err := svc.RestockRequestArrive(ctx, connect.NewRequest(&inventoryv1.RestockRequestArriveRequest{
				TeamId: open.WarehouseID, RequestId: open.ID,
			}))

			return err
		}},
		{"write · cancel (control)", `UPDATE "restocks"`, func() error {
			_, err := svc.RestockRequestCancel(ctx, connect.NewRequest(&inventoryv1.RestockRequestCancelRequest{
				TeamId: open.TeamID, RequestId: open.ID,
			}))

			return err
		}},
	}

	writePhase := func(label string) {
		for _, w := range writers {
			walls := make([]time.Duration, 0, 9)
			stmts := make([]time.Duration, 0, 9)

			for pass := range 10 {
				exec("SAVEPOINT zz_write")
				probe.Reset()

				var err error

				wall, _ := probe.Measure(func() { err = w.call() })
				if err != nil {
					t.Fatalf("%s %s: %v", label, w.name, err)
				}

				var stmt time.Duration

				for _, q := range probe.Queries() {
					if strings.HasPrefix(q.SQL, w.prefix) {
						stmt += q.Duration
					}
				}

				exec("ROLLBACK TO SAVEPOINT zz_write")

				// The first pass warms up.
				if pass > 0 {
					walls = append(walls, wall)
					stmts = append(stmts, stmt)
				}
			}

			t.Logf("%s · %s MEDIAN wall %v · its restocks statement %v", label, w.name, san_perf.Median(walls), san_perf.Median(stmts))
		}
	}

	phase(false, readPhase)
	phase(true, readPhase)
	phase(false, readPhase)

	phase(true, writePhase)
	phase(false, writePhase)
	phase(false, writePhase)
	phase(true, writePhase)
}
