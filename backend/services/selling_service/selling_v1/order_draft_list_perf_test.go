//go:build perfaudit

package selling_v1_test

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// OrderDraftList with its #16 set-wide ready count, over 50 000 drafts: ten authors in team 2 with 5 000 each (an app
// pushing all day and nobody pruning — drafts never expire), two lines and one address row a draft (00046), a third of
// them ready.
func TestPerf_OrderDraftListReadyCount(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

	drafts := make([]selling_service_models.OrderDraft, 0, 50_000)
	at := time.Now().Add(-48 * time.Hour)

	for i := range 50_000 {
		ready := i%3 == 0
		d := selling_service_models.OrderDraft{
			TeamID: 2, AuthorUserID: uint64(7 + i%10), Source: "scraper-app", ExternalID: "SHP-" + strconv.Itoa(i),
			TouchedFields: "[]", CreatedAt: at, UpdatedAt: at,
		}
		if ready {
			d.ShopID, d.WarehouseID, d.PlatformTotal, d.PlatformCreatedAt = 21, 11, 135000, &at
			d.ShipmentChannelID = 1
		}

		drafts = append(drafts, d)
	}

	san_perf.SeedRows(t, db, drafts)

	items := make([]selling_service_models.OrderDraftItem, 0, 100_000)
	addresses := make([]selling_service_models.OrderDraftAddress, 0, len(drafts))

	for _, d := range drafts {
		for k := range 2 {
			items = append(items, selling_service_models.OrderDraftItem{
				DraftID: d.ID, ExternalSKU: "MP-" + strconv.Itoa(k), ExternalName: "Kaos", Quantity: 1, UnitPrice: 50000,
			})
		}

		addresses = append(addresses, selling_service_models.OrderDraftAddress{
			OrderDraftID: d.ID, CustomerName: "Budi", AddressLine: "Jl. Merdeka 1", CreatedAt: at, UpdatedAt: at,
		})
	}

	san_perf.SeedRows(t, db, items)
	san_perf.SeedRows(t, db, addresses)

	svc := newService(t, db)
	ctx := asUser(7)

	calls := map[string]func() error{
		"OrderDraftList page 1": func() error {
			_, err := svc.OrderDraftList(ctx, connect.NewRequest(&sellingv1.OrderDraftListRequest{
				TeamId: 2, Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
			}))

			return err
		},
		"OrderDraftList by source": func() error {
			_, err := svc.OrderDraftList(ctx, connect.NewRequest(&sellingv1.OrderDraftListRequest{
				TeamId: 2, Filter: &sellingv1.OrderDraftListFilter{Source: "scraper-app"},
				Page: &commonv1.CommonPagination{Page: 3, Limit: 20},
			}))

			return err
		},
	}

	for name, call := range calls {
		err := call()
		if err != nil {
			t.Fatalf("%s warm-up: %v", name, err)
		}

		walls := make([]time.Duration, 0, 5)

		for range 5 {
			probe.Reset()

			wall, dbTime := probe.Measure(func() { err = call() })
			if err != nil {
				t.Fatalf("%s: %v", name, err)
			}

			walls = append(walls, wall)
			t.Logf("%s wall=%v db=%v queries=%d", name, wall, dbTime, probe.Count())
		}

		t.Logf("%s MEDIAN wall %v", name, san_perf.Median(walls))

		for _, q := range probe.Queries() {
			t.Log(san_perf.Explain(t, db, q.SQL))
		}
	}
}

// --- the search and the shop filter (the-drafts-list-searches-and-filters-by-shop, #376) --------------------------------

