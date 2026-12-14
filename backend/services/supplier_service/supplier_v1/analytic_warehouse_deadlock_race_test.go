//go:build raceaudit

// THE FULL RUN'S DEADLOCK, THIRD PARTNER (backlog #354) — the warehouse backfill's TEST beside another package's test.
//
// `go test ./...` runs the packages side by side on ONE database, and every san_testdb.DB test is ONE transaction rolled
// back at its end: whatever it locks stays locked until the test ends, beside the other packages' tests.
// TestWarehouseBackfill_RefilesEveryFigureAndKeepsEveryTotal folds live accepts and then re-folds their days (the
// backfill's DayRefold) inside that one transaction, while another package's test folds a live accept of its own
// (backend/cmd/app_development's TestWarehouseTransferAcceptance_4 / _8 and restock acceptance, through the push route):
//
//	A  this package's test     fold: the report's upsert (ROW EXCLUSIVE) → figures_live_since (the row, to the end)
//	                           backfill's re-fold: its claims → LOCK TABLE supplier_product_daily_reports ⏸ B
//	B  another package's test  fold: the report's upsert (ROW EXCLUSIVE, to the end) → figures_live_since ⏸ A
//
// #237's shape (day_refold_deadlock_race_test.go) in the one re-fold test #237 and #293 did not open through a lock-first
// opener — tools/san's twin of this test got warehouseBackfillDB in #293, this one did not. The full run's red
// (2026-12-07, 2026-12-10: push restock-accepted to supplier-fold = 500 40P01) is B losing.
//
// Production never runs A: a fold commits on its own before any re-fold starts, and a re-fold never writes
// figures_live_since. The fix is in the test: warehouseBackfillDB takes `process_event_lock` FOR SHARE and the report's
// table lock FIRST (lockWarehouseBackfill), holding nothing yet, so the test only ever WAITS for another package's
// writers. Both orders are forced: A's test already folded when B's fold comes, and B's fold already holding the report
// when A's test opens.
//
//	go test -tags raceaudit -p 1 -run 'TestInterleave_WarehouseBackfill_ATestsTransaction' -v ./backend/services/supplier_service/supplier_v1/
package supplier_v1_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
)

func TestInterleave_WarehouseBackfill_ATestsTransactionBesideAnotherPackagesFoldNeverDeadlocks(t *testing.T) {
	t.Run("this package's test has folded when the other package's fold comes", func(t *testing.T) {
		wbdlInterleave(t, false)
	})

	t.Run("the other package's fold holds the report when this package's test opens", func(t *testing.T) {
		wbdlInterleave(t, true)
	})
}

