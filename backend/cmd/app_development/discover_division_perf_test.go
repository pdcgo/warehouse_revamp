//go:build perfaudit

// Performance audit for Discover's DIVISION (backlog #342 — an-administrator-marks-a-team-prioritas,
// a-research-team-marks-its-research-products): Prioritas · Riset · Umum narrowing ProductDiscover by the teams' marks,
// and every row's division(s), measured through the REAL wiring — productTeamMarks asking team_service's TeamList over
// a loopback HTTP server, as wire_gen.go wires it — on one probed database.
//
// Volume: perfDiscoverVolume (discover_cards_perf_test.go) — 30 000 products over 20 selling teams, 100 000 batches —
// plus 220 selling teams in `teams` (the 20 owners and 200 more): 3 owners Prioritas (≈ 4 500 products), 2 research
// teams with one product in ten marked Riset (≈ 300), and a third team carrying stale marks (≈ 150, its team not a
// research team — not Riset).
//
// It also measures a candidate partial index for the Riset chip, `(team_id) WHERE research AND archived = FALSE`, with
// and without, in one process — kept only if it gains (a-pure-index-is-added-without-asking).
//
//	go test -tags perfaudit -p 1 -run TestPerf_DiscoverDivision -v ./backend/cmd/app_development/
package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sort"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	team_service "github.com/pdcgo/warehouse_revamp/backend/services/team_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
)

// perfDivisionTeams seeds the teams and the marks over perfDiscoverVolume's products.
func perfDivisionTeams(t *testing.T, db *gorm.DB) {
	t.Helper()

	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	statements := []string{
		`INSERT INTO teams (id, type, name, team_code)
		 SELECT 9600000 + g, 'selling', 'Perf Division ' || g, 'PDV' || g FROM generate_series(1, 220) g`,
		`UPDATE teams SET priority_product = TRUE WHERE id BETWEEN 9600001 AND 9600003`,
		`UPDATE teams SET research = TRUE WHERE id IN (9600004, 9600005)`,
		`UPDATE products SET research = TRUE WHERE id IN (
		   SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY team_id ORDER BY id) AS n FROM products
		                   WHERE team_id IN (9600004, 9600005, 9600006)) x
		   WHERE x.n % 10 = 0)`,
		`ANALYZE teams`,
		`ANALYZE products`,
	}

	for _, statement := range statements {
		err := quiet.Exec(statement).Error
		if err != nil {
			t.Fatalf("division seed: %v\n%s", err, statement)
		}
	}
}