// The perf seed's text: 300 buyer names (20 × 15), 300 product titles (30 kinds × 10 colours — six kinds say "Kaos", so
// about half the drafts carry a Kaos line), one title made rare ("Lasem", ~1% of the drafts).
var (
	perfFirstNames = []string{
		"Budi", "Siti", "Agus", "Dewi", "Rina", "Andi", "Yuni", "Joko", "Ayu", "Hendra",
		"Putri", "Rudi", "Wati", "Eko", "Lina", "Fajar", "Indah", "Bayu", "Nur", "Dian",
	}
	perfLastNames = []string{
		"Santoso", "Wijaya", "Saputra", "Lestari", "Hidayat", "Pratama", "Kusuma", "Rahayu",
		"Nugroho", "Setiawan", "Siregar", "Hasibuan", "Simanjuntak", "Gunawan", "Halim",
	}
	perfProductKinds = []string{
		"Kaos Polos Cotton Combed", "Kaos Oversize Distro", "Kaos Anak Karakter", "Kaos Kaki Sport", "Kaos Lengan Panjang",
		"Kaos Polo Pria", "Kemeja Flanel Kotak", "Celana Jeans Slim", "Celana Chino Pria", "Rok Plisket Premium",
		"Gamis Syari Brokat", "Hijab Segi Empat Voal", "Jaket Bomber Parasut", "Hoodie Polos Fleece", "Sweater Rajut Wanita",
		"Daster Rayon Bali", "Mukena Katun Jepang", "Sarung Tenun Samarinda", "Sepatu Sneakers Pria", "Sandal Jepit Karet",
		"Tas Selempang Kanvas", "Dompet Kulit Lipat", "Topi Baseball Bordir", "Masker Kain 3 Ply", "Botol Minum Tumbler",
		"Casing HP Silikon", "Kabel Data Type C", "Charger Fast Charging", "Lampu LED Tidur", "Sprei Katun Motif",
	}
	perfColours = []string{
		"Hitam", "Putih", "Navy", "Merah Maroon", "Abu Misty", "Hijau Army", "Cream", "Coklat Mocca", "Ungu Lilac", "Biru Denim",
	}
)

// draftSearchSeed is what the search probe needs of its seed: the shops, the caller's sample draft (the terms are cut
// from it; the update writer edits it), its address and lines, and the draft the delete writer removes.
type draftSearchSeed struct {
	shops   []uint64
	sample  selling_service_models.OrderDraft
	address selling_service_models.OrderDraftAddress
	lines   []selling_service_models.OrderDraftItem
	victim  uint64
}

