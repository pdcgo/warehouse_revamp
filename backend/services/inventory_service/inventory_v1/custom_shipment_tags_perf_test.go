//go:build perfaudit

// Performance audit (the audit-rpc-performance skill) for the CUSTOM SHIPMENT TAGS (backlog #192,
// custom-shipments-have-their-own-tag-list): CustomShipmentList with `tag_ids` (any of) on TestPerf_CustomShipmentList's
// volume — P1's background (20 000 samples over 30 teams and 20 warehouses, a reship per background restock) plus the
// busy pair (40 000 parcels: team 900 owns 30 000, Gudang 950 ships 35 000) — with ~52 000 tag links: five background
// tags (one parcel in 3, 5, 7, 11, 13), a middling tag (one in 53) and a rare one (one in 503), moduli prime to the
// fixture's 4 / 8 / 10 so every reader holds each. As the seller (900), the warehouse (950) and a small seller (107). Each pick is measured
// without and with 00067's `custom_shipment_tag_links_tag_idx` (tag_id, custom_shipment_id), in ONE process on ONE seed,
// and so are the index's writers — the put-on / take-off pair, the admins' delete — and the admins' counting list. The
// unfiltered list's page now also reads its tags (one statement per page): logged with its query count and the
// statement's own time.
//
//	go test -tags perfaudit -run 'TestPerf_CustomShipmentList_TagFilter' -v ./backend/services/inventory_service/inventory_v1/
package inventory_v1_test