func TestPerf_DiscoverDivision(t *testing.T) {
	raw := san_testdb.DB(t)

	perfDiscoverVolume(t, raw)
	perfDivisionTeams(t, raw)

	db, probe := san_perf.Wrap(raw)

	// The real seam: team_service's TeamList over a loopback server, the bearer forwarded (none here — no interceptor).
	mux := http.NewServeMux()
	team_service.NewRegister(mux, team_v1.NewService(db, nil, nil), connect.WithInterceptors())()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	marks := &productTeamMarks{teams: teamv1connect.NewTeamServiceClient(server.Client(), server.URL,
		connect.WithInterceptors(san_auth.ForwardBearer()))}

	products := product_v1.NewService(db, nil, nil, NewProductStockNarrower(db), nil, marks)
	unmarked := product_v1.NewService(db, nil, nil, NewProductStockNarrower(db), nil, nil)
	ctx := context.Background()

	byName := &productv1.ProductListFilterSort{
		SortType: commonv1.CommonSortType_COMMON_SORT_TYPE_ASC,
		S:        &productv1.ProductListFilterSort_Product{Product: productv1.ProductRowSort_PRODUCT_ROW_SORT_NAME},
	}

	type divisionCase struct {
		name string
		svc  *product_v1.Service
		set  func(*productv1.ProductDiscoverRequest)
	}

	discover := func(c divisionCase) *productv1.ProductDiscoverResponse {
		req := &productv1.ProductDiscoverRequest{
			TeamId:        perfDiscoverCaller,
			IncludeLocked: true,
			Page:          &commonv1.CommonPagination{Page: 1, Limit: 20},
		}
		c.set(req)

		res, err := c.svc.ProductDiscover(ctx, connect.NewRequest(req))
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}

		return res.Msg
	}

	var summary strings.Builder

	summary.WriteString("\n| case | rows (total) | step medians, ms | wall median |\n|---|---|---|---|\n")

	measure := func(c divisionCase) time.Duration {
		first := discover(c) // warm-up

		walls := make([]time.Duration, 0, 7)
		steps := map[int][]time.Duration{}
		labels := map[int]string{}

		for range 7 {
			probe.Reset()

			wall, _ := probe.Measure(func() { discover(c) })
			walls = append(walls, wall)

			for i, q := range probe.Queries() {
				steps[i] = append(steps[i], q.Duration)
				labels[i] = divisionStepLabel(q.SQL)
			}
		}

		keys := make([]int, 0, len(steps))
		for i := range steps {
			keys = append(keys, i)
		}

		sort.Ints(keys)

		parts := make([]string, 0, len(keys))
		for _, i := range keys {
			parts = append(parts, fmt.Sprintf("%s %.2f", labels[i], float64(san_perf.Median(steps[i]).Microseconds())/1000))
		}

		median := san_perf.Median(walls)

		fmt.Fprintf(&summary, "| %s | %d (%d) | %s | %.2f ms |\n", c.name, len(first.GetIds()), first.GetPageInfo().GetTotalItems(),
			strings.Join(parts, " · "), float64(median.Microseconds())/1000)

		return median
	}

	division := func(d productv1.ProductDivision) func(*productv1.ProductDiscoverRequest) {
		return func(r *productv1.ProductDiscoverRequest) { r.Division = d }
	}

	prioritas := productv1.ProductDivision_PRODUCT_DIVISION_PRIORITY
	riset := productv1.ProductDivision_PRODUCT_DIVISION_RESEARCH
	umum := productv1.ProductDivision_PRODUCT_DIVISION_GENERAL
	closed := productv1.ProductLockFilter_PRODUCT_LOCK_FILTER_CLOSED

	cases := []divisionCase{
		{"Semua, no marks reader (the page before #342)", unmarked, func(*productv1.ProductDiscoverRequest) {}},
		{"Semua, rows with their divisions", products, func(*productv1.ProductDiscoverRequest) {}},
		{"Prioritas", products, division(prioritas)},
		{"Riset", products, division(riset)},
		{"Umum", products, division(umum)},
		{"Prioritas, by name", products, func(r *productv1.ProductDiscoverRequest) { r.Division = prioritas; r.Sort = byName }},
		{"Riset, by name", products, func(r *productv1.ProductDiscoverRequest) { r.Division = riset; r.Sort = byName }},
		{"Umum, by name, page 20", products, func(r *productv1.ProductDiscoverRequest) {
			r.Division = umum
			r.Sort = byName
			r.Page = &commonv1.CommonPagination{Page: 20, Limit: 20}
		}},
		{"Semua, by name, page 20 (the sort's own cost)", products, func(r *productv1.ProductDiscoverRequest) {
			r.Sort = byName
			r.Page = &commonv1.CommonPagination{Page: 20, Limit: 20}
		}},
		{"Riset + Kunci Terkunci", products, func(r *productv1.ProductDiscoverRequest) {
			r.Division = riset
			r.Filter = &productv1.ProductListFilter{Lock: closed}
		}},
	}

	before := map[string]time.Duration{}
	for _, c := range cases {
		before[c.name] = measure(c)
	}

	t.Log("WITHOUT a research index" + summary.String())

	writesBefore := perfDivisionWriters(t, raw, db)

	// The seam alone: the two TeamList reads over the loopback, what every Discover with rows now adds.
	seam := make([]time.Duration, 0, 21)

	for range 21 {
		start := time.Now()

		got, err := marks.MarkedTeams(ctx)
		if err != nil {
			t.Fatalf("MarkedTeams: %v", err)
		}

		seam = append(seam, time.Since(start))

		if len(got.Priority) != 3 || len(got.Research) != 2 {
			t.Fatalf("MarkedTeams = %+v, want 3 priority and 2 research teams", got)
		}
	}

	t.Logf("the seam (TeamList priority_product_only + research_only over the loopback): median %v", san_perf.Median(seam))

	// The plans of the division statements (the count, the page).
	for _, i := range []int{2, 3, 4, 6} {
		probe.Reset()
		discover(cases[i])

		for _, q := range probe.Queries() {
			if strings.Contains(q.SQL, "SAVEPOINT") || strings.Contains(q.SQL, "RELEASE") || strings.Contains(q.SQL, "teams") {
				continue
			}

			t.Logf("PLAN %s:\n%s", cases[i].name, san_perf.Explain(t, raw, q.SQL))
		}
	}

	// THE CANDIDATE: a partial index on the marked rows only, measured in the same process.
	err := raw.Exec(`CREATE INDEX perf_products_research_idx ON products (team_id) WHERE research AND archived = FALSE`).Error
	if err != nil {
		t.Fatalf("candidate index: %v", err)
	}

	err = raw.Exec(`ANALYZE products`).Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	summary.Reset()
	summary.WriteString("\n| case | rows (total) | step medians, ms | wall median |\n|---|---|---|---|\n")

	var verdict strings.Builder

	for _, c := range cases {
		after := measure(c)
		fmt.Fprintf(&verdict, "| %s | %.2f → %.2f ms |\n", c.name, float64(before[c.name].Microseconds())/1000,
			float64(after.Microseconds())/1000)
	}

	t.Log("WITH perf_products_research_idx" + summary.String())
	t.Log("\n| case | wall without → with the index |\n|---|---|\n" + verdict.String())

	writesAfter := perfDivisionWriters(t, raw, db)

	var writes strings.Builder

	writes.WriteString("\n| writer (the call a person waits on) | median without → with the index |\n|---|---|\n")

	for _, name := range perfDivisionWriterNames {
		fmt.Fprintf(&writes, "| %s | %.2f → %.2f ms |\n", name, float64(writesBefore[name].Microseconds())/1000,
			float64(writesAfter[name].Microseconds())/1000)
	}

	t.Log(writes.String())

	for _, i := range []int{3, 6} {
		probe.Reset()
		discover(cases[i])

		for _, q := range probe.Queries() {
			if strings.Contains(q.SQL, "SAVEPOINT") || strings.Contains(q.SQL, "RELEASE") || strings.Contains(q.SQL, "teams") {
				continue
			}

			t.Logf("PLAN WITH THE INDEX %s:\n%s", cases[i].name, san_perf.Explain(t, raw, q.SQL))
		}
	}
}

