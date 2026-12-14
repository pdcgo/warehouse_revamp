//go:build raceaudit

// Concurrency audit for app_service's writes (the audit-sql skill) — every version write holds the APP ROW
// (`SELECT … FOR UPDATE`), and no row lock is held across a store call.
//
//	go test -tags raceaudit -p 1 -count=1 -run 'TestRace_App|TestInterleave_App' -v ./backend/services/app_service/app_v1/
package app_v1_test

import (
	"fmt"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	app_v1 "github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_v1"
)

// raceWorld is a committing harness over `apps` (its versions go with it — ON DELETE CASCADE), and a service on it.
// The harness empties `apps` — the built-in MCP app app_service 00003 made with it (the-mcp-is-a-built-in-app) — so the
// migration's row is put back once the harness's own cleanup has run (cleanups run last-registered first): warehouse_test
// keeps what its migrations made.
func raceWorld(t *testing.T) (*san_race.Harness, *fakeFiles, func(db *gorm.DB) *app_v1.Service) {
	t.Helper()

	t.Cleanup(func() { restoreMCPApp(t) })

	h := san_race.New(t, "apps")
	files := newFakeFiles()

	return h, files, func(db *gorm.DB) *app_v1.Service {
		return app_v1.NewService(db, files, testTeams, fakeNames{rootUser: "Root"})
	}
}

// restoreMCPApp puts back the built-in MCP app the harness's cleanup deleted — 00003's own INSERT, read from the file —
// unless warehouse_test already holds it.
func restoreMCPApp(t *testing.T) {
	t.Helper()

	up, _ := migration00003(t)

	start := strings.Index(up, "INSERT INTO apps (kind, key")
	end := strings.Index(up, "-- +goose StatementEnd")

	if start < 0 || end < start {
		t.Errorf("00003 holds no INSERT of the MCP app before its StatementEnd")

		return
	}

	db := san_testdb.Pool(t)

	var have int64

	err := db.Raw(`SELECT count(*) FROM apps WHERE key = 'mcp'`).Scan(&have).Error
	if err != nil {
		t.Errorf("read the mcp app: %v", err)

		return
	}

	if have > 0 {
		return
	}

	err = execRaw(db, up[start:end])
	if err != nil {
		t.Errorf("put the mcp app back: %v", err)
	}
}

func raceApp(t *testing.T, svc *app_v1.Service, name string) uint64 {
	t.Helper()

	res, err := svc.AppCreate(root(), connect.NewRequest(&appv1.AppCreateRequest{
		Name: name, ShowTo: []teamv1.TeamType{showSelling},
	}))
	if err != nil {
		t.Fatalf("AppCreate(%s): %v", name, err)
	}

	return res.Msg.GetApp().GetId()
}

func raceVersion(svc *app_v1.Service, files *fakeFiles, appID uint64, version, doc string) (uint64, error) {
	files.upload(doc, doc+".zip", 1)

	res, err := svc.AppVersionCreate(root(), connect.NewRequest(&appv1.AppVersionCreateRequest{
		AppId: appID, Version: version, DocumentId: doc,
	}))
	if err != nil {
		return 0, err
	}

	return res.Msg.GetVersion().GetId(), nil
}

func raceDeleteVersion(svc *app_v1.Service, versionID uint64) error {
	_, err := svc.AppVersionDelete(root(), connect.NewRequest(&appv1.AppVersionDeleteRequest{VersionId: versionID}))

	return err
}

func raceDeleteApp(svc *app_v1.Service, appID uint64) error {
	_, err := svc.AppDelete(root(), connect.NewRequest(&appv1.AppDeleteRequest{AppId: appID}))

	return err
}

// newestHolds asserts the app row's kept newest version and count are the table's truth: the first row of its history
// (created_at DESC, id DESC) and count(*).
func newestHolds(t *testing.T, db *gorm.DB, appID uint64, wantCount int64, wantLatest uint64) {
	t.Helper()

	var row struct {
		Kept      *uint64
		KeptCount int64
		True      *uint64
		TrueCount int64
	}

	err := db.Raw(`
SELECT a.latest_version_id AS kept, a.version_count AS kept_count,
       (SELECT v.id FROM app_versions v WHERE v.app_id = a.id ORDER BY v.created_at DESC, v.id DESC LIMIT 1) AS true,
       (SELECT count(*) FROM app_versions v WHERE v.app_id = a.id) AS true_count
FROM apps a WHERE a.id = ?`, appID).Scan(&row).Error
	if err != nil {
		t.Fatalf("read app %d: %v", appID, err)
	}

	if row.Kept == nil || row.True == nil || *row.Kept != *row.True || *row.Kept != wantLatest ||
		row.KeptCount != row.TrueCount || row.KeptCount != wantCount {
		t.Fatalf("kept newest %v (count %d), true newest %v (count %d) — want %d of %d",
			row.Kept, row.KeptCount, row.True, row.TrueCount, wantLatest, wantCount)
	}
}

