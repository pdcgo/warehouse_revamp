package app_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// DELETING THE NEWEST VERSION MAKES THE ONE BEFORE IT THE NEWEST (*deleting a version*): its file is deleted, the count
// drops, the history keeps the rest.
func TestAppVersionDelete_TheOneBeforeBecomesTheNewest(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showSelling)
	first := w.version(t, app.GetId(), "1.0.0", "doc-v1")
	second := w.version(t, app.GetId(), "1.1.0", "doc-v2")

	_, err := w.svc.AppVersionDelete(root(), connect.NewRequest(&appv1.AppVersionDeleteRequest{VersionId: second.GetId()}))
	if err != nil {
		t.Fatalf("AppVersionDelete: %v", err)
	}

	latest, count := appRow(t, w.db, app.GetId())
	if latest == nil || *latest != first.GetId() || count != 1 {
		t.Fatalf("latest = %v, count = %d — want the first version, 1", latest, count)
	}

	if w.files.live("doc-v2") || !w.files.live("doc-v1") {
		t.Fatalf("files: doc-v2 live %v, doc-v1 live %v — want only the deleted version's file gone",
			w.files.live("doc-v2"), w.files.live("doc-v1"))
	}

	seller := as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS)

	items := w.list(t, seller, "").GetItems()
	if len(items) != 1 || items[0].GetLatestVersion().GetVersion() != "1.0.0" {
		t.Fatalf("the selling team's row = %+v — want 1.0.0 as the newest", items)
	}
}

// DELETING THE LAST VERSION LEAVES AN APP WITH NONE: no newest, count 0 — the teams no longer see it, Root still does.
func TestAppVersionDelete_TheLastVersion(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showRoot, showSelling)
	only := w.version(t, app.GetId(), "1.0.0", "doc-v3")

	_, err := w.svc.AppVersionDelete(root(), connect.NewRequest(&appv1.AppVersionDeleteRequest{VersionId: only.GetId()}))
	if err != nil {
		t.Fatalf("AppVersionDelete: %v", err)
	}

	latest, count := appRow(t, w.db, app.GetId())
	if latest != nil || count != 0 {
		t.Fatalf("latest = %v, count = %d — want none, 0", latest, count)
	}

	seller := as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS)
	if len(w.list(t, seller, "").GetItems()) != 0 || len(w.list(t, administrator(), "").GetItems()) != 0 {
		t.Fatalf("a team still sees an app with no version")
	}

	items := w.list(t, root(), "").GetItems()
	if len(items) != 1 || items[0].GetLatestVersion() != nil {
		t.Fatalf("Root's list = %+v — want the app, with no version", items)
	}
}

// FILES FIRST, THEN ROWS: a file that will not delete fails the call with the version still there.
func TestAppVersionDelete_AFileThatWillNotDeleteKeepsTheRow(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showSelling)
	only := w.version(t, app.GetId(), "1.0.0", "doc-v4")

	w.files.failDelete = errors.New("the store is down")

	_, err := w.svc.AppVersionDelete(root(), connect.NewRequest(&appv1.AppVersionDeleteRequest{VersionId: only.GetId()}))
	wantCode(t, "a delete while the store is down", err, connect.CodeInternal)

	latest, count := appRow(t, w.db, app.GetId())
	if latest == nil || count != 1 {
		t.Fatalf("latest = %v, count = %d — want the version kept", latest, count)
	}
}

// REFUSALS: the Administrator (the file and row kept) and an unknown version.
func TestAppVersionDelete_Refusals(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showSelling)
	only := w.version(t, app.GetId(), "1.0.0", "doc-v5")

	_, err := w.svc.AppVersionDelete(administrator(), connect.NewRequest(&appv1.AppVersionDeleteRequest{VersionId: only.GetId()}))
	wantCode(t, "the Administrator", err, connect.CodePermissionDenied)

	_, err = w.svc.AppVersionDelete(root(), connect.NewRequest(&appv1.AppVersionDeleteRequest{VersionId: 9_999_999}))
	wantCode(t, "an unknown version", err, connect.CodeNotFound)
	wantRefusal(t, err, "version_not_found")

	_, count := appRow(t, w.db, app.GetId())
	if count != 1 || !w.files.live("doc-v5") {
		t.Fatalf("a refused delete touched the version: count %d", count)
	}
}
