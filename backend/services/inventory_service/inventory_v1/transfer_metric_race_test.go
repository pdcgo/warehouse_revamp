//go:build raceaudit

// Concurrency audit for WAREHOUSE TRANSFER'S REPORT (warehouse-transfer-is-the-owners-sixteen-fields): the create, the
// cancel, the accept and a received-count correction each fold their act into `inventory_transfer_reports` inside their
// own stock transaction, AFTER the stock they moved and while they hold the transfer row's lock (the create inserts the
// row, so nobody sees it before it commits). Two acts on one transfer queue on that lock, and each fold reads only what
// its own transaction wrote — so the report must always equal what the migration's re-fold rebuilds from the committed
// transfers, legs, door rows and corrections. Build-tagged: san_race COMMITS.
//
//	go test -tags raceaudit -p 1 -run "TestRace_TransferMetric" -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
)

var transferMetricRaceTables = append([]string{"warehouse_transfer_count_corrections"}, transferTables...)

// transferReportAgrees is THE CHECK: the report as the writes left it equals the re-fold of what committed. Returns the
// rows compared, so a test can say it compared something.
func transferReportAgrees(t *testing.T, db *gorm.DB, round int) int {
	t.Helper()

	folded := transferReportRows(t, db)

	refoldTransfers(t, db)

	refolded := transferReportRows(t, db)
	if strings.Join(refolded, "\n") != strings.Join(folded, "\n") {
		t.Fatalf("round %d: the report differs from the re-fold of what committed:\nfolded:\n  %s\nre-folded:\n  %s",
			round, strings.Join(folded, "\n  "), strings.Join(refolded, "\n  "))
	}

	return len(folded)
}

// transferMarks is Σ each mark of the report — created and accepted, out and in.
func transferMarks(t *testing.T, db *gorm.DB) (outCreated, inCreated, outAccepted, inAccepted int64) {
	t.Helper()

	var m struct{ OutCreated, InCreated, OutAccepted, InAccepted int64 }

	err := db.Raw(`SELECT COALESCE(SUM(out_created), 0) AS out_created, COALESCE(SUM(in_created), 0) AS in_created,
		COALESCE(SUM(out_accepted), 0) AS out_accepted, COALESCE(SUM(in_accepted), 0) AS in_accepted
		FROM inventory_transfer_reports`).Scan(&m).Error
	if err != nil {
		t.Fatalf("the marks: %v", err)
	}

	return m.OutCreated, m.InCreated, m.OutAccepted, m.InAccepted
}

// ⚠ EIGHT STAFF ACCEPT ONE BOX: the accept is folded ONCE — accepted 4 on both sides, one transaction each.
func TestRace_TransferMetric_EightAcceptsFoldOnce(t *testing.T) {
	h := san_race.New(t, transferMetricRaceTables...)
	rack := raceTransferSeed(t, h.DB(), 10, raceProductA)
	svc := raceService(h.DB())
	tr := raceShipped(t, svc, 4)

	res := h.Race(t, 8, func(int) error {
		err := raceAccept(svc, tr, rack)
		if connect.CodeOf(err) == connect.CodeFailedPrecondition {
			return nil
		}

		return err
	})
	res.Report(t)

	if res.Failed() != 0 {
		t.Fatalf("%d accepts failed otherwise than already accepted", res.Failed())
	}

	var accepted struct{ Out, In int64 }
	h.DB().Raw(`SELECT COALESCE(SUM(out_accepted_count), 0) AS out, COALESCE(SUM(in_accepted_count), 0) AS in
		FROM inventory_transfer_reports`).Scan(&accepted)

	if _, _, outTx, inTx := transferMarks(t, h.DB()); accepted.Out != 4 || accepted.In != 4 || outTx != 1 || inTx != 1 {
		t.Fatalf("accepted %d out / %d in, transactions %d / %d — want the box of 4 folded once on each side",
			accepted.Out, accepted.In, outTx, inTx)
	}

	if transferReportAgrees(t, h.DB(), 0) == 0 {
		t.Fatal("compared nothing")
	}
}

// THE TEAM CANCELS AS A CONFIRMS, twelve rounds, each side held back on alternate rounds so both orders are hit: a
// cancelled transfer's created nets to zero (its marks too), a processed one keeps them — never a cancel folded against
// a take the other moved.
func TestRace_TransferMetric_ACancelAgainstTheProcess(t *testing.T) {
	h := san_race.New(t, transferMetricRaceTables...)
	raceTransferSeed(t, h.DB(), 40, raceProductA)
	svc := raceService(h.DB())

	const rounds = 12

	var cancelled, processed int64

	for round := range rounds {
		tr, err := raceTransferCreate(svc, wtLine(raceProductA, 2))
		if err != nil {
			t.Fatalf("round %d: create: %v", round, err)
		}

		res := h.Race(t, 2, func(i int) error {
			if i == round%2 {
				time.Sleep(time.Duration(round%5) * time.Millisecond)
			}

			var callErr error

			if i == 0 {
				_, callErr = svc.WarehouseTransferCancel(context.Background(), connect.NewRequest(&inventoryv1.WarehouseTransferCancelRequest{
					TeamId: raceOwner, TransferId: tr.GetId(),
				}))
			} else {
				_, callErr = svc.WarehouseTransferProcess(context.Background(), connect.NewRequest(&inventoryv1.WarehouseTransferProcessRequest{
					TeamId: raceWarehouse, TransferId: tr.GetId(),
				}))
			}

			if connect.CodeOf(callErr) == connect.CodeFailedPrecondition {
				return nil
			}

			return callErr
		})
		res.Report(t)

		if res.Failed() != 0 {
			t.Fatalf("round %d: %d failed otherwise than refused", round, res.Failed())
		}

		var status string
		h.DB().Raw(`SELECT status FROM warehouse_transfers WHERE id = ?`, tr.GetId()).Scan(&status)

		if status == "cancel" {
			cancelled++
		} else {
			processed++
		}

		if outTx, inTx, _, _ := transferMarks(t, h.DB()); outTx != processed || inTx != processed {
			t.Fatalf("round %d: created transactions %d / %d — want %d (the transfers still standing)", round, outTx, inTx,
				processed)
		}

		transferReportAgrees(t, h.DB(), round)
	}

	t.Logf("%d rounds: cancelled %d, processed %d", rounds, cancelled, processed)
}