// wbdlInterleave runs A — TestWarehouseBackfill_RefilesEveryFigureAndKeepsEveryTotal's transaction, opened as
// warehouseBackfillDB opens it: its live fold at a warehouse, then the backfill's re-fold of that day — beside B, another
// package's test transaction folding a live accept, parked right before its figures_live_since upsert with its report row
// (ROW EXCLUSIVE) written. bFirst: B is parked before A opens.
func wbdlInterleave(t *testing.T, bFirst bool) {
	ctx := context.Background()
	watch := san_testdb.Pool(t)

	figInstallRawPause(watch)

	dbA := san_testdb.DB(t)
	svcA := newService(t, dbA)
	pidA := dlBackendPID(t, dbA)

	dbB := san_testdb.DB(t)
	svcB := newService(t, dbB)
	pidB := dlBackendPID(t, dbB)

	// A's accept, received at Warehouse A — the backfill re-folds its day.
	day := "2026-10-03"
	accepted := inWarehouse(accept(35401, sellingA, salSumber, day,
		line{product: salKaos, ordered: 10, total: 100_000, accepted: 9, broken: 1}), whA)

	// B's accept: another team, supplier, product and day — no key shared with A.
	elsewhere := accept(35402, sellingB, rfOther, "2026-10-11", line{product: 300, ordered: 2, total: 8_000, accepted: 2})

	pause := figNewPause("LEAST(supplier_service_metadata.value", 1)
	defer pause.let()

	// A's test, step by step on its own connection: the locks warehouseBackfillDB takes, the fold, then — once let — the
	// backfill's re-fold.
	aFolded := make(chan struct{})
	aGo := make(chan struct{})
	aDone := make(chan dlRefold, 1)

	runA := func() {
		err := lockWarehouseBackfill(dbA)
		if err != nil {
			aDone <- dlRefold{err: fmt.Errorf("lock first: %w", err)}
			return
		}

		err = svcA.FoldHandler()(ctx, accepted)
		if err != nil {
			aDone <- dlRefold{err: fmt.Errorf("fold: %w", err)}
			return
		}

		close(aFolded)
		<-aGo

		result, err := svcA.DayRefold(ctx,
			supplier_v1.DayRefoldInput{Report: supplier_v1.ReportRestockDaily, SupplierID: salSumber, Day: day},
			refoldLog{accepts: map[string][]*eventsv1.Event{day: {accepted}}})
		aDone <- dlRefold{result: result, err: err}
	}

	bDone := make(chan error, 1)

	runB := func() {
		bDone <- svcB.FoldHandler()(pause.into(ctx), elsewhere)
	}

	if bFirst {
		go runB()

		if !pause.waitParked(10 * time.Second) {
			t.Fatal("B's fold never reached its figures_live_since upsert")
		}

		close(aGo)

		go runA()
	} else {
		go runA()

		select {
		case <-aFolded:
		case a := <-aDone:
			t.Fatalf("A before its re-fold: %v", a.err)
		case <-time.After(10 * time.Second):
			t.Fatal("A's fold never returned")
		}

		go runB()

		// B is parked holding the report — or waits on A's table lock, when A took it first.
		inside := dlUntil(10*time.Second, func() bool {
			return dlParked(pause) || dlWaiting(t, watch, pidB, "supplier_product_daily_reports")
		})
		if !inside {
			t.Fatal("B's fold never reached the report")
		}

		close(aGo)
	}

	// Once A waits on the report's table lock — or is done — B goes on to its figures_live_since upsert: within the
	// second Postgres waits before it looks for a deadlock, so A, the first to wait, is the one that looks.
	var a dlRefold

	gotA := false

	waited := dlUntil(10*time.Second, func() bool {
		select {
		case a = <-aDone:
			gotA = true

			return true
		default:
		}

		return dlWaiting(t, watch, pidA, "LOCK TABLE supplier_product_daily_reports")
	})
	if !waited {
		t.Fatal("A's test neither finished nor waited on the report's table lock")
	}

	t.Logf("B (pid %d) parked holding the report: %v · A (pid %d) waits on the report's table lock: %v",
		pidB, dlParked(pause), pidA, !gotA)

	pause.let()

	// Each test transaction ends the moment its side is done, as its test would — the other side then finishes.
	var errB error

	gotB := false

	if gotA {
		dbA.Rollback()
	}

	for !gotA || !gotB {
		select {
		case a = <-aDone:
			gotA = true

			dbA.Rollback()
		case errB = <-bDone:
			gotB = true

			dbB.Rollback()
		case <-time.After(20 * time.Second):
			t.Fatalf("stuck — A returned: %v, B returned: %v", gotA, gotB)
		}
	}

	if san_race.Classify(a.err) == san_race.Deadlock || san_race.Classify(errB) == san_race.Deadlock {
		t.Fatalf("40P01 — A's test: %v · B's fold: %v", a.err, errB)
	}

	if a.err != nil || errB != nil {
		t.Fatalf("A's test: %v · B's fold: %v", a.err, errB)
	}

	// The re-fold read the accept the fold had claimed: counted, nothing newly claimed, the row unchanged.
	if a.result.Counted != 1 || a.result.Claimed != 0 {
		t.Fatalf("A's re-fold = %+v — want the folded accept counted and nothing newly claimed", a.result)
	}
}
