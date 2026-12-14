//go:build perfaudit

// Performance audit for OrderDraftByExternalRefs (the audit-rpc-performance skill) — the order form's one-ref ask and
// the contract's cap (50 refs), over 50 000 drafts in ONE team (an app pushing all day and nobody pruning — drafts
// never expire), three sources (two apps and the form's `manual`), five shops — and the side panel's ask WITHOUT a shop
// (the-panel-marks-what-is-already-in-our-system): a Shopee list page's 40 order numbers, team-wide.
//
//	go test -tags perfaudit -run TestPerf_OrderDraftByExternalRefs -v ./backend/services/selling_service/selling_v1/
package selling_v1_test

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// seedDraftBacklog seeds 50 000 drafts in team 2 (ten authors, three sources — two apps and `manual` — five shops)
// and 10 000 in team 3, on refs "2511" + ten digits.
func seedDraftBacklog(t *testing.T, db *gorm.DB) {
	t.Helper()

	const (
		team  uint64 = 2
		rows         = 50_000
		shops        = 5
	)

	sources := []string{"scraper-app", "other-app", "manual"}
	at := time.Now().Add(-48 * time.Hour)

	drafts := make([]selling_service_models.OrderDraft, 0, rows+10_000)

	for i := range rows {
		drafts = append(drafts, selling_service_models.OrderDraft{
			TeamID:        team,
			AuthorUserID:  uint64(7 + i%10),
			Source:        sources[i%len(sources)],
			ExternalID:    fmt.Sprintf("2511%010d", i),
			ShopID:        uint64(31 + i%shops),
			TouchedFields: "[]",
			CreatedAt:     at,
			UpdatedAt:     at,
		})
	}

	// Another team, so team_id has to narrow.
	for i := range 10_000 {
		drafts = append(drafts, selling_service_models.OrderDraft{
			TeamID: 3, AuthorUserID: 50, Source: "scraper-app", ExternalID: fmt.Sprintf("2511%010d", i),
			ShopID: 31, TouchedFields: "[]", CreatedAt: at, UpdatedAt: at,
		})
	}

	san_perf.SeedRows(t, db, drafts)
}

// spreadRefs is n of the seeded refs, 997 apart — across shops, sources and authors.
func spreadRefs(n int) []string {
	out := make([]string, 0, n)
	for k := range n {
		out = append(out, fmt.Sprintf("2511%010d", k*997))
	}

	return out
}

// The asks the audit times: the order form's (one shop, 1 ref / the 50-ref cap) and the side panel's (no shop, a Shopee
// list page's 40 order numbers).
var draftRefAsks = []struct {
	name string
	shop uint64
	refs []string
}{
	{"1 ref (the form)", 31, []string{fmt.Sprintf("2511%010d", 12_345)}},
	{"50 refs (the cap)", 31, spreadRefs(50)},
	{"40 refs, no shop (the side panel)", 0, spreadRefs(40)},
}

func TestPerf_OrderDraftByExternalRefs(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

	const team uint64 = 2

	seedDraftBacklog(t, db)

	svc := newService(t, db)
	ctx := asUser(7)

	for _, tc := range draftRefAsks {
		req := &sellingv1.OrderDraftByExternalRefsRequest{
			TeamId: team,
			Filter: &sellingv1.OrderDraftByExternalRefsFilter{ShopId: tc.shop, Refs: tc.refs},
		}

		// Warm-up: schema reflection and pool setup are not this RPC's cost.
		_, err := svc.OrderDraftByExternalRefs(ctx, connect.NewRequest(req))
		if err != nil {
			t.Fatalf("warm-up (%s): %v", tc.name, err)
		}

		walls := make([]time.Duration, 0, 5)

		var resp *connect.Response[sellingv1.OrderDraftByExternalRefsResponse]

		for range 5 {
			probe.Reset()

			wall, dbTime := probe.Measure(func() {
				resp, err = svc.OrderDraftByExternalRefs(ctx, connect.NewRequest(req))
			})
			if err != nil {
				t.Fatalf("%s: %v", tc.name, err)
			}

			walls = append(walls, wall)
			t.Logf("%s: wall=%v db=%v go=%v queries=%d", tc.name, wall, dbTime, wall-dbTime, probe.Count())
		}

		t.Logf("%s: %d refs answered · MEDIAN wall %v", tc.name, len(resp.Msg.GetItems()), san_perf.Median(walls))
		probe.Report(t, "OrderDraftByExternalRefs — "+tc.name)

		for _, q := range probe.Queries() {
			if strings.Contains(q.SQL, "SAVEPOINT") || strings.Contains(q.SQL, "RELEASE") {
				continue
			}

			san_perf.Explain(t, db, q.SQL)
		}
	}
}