// seedDraftSearch: 50 000 drafts in team 2, ten authors with 5 000 each over five real shops, each with one address row
// and three lines — distinct order numbers, phones and resi (a third have no resi yet), usernames, 300 buyer names and
// 300 titles — a third of them ready. The GIN pending lists are flushed and the tables analysed, as autovacuum leaves a
// live database (an index's fresh rows sit in its pending list, unplanned, until then).
func seedDraftSearch(t *testing.T, db *gorm.DB) draftSearchSeed {
	t.Helper()

	r := rand.New(rand.NewPCG(376, 1))

	titles := make([]string, 0, len(perfProductKinds)*len(perfColours))
	for _, kind := range perfProductKinds {
		for _, colour := range perfColours {
			titles = append(titles, kind+" "+colour)
		}
	}

	titles[137] = "Batik Tulis Lasem Premium"

	seed := draftSearchSeed{}
	for s := range 5 {
		seed.shops = append(seed.shops, insertShop(t, db, 2, fmt.Sprintf("Toko Perf %d", s), fmt.Sprintf("TP%d", s), "shopee"))
	}

	at := time.Now().Add(-48 * time.Hour)

	drafts := make([]selling_service_models.OrderDraft, 0, 50_000)
	names := make([]string, 0, 50_000)

	for i := range 50_000 {
		first, last := perfFirstNames[r.IntN(len(perfFirstNames))], perfLastNames[r.IntN(len(perfLastNames))]
		names = append(names, first+" "+last)

		resi := ""
		if i%3 != 1 {
			resi = fmt.Sprintf("SPXID0%09d", r.IntN(1_000_000_000))
		}

		d := selling_service_models.OrderDraft{
			TeamID: 2, AuthorUserID: uint64(7 + i%10), Source: "scraper-app",
			ExternalID:    fmt.Sprintf("2411%02d%s", 1+r.IntN(28), strings.ToUpper(strconv.FormatInt(1_000_000_000+int64(i)*7919, 36))),
			BuyerUsername: fmt.Sprintf("%s%s%d", strings.ToLower(first), strings.ToLower(last[:3]), r.IntN(1000)),
			ReceiptCode:   resi,
			ShopID:        seed.shops[(i/10)%5],
			TouchedFields: "[]", CreatedAt: at, UpdatedAt: at,
		}
		if i%3 == 0 {
			d.WarehouseID, d.PlatformTotal, d.PlatformCreatedAt, d.ShipmentChannelID = 11, 135000, &at, 1
		}

		drafts = append(drafts, d)
	}

	san_perf.SeedRows(t, db, drafts)

	items := make([]selling_service_models.OrderDraftItem, 0, 150_000)
	addresses := make([]selling_service_models.OrderDraftAddress, 0, len(drafts))

	for i, d := range drafts {
		for k := range 3 {
			items = append(items, selling_service_models.OrderDraftItem{
				DraftID: d.ID, ExternalSKU: "MP-" + strconv.Itoa(k), ExternalName: titles[r.IntN(len(titles))],
				Quantity: 1, UnitPrice: 50000,
			})
		}

		addresses = append(addresses, selling_service_models.OrderDraftAddress{
			OrderDraftID: d.ID, CustomerName: names[i],
			CustomerPhone: fmt.Sprintf("08%d%08d", 11+r.IntN(89), r.IntN(100_000_000)),
			AddressLine:   "Jl. Merdeka No. " + strconv.Itoa(1+r.IntN(200)), CreatedAt: at, UpdatedAt: at,
		})
	}

	san_perf.SeedRows(t, db, items)
	san_perf.SeedRows(t, db, addresses)

	for _, sql := range []string{
		"SELECT gin_clean_pending_list('order_drafts_search_trgm_idx'::regclass)",
		"SELECT gin_clean_pending_list('order_draft_addresses_customer_trgm_idx'::regclass)",
		"SELECT gin_clean_pending_list('order_draft_items_name_trgm_idx'::regclass)",
		"ANALYZE order_drafts",
		"ANALYZE order_draft_addresses",
		"ANALYZE order_draft_items",
	} {
		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	// The caller's (author 7: i % 10 == 0) sample has a resi (i % 3 == 2) and is not ready.
	const sampleAt = 12350

	seed.sample = drafts[sampleAt]
	seed.victim = drafts[sampleAt+10].ID

	for _, it := range items[sampleAt*3 : sampleAt*3+3] {
		seed.lines = append(seed.lines, it)
	}

	seed.address = addresses[sampleAt]

	return seed
}

// perfLikeEscaper is likeEscaper's twin, for the test-only candidate shapes below.
var perfLikeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// perfScanCandidate is a scan shape MEASURED AND NOT BUILT, kept so the audit's comparison can be re-run: "id sets" — the
// address rows' and the lines' matches as `id IN (…)`, which the planner hashes from a sequential read of every team's
// rows — and "unfenced EXISTS" — the built scan (orderDraftSearchScan) without its OFFSET 0, which the planner turns
// back into the same hashed read.
func perfScanCandidate(kind string) func(string) (string, map[string]any) {
	return func(term string) (string, map[string]any) {
		args := map[string]any{"like": "%" + perfLikeEscaper.Replace(term) + "%"}

		own := `(order_drafts.external_id ILIKE @like ESCAPE '\'` +
			` OR order_drafts.buyer_username ILIKE @like ESCAPE '\'` +
			` OR order_drafts.receipt_code ILIKE @like ESCAPE '\'`

		if kind == "id sets" {
			return own +
				` OR order_drafts.id IN (SELECT a.order_draft_id FROM order_draft_addresses a` +
				` WHERE a.customer_name ILIKE @like ESCAPE '\' OR a.customer_phone ILIKE @like ESCAPE '\')` +
				` OR order_drafts.id IN (SELECT i.draft_id FROM order_draft_items i WHERE i.external_name ILIKE @like ESCAPE '\'))`, args
		}

		return own +
			` OR EXISTS (SELECT 1 FROM order_draft_addresses a WHERE a.order_draft_id = order_drafts.id` +
			` AND (a.customer_name ILIKE @like ESCAPE '\' OR a.customer_phone ILIKE @like ESCAPE '\'))` +
			` OR EXISTS (SELECT 1 FROM order_draft_items i WHERE i.draft_id = order_drafts.id` +
			` AND i.external_name ILIKE @like ESCAPE '\'))`, args
	}
}

// dropDraftSearchIndexes drops 00064's three indexes inside the caller's savepoint — the BEFORE of the audit.
func dropDraftSearchIndexes(t *testing.T, db *gorm.DB) {
	t.Helper()

	for _, idx := range []string{"order_drafts_search_trgm_idx", "order_draft_addresses_customer_trgm_idx", "order_draft_items_name_trgm_idx"} {
		err := db.Exec("DROP INDEX " + idx).Error
		if err != nil {
			t.Fatalf("drop %s: %v", idx, err)
		}
	}
}

func perfExec(t *testing.T, db *gorm.DB, sql string) {
	t.Helper()

	err := db.Exec(sql).Error
	if err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

// OrderDraftList's search and shop filter at 50 000 drafts × 3 lines (#376): each term class without 00064's indexes
// (the before) and with them, under the built shape and each shape forced, the built shape's SELECTs explained; then
// each plan-cache mode; then the three tables' writers with and without the indexes (perfDraftSearchWriters).
func TestPerf_OrderDraftListSearch(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	seed := seedDraftSearch(t, db)
	svc := newService(t, db)
	ctx := asUser(7)

	cases := []struct {
		name   string
		filter *sellingv1.OrderDraftListFilter
	}{
		{"no search (control)", nil},
		{"shop only", &sellingv1.OrderDraftListFilter{ShopId: seed.shops[0]}},
		{"ref fragment", &sellingv1.OrderDraftListFilter{Search: strings.ToLower(seed.sample.ExternalID[4:10])}},
		{"phone fragment", &sellingv1.OrderDraftListFilter{Search: seed.address.CustomerPhone[3:9]}},
		{"username", &sellingv1.OrderDraftListFilter{Search: strings.ToUpper(seed.sample.BuyerUsername)}},
		{"resi", &sellingv1.OrderDraftListFilter{Search: strings.ToLower(seed.sample.ReceiptCode)}},
		{"buyer name", &sellingv1.OrderDraftListFilter{Search: strings.ToLower(seed.address.CustomerName)}},
		{"rare title word", &sellingv1.OrderDraftListFilter{Search: "lasem"}},
		{"common title word", &sellingv1.OrderDraftListFilter{Search: "kaos"}},
		{"2-character term", &sellingv1.OrderDraftListFilter{Search: "ka"}},
		{"rare word + shop", &sellingv1.OrderDraftListFilter{Search: "lasem", ShopId: seed.shops[0]}},
	}

	shapes := []struct {
		name  string
		match func(string) (string, map[string]any)
	}{
		{"built", nil},
		{"ids-first", selling_v1.OrderDraftSearchIDsFirst},
		{"scan", selling_v1.OrderDraftSearchScan},
		{"candidate: id sets", perfScanCandidate("id sets")},
		{"candidate: unfenced EXISTS", perfScanCandidate("unfenced EXISTS")},
	}

	// Explained: the built shape, every case; a candidate, the three cases that tell the shapes apart.
	explained := func(shape, name string) bool {
		return shape == "built" || name == "ref fragment" || name == "common title word" || name == "2-character term"
	}

	measure := func(phase, shape string) {
		for _, c := range cases {
			var (
				res *connect.Response[sellingv1.OrderDraftListResponse]
				err error
			)

			call := func() {
				res, err = svc.OrderDraftList(ctx, connect.NewRequest(&sellingv1.OrderDraftListRequest{
					TeamId: 2, Filter: c.filter, Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
				}))
			}

			call() // warm-up
			if err != nil {
				t.Fatalf("%s · %s warm-up: %v", phase, c.name, err)
			}

			walls := make([]time.Duration, 0, 5)
			dbs := make([]time.Duration, 0, 5)

			for range 5 {
				probe.Reset()

				wall, dbTime := probe.Measure(call)
				if err != nil {
					t.Fatalf("%s · %s: %v", phase, c.name, err)
				}

				walls = append(walls, wall)
				dbs = append(dbs, dbTime)
			}

			t.Logf("SEARCH %s · %s · %s: median wall %v db %v · queries %d · total %d ready %d", phase, shape, c.name,
				san_perf.Median(walls), san_perf.Median(dbs), probe.Count(),
				res.Msg.GetPageInfo().GetTotalItems(), res.Msg.GetReadyCount())

			if shape == "" || !explained(shape, c.name) {
				continue
			}

			for _, q := range probe.Queries() {
				if strings.HasPrefix(strings.TrimSpace(q.SQL), "SELECT") {
					san_perf.Explain(t, db, q.SQL)
				}
			}
		}
	}

	// THE BEFORE: the same reads with no 00064 index, dropped inside a savepoint and back after it.
	perfExec(t, db, "SAVEPOINT before_index")
	dropDraftSearchIndexes(t, db)

	for _, shape := range shapes {
		selling_v1.SetOrderDraftSearchMatch(t, shape.match)
		measure("no index", shape.name)
	}

	perfExec(t, db, "ROLLBACK TO SAVEPOINT before_index")

	// THE AFTER: with the indexes.
	for _, shape := range shapes {
		selling_v1.SetOrderDraftSearchMatch(t, shape.match)
		measure("index", shape.name)
	}

	selling_v1.SetOrderDraftSearchMatch(t, nil)

	// pgx prepares each statement and Postgres switches a prepared statement to its generic plan after five runs: each
	// mode on its own, the built shape with the indexes.
	for _, mode := range []string{"force_custom_plan", "force_generic_plan"} {
		perfExec(t, db, "SET LOCAL plan_cache_mode = "+mode)
		measure("index · "+mode, "")
	}

	perfExec(t, db, "SET LOCAL plan_cache_mode = auto")

	perfDraftSearchWriters(t, db, probe, svc, seed)
}

// perfDraftSearchWriters times the writers of the three indexed tables — OrderDraftPush creating a draft with its address
// and three lines, OrderDraftUpdate correcting the buyer, phone, username, resi and the lines' quantities, OrderDraftUpdate
// of a column no index holds, OrderDraftDelete — and a read that touches no index (the control), WITHOUT, WITH, WITH,
// WITHOUT the indexes on this one seed. Every call runs in a savepoint rolled back after it, so each writes the same rows.
// Per call: the whole call's median, each write statement's median, and the HOT share of the update's row versions.
func perfDraftSearchWriters(
	t *testing.T,
	db *gorm.DB,
	probe *san_perf.Probe,
	svc *selling_v1.Service,
	seed draftSearchSeed,
) {
	t.Helper()

	ctx := asUser(7)

	lineEdits := make([]*sellingv1.OrderDraftLineEdit, 0, len(seed.lines))
	for _, l := range seed.lines {
		lineEdits = append(lineEdits, &sellingv1.OrderDraftLineEdit{Id: l.ID, Quantity: 2, UnitPrice: 50000})
	}

	// A draft pushed inside the run's savepoint lands on a page with room, so its update CAN be HOT — the seeded rows sit
	// on full pages and never are (fillfactor 100). Set by the fresh writer's setup, read by its call.
	var freshID uint64

	pushFresh := func() {
		res, err := svc.OrderDraftPush(ctx, connect.NewRequest(&sellingv1.OrderDraftPushRequest{
			TeamId: 2, Source: "scraper-app", ExternalId: "PERF-FRESH", CustomerName: "Agus Wijaya",
			CustomerPhone: "081377001234", BuyerUsername: "aguswij1", ReceiptCode: proto.String("SPXID0555000111"),
			Address: &sellingv1.OrderAddress{AddressLine: "Jl. Merdeka No. 3"},
			Items: []*sellingv1.OrderDraftItem{
				{ExternalSku: "MP-1", ExternalName: "Hoodie Polos Fleece Navy", Quantity: 1, UnitPrice: 120000},
			},
		}))
		if err != nil {
			t.Fatalf("push the fresh draft: %v", err)
		}

		freshID = res.Msg.GetDraft().GetId()
	}

	writers := []struct {
		name  string
		setup func()
		call  func() error
	}{
		{"OrderDraftPush (new draft, address + 3 lines)", nil, func() error {
			_, err := svc.OrderDraftPush(ctx, connect.NewRequest(&sellingv1.OrderDraftPushRequest{
				TeamId: 2, Source: "scraper-app", ExternalId: "PERF-PUSH-NEW", ShopId: seed.shops[0],
				CustomerName: "Rina Halim", CustomerPhone: "081299887766", BuyerUsername: "rinahal77",
				ReceiptCode: proto.String("SPXID0123456789"),
				Address:     &sellingv1.OrderAddress{ProvinsiName: "Jawa Barat", AddressLine: "Jl. Merdeka No. 9"},
				Items: []*sellingv1.OrderDraftItem{
					{ExternalSku: "MP-1", ExternalName: "Kaos Polos Cotton Combed Hitam", Quantity: 2, UnitPrice: 50000},
					{ExternalSku: "MP-2", ExternalName: "Topi Baseball Bordir Navy", Quantity: 1, UnitPrice: 35000},
					{ExternalSku: "MP-3", ExternalName: "Batik Tulis Lasem Premium", Quantity: 1, UnitPrice: 250000},
				},
			}))

			return err
		}},
		{"OrderDraftUpdate (buyer, phone, username, resi, 3 lines)", nil, func() error {
			_, err := svc.OrderDraftUpdate(ctx, connect.NewRequest(&sellingv1.OrderDraftUpdateRequest{
				TeamId: 2, DraftId: seed.sample.ID,
				CustomerName: proto.String("Rina Halimah"), CustomerPhone: proto.String("081299887700"),
				BuyerUsername: proto.String("rinahalimah"), ReceiptCode: proto.String("JX1234567890"),
				Items: &sellingv1.OrderDraftLines{Lines: lineEdits},
			}))

			return err
		}},
		{"OrderDraftUpdate (platform total only)", nil, func() error {
			_, err := svc.OrderDraftUpdate(ctx, connect.NewRequest(&sellingv1.OrderDraftUpdateRequest{
				TeamId: 2, DraftId: seed.sample.ID, PlatformTotal: proto.Float64(150000),
			}))

			return err
		}},
		{"OrderDraftUpdate of a fresh draft (buyer, username, resi)", pushFresh, func() error {
			_, err := svc.OrderDraftUpdate(ctx, connect.NewRequest(&sellingv1.OrderDraftUpdateRequest{
				TeamId: 2, DraftId: freshID, CustomerName: proto.String("Agus Wijayanto"),
				BuyerUsername: proto.String("aguswijayanto"), ReceiptCode: proto.String("SPXID0555000999"),
			}))

			return err
		}},
		{"OrderDraftUpdate of a fresh draft (platform total only)", pushFresh, func() error {
			_, err := svc.OrderDraftUpdate(ctx, connect.NewRequest(&sellingv1.OrderDraftUpdateRequest{
				TeamId: 2, DraftId: freshID, PlatformTotal: proto.Float64(150000),
			}))

			return err
		}},
		{"OrderDraftDelete (one draft)", nil, func() error {
			_, err := svc.OrderDraftDelete(ctx, connect.NewRequest(&sellingv1.OrderDraftDeleteRequest{
				TeamId: 2, DraftIds: []uint64{seed.victim},
			}))

			return err
		}},
		{"control: OrderDraftDetail (no write)", nil, func() error {
			_, err := svc.OrderDraftDetail(ctx, connect.NewRequest(&sellingv1.OrderDraftDetailRequest{
				TeamId: 2, DraftId: seed.sample.ID,
			}))

			return err
		}},
	}

	hot := func() (updated, hotUpdated int64) {
		err := db.
			Raw("SELECT pg_stat_get_xact_tuples_updated('order_drafts'::regclass) + "+
				"pg_stat_get_xact_tuples_updated('order_draft_addresses'::regclass) + "+
				"pg_stat_get_xact_tuples_updated('order_draft_items'::regclass), "+
				"pg_stat_get_xact_tuples_hot_updated('order_drafts'::regclass) + "+
				"pg_stat_get_xact_tuples_hot_updated('order_draft_addresses'::regclass) + "+
				"pg_stat_get_xact_tuples_hot_updated('order_draft_items'::regclass)").
			Row().
			Scan(&updated, &hotUpdated)
		if err != nil {
			t.Fatalf("hot counters: %v", err)
		}

		return updated, hotUpdated
	}

	phase := func(name string) {
		for _, w := range writers {
			walls := make([]time.Duration, 0, 7)
			statements := map[string][]time.Duration{}

			var updated, hotUpdated int64

			for run := range 8 {
				perfExec(t, db, "SAVEPOINT writer_run")

				if w.setup != nil {
					w.setup()
				}

				u0, h0 := hot()

				probe.Reset()

				var err error

				wall, _ := probe.Measure(func() { err = w.call() })
				if err != nil {
					t.Fatalf("%s · %s: %v", name, w.name, err)
				}

				u1, h1 := hot()
				updated, hotUpdated = u1-u0, h1-h0

				if run > 0 { // run 0 is the warm-up
					walls = append(walls, wall)

					for _, q := range probe.Queries() {
						sql := strings.TrimSpace(q.SQL)
						for _, verb := range []string{"INSERT INTO ", "UPDATE ", "DELETE FROM "} {
							if strings.HasPrefix(sql, verb) {
								table, _, _ := strings.Cut(strings.TrimPrefix(sql, verb), " ")
								statements[verb+table] = append(statements[verb+table], q.Duration)
							}
						}
					}
				}

				perfExec(t, db, "ROLLBACK TO SAVEPOINT writer_run")
			}

			parts := make([]string, 0, len(statements))
			for k, ds := range statements {
				parts = append(parts, fmt.Sprintf("%s %v", k, san_perf.Median(ds)))
			}

			slices.Sort(parts)

			t.Logf("WRITER %s · %s: median wall %v · rows updated %d (HOT %d) · %s", name, w.name,
				san_perf.Median(walls), updated, hotUpdated, strings.Join(parts, " · "))
		}

		perfDraftSearchStatements(t, db, name)
	}

	without := func(name string) {
		perfExec(t, db, "SAVEPOINT writers_no_index")
		dropDraftSearchIndexes(t, db)
		phase(name)
		perfExec(t, db, "ROLLBACK TO SAVEPOINT writers_no_index")
	}

	without("no index #1")
	phase("index #1")
	phase("index #2")
	without("no index #2")
}

// perfDraftSearchStatements times each write statement the indexes add work to, by EXPLAIN ANALYZE's own execution time
// (sub-millisecond, where the probe's wall clock steps ~0.5 ms on this host): a draft, its address row and three lines
// inserted, then the fresh draft's username + resi and its buyer's name updated — a row on a page with room, so the update
// is HOT exactly when no indexed column changes. Seven passes in a savepoint each, the median per statement.
func perfDraftSearchStatements(t *testing.T, db *gorm.DB, phase string) {
	t.Helper()

	statements := []struct {
		name string
		sql  string
	}{
		{"INSERT order_drafts (1 row)", "INSERT INTO order_drafts (team_id, author_user_id, source, external_id, buyer_username," +
			" receipt_code, created_at, updated_at) VALUES (2, 7, 'scraper-app', 'PERF-STMT', 'rinahal77', 'SPXID0123456789', now(), now())"},
		{"INSERT order_draft_addresses (1 row)", "INSERT INTO order_draft_addresses (order_draft_id, customer_name, customer_phone," +
			" address_line, created_at, updated_at) SELECT id, 'Rina Halim', '081299887766', 'Jl. Merdeka No. 9', now(), now()" +
			" FROM order_drafts WHERE team_id = 2 AND external_id = 'PERF-STMT'"},
		{"INSERT order_draft_items (3 rows)", "INSERT INTO order_draft_items (draft_id, external_sku, external_name, quantity," +
			" unit_price, created_at, updated_at) SELECT d.id, v.sku, v.name, 1, 50000, now(), now() FROM order_drafts d," +
			" (VALUES ('MP-1', 'Kaos Polos Cotton Combed Hitam'), ('MP-2', 'Topi Baseball Bordir Navy')," +
			" ('MP-3', 'Batik Tulis Lasem Premium')) AS v (sku, name) WHERE d.team_id = 2 AND d.external_id = 'PERF-STMT'"},
		{"UPDATE order_drafts username + resi (fresh row)", "UPDATE order_drafts SET buyer_username = 'rinahalimah'," +
			" receipt_code = 'JX1234567890', updated_at = now() WHERE team_id = 2 AND external_id = 'PERF-STMT'"},
		{"UPDATE order_draft_addresses name (fresh row)", "UPDATE order_draft_addresses SET customer_name = 'Rina Halimah'," +
			" updated_at = now() WHERE order_draft_id = (SELECT id FROM order_drafts WHERE team_id = 2 AND external_id = 'PERF-STMT')"},
	}

	times := map[string][]float64{}

	for range 7 {
		perfExec(t, db, "SAVEPOINT statement_run")

		for _, s := range statements {
			var lines []string

			err := db.Raw("EXPLAIN (ANALYZE) " + s.sql).Scan(&lines).Error
			if err != nil {
				t.Fatalf("%s: %v", s.name, err)
			}

			for _, line := range lines {
				ms, ok := strings.CutPrefix(strings.TrimSpace(line), "Execution Time: ")
				if !ok {
					continue
				}

				v, err := strconv.ParseFloat(strings.TrimSuffix(ms, " ms"), 64)
				if err != nil {
					t.Fatalf("%s: execution time %q: %v", s.name, ms, err)
				}

				times[s.name] = append(times[s.name], v)
			}
		}

		perfExec(t, db, "ROLLBACK TO SAVEPOINT statement_run")
	}

	for _, s := range statements {
		ts := slices.Clone(times[s.name])
		slices.Sort(ts)

		t.Logf("STATEMENT %s · %s: median %.3f ms (min %.3f, max %.3f)", phase, s.name, ts[len(ts)/2], ts[0], ts[len(ts)-1])
	}
}
