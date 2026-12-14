//go:build perfaudit

// Performance audit for app_service's reads (and the version write's cost of the list indexes) — the
// audit-rpc-performance skill, at 300 apps × 20 versions (~30× the realistic volume: one app today, plausibly < 10).
//
//	go test -tags perfaudit -p 1 -count=1 -run TestPerf_App -v ./backend/services/app_service/app_v1/
package app_v1_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	app_v1 "github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_v1"
)

// The pass bar (the scoping plan §7): every read under 50 ms.
const perfBar = 50 * time.Millisecond

type perfWorld struct {
	db     *gorm.DB
	probe  *san_perf.Probe
	svc    *app_v1.Service
	files  *fakeFiles
	app    uint64 // an app with 20 versions, ticked every type
	newest uint64 // its newest version
}

// perfSetup seeds 300 apps — ticks spread over the three types, every 30th with no version — and 20 versions each
// (6 000 rows), plus the built-in MCP connector every database holds (the-mcp-is-a-built-in-app: shown to all three
// types with no version, first in every list), in the test's transaction, then ANALYZEs both tables.
func perfSetup(t *testing.T) *perfWorld {
	t.Helper()

	db := san_testdb.DB(t)

	seed := []string{
		`DELETE FROM apps`,
		`INSERT INTO apps (name, description, show_root, show_selling, show_warehouse, created_by_id, created_at)
		 SELECT 'Perf app ' || i, 'How to install ' || i,
		        i % 2 = 0 OR i % 30 = 1, i % 3 <> 0 OR i % 30 = 1, i % 5 = 0 OR (i % 2 <> 0 AND i % 3 = 0) OR i % 30 = 1,
		        1, now() - make_interval(days => 400 - i)
		 FROM generate_series(1, 300) AS i`,
		`INSERT INTO app_versions (app_id, version, note, document_id, filename, size_bytes, mime_type, created_by_id, created_at)
		 SELECT a.id, '1.' || v, 'note ' || v, 'perf-doc-' || a.id || '-' || v, 'app.zip', 50000000, 'application/zip', 1,
		        a.created_at + make_interval(hours => (v * 7 + (a.id % 11))::int)
		 FROM apps a CROSS JOIN generate_series(1, 20) AS v
		 WHERE a.name LIKE 'Perf app %' AND (substring(a.name FROM 10)::int) % 30 <> 0`,
		`UPDATE apps SET (latest_version_id, latest_version_at) = (
		     SELECT v.id, v.created_at FROM app_versions v WHERE v.app_id = apps.id ORDER BY v.created_at DESC, v.id DESC LIMIT 1),
		   version_count = (SELECT count(*) FROM app_versions v WHERE v.app_id = apps.id)`,
		`INSERT INTO apps (kind, key, name, description, show_root, show_selling, show_warehouse, usage, created_by_id)
		 VALUES ('connector', 'mcp', 'Agen AI (MCP)', 'Hubungkan agen.', TRUE, TRUE, TRUE, 'Cara pakai', 0)`,
		`ANALYZE apps`,
		`ANALYZE app_versions`,
	}

	for _, sql := range seed {
		err := db.Exec(sql).Error
		if err != nil {
			t.Fatalf("seed: %v\n%s", err, sql)
		}
	}

	w := &perfWorld{files: newFakeFiles()}

	err := db.Raw(`SELECT id, latest_version_id FROM apps WHERE name = 'Perf app 1'`).Row().Scan(&w.app, &w.newest)
	if err != nil {
		t.Fatalf("read the perf app: %v", err)
	}

	w.files.upload(fmt.Sprintf("perf-doc-%d-20", w.app), "app.zip", 50_000_000)

	w.db, w.probe = san_perf.Wrap(db)
	w.svc = app_v1.NewService(w.db, w.files, testTeams, fakeNames{rootUser: "Root"})

	return w
}

// perfRun warms up, then takes the median of 5 runs: wall, db time, query count.
func perfRun(t *testing.T, w *perfWorld, name string, call func() error) (time.Duration, int) {
	t.Helper()

	err := call()
	if err != nil {
		t.Fatalf("%s warm-up: %v", name, err)
	}

	walls := make([]time.Duration, 0, 5)
	dbs := make([]time.Duration, 0, 5)
	count := 0

	for i := range 5 {
		w.probe.Reset()

		var runErr error

		wall, dbTime := w.probe.Measure(func() {
			runErr = call()
		})
		if runErr != nil {
			t.Fatalf("%s run %d: %v", name, i, runErr)
		}

		walls = append(walls, wall)
		dbs = append(dbs, dbTime)
		count = w.probe.Count()
	}

	wall := san_perf.Median(walls)

	t.Logf("PERF %s median=%v db=%v queries=%d", name, wall.Round(time.Microsecond), san_perf.Median(dbs).Round(time.Microsecond), count)

	return wall, count
}

