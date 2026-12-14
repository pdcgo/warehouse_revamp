//go:build raceaudit

// THE FULL RUN'S DEADLOCK (backlog #293) — a REPLAY test beside another package's test.
//
// `go test ./...` runs the packages side by side on ONE database, and every san_testdb.DB test is ONE transaction rolled
// back at its end: whatever it locks stays locked until the test ends, beside the other packages' tests. A replay test
// here folds accepts and then replays inside that one transaction, while another package's test folds a live accept of
// its own (backend/cmd/app_development's restock and warehouse-transfer acceptance, through the push route). Nothing is
// shared but `process_event_lock`, which every fold reads FOR SHARE first, and the one row every live accept fold
// writes last, `figures_live_since`:
//
//	A  this package's test     fold: process_event_lock FOR SHARE → … → figures_live_since (the row, to the end)
//	                           replay: its take, process_event_lock FOR UPDATE ⏸ B
//	B  another package's test  fold: process_event_lock FOR SHARE (to the end) → its rows → figures_live_since ⏸ A
//
// The gate's red (TestWarehouseTransferAcceptance_4 / _8: push restock-accepted to supplier-fold = 500 40P01) is B
// losing; A losing is analytic_replay_compute_test.go's replay or its dead-lock UPDATE failing the same way.
//
// Production never runs A: the replay takes its lock in its OWN transaction, never inside a fold's, so every transaction
// there takes process_event_lock before figures_live_since. The cycle lives in the TEST's transaction, which holds a
// fold's row while it asks for the replay's lock. The fix is there: replayDB takes the replay's lock row FIRST
// (lockReplayRow), holding nothing yet, so the test only ever WAITS for another package's fold — and that fold waits at
// its lock check, holding nothing of the test's. Both orders are forced: A's test already running when B's fold comes,
// and B's fold already past its lock check when A's test opens.
//
//	go test -tags raceaudit -p 1 -run 'TestInterleave_ReplayCompute_ATestsTransaction' -v ./backend/services/supplier_service/supplier_v1/
package supplier_v1_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
)

// rdlReplay is what A's test got: its replay's answer, or the first error and where it came.
type rdlReplay struct {
	resp *supplierv1.AnalyticReplayComputeResponse
	err  error
}

func TestInterleave_ReplayCompute_ATestsTransactionBesideAnotherPackagesFoldNeverDeadlocks(t *testing.T) {
	t.Run("this package's replay test is already running when the other package's fold comes", func(t *testing.T) {
		rdlInterleave(t, false)
	})

	t.Run("the other package's fold is past its lock check when this package's replay test opens", func(t *testing.T) {
		rdlInterleave(t, true)
	})
}

// rdlInterleave runs A — TestAnalyticReplayCompute_DeletesFromTheDaySeeksAndUnlocks's transaction, opened as replayDB
// opens it — beside B, another package's test transaction folding a live accept. bFirst: B is parked right before its
// figures_live_since upsert, its lock check (FOR SHARE) and its rows held, before A opens; otherwise B comes once A has
// folded, and runs into whatever A holds.
func rdlInterleave(t *testing.T, bFirst bool) {
	ctx := context.Background()
	watch := san_testdb.Pool(t)

	figInstallRawPause(watch)

	dbA := san_testdb.DB(t)
	svcA := supplier_v1.NewService(dbA, nil, &fakeBroker{window: 31 * 24 * time.Hour}, nil, nil, nil)
	pidA := dlBackendPID(t, dbA)

	dbB := san_testdb.DB(t)
	svcB := newService(t, dbB)
	pidB := dlBackendPID(t, dbB)

	// A's accepts, and the day its replay starts on — after the first one's day, so the live fold's start allows it.
	older := accept(92931, sellingA, 31, jakartaDay(10), line{product: 100, ordered: 1, total: 1000, accepted: 1})
	replayed := accept(92932, sellingA, 31, jakartaDay(5), line{product: 100, ordered: 1, total: 1000, accepted: 1})

	// B's accept: another team, supplier, product and restock — no key shared with A — accepted today, as the
	// acceptance test's is.
	elsewhere := accept(92939, sellingB, rfOther, jakartaDay(0), line{product: 300, ordered: 2, total: 8_000, accepted: 2})

	pause := figNewPause("LEAST(supplier_service_metadata.value", 1)
	defer pause.let()

	// A's test, step by step on its own connection: the lock row replayDB takes, the folds, then — once let — the replay.
	aFolded := make(chan struct{})
	aGo := make(chan struct{})
	aDone := make(chan rdlReplay, 1)

	runA := func() {
		err := lockReplayRow(dbA)
		if err != nil {
			aDone <- rdlReplay{err: fmt.Errorf("lock first: %w", err)}
			return
		}

		for _, event := range []*eventsv1.Event{older, replayed} {
			err = svcA.FoldHandler()(ctx, event)
			if err != nil {
				aDone <- rdlReplay{err: fmt.Errorf("fold %s: %w", event.GetEventId(), err)}
				return
			}
		}

		close(aFolded)
		<-aGo

		resp, err := svcA.AnalyticReplayCompute(ctx, connect.NewRequest(&supplierv1.AnalyticReplayComputeRequest{
			StartDate: jakartaDay(5),
		}))
		if err != nil {
			aDone <- rdlReplay{err: fmt.Errorf("replay: %w", err)}
			return
		}

		aDone <- rdlReplay{resp: resp.Msg}
	}

	bDone := make(chan error, 1)

	// B parks before its figures_live_since upsert only when it goes first; coming second, it runs straight into
	// whatever A holds — the gate's order, where B is the first to wait and so the one Postgres picks.
	runB := func(parked bool) {
		bCtx := ctx
		if parked {
			bCtx = pause.into(ctx)
		}

		bDone <- svcB.FoldHandler()(bCtx, elsewhere)
	}

	if bFirst {
		go runB(true)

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
			t.Fatalf("A before its replay: %v", a.err)
		case <-time.After(10 * time.Second):
			t.Fatal("A's folds never returned")
		}

		go runB(false)

		// B waits on A — at its figures_live_since upsert, or at its lock check when A took the lock row first.
		inside := dlUntil(10*time.Second, func() bool {
			return dlWaiting(t, watch, pidB, "supplier_service_metadata")
		})
		if !inside {
			t.Fatal("B's fold never waited on A")
		}

		close(aGo)
	}

	// Once A waits on the replay's lock row — or is done — a parked B goes on to its figures_live_since upsert: within
	// the second Postgres waits before it looks for a deadlock, so the first to wait is the one that looks.
	var a rdlReplay

	gotA := false

	waited := dlUntil(10*time.Second, func() bool {
		select {
		case a = <-aDone:
			gotA = true

			return true
		default:
		}

		return dlWaiting(t, watch, pidA, "FOR UPDATE")
	})
	if !waited {
		t.Fatal("A's test neither finished nor waited on the replay's lock row")
	}

	t.Logf("B (pid %d) parked past its lock check: %v · A (pid %d) waits on the replay's lock row: %v",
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

	if a.resp.GetStatus() != "started" || a.resp.GetDeletedReportRows() < 1 || a.resp.GetDeletedEventLogs() < 1 {
		t.Fatalf("A's replay = %+v — want started, its day's row and claim deleted", a.resp)
	}
}
