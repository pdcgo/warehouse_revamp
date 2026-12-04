//go:build perfaudit

// Performance audit for the detail page's read and the list beside it once every app carries an icon and a full Cara
// pakai (apps-get-a-detail-page-an-icon-and-a-markdown-guide) — the audit-rpc-performance skill, on perfSetup's 300 apps
// × 20 versions.
//
//	go test -tags perfaudit -p 1 -count=1 -run TestPerf_App -v ./backend/services/app_service/app_v1/
package app_v1_test

import (
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
)

// The detail page's bar (the build brief): AppGet under 5 ms.
const appGetBar = 5 * time.Millisecond

// AppGet — Root's view of a 20-version app and a selling member's — ONE statement (the app joined to its newest
// version, the view's fragment in its WHERE) and under 5 ms; the list beside it keeps its 2 statements with an icon and a
// 5000-character guide on every app, and its page query never reads `usage`. Then the list's page query BEFORE → AFTER
// on this seed, interleaved: `apps.*` (which would read every guide) against the column list that leaves it out.
func TestPerf_AppGetAndTheGuides(t *testing.T) {
	w := perfSetup(t)

	err := w.db.Exec(`UPDATE apps SET usage = repeat('Cara pakai — langkah ', 238), icon_document_id = 'perf-icon-' || id,
		icon_url = 'https://public.test/assets/teams/1/perf-icon-' || id || '.png'`).Error
	if err != nil {
		t.Fatalf("seed the guides: %v", err)
	}

	err = w.db.Exec(`ANALYZE apps`).Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	seller := as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS)

	for _, read := range []struct {
		name string
		call func() error
	}{
		{"AppGet/root", func() error {
			res, err := w.svc.AppGet(root(), connect.NewRequest(&appv1.AppGetRequest{TeamId: rootTeam, AppId: w.app}))
			if err == nil && len(res.Msg.GetApp().GetUsage()) < 5000 {
				t.Fatalf("AppGet carried a %d-byte guide", len(res.Msg.GetApp().GetUsage()))
			}

			return err
		}},
		{"AppGet/selling", func() error {
			_, err := w.svc.AppGet(seller, connect.NewRequest(&appv1.AppGetRequest{TeamId: sellingTeam, AppId: w.app}))

			return err
		}},
	} {
		wall, count := perfRun(t, w, read.name, read.call)

		if count != 1 {
			t.Errorf("%s: %d statements, want 1", read.name, count)
		}

		if wall > appGetBar {
			t.Errorf("%s: %v — over the %v bar", read.name, wall, appGetBar)
		}

		for _, plan := range explainLast(t, w, "apps") {
			t.Logf("%s plan:\n%s", read.name, plan)
		}
	}

	wall, count := perfRun(t, w, "AppList/selling with guides", w.list(seller, sellingTeam, 1))
	if count != 2 || wall > perfBar {
		t.Errorf("AppList with guides: %d statements in %v — want 2 under %v", count, wall, perfBar)
	}

	var page string

	for _, q := range w.probe.Queries() {
		if strings.Contains(q.SQL, "LEFT JOIN app_versions") {
			page = q.SQL
		}

		if strings.Contains(q.SQL, "usage") {
			t.Errorf("the list read the guides: %s", q.SQL)
		}
	}

	if page == "" {
		t.Fatal("no page query captured")
	}

	columns := strings.TrimSpace(strings.SplitN(strings.SplitN(page, "SELECT", 2)[1], "lv.id AS lv_id", 2)[0])
	before := strings.Replace(page, columns, "apps.*,", 1)

	if before == page {
		t.Fatalf("could not rebuild the old select from %s", page)
	}

	timeIt := func(sql string) time.Duration {
		start := time.Now()

		rows, err := w.db.Raw(sql).Rows()
		if err != nil {
			t.Fatalf("%v\n%s", err, sql)
		}

		for rows.Next() {
			cols, _ := rows.Columns()
			values := make([]any, len(cols))
			pointers := make([]any, len(cols))

			for i := range values {
				pointers[i] = &values[i]
			}

			err = rows.Scan(pointers...)
			if err != nil {
				t.Fatalf("scan: %v", err)
			}
		}

		_ = rows.Close()

		return time.Since(start)
	}

	var olds, news []time.Duration

	for range 7 {
		olds = append(olds, timeIt(before))
		news = append(news, timeIt(page))
	}

	t.Logf("PERF AppList page query, 20 rows with 5000-char guides: BEFORE apps.* median=%v → AFTER no usage median=%v",
		san_perf.Median(olds).Round(time.Microsecond), san_perf.Median(news).Round(time.Microsecond))
}