// perfDivisionWriterNames are the writers of `products` a partial index on the marked rows touches, in the table's order.
var perfDivisionWriterNames = []string{
	"ProductCreate (an unmarked product)",
	"ProductUpdate, the name of a marked product",
	"ProductUpdate, the Riset switch on",
	"ProductUpdate, the Riset switch off",
	"ProductArchive, a marked product",
	"ProductUnarchive, a marked product",
}

// staticMarks is the two research teams the seed marks — no loopback here: the writers' own cost is what is timed.
type staticMarks struct{}

func (staticMarks) MarkedTeams(context.Context) (product_v1.MarkedTeams, error) {
	return product_v1.MarkedTeams{Priority: []uint64{9600001, 9600002, 9600003}, Research: []uint64{9600004, 9600005}}, nil
}

// perfDivisionWriters times each writer of `products` the candidate index touches — the calls a person waits on — 25
// times, and returns each median.
func perfDivisionWriters(t *testing.T, raw, db *gorm.DB) map[string]time.Duration {
	t.Helper()

	var category uint64

	err := raw.Raw(`INSERT INTO categories (name) VALUES ('PDV writers ' || clock_timestamp()) RETURNING id`).Scan(&category).Error
	if err != nil {
		t.Fatalf("writers' category: %v", err)
	}

	svc := product_v1.NewService(db, nil, paTeamCodes{db: db}, nil, NewProductCategoryTree(db), staticMarks{})
	ctx := context.Background()
	stamp := time.Now().UnixNano() % 1_000_000

	// The marked products each writer edits: the research team's, one in ten marked by the seed.
	var marked []uint64

	err = raw.Raw(`SELECT id FROM products WHERE team_id = 9600004 AND research AND NOT archived ORDER BY id LIMIT 25`).Scan(&marked).Error
	if err != nil || len(marked) < 25 {
		t.Fatalf("marked products: %v (%d)", err, len(marked))
	}

	var plain []uint64

	err = raw.Raw(`SELECT id FROM products WHERE team_id = 9600004 AND NOT research AND NOT archived ORDER BY id LIMIT 25`).Scan(&plain).Error
	if err != nil || len(plain) < 25 {
		t.Fatalf("unmarked products: %v (%d)", err, len(plain))
	}

	timed := func(fn func(i int) error) time.Duration {
		walls := make([]time.Duration, 0, 25)

		for i := range 25 {
			start := time.Now()

			err := fn(i)
			if err != nil {
				t.Fatalf("writer: %v", err)
			}

			walls = append(walls, time.Since(start))
		}

		return san_perf.Median(walls)
	}

	on, off := true, false
	out := map[string]time.Duration{}

	out[perfDivisionWriterNames[0]] = timed(func(i int) error {
		_, err := svc.ProductCreate(ctx, connect.NewRequest(&productv1.ProductCreateRequest{
			TeamId: 9600004, ProductCodePart: fmt.Sprintf("W%d-%d", stamp, i), Name: "Writer", CategoryId: category,
		}))

		return err
	})

	out[perfDivisionWriterNames[1]] = timed(func(i int) error {
		name := fmt.Sprintf("Renamed %d-%d", stamp, i)
		_, err := svc.ProductUpdate(ctx, connect.NewRequest(&productv1.ProductUpdateRequest{
			TeamId: 9600004, ProductId: marked[i], Name: &name,
		}))

		return err
	})

	out[perfDivisionWriterNames[2]] = timed(func(i int) error {
		_, err := svc.ProductUpdate(ctx, connect.NewRequest(&productv1.ProductUpdateRequest{
			TeamId: 9600004, ProductId: plain[i], Research: &on,
		}))

		return err
	})

	out[perfDivisionWriterNames[3]] = timed(func(i int) error {
		_, err := svc.ProductUpdate(ctx, connect.NewRequest(&productv1.ProductUpdateRequest{
			TeamId: 9600004, ProductId: plain[i], Research: &off,
		}))

		return err
	})

	out[perfDivisionWriterNames[4]] = timed(func(i int) error {
		_, err := svc.ProductArchive(ctx, connect.NewRequest(&productv1.ProductArchiveRequest{TeamId: 9600004, ProductId: marked[i]}))

		return err
	})

	out[perfDivisionWriterNames[5]] = timed(func(i int) error {
		_, err := svc.ProductUnarchive(ctx, connect.NewRequest(&productv1.ProductUnarchiveRequest{TeamId: 9600004, ProductId: marked[i]}))

		return err
	})

	return out
}

// divisionStepLabel names a probed statement for the table.
func divisionStepLabel(sql string) string {
	switch {
	case strings.Contains(sql, "FROM \"teams\"") || strings.Contains(sql, "FROM teams"):
		return "teams"
	case strings.Contains(sql, "count(*)") || strings.Contains(sql, "COUNT(*)"):
		return "count"
	case strings.Contains(sql, "batches") || strings.Contains(sql, "product_placements"):
		return "shelves"
	case strings.Contains(sql, "FROM \"products\""):
		return "page"
	default:
		return "other"
	}
}
