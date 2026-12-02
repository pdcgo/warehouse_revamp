//go:build perfaudit

// Statement audit for the restock's two writes that lost the old one-per-writer notes (backlog #218,
// a-restocks-notes-are-a-timeline-added-to-never-edited): the RAISE writes no note columns on `restocks` any more and
// adds its note straight to `restock_notes`; the EDIT carries no note, so it neither writes the four note columns nor
// adds a timeline row. On the ledger background (perfLedgerBackground — 10 000 restocks, 50 000 lines), each call's
// wall time and statement count, and two pins: a raise with a note sends exactly ONE statement more than a raise
// without (its timeline insert), and no edit touches `restock_notes`.
//
//	go test -tags perfaudit -p 1 -count=1 -run 'TestPerf_RestockRequestWrites' -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"fmt"
	"strings"
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

func TestPerf_RestockRequestWrites(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	perfLedgerBackground(t, db)

	svc := inventory_v1.NewService(db, nil, nil, nil, (&sentEvents{}).send, perfFacts(20), nil, nil, nil, nil)

	const size = 5

	items := func(count int64) []*inventoryv1.RestockRequestItem {
		out := make([]*inventoryv1.RestockRequestItem, 0, size)
		for _, product := range perfProducts(size) {
			out = append(out, &inventoryv1.RestockRequestItem{ProductId: product, ProductCode: "PERF", Name: "Perf", Count: count, Total: 100000})
		}

		return out
	}

	raise := func(note string) (*inventoryv1.RestockRequest, error) {
		created, err := svc.RestockRequestCreate(ctxUser(1), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
			TeamId: otMelati, WarehouseId: otWarehouse, FinanceAccountId: 7, ShipmentCost: 15000, Note: note, Items: items(10),
		}))
		if err != nil {
			return nil, err
		}

		return created.Msg.GetRequest(), nil
	}

	touchesNotes := func(name string) {
		t.Helper()

		for _, q := range probe.Queries() {
			if strings.Contains(q.SQL, "restock_notes") {
				t.Fatalf("%s touched restock_notes: %s", name, q.SQL)
			}
		}
	}

	withNote := perfRun(t, db, probe, "RestockRequestCreate with a note", size, func(int) error {
		_, err := raise("titip ke driver")
		return err
	})

	inserts := 0
	for _, q := range probe.Queries() {
		if strings.HasPrefix(strings.TrimSpace(q.SQL), "INSERT INTO \"restock_notes\"") {
			inserts++
		}
	}

	if inserts != 1 {
		t.Fatalf("a raise with a note sent %d timeline inserts, want 1", inserts)
	}

	without := perfRun(t, db, probe, "RestockRequestCreate without a note", size, func(int) error {
		_, err := raise("")
		return err
	})
	touchesNotes("a raise without a note")

	if withNote != without+1 {
		t.Fatalf("a raise with a note sent %d statements, without %d — want exactly one more (its timeline insert)", withNote, without)
	}

	raised := make([]*inventoryv1.RestockRequest, 0, 6)

	for range 6 {
		r, err := raise("awal")
		if err != nil {
			t.Fatalf("raise: %v", err)
		}

		raised = append(raised, r)
	}

	edit := perfRun(t, db, probe, "RestockRequestUpdate ongoing, a line", size, func(run int) error {
		r := raised[run]

		_, err := svc.RestockRequestUpdate(ctxUser(1), connect.NewRequest(&inventoryv1.RestockRequestUpdateRequest{
			TeamId: otMelati, RequestId: r.GetId(), WarehouseId: otWarehouse, FinanceAccountId: 7, ShipmentCost: 15000,
			Items: items(12),
		}))

		return err
	})
	touchesNotes("an ongoing edit")

	resi := perfRun(t, db, probe, "RestockRequestUpdate ongoing, the resi only", size, func(run int) error {
		r := raised[run]

		_, err := svc.RestockRequestUpdate(ctxUser(1), connect.NewRequest(&inventoryv1.RestockRequestUpdateRequest{
			TeamId: otMelati, RequestId: r.GetId(), WarehouseId: otWarehouse, FinanceAccountId: 7, ShipmentCost: 15000,
			Receipt: fmt.Sprintf("PERF-RESI-%d", r.GetId()), Items: items(12),
		}))

		return err
	})
	touchesNotes("an edit of the resi")

	t.Logf("statements: raise with a note=%d, without=%d · ongoing edit of a line=%d, of the resi=%d", withNote, without, edit, resi)
}
