package app_v1_test

import (
	"errors"
	"slices"
	"testing"

	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// DELETING AN APP TAKES EVERY VERSION AND EVERY FILE WITH IT (*deleting an app*): its rows are gone, each version's file
// was deleted from storage, and another app is untouched.
func TestAppDelete_EveryVersionAndFileGo(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showSelling)
	w.version(t, app.GetId(), "1.0.0", "doc-d1")
	w.version(t, app.GetId(), "1.1.0", "doc-d2")

	other := w.app(t, "Other", showSelling)
	w.version(t, other.GetId(), "1.0.0", "doc-d3")

	_, err := w.svc.AppDelete(root(), connect.NewRequest(&appv1.AppDeleteRequest{AppId: app.GetId()}))
	if err != nil {
		t.Fatalf("AppDelete: %v", err)
	}

	deleted := w.files.deletes()
	if !slices.Contains(deleted, "doc-d1") || !slices.Contains(deleted, "doc-d2") || slices.Contains(deleted, "doc-d3") {
		t.Fatalf("deleted files = %v — want the app's two, not the other app's", deleted)
	}

	var rows int64

	err = w.db.Raw(`SELECT (SELECT count(*) FROM apps WHERE id = ?) + (SELECT count(*) FROM app_versions WHERE app_id = ?)`,
		app.GetId(), app.GetId()).Scan(&rows).Error
	if err != nil || rows != 0 {
		t.Fatalf("%d rows of the deleted app left (%v)", rows, err)
	}

	got := names(w.list(t, root(), "").GetItems())
	if len(got) != 1 || got[0] != "Other" {
		t.Fatalf("apps = %v — want only Other", got)
	}

	if !w.files.live("doc-d3") {
		t.Fatalf("the other app's file was deleted")
	}
}

// FILES FIRST, THEN ROWS: when the store cannot delete a file, the call fails with every row in place — a retry finds
// them again.
func TestAppDelete_AFileThatWillNotDeleteKeepsTheRows(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showSelling)
	w.version(t, app.GetId(), "1.0.0", "doc-d4")

	w.files.failDelete = errors.New("the store is down")

	_, err := w.svc.AppDelete(root(), connect.NewRequest(&appv1.AppDeleteRequest{AppId: app.GetId()}))
	wantCode(t, "a delete while the store is down", err, connect.CodeInternal)

	_, count := appRow(t, w.db, app.GetId())
	if count != 1 {
		t.Fatalf("version_count = %d — want the app and its version kept", count)
	}

	w.files.failDelete = nil

	_, err = w.svc.AppDelete(root(), connect.NewRequest(&appv1.AppDeleteRequest{AppId: app.GetId()}))
	if err != nil {
		t.Fatalf("the retry: %v", err)
	}

	if w.files.live("doc-d4") {
		t.Fatalf("the retry left the file")
	}
}

// REFUSALS: the Administrator (nothing deleted, no file touched) and an unknown app.
func TestAppDelete_Refusals(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showRoot)
	w.version(t, app.GetId(), "1.0.0", "doc-d5")

	_, err := w.svc.AppDelete(administrator(), connect.NewRequest(&appv1.AppDeleteRequest{AppId: app.GetId()}))
	wantCode(t, "the Administrator", err, connect.CodePermissionDenied)

	_, err = w.svc.AppDelete(root(), connect.NewRequest(&appv1.AppDeleteRequest{AppId: 9_999_999}))
	wantCode(t, "an unknown app", err, connect.CodeNotFound)
	wantRefusal(t, err, "app_not_found")

	if len(w.files.deletes()) != 0 || len(w.list(t, root(), "").GetItems()) != 1 {
		t.Fatalf("a refused delete touched something: files %v", w.files.deletes())
	}
}