import (
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// perfTagReaders: the busy seller (30 000 parcels), the busy warehouse (35 000) and a SMALL background seller (team
// 107, ~670 parcels) — where a tag on a third of every team's parcels could drive the plan from the tag across every
// team instead of from the team's own few.
var perfTagReaders = []uint64{csPerfTeam, csPerfWarehouse, 107}

// perfTagSeed writes the seven tags and their ~52 000 links over every parcel already seeded, then ANALYZEs; it answers
// the common, middling and rare tags' ids and the two seeding helpers.
func perfTagSeed(t *testing.T, db *gorm.DB) (common, middling, rare uint64, seed func(string, string) uint64, link func(uint64, int, int)) {
	t.Helper()

	seed = func(name, kind string) uint64 {
		tag := models.CustomShipmentTag{Name: name, Type: kind}

		err := db.Create(&tag).Error
		if err != nil {
			t.Fatal(err)
		}

		return tag.ID
	}

	link = func(tag uint64, modulus, rest int) {
		err := db.Exec(`INSERT INTO custom_shipment_tag_links (custom_shipment_id, tag_id)
			SELECT id, ? FROM custom_shipments WHERE id % ? = ?`, tag, modulus, rest).Error
		if err != nil {
			t.Fatal(err)
		}
	}

	common = seed("perf-Umum", "custom")
	link(common, 3, 0)

	for i, modulus := range []int{5, 7, 11, 13} {
		link(seed("perf-Latar "+strconv.Itoa(i), "custom"), modulus, 1)
	}

	middling = seed("perf-Sedang", "custom")
	link(middling, 53, 3)

	rare = seed("perf-Langka", "system")
	link(rare, 503, 7)

	for _, sql := range []string{`ANALYZE custom_shipments`, `ANALYZE custom_shipment_tags`, `ANALYZE custom_shipment_tag_links`} {
		err := db.Exec(sql).Error
		if err != nil {
			t.Fatal(err)
		}
	}

	return common, middling, rare, seed, link
}

func TestPerf_CustomShipmentList_TagFilter(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

	perfCustomShipmentBackground(t, db)
	perfCustomShipmentBusyPair(t, db)

	common, middling, rare, seed, link := perfTagSeed(t, db)

	var parcels, links int64

	db.Raw(`SELECT count(*) FROM custom_shipments`).Scan(&parcels)
	db.Raw(`SELECT count(*) FROM custom_shipment_tag_links`).Scan(&links)
	t.Logf("seed: %d parcels, %d tag links", parcels, links)

	for _, team := range perfTagReaders {
		for _, tag := range []uint64{common, middling, rare} {
			var n int64

			err := db.Raw(`SELECT count(*) FROM custom_shipment_tag_links l JOIN custom_shipments c ON c.id = l.custom_shipment_id
				WHERE l.tag_id = ? AND (c.team_id = ? OR c.warehouse_id = ?)`, tag, team, team).Scan(&n).Error
			if err != nil {
				t.Fatal(err)
			}

			t.Logf("team %d holds %d parcels carrying tag %d", team, n, tag)
		}
	}

	svc := inventory_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil, nil)
	ctx := t.Context()

	list := func(team uint64, tags []uint64) func() {
		return func() {
			_, err := svc.CustomShipmentList(ctx, connect.NewRequest(&inventoryv1.CustomShipmentListRequest{
				TeamId: team, Filter: &inventoryv1.CustomShipmentListFilter{TagIds: tags},
				Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
			}))
			if err != nil {
				t.Fatalf("CustomShipmentList: %v", err)
			}
		}
	}

	manage := func() {
		_, err := svc.CustomShipmentTagManageList(ctx, connect.NewRequest(&inventoryv1.CustomShipmentTagManageListRequest{
			Page: &commonv1.CommonPagination{Page: 1, Limit: 50},
		}))
		if err != nil {
			t.Fatalf("CustomShipmentTagManageList: %v", err)
		}
	}

	// One of the warehouse's parcels the writers tag and untag.
	var target uint64

	db.Raw(`SELECT max(id) FROM custom_shipments WHERE warehouse_id = ?`, csPerfWarehouse).Scan(&target)

	tagPair := func() {
		_, err := svc.CustomShipmentTagAdd(ctxUser(1), connect.NewRequest(&inventoryv1.CustomShipmentTagAddRequest{
			TeamId: csPerfWarehouse, CustomShipmentId: target, TagId: middling,
		}))
		if err != nil {
			t.Fatalf("CustomShipmentTagAdd: %v", err)
		}

		_, err = svc.CustomShipmentTagRemove(ctxUser(1), connect.NewRequest(&inventoryv1.CustomShipmentTagRemoveRequest{
			TeamId: csPerfWarehouse, CustomShipmentId: target, TagId: middling,
		}))
		if err != nil {
			t.Fatalf("CustomShipmentTagRemove: %v", err)
		}
	}

	picks := []struct {
		name string
		tags []uint64
	}{
		{"no tag", nil},
		{"rare", []uint64{rare}},
		{"middling", []uint64{middling}},
		{"common", []uint64{common}},
		{"rare or common", []uint64{rare, common}},
	}

	median := func(call func(), runs int) (time.Duration, int) {
		call() // warm-up

		walls := make([]time.Duration, 0, runs)
		queries := 0

		for range runs {
			probe.Reset()
			wall, _ := probe.Measure(call)
			walls = append(walls, wall)
			queries = probe.Count()
		}

		return san_perf.Median(walls), queries
	}

	deleteNo := 0

	measure := func(label string) {
		for _, team := range perfTagReaders {
			for _, pick := range picks {
				wall, queries := median(list(team, pick.tags), 7)
				t.Logf("%s · team %d · CustomShipmentList (%s) MEDIAN wall %v, queries %d", label, team, pick.name, wall, queries)
			}

			// The plans of the list's count and page under the rare and the common pick (SAVEPOINT / RELEASE skipped:
			// EXPLAIN refuses them).
			for _, pick := range picks {
				if pick.name != "rare" && pick.name != "common" {
					continue
				}

				probe.Reset()
				list(team, pick.tags)()

				for _, q := range probe.Queries() {
					if strings.Contains(q.SQL, "custom_shipment_tag_links cstl") && !strings.Contains(q.SQL, "SAVEPOINT") {
						t.Logf("%s · team %d · %s · plan:\n%s", label, team, pick.name, san_perf.Explain(t, db, q.SQL))
					}
				}
			}
		}

		// The page's tags (customShipmentTagsOf) — the one statement every list page now adds: its own time and plan.
		probe.Reset()
		list(csPerfWarehouse, nil)()

		for _, q := range probe.Queries() {
			if strings.Contains(q.SQL, "custom_shipment_tag_links.custom_shipment_id IN") {
				t.Logf("%s · the page's tags statement: %v (%d rows) · plan:\n%s", label, q.Duration, q.Rows, san_perf.Explain(t, db, q.SQL))
			}
		}

		wall, queries := median(manage, 7)
		t.Logf("%s · CustomShipmentTagManageList (7 tags counted) MEDIAN wall %v, queries %d", label, wall, queries)

		// The index's writers: the put-on / take-off pair a person waits on, and the admins' delete of a middling tag.
		wall, queries = median(tagPair, 21)
		t.Logf("%s · CustomShipmentTagAdd + Remove MEDIAN wall %v (both calls), queries %d", label, wall, queries)

		deletes := make([]time.Duration, 0, 3)

		for range 3 {
			deleteNo++
			doomed := seed("perf-Hapus "+strconv.Itoa(deleteNo), "custom")
			link(doomed, 53, 11)

			probe.Reset()
			wall, _ := probe.Measure(func() {
				res, err := svc.CustomShipmentTagDelete(ctx, connect.NewRequest(&inventoryv1.CustomShipmentTagDeleteRequest{TagId: doomed}))
				if err != nil || res.Msg.GetCustomShipmentCount() == 0 {
					t.Fatalf("CustomShipmentTagDelete: %v, %v", res, err)
				}
			})
			deletes = append(deletes, wall)
		}

		t.Logf("%s · CustomShipmentTagDelete (~1 100 links off) MEDIAN wall %v", label, san_perf.Median(deletes))
	}

	// Without the tag-side index first — dropped inside the test's transaction, so it comes back with the rollback.
	err := db.Exec(`DROP INDEX custom_shipment_tag_links_tag_idx`).Error
	if err != nil {
		t.Fatal(err)
	}

	err = db.Exec(`ANALYZE custom_shipment_tag_links`).Error
	if err != nil {
		t.Fatal(err)
	}

	measure("WITHOUT custom_shipment_tag_links_tag_idx")

	err = db.Exec(`CREATE INDEX custom_shipment_tag_links_tag_idx ON custom_shipment_tag_links (tag_id, custom_shipment_id)`).Error
	if err != nil {
		t.Fatal(err)
	}

	err = db.Exec(`ANALYZE custom_shipment_tag_links`).Error
	if err != nil {
		t.Fatal(err)
	}

	measure("WITH custom_shipment_tag_links_tag_idx")
}