// ⚠ SIXTEEN CREATES AT ONCE over 20 units, half listing the products the other way round: 10 open, 6 refused for stock —
// and the report holds exactly the ten's created, nothing of the refused six.
func TestRace_TransferMetric_CreatesAtOnceFoldOnlyWhatOpened(t *testing.T) {
	h := san_race.New(t, transferMetricRaceTables...)
	raceTransferSeed(t, h.DB(), 10, raceProductA, raceProductB)
	svc := raceService(h.DB())

	res := h.Race(t, 16, func(i int) error {
		lines := []*inventoryv1.WarehouseTransferLine{wtLine(raceProductA, 2), wtLine(raceProductB, 1)}
		if i%2 == 1 {
			lines[0], lines[1] = lines[1], lines[0]
		}

		_, err := raceTransferCreate(svc, lines...)
		if connect.CodeOf(err) == connect.CodeFailedPrecondition {
			return nil
		}

		return err
	})
	res.Report(t)

	if n := res.Count(san_race.Deadlock); n != 0 || res.Failed() != 0 {
		t.Fatalf("%d deadlocked, %d failed", n, res.Failed())
	}

	var created struct{ Out, In int64 }
	h.DB().Raw(`SELECT COALESCE(SUM(out_created_count), 0) AS out, COALESCE(SUM(in_created_count), 0) AS in
		FROM inventory_transfer_reports`).Scan(&created)

	if created.Out != 30 || created.In != 30 {
		t.Fatalf("created %d out / %d in — want the ten opened transfers' 30 units", created.Out, created.In)
	}

	if transferReportAgrees(t, h.DB(), 0) == 0 {
		t.Fatal("compared nothing")
	}
}

// ⚠ EIGHT CORRECT ONE LINE AT ONCE, three rounds: one lands each round, and the report's accepted and missing move by
// exactly the landed correction's units — the same as the re-fold of the corrections that committed.
func TestRace_TransferMetric_CorrectionsAtOnceFoldOnlyTheOneThatLanded(t *testing.T) {
	h := san_race.New(t, transferMetricRaceTables...)
	rack := raceTransferSeed(t, h.DB(), 10, raceProductA)
	svc := raceService(h.DB())

	tr := raceShipped(t, svc, 8)

	err := raceAccept(svc, tr, rack)
	if err != nil {
		t.Fatalf("accept: %v", err)
	}

	item := tr.GetItems()[0]

	for round := range 3 {
		var now int64
		h.DB().Raw(`SELECT arrived_count FROM warehouse_transfer_items WHERE id = ?`, item.GetId()).Scan(&now)

		res := h.Race(t, 8, func(i int) error {
			_, err := svc.WarehouseTransferReceivedCountCorrect(raceCountOwner(raceReceiver),
				connect.NewRequest(&inventoryv1.WarehouseTransferReceivedCountCorrectRequest{
					TeamId: raceReceiver, TransferId: tr.GetId(), Reason: "race",
					Lines: []*inventoryv1.ReceivedCountLine{{
						ItemId: item.GetId(), ExpectedReceivedCount: now, ReceivedCount: now - 1 - int64(i%2), PlacementId: rack,
					}},
				}))
			if connect.CodeOf(err) == connect.CodeFailedPrecondition {
				return nil
			}

			return err
		})
		res.Report(t)

		if n := res.Count(san_race.Deadlock); n != 0 || res.Failed() != 0 {
			t.Fatalf("round %d: %d deadlocked, %d failed", round, n, res.Failed())
		}

		var line struct{ Arrived, Accepted, Missing int64 }
		h.DB().Raw(`SELECT (SELECT arrived_count FROM warehouse_transfer_items WHERE id = @item) AS arrived,
			(SELECT COALESCE(SUM(in_accepted_count), 0) FROM inventory_transfer_reports) AS accepted,
			(SELECT COALESCE(SUM(missing_count), 0) FROM inventory_transfer_reports) AS missing`,
			map[string]any{"item": item.GetId()}).Scan(&line)

		if line.Accepted != line.Arrived || line.Missing != 8-line.Arrived {
			t.Fatalf("round %d: the line arrived %d, the report accepted %d and missing %d — want %d and %d", round,
				line.Arrived, line.Accepted, line.Missing, line.Arrived, 8-line.Arrived)
		}

		transferReportAgrees(t, h.DB(), round)
	}
}