// explainLast EXPLAINs the last run's statements that read `table` (never a SAVEPOINT/RELEASE, which EXPLAIN refuses).
func explainLast(t *testing.T, w *perfWorld, table string) []string {
	t.Helper()

	plans := []string{}

	for _, q := range w.probe.Queries() {
		upper := strings.ToUpper(strings.TrimSpace(q.SQL))
		if !strings.HasPrefix(upper, "SELECT") || !strings.Contains(q.SQL, table) {
			continue
		}

		plans = append(plans, san_perf.Explain(t, w.db, q.SQL))
	}

	return plans
}

func (w *perfWorld) list(ctx context.Context, team uint64, page uint32) func() error {
	return func() error {
		_, err := w.svc.AppList(ctx, connect.NewRequest(&appv1.AppListRequest{
			TeamId: team, Page: &commonv1.CommonPagination{Page: page, Limit: 20},
		}))

		return err
	}
}

// AppList per team type, page 1 and a deep page; AppVersionList; AppVersionDownloadUrl — each under the bar, each a
// FIXED number of statements (an N+1 would grow with the page): AppList 2 (count + the page joined to its newest
// version), AppVersionList 3 (the app, count, page), AppVersionDownloadUrl 2 (the version, its app).
func TestPerf_AppReads(t *testing.T) {
	w := perfSetup(t)

	reads := []struct {
		name    string
		call    func() error
		queries int
		table   string
	}{
		{"AppList/root-all", w.list(root(), rootTeam, 1), 2, "apps"},
		{"AppList/root-all page 10", w.list(root(), rootTeam, 10), 2, "apps"},
		{"AppList/administrator", w.list(administrator(), rootTeam, 1), 2, "apps"},
		{"AppList/selling", w.list(as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS), sellingTeam, 1), 2, "apps"},
		{"AppList/selling page 8", w.list(as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS), sellingTeam, 8), 2, "apps"},
		{"AppList/warehouse", w.list(as(241_021, warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_STAFF), warehouseTeam, 1), 2, "apps"},
		{"AppVersionList", func() error {
			_, err := w.svc.AppVersionList(root(), connect.NewRequest(&appv1.AppVersionListRequest{
				TeamId: rootTeam, AppId: w.app, Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
			}))

			return err
		}, 3, "app_versions"},
		{"AppVersionDownloadUrl", func() error {
			_, err := w.svc.AppVersionDownloadUrl(as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS), connect.NewRequest(&appv1.AppVersionDownloadUrlRequest{
				TeamId: sellingTeam, VersionId: w.newest,
			}))

			return err
		}, 2, "app_versions"},
	}

	for _, read := range reads {
		wall, count := perfRun(t, w, read.name, read.call)

		if count != read.queries {
			t.Errorf("%s: %d statements, want %d", read.name, count, read.queries)
		}

		if wall > perfBar {
			t.Errorf("%s: %v — over the %v bar", read.name, wall, perfBar)
		}

		if read.name == "AppList/selling" || read.name == "AppVersionList" {
			plans := explainLast(t, w, read.table)

			// The team list reads its own partial index — the connector inside it (the-mcp-is-a-built-in-app).
			if read.name == "AppList/selling" && !strings.Contains(strings.Join(plans, "\n"), "apps_selling_list") {
				t.Errorf("AppList/selling reads no apps_selling_list:\n%s", strings.Join(plans, "\n"))
			}
		}
	}
}

// THE LIST INDEXES, BEFORE → AFTER on one seed in one process: the team lists with and without the three partial
// indexes (dropped inside the test's transaction for the BEFORE pass, then restored by rolling back to a savepoint) —
// and the version write's cost of them: every AppVersionCreate rewrites the app row's latest_version_id/at, a column of
// every partial index's predicate or key, so the row update is never HOT and touches each index.
func TestPerf_AppListIndexes(t *testing.T) {
	w := perfSetup(t)
	seller := as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS)

	writes := 0
	write := func() error {
		writes++
		doc := fmt.Sprintf("perf-write-%d", writes)
		w.files.upload(doc, "w.zip", 1)

		_, err := w.svc.AppVersionCreate(root(), connect.NewRequest(&appv1.AppVersionCreateRequest{
			AppId: w.app, Version: fmt.Sprintf("9.%d", writes), DocumentId: doc,
		}))

		return err
	}

	measure := func(label string) {
		perfRun(t, w, label+" AppList/selling", w.list(seller, sellingTeam, 1))
		perfRun(t, w, label+" AppList/warehouse", w.list(as(241_021, warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_STAFF), warehouseTeam, 1))
		explainLast(t, w, "apps")
		perfRun(t, w, label+" AppVersionCreate", write)
	}

	measure("WITH the partial indexes:")

	for _, sql := range []string{
		`SAVEPOINT without_indexes`,
		`DROP INDEX apps_root_list`,
		`DROP INDEX apps_selling_list`,
		`DROP INDEX apps_warehouse_list`,
	} {
		err := w.db.Exec(sql).Error
		if err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}

	measure("WITHOUT them (before):")

	err := w.db.Exec(`ROLLBACK TO SAVEPOINT without_indexes`).Error
	if err != nil {
		t.Fatalf("restore the indexes: %v", err)
	}

	measure("WITH them again:")
}
