//go:build perfaudit

package inventory_v1_test

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// RestockRequestNoteList over 2 000 restocks × 20 notes (40 000 notes, added round-robin so one restock's notes are
// spread over the whole table, as notes added over months are): one restock's timeline, the first page and a later one —
// the restock's scope by primary key, the count and the page on restock_notes_restock_idx (restock_id, id DESC). Then
// RestockRequestNoteAdd, the table's writer. Each is timed WITH 00068's index and again with it DROPPED inside this test's
// transaction (the BEFORE side), so the index's read gain and its write cost come from one process on one seed.
//
//	go test -tags perfaudit -p 1 -count=1 -run 'TestPerf_RestockRequestNoteList' -v ./backend/services/inventory_service/inventory_v1/
func TestPerf_RestockRequestNoteList(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

	now := time.Now()
	restocks := make([]inventory_service_models.Restock, 0, 2_000)

	for i := range 2_000 {
		restocks = append(restocks, inventory_service_models.Restock{
			TeamID:      uint64(2 + i%5),
			WarehouseID: uint64(900 + i%3),
			Status:      "accepted",
			CreatedAt:   now.Add(-time.Duration(i) * time.Hour),
			UpdatedAt:   now,
		})
	}

	san_perf.SeedRows(t, db, &restocks)

	notes := make([]inventory_service_models.RestockNote, 0, 20*len(restocks))
	for n := range 20 {
		for i := range restocks {
			side := inventory_service_models.RestockNoteSideSelling
			if n%2 == 1 {
				side = inventory_service_models.RestockNoteSideWarehouse
			}

			notes = append(notes, inventory_service_models.RestockNote{
				RestockID: restocks[i].ID, Side: side, Note: fmt.Sprintf("catatan %d untuk restok %d", n, i),
				CreatedByUserID: uint64(10 + n), CreatedAt: now.Add(-time.Duration(20-n) * time.Minute),
			})
		}
	}

	san_perf.SeedRows(t, db, &notes)

	svc := inventory_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil, nil)
	restock := restocks[1_000]
	ctx := ctxUser(arrBuyer)

	list := func(page, limit uint32) func() error {
		return func() error {
			resp, err := svc.RestockRequestNoteList(ctx, connect.NewRequest(&inventoryv1.RestockRequestNoteListRequest{
				TeamId: restock.TeamID, RequestId: restock.ID, Page: &commonv1.CommonPagination{Page: page, Limit: limit},
			}))
			if err == nil && resp.Msg.GetPageInfo().GetTotalItems() < 20 {
				err = fmt.Errorf("read %d notes, want at least 20", resp.Msg.GetPageInfo().GetTotalItems())
			}

			return err
		}
	}

	add := func() error {
		_, err := svc.RestockRequestNoteAdd(ctx, connect.NewRequest(&inventoryv1.RestockRequestNoteAddRequest{
			TeamId: restock.TeamID, RequestId: restock.ID, Note: "catatan baru",
		}))

		return err
	}

	cases := []struct {
		name string
		call func() error
		read bool
	}{
		{"RestockRequestNoteList page 1 of 20", list(1, 20), true},
		{"RestockRequestNoteList page 2 of 5", list(2, 5), true},
		{"RestockRequestNoteAdd", add, false},
	}

	run := func(pass string) {
		for _, c := range cases {
			err := c.call()
			if err != nil {
				t.Fatalf("%s %s warm-up: %v", pass, c.name, err)
			}

			walls := make([]time.Duration, 0, 7)

			for range 7 {
				probe.Reset()

				wall, dbTime := probe.Measure(func() { err = c.call() })
				if err != nil {
					t.Fatalf("%s %s: %v", pass, c.name, err)
				}

				walls = append(walls, wall)
				t.Logf("%s %s wall=%v db=%v queries=%d", pass, c.name, wall, dbTime, probe.Count())
			}

			t.Logf("%s %s MEDIAN wall %v, %d queries", pass, c.name, san_perf.Median(walls), probe.Count())

			if !c.read {
				continue
			}

			for _, q := range probe.Queries() {
				sql := strings.TrimSpace(q.SQL)
				if !strings.HasPrefix(sql, "SELECT") {
					continue
				}

				plan := san_perf.Explain(t, db, sql)

				// WITH the index, the count and the page read the restock's notes from it — never a scan of every note.
				if pass == "AFTER (with the index)" && strings.Contains(sql, "restock_notes") && !strings.Contains(plan, "restock_notes_restock_idx") {
					t.Fatalf("%s reads restock_notes without restock_notes_restock_idx:\n%s", c.name, plan)
				}
			}
		}
	}

	run("AFTER (with the index)")

	err := db.Exec(`DROP INDEX restock_notes_restock_idx`).Error
	if err != nil {
		t.Fatal(err)
	}

	run("BEFORE (no index)")
}
