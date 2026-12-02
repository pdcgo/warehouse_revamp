//go:build raceaudit

// THE FULL RUN'S DEADLOCK (backlog #237) — a restock re-fold TEST beside another package's test.
//
// `go test ./...` runs the packages side by side on ONE database, and every san_testdb.DB test is ONE transaction rolled
// back at its end: whatever it locks stays locked until the test ends, beside the other packages' tests. A restock
// re-fold test here folds an accept and then re-folds its day inside that one transaction, while another package's test
// folds a live accept of its own (backend/cmd/app_development's restock acceptance, through the push route; tools/san's
// warehouse backfill, through FoldHandler). Nothing is shared but the report's table and the one row every live accept
// fold writes, `figures_live_since`:
//
//	A  this package's test     fold: the report's upsert (ROW EXCLUSIVE) → figures_live_since (the row, to the end)
//	                           re-fold: its claim → LOCK TABLE supplier_product_daily_reports SHARE ROW EXCLUSIVE ⏸ B
//	B  another package's test  fold: the report's upsert (ROW EXCLUSIVE, to the end) → figures_live_since ⏸ A
//
// Production never runs A: a fold commits on its own before any re-fold starts, and a re-fold never writes
// figures_live_since — so the re-fold's order (claims, then the table) is right, and the cycle lives in the TEST's
// transaction, which holds a fold's rows while it asks for the re-fold's table lock. The fix is there: restockRefoldDB
// takes the report's table lock FIRST (lockRestockReport), holding nothing yet, so the test only ever WAITS for another
// package's writers. Both orders are forced: A's test already running when B's fold comes, and B's fold already holding
// the report when A's test opens.
//
//	go test -tags raceaudit -p 1 -run 'TestInterleave_DayRefold_ATestsTransaction' -v ./backend/services/supplier_service/supplier_v1/
package supplier_v1_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
)

// dlRefold is what A's test got: its re-fold's result, or the first error and where it came.
type dlRefold struct {
	result supplier_v1.DayRefoldResult
	err    error
}

// dlBackendPID is the server process behind one test transaction — its connection, for pg_stat_activity.
func dlBackendPID(t *testing.T, db *gorm.DB) int {
	t.Helper()

	var pid int

	err := db.Raw(`SELECT pg_backend_pid()`).Scan(&pid).Error
	if err != nil {
		t.Fatalf("backend pid: %v", err)
	}

	return pid
}

// dlWaiting reports whether the backend is waiting on a lock right now, in a statement containing `part`.
func dlWaiting(t *testing.T, watch *gorm.DB, pid int, part string) bool {
	t.Helper()

	var n int64

	err := watch.
		Raw(`SELECT count(*) FROM pg_stat_activity WHERE pid = ? AND wait_event_type = 'Lock' AND position(? in query) > 0`,
			pid, part).
		Scan(&n).
		Error
	if err != nil {
		t.Fatalf("pg_stat_activity: %v", err)
	}

	return n > 0
}

// dlParked reports, without waiting, whether the paused fold reached its pause.
func dlParked(p *figPause) bool {
	select {
	case <-p.parked:
		return true
	default:
		return false
	}
}

// dlUntil polls cond every 2 ms; false when d passed first.
func dlUntil(d time.Duration, cond func() bool) bool {
	deadline := time.Now().Add(d)

	for time.Now().Before(deadline) {
		if cond() {
			return true
		}

		time.Sleep(2 * time.Millisecond)
	}

	return cond()
}

func TestInterleave_DayRefold_ATestsTransactionBesideAnotherPackagesFoldNeverDeadlocks(t *testing.T) {
	t.Run("this package's test is already running when the other package's fold comes", func(t *testing.T) {
		dlInterleave(t, false)
	})

	t.Run("the other package's fold holds the report when this package's test opens", func(t *testing.T) {
		dlInterleave(t, true)
	})
}

// dlInterleave runs A — TestDayRefold_Restock_ALostCorrectionIsRebuiltAndClaimed's transaction, opened as
// restockRefoldDB opens it — beside B, another package's test transaction folding a live accept, parked right before
// its figures_live_since upsert with its report row (ROW EXCLUSIVE) written. bFirst: B is parked before A opens.
func dlInterleave(t *testing.T, bFirst bool) {
	ctx := context.Background()
	watch := san_testdb.Pool(t)

	figInstallRawPause(watch)

	dbA := san_testdb.DB(t)
	svcA := newService(t, dbA)
	pidA := dlBackendPID(t, dbA)

	dbB := san_testdb.DB(t)
	svcB := newService(t, dbB)
	pidB := dlBackendPID(t, dbB)

	acceptDay := accept(801, sellingA, rfSupplier, rfDay, line{product: 100, ordered: 10, total: 100_000, accepted: 10})
	lost := corrected(9101, 801, sellingA, rfSupplier, rfDay,
		line{product: 100, ordered: 10, total: 100_000, accepted: -3, lost: 3})

	// B's accept: another supplier, day, product and restock — no key shared with A.
	elsewhere := accept(82370, sellingB, rfOther, "2026-10-11", line{product: 300, ordered: 2, total: 8_000, accepted: 2})

	pause := figNewPause("LEAST(supplier_service_metadata.value", 1)
	defer pause.let()

	// A's test, step by step on its own connection: the table lock restockRefoldDB takes, the fold, then — once let —
	// the re-fold.
	aFolded := make(chan struct{})
	aGo := make(chan struct{})
	aDone := make(chan dlRefold, 1)

	runA := func() {
		err := lockRestockReport(dbA)
		if err != nil {
			aDone <- dlRefold{err: fmt.Errorf("lock first: %w", err)}
			return
		}

		err = svcA.FoldHandler()(ctx, acceptDay)
		if err != nil {
			aDone <- dlRefold{err: fmt.Errorf("fold: %w", err)}
			return
		}

		close(aFolded)
		<-aGo

		result, err := svcA.DayRefold(ctx,
			supplier_v1.DayRefoldInput{Report: supplier_v1.ReportRestockDaily, SupplierID: rfSupplier, Day: rfDay},
			refoldLog{accepts: map[string][]*eventsv1.Event{rfDay: {acceptDay, lost}}})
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

	if a.result.Counted != 2 || a.result.Claimed != 1 || !a.result.Changed() {
		t.Fatalf("A's re-fold = %+v — want the accept and the lost correction counted, the correction claimed", a.result)
	}
}