// THE FENCE (measure-only): the filter's EXISTS as built, against the same EXISTS with `OFFSET 0` inside — which keeps it
// a per-row probe of the link's key after the reader's own scope instead of a semi-join the planner may drive from the
// tag across every team. Each reader × pick: the list's count and page SQL captured from CustomShipmentList, both forms
// run 7 times on one seed (median), the plans of the two worst cases logged.
func TestPerf_CustomShipmentList_TagFilterFence(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

	perfCustomShipmentBackground(t, db)
	perfCustomShipmentBusyPair(t, db)

	common, middling, rare, _, _ := perfTagSeed(t, db)

	svc := inventory_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil, nil)
	fence := regexp.MustCompile(`(cstl\.tag_id IN \([0-9, ]+\))\)`)

	timed := func(sql string) time.Duration {
		walls := make([]time.Duration, 0, 7)

		for range 8 {
			start := time.Now()

			err := db.Exec(sql).Error
			if err != nil {
				t.Fatalf("%v\n%s", err, sql)
			}

			walls = append(walls, time.Since(start))
		}

		return san_perf.Median(walls[1:])
	}

	picks := []struct {
		name string
		tags []uint64
	}{
		{"rare", []uint64{rare}},
		{"middling", []uint64{middling}},
		{"common", []uint64{common}},
		{"rare or common", []uint64{rare, common}},
	}

	for _, team := range perfTagReaders {
		for _, pick := range picks {
			probe.Reset()

			_, err := svc.CustomShipmentList(t.Context(), connect.NewRequest(&inventoryv1.CustomShipmentListRequest{
				TeamId: team, Filter: &inventoryv1.CustomShipmentListFilter{TagIds: pick.tags},
				Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
			}))
			if err != nil {
				t.Fatal(err)
			}

			for _, q := range probe.Queries() {
				if !strings.Contains(q.SQL, "custom_shipment_tag_links cstl") || strings.Contains(q.SQL, "SAVEPOINT") {
					continue
				}

				fenced := fence.ReplaceAllString(q.SQL, "$1 OFFSET 0)")
				if fenced == q.SQL {
					t.Fatalf("the fence did not apply to:\n%s", q.SQL)
				}

				which := "page"
				if strings.HasPrefix(q.SQL, "SELECT count(*)") {
					which = "count"
				}

				t.Logf("team %d · %s · %s: as built %v → fenced %v", team, pick.name, which, timed(q.SQL), timed(fenced))

				if (team == 107 && pick.name == "common") || (team == csPerfWarehouse && pick.name == "rare") {
					t.Logf("team %d · %s · %s · FENCED plan:\n%s", team, pick.name, which, san_perf.Explain(t, db, fenced))
				}
			}
		}
	}
}