// appLeft counts what an app left behind: its row and its versions.
func appLeft(t *testing.T, db *gorm.DB, appID uint64) int64 {
	t.Helper()

	var left int64

	err := db.Raw(`SELECT (SELECT count(*) FROM apps WHERE id = ?) + (SELECT count(*) FROM app_versions WHERE app_id = ?)`,
		appID, appID).Scan(&left).Error
	if err != nil {
		t.Fatalf("read app %d: %v", appID, err)
	}

	return left
}

// ── Two uploads of one version text ─────────────────────────────────────────────────────────────

// Eight uploads of version "1.0.0" to one app at once, each its own file: ONE is recorded; every other is ALREADY_EXISTS
// and its file is deleted — no 50 MB orphan — while the winner's file stays.
func TestRace_AppVersionCreate_OneVersionText(t *testing.T) {
	h, files, service := raceWorld(t)
	svc := service(h.DB())

	const n = 8

	for round := range 5 {
		appID := raceApp(t, svc, fmt.Sprintf("Race one version %d", round))

		res := h.Race(t, n, func(i int) error {
			_, err := raceVersion(svc, files, appID, "1.0.0", fmt.Sprintf("race-one-%d-%d", round, i))

			return err
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() != n-1 {
			t.Fatalf("round %d: %d failed — want %d (one wins)", round, res.Failed(), n-1)
		}

		live := 0

		for _, outcome := range res.Outcomes {
			i := outcome.I
			doc := fmt.Sprintf("race-one-%d-%d", round, i)

			if outcome.Err != nil && connect.CodeOf(outcome.Err) != connect.CodeAlreadyExists {
				t.Fatalf("round %d: loser %d got %v, want AlreadyExists", round, i, outcome.Err)
			}

			if files.live(doc) {
				live++

				if outcome.Err != nil {
					t.Fatalf("round %d: loser %d's file %s was kept", round, i, doc)
				}
			}
		}

		if live != 1 {
			t.Fatalf("round %d: %d files live — want the winner's alone", round, live)
		}

		var winner uint64

		err := h.DB().Raw(`SELECT id FROM app_versions WHERE app_id = ?`, appID).Scan(&winner).Error
		if err != nil {
			t.Fatalf("read the winner: %v", err)
		}

		newestHolds(t, h.DB(), appID, 1, winner)
	}
}

// ── A create beside a delete of the newest ──────────────────────────────────────────────────────

// Root uploads 3.0 while deleting 2.0, the newest, again and again: whichever runs first, the app's kept newest is the
// table's true newest — 3.0 — and its count the rows left.
func TestRace_AppVersionCreate_VsDeleteNewest(t *testing.T) {
	h, files, service := raceWorld(t)
	svc := service(h.DB())

	for round := range 10 {
		appID := raceApp(t, svc, fmt.Sprintf("Race newest %d", round))

		_, err := raceVersion(svc, files, appID, "1.0", fmt.Sprintf("race-new-%d-1", round))
		if err != nil {
			t.Fatalf("seed 1.0: %v", err)
		}

		second, err := raceVersion(svc, files, appID, "2.0", fmt.Sprintf("race-new-%d-2", round))
		if err != nil {
			t.Fatalf("seed 2.0: %v", err)
		}

		var third uint64

		res := h.Race(t, 2, func(i int) error {
			if i == 0 {
				id, err := raceVersion(svc, files, appID, "3.0", fmt.Sprintf("race-new-%d-3", round))
				third = id

				return err
			}

			return raceDeleteVersion(svc, second)
		})

		if res.Failed() > 0 {
			res.Report(t)
			t.Fatalf("round %d: %d failed", round, res.Failed())
		}

		newestHolds(t, h.DB(), appID, 2, third)
	}
}

// THE PROOF THE APP ROW SERIALISES THEM: A has uploaded 3.0 and not committed; B's delete of 2.0 WAITS on the app row,
// then recomputes from what A committed — the newest is 3.0, the count 2. Without the lock B would recompute from a
// snapshot that does not hold 3.0.
func TestInterleave_AppVersionCreate_DeleteNewestWaits(t *testing.T) {
	h, files, service := raceWorld(t)
	svc := service(h.DB())

	appID := raceApp(t, svc, "Interleave newest")

	_, err := raceVersion(svc, files, appID, "1.0", "il-new-1")
	if err != nil {
		t.Fatalf("seed 1.0: %v", err)
	}

	second, err := raceVersion(svc, files, appID, "2.0", "il-new-2")
	if err != nil {
		t.Fatalf("seed 2.0: %v", err)
	}

	var third uint64

	const deletes = "B deletes 2.0, the newest"

	sched := h.Interleave(t,
		san_race.Do("A", "A uploads 3.0", func(tx *gorm.DB) error {
			id, err := raceVersion(service(tx), files, appID, "3.0", "il-new-3")
			third = id

			return err
		}),
		san_race.Block("B", deletes, func(tx *gorm.DB) error {
			return raceDeleteVersion(service(tx), second)
		}),
		san_race.Commit("A"),
		san_race.Commit("B"),
	)
	sched.Report(t)

	step := sched.Get(deletes)
	if !step.Blocked || !step.Released || step.Err != nil {
		t.Fatalf("B: blocked=%v released=%v err=%v — want it held on the app row, then deleting", step.Blocked, step.Released, step.Err)
	}

	newestHolds(t, h.DB(), appID, 2, third)
}

// ── An app delete beside a version create ───────────────────────────────────────────────────────

// Root deletes an app while a version of it is being uploaded, again and again: whichever runs first, no version row
// and no live file is left — the create either lands before the delete's lock (its file is then LATE and deleted after
// the commit) or finds the app gone (and deletes its own file).
func TestRace_AppDelete_VsAppVersionCreate(t *testing.T) {
	h, files, service := raceWorld(t)
	svc := service(h.DB())

	for round := range 10 {
		appID := raceApp(t, svc, fmt.Sprintf("Race delete %d", round))
		first := fmt.Sprintf("race-del-%d-1", round)
		late := fmt.Sprintf("race-del-%d-2", round)

		_, err := raceVersion(svc, files, appID, "1.0", first)
		if err != nil {
			t.Fatalf("seed 1.0: %v", err)
		}

		res := h.Race(t, 2, func(i int) error {
			if i == 0 {
				return raceDeleteApp(svc, appID)
			}

			_, err := raceVersion(svc, files, appID, "2.0", late)

			// Refused because the app went first: the refusal is the right answer.
			if connect.CodeOf(err) == connect.CodeNotFound {
				return nil
			}

			return err
		})

		if res.Failed() > 0 {
			res.Report(t)
			t.Fatalf("round %d: %d failed", round, res.Failed())
		}

		if appLeft(t, h.DB(), appID) != 0 || files.live(first) || files.live(late) {
			t.Fatalf("round %d: rows left %d, files live %v / %v — want nothing left", round,
				appLeft(t, h.DB(), appID), files.live(first), files.live(late))
		}
	}
}

// THE TWO ORDERS, written down. (1) A has recorded 2.0 and not committed; B's AppDelete waits on the app row, then finds
// 2.0's file LATE and deletes it after its commit. (2) A has deleted the app and not committed; B's AppVersionCreate
// waits on the app row, finds it gone — NOT_FOUND — and deletes its own upload. Either way nothing is left.
func TestInterleave_AppDelete_VsAppVersionCreate(t *testing.T) {
	for _, createFirst := range []bool{true, false} {
		t.Run(fmt.Sprintf("create first %v", createFirst), func(t *testing.T) {
			h, files, service := raceWorld(t)
			svc := service(h.DB())

			appID := raceApp(t, svc, "Interleave delete")

			_, err := raceVersion(svc, files, appID, "1.0", "il-del-1")
			if err != nil {
				t.Fatalf("seed 1.0: %v", err)
			}

			create := func(tx *gorm.DB) error {
				_, err := raceVersion(service(tx), files, appID, "2.0", "il-del-2")

				return err
			}
			drop := func(tx *gorm.DB) error {
				return raceDeleteApp(service(tx), appID)
			}

			first, second := san_race.Do("A", "A uploads 2.0", create), san_race.Block("B", "B deletes the app", drop)
			if !createFirst {
				first, second = san_race.Do("A", "A deletes the app", drop), san_race.Block("B", "B uploads 2.0", create)
			}

			sched := h.Interleave(t, first, second, san_race.Commit("A"), san_race.Commit("B"))
			sched.Report(t)

			step := sched.Get(second.Name)
			if !step.Blocked || !step.Released {
				t.Fatalf("B: blocked=%v released=%v — want it held on the app row", step.Blocked, step.Released)
			}

			wantErr := connect.Code(0)
			if !createFirst {
				wantErr = connect.CodeNotFound
			}

			if (wantErr == 0 && step.Err != nil) || (wantErr != 0 && connect.CodeOf(step.Err) != wantErr) {
				t.Fatalf("B: %v — want %v", step.Err, wantErr)
			}

			if appLeft(t, h.DB(), appID) != 0 || files.live("il-del-1") || files.live("il-del-2") {
				t.Fatalf("rows left %d, files live %v / %v — want nothing left",
					appLeft(t, h.DB(), appID), files.live("il-del-1"), files.live("il-del-2"))
			}
		})
	}
}

// ── Two apps with one name ──────────────────────────────────────────────────────────────────────

// Eight creates of "Foo" in eight cases at once: ONE app; every other ALREADY_EXISTS.
func TestRace_AppCreate_OneNameAnyCase(t *testing.T) {
	h, _, service := raceWorld(t)
	svc := service(h.DB())

	spellings := []string{"Foo", "foo", "FOO", "fOO", "FoO", "foO", "fOo", "FOo"}

	for round := range 5 {
		err := h.DB().Exec(`DELETE FROM apps`).Error
		if err != nil {
			t.Fatalf("reset: %v", err)
		}

		res := h.Race(t, len(spellings), func(i int) error {
			_, err := svc.AppCreate(root(), connect.NewRequest(&appv1.AppCreateRequest{
				Name: spellings[i], ShowTo: []teamv1.TeamType{showRoot},
			}))

			return err
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() != len(spellings)-1 {
			t.Fatalf("round %d: %d failed — want %d", round, res.Failed(), len(spellings)-1)
		}

		for _, outcome := range res.Outcomes {
			if outcome.Err != nil && connect.CodeOf(outcome.Err) != connect.CodeAlreadyExists {
				t.Fatalf("round %d: %q got %v, want AlreadyExists", round, spellings[outcome.I], outcome.Err)
			}
		}

		var rows int64

		err = h.DB().Raw(`SELECT count(*) FROM apps WHERE lower(name) = 'foo'`).Scan(&rows).Error
		if err != nil || rows != 1 {
			t.Fatalf("round %d: %d apps named foo (%v) — want one", round, rows, err)
		}
	}
}

// ── Two icon replacements of one app ────────────────────────────────────────────────────────────

func raceSetIcon(svc *app_v1.Service, appID uint64, name, icon string) error {
	_, err := svc.AppUpdate(root(), connect.NewRequest(&appv1.AppUpdateRequest{
		AppId: appID, Name: name, ShowTo: []teamv1.TeamType{showSelling}, IconDocumentId: &icon,
	}))

	return err
}

// Two updates of one app at once, each replacing its icon with its own new upload
// (apps-get-a-detail-page-an-icon-and-a-markdown-guide): the app row lock (FOR UPDATE) runs them one after the other, so
// each reads the icon the other left. Both succeed; the app ends with exactly ONE icon — one of the two — whose file is
// live; the old icon's file AND the other upload's are deleted. No row names a deleted file, no file is left that no row
// names.
func TestRace_AppUpdate_TwoIconReplacements(t *testing.T) {
	h, files, service := raceWorld(t)
	svc := service(h.DB())

	for round := range 10 {
		name := fmt.Sprintf("Race icon %d", round)
		appID := raceApp(t, svc, name)
		old := fmt.Sprintf("race-icon-%d-old", round)
		files.uploadIcon(old)

		err := raceSetIcon(svc, appID, name, old)
		if err != nil {
			t.Fatalf("round %d: seed the icon: %v", round, err)
		}

		news := []string{fmt.Sprintf("race-icon-%d-a", round), fmt.Sprintf("race-icon-%d-b", round)}
		for _, icon := range news {
			files.uploadIcon(icon)
		}

		res := h.Race(t, 2, func(i int) error {
			return raceSetIcon(svc, appID, name, news[i])
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() != 0 {
			t.Fatalf("round %d: %d failed — want both replacements to stand, one after the other", round, res.Failed())
		}

		var kept []string

		err = h.DB().Raw(`SELECT icon_document_id FROM apps WHERE id = ? AND icon_document_id IS NOT NULL`, appID).Scan(&kept).Error
		if err != nil {
			t.Fatalf("round %d: read the icon: %v", round, err)
		}

		if len(kept) != 1 || (kept[0] != news[0] && kept[0] != news[1]) {
			t.Fatalf("round %d: the app holds %v — want exactly one of %v", round, kept, news)
		}

		for _, icon := range append([]string{old}, news...) {
			if live := files.iconLive(icon); live != (icon == kept[0]) {
				t.Fatalf("round %d: %s live = %v — want only the kept icon %s live (deleted %v)",
					round, icon, live, kept[0], files.iconDeletes())
			}
		}
	}
}