// THE SIDE PANEL'S INDEX, BEFORE AND AFTER (selling 00060, order_drafts_team_external_idx) — in ONE process on ONE
// seed: the three asks and every writer of order_drafts, timed WITH the index, then with it DROPPED inside this test's
// transaction (the before), then with it back — so the two "with" passes show the run's own drift.
//
// The writers: OrderDraftPush creating a draft (an INSERT: one more index entry) and re-pushing it (an UPDATE of
// neither team_id nor external_id, and no partial index on the table — HOT-eligible either way), OrderDraftUpdate, and
// OrderDraftDelete (OrderCreate's finalize deletes its draft with the same one-row DELETE, which touches no index).
//
//	go test -tags perfaudit -run TestPerf_OrderDraftTeamExternalIdx_BeforeAfter -v ./backend/services/selling_service/selling_v1/
func TestPerf_OrderDraftTeamExternalIdx_BeforeAfter(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

	const (
		team   uint64 = 2
		author uint64 = 7
		writes        = 40
	)

	seedDraftBacklog(t, db)

	svc := newService(t, db)
	ctx := asUser(author)
	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	median := func(n int, call func(i int) error) time.Duration {
		walls := make([]time.Duration, 0, n)

		for i := range n {
			var err error

			probe.Reset()

			wall, _ := probe.Measure(func() {
				err = call(i)
			})
			if err != nil {
				t.Fatalf("call %d: %v", i, err)
			}

			walls = append(walls, wall)
		}

		return san_perf.Median(walls)
	}

	pass := func(label string) {
		for _, tc := range draftRefAsks {
			req := &sellingv1.OrderDraftByExternalRefsRequest{
				TeamId: team,
				Filter: &sellingv1.OrderDraftByExternalRefsFilter{ShopId: tc.shop, Refs: tc.refs},
			}

			_, err := svc.OrderDraftByExternalRefs(ctx, connect.NewRequest(req)) // warm-up
			if err != nil {
				t.Fatalf("%s warm-up: %v", tc.name, err)
			}

			wall := median(9, func(int) error {
				_, err := svc.OrderDraftByExternalRefs(ctx, connect.NewRequest(req))

				return err
			})

			t.Logf("[%s] READ %s: median wall %v", label, tc.name, wall)

			if tc.shop == 0 {
				for _, q := range probe.Queries() {
					if strings.HasPrefix(strings.TrimSpace(q.SQL), "SELECT") {
						san_perf.Explain(t, db, q.SQL)
					}
				}
			}
		}

		ids := make([]uint64, writes)
		ref := func(i int) string { return fmt.Sprintf("PANEL-%s-%03d", strings.ReplaceAll(label, " ", "-"), i) }

		push := func(i int) error {
			msg := scrape()
			msg.TeamId = team
			msg.ExternalId = ref(i)

			res, err := svc.OrderDraftPush(ctx, connect.NewRequest(msg))
			if err == nil {
				ids[i] = res.Msg.GetDraft().GetId()
			}

			return err
		}

		t.Logf("[%s] WRITE OrderDraftPush (create): median wall %v", label, median(writes, push))
		t.Logf("[%s] WRITE OrderDraftPush (re-push, update): median wall %v", label, median(writes, push))

		t.Logf("[%s] WRITE OrderDraftUpdate: median wall %v", label, median(writes, func(i int) error {
			name := fmt.Sprintf("Budi %d", i)
			_, err := svc.OrderDraftUpdate(ctx, connect.NewRequest(&sellingv1.OrderDraftUpdateRequest{
				TeamId:       team,
				DraftId:      ids[i],
				CustomerName: &name,
			}))

			return err
		}))

		t.Logf("[%s] WRITE OrderDraftDelete: median wall %v", label, median(writes, func(i int) error {
			_, err := svc.OrderDraftDelete(ctx, connect.NewRequest(&sellingv1.OrderDraftDeleteRequest{
				TeamId:   team,
				DraftIds: []uint64{ids[i]},
			}))

			return err
		}))
	}

	pass("with index")

	// The before: the index dropped under a SAVEPOINT, and the savepoint rolled back after — the MIGRATION's index comes
	// back. (Re-creating it here would not do: an index built in this transaction over its own HOT-updated rows is
	// flagged `indcheckxmin`, and this transaction's planner may not use it — the read then seq-scans as if absent.)
	err := quiet.Exec("SAVEPOINT before_the_panel_index").Error
	if err != nil {
		t.Fatalf("savepoint: %v", err)
	}

	err = quiet.Exec("DROP INDEX order_drafts_team_external_idx").Error
	if err != nil {
		t.Fatalf("drop the index (the before): %v", err)
	}

	pass("WITHOUT index (before)")

	err = quiet.Exec("ROLLBACK TO SAVEPOINT before_the_panel_index").Error
	if err != nil {
		t.Fatalf("rollback to the savepoint: %v", err)
	}

	pass("with index again")
}
