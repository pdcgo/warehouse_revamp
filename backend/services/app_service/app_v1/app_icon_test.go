package app_v1_test

import (
	"errors"
	"slices"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// apps-get-a-detail-page-an-icon-and-a-markdown-guide, the app side: the icon Root adds, replaces or removes, and the
// Cara pakai guide.

// iconRow reads an app's icon straight from the table: its document id (nil = none), its URL and its Cara pakai.
func iconRow(t *testing.T, db *gorm.DB, appID uint64) (documentID *string, url, usage string) {
	t.Helper()

	var row struct {
		IconDocumentID *string
		IconURL        string
		Usage          string
	}

	err := db.Raw(`SELECT icon_document_id, icon_url, usage FROM apps WHERE id = ?`, appID).Scan(&row).Error
	if err != nil {
		t.Fatalf("read app %d: %v", appID, err)
	}

	return row.IconDocumentID, row.IconURL, row.Usage
}

func appCount(t *testing.T, db *gorm.DB) int64 {
	t.Helper()

	var n int64

	err := db.Raw(`SELECT count(*) FROM apps`).Scan(&n).Error
	if err != nil {
		t.Fatalf("count apps: %v", err)
	}

	return n
}

func (w *world) appWithIcon(t *testing.T, name, iconID string, show ...teamv1.TeamType) *appv1.App {
	t.Helper()

	w.files.uploadIcon(iconID)

	res, err := w.svc.AppCreate(root(), connect.NewRequest(&appv1.AppCreateRequest{
		Name: name, ShowTo: show, IconDocumentId: &iconID, Usage: "## Pasang\n\n1. Unduh\n2. Muat",
	}))
	if err != nil {
		t.Fatalf("AppCreate(%q) with icon %s: %v", name, iconID, err)
	}

	return res.Msg.GetApp()
}

// update is a whole AppUpdate of the app as it was created, with the icon part given.
func (w *world) update(app *appv1.App, iconID *string, removeIcon bool) (*appv1.App, error) {
	res, err := w.svc.AppUpdate(root(), connect.NewRequest(&appv1.AppUpdateRequest{
		AppId: app.GetId(), Name: app.GetName(), ShowTo: app.GetShowTo(), Usage: "kept",
		IconDocumentId: iconID, RemoveIcon: removeIcon,
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg.GetApp(), nil
}

// AN ICON ON CREATE: a confirmed app icon's public URL is copied onto the app — the answer and the list carry it, the
// row keeps its document id — and Cara pakai is stored as typed, though neither the create's answer nor the list
// carries it (only AppGet does).
func TestAppCreate_AnIconCopiesItsPublicURL(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.appWithIcon(t, "Ext", "icon-1", showRoot)
	url := "https://public.test/assets/teams/1/icon-1.png"

	if app.GetIconUrl() != url || app.GetUsage() != "" {
		t.Fatalf("created app icon %q usage %q — want the icon's public URL and no guide in the answer", app.GetIconUrl(), app.GetUsage())
	}

	doc, rowURL, usage := iconRow(t, w.db, app.GetId())
	if doc == nil || *doc != "icon-1" || rowURL != url || usage != "## Pasang\n\n1. Unduh\n2. Muat" {
		t.Fatalf("row icon %v %q usage %q", doc, rowURL, usage)
	}

	listed := w.list(t, root(), "").GetItems()
	if len(listed) != 1 || listed[0].GetIconUrl() != url {
		t.Fatalf("listed %v — want the icon URL on the row", listed)
	}

	// No icon: none on the row, "" on the wire.
	plain := w.app(t, "Plain", showRoot)
	doc, rowURL, _ = iconRow(t, w.db, plain.GetId())

	if plain.GetIconUrl() != "" || doc != nil || rowURL != "" {
		t.Fatalf("an app with no icon: answer %q, row %v %q", plain.GetIconUrl(), doc, rowURL)
	}
}

// NOT AN ICON → INVALID_ARGUMENT, NOTHING WRITTEN: an app's version file, a pending or unknown id. And the icon of
// another app is ALREADY_EXISTS — one icon, one app, so deleting one app's icon never takes another's.
func TestAppCreate_AnIconMustBeAConfirmedAppIconOfItsOwn(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	w.files.upload("version-file", "ext.zip", 10)

	for what, id := range map[string]string{"an app's version file": "version-file", "an id nothing holds": "nope"} {
		_, err := w.svc.AppCreate(root(), connect.NewRequest(&appv1.AppCreateRequest{
			Name: "Refused", ShowTo: []teamv1.TeamType{showRoot}, IconDocumentId: &id,
		}))
		wantCode(t, what, err, connect.CodeInvalidArgument)
		wantRefusal(t, err, "icon_not_confirmed")
	}

	if n := appCount(t, w.db); n != 0 {
		t.Fatalf("%d app(s) written by refused creates", n)
	}

	w.appWithIcon(t, "First", "shared-icon", showRoot)

	id := "shared-icon"

	_, err := w.svc.AppCreate(root(), connect.NewRequest(&appv1.AppCreateRequest{
		Name: "Second", ShowTo: []teamv1.TeamType{showRoot}, IconDocumentId: &id,
	}))
	wantCode(t, "another app's icon", err, connect.CodeAlreadyExists)
	wantRefusal(t, err, "icon_taken")

	if !strings.Contains(err.Error(), "icon") {
		t.Fatalf("another app's icon answered %v — want it to say the icon", err)
	}

	// A taken NAME with a fresh icon still says the name.
	w.files.uploadIcon("fresh")

	fresh := "fresh"

	_, err = w.svc.AppCreate(root(), connect.NewRequest(&appv1.AppCreateRequest{
		Name: "first", ShowTo: []teamv1.TeamType{showRoot}, IconDocumentId: &fresh,
	}))
	wantCode(t, "a taken name", err, connect.CodeAlreadyExists)
	wantRefusal(t, err, "name_taken")

	if !strings.Contains(err.Error(), "name") {
		t.Fatalf("a taken name answered %v — want it to say the name", err)
	}

	if !w.files.iconLive("shared-icon") || len(w.files.iconDeletes()) != 0 {
		t.Fatalf("a refused create deleted an icon: %v", w.files.iconDeletes())
	}
}

// THE ICON, THREE WAYS on update: neither field keeps it; icon_document_id replaces it — the old file deleted once the
// row has committed, the app's own icon named again a keep; remove_icon takes it off — its file deleted; both at once
// is INVALID_ARGUMENT and nothing changes; a replacement that is not an icon is INVALID_ARGUMENT, the old icon kept.
func TestAppUpdate_TheIconThreeWays(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.appWithIcon(t, "Ext", "icon-old", showRoot)

	// KEEP: no icon field.
	got, err := w.update(app, nil, false)
	if err != nil {
		t.Fatalf("keep: %v", err)
	}

	if got.GetIconUrl() != app.GetIconUrl() || len(w.files.iconDeletes()) != 0 {
		t.Fatalf("keep: icon %q, deleted %v", got.GetIconUrl(), w.files.iconDeletes())
	}

	// KEEP: its own icon named again.
	own := "icon-old"

	_, err = w.update(app, &own, false)
	if err != nil {
		t.Fatalf("its own icon again: %v", err)
	}

	if len(w.files.iconDeletes()) != 0 || !w.files.iconLive("icon-old") {
		t.Fatalf("naming its own icon again deleted it: %v", w.files.iconDeletes())
	}

	// BOTH → INVALID_ARGUMENT, nothing changes.
	newID := "icon-new"
	newURL := w.files.uploadIcon(newID)

	_, err = w.update(app, &newID, true)
	wantCode(t, "replace and remove at once", err, connect.CodeInvalidArgument)
	wantRefusal(t, err, "icon_both_ways")

	// NOT AN ICON → INVALID_ARGUMENT, the old icon kept.
	w.files.upload("version-file", "ext.zip", 10)

	versionFile := "version-file"

	_, err = w.update(app, &versionFile, false)
	wantCode(t, "an app file as the icon", err, connect.CodeInvalidArgument)
	wantRefusal(t, err, "icon_not_confirmed")

	doc, _, _ := iconRow(t, w.db, app.GetId())
	if doc == nil || *doc != "icon-old" || len(w.files.iconDeletes()) != 0 {
		t.Fatalf("after the refused updates: icon %v deleted %v — want icon-old untouched", doc, w.files.iconDeletes())
	}

	// REPLACE: the new icon's URL, the old file deleted.
	got, err = w.update(app, &newID, false)
	if err != nil {
		t.Fatalf("replace: %v", err)
	}

	doc, url, _ := iconRow(t, w.db, app.GetId())
	if got.GetIconUrl() != newURL || doc == nil || *doc != newID || url != newURL {
		t.Fatalf("replace: answer %q, row %v %q — want %s at %s", got.GetIconUrl(), doc, url, newID, newURL)
	}

	if !slices.Equal(w.files.iconDeletes(), []string{"icon-old"}) || !w.files.iconLive(newID) {
		t.Fatalf("replace: deleted %v — want the old icon's file alone", w.files.iconDeletes())
	}

	// REMOVE: none on the row, its file deleted.
	got, err = w.update(app, nil, true)
	if err != nil {
		t.Fatalf("remove: %v", err)
	}

	doc, url, _ = iconRow(t, w.db, app.GetId())
	if got.GetIconUrl() != "" || doc != nil || url != "" {
		t.Fatalf("remove: answer %q, row %v %q — want no icon", got.GetIconUrl(), doc, url)
	}

	if !slices.Equal(w.files.iconDeletes(), []string{"icon-old", newID}) {
		t.Fatalf("remove: deleted %v — want the removed icon's file too", w.files.iconDeletes())
	}

	// REMOVE again, with none: a no-op.
	_, err = w.update(app, nil, true)
	if err != nil || len(w.files.iconDeletes()) != 2 {
		t.Fatalf("removing no icon: %v, deleted %v", err, w.files.iconDeletes())
	}
}

// A FAILED FILE DELETE NEVER FAILS THE WRITE: the row already names the new icon, so the old file is left (logged)
// and Root's update stands.
func TestAppUpdate_AFailedIconDeleteKeepsTheWrite(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.appWithIcon(t, "Ext", "icon-old", showRoot)
	newID := "icon-new"
	w.files.uploadIcon(newID)
	w.files.failIconDelete = errors.New("store down")

	got, err := w.update(app, &newID, false)
	if err != nil {
		t.Fatalf("a replace whose old file cannot be deleted: %v — want it to stand", err)
	}

	doc, _, _ := iconRow(t, w.db, app.GetId())
	if doc == nil || *doc != newID || got.GetIconUrl() == app.GetIconUrl() {
		t.Fatalf("row icon %v — want the new icon", doc)
	}

	if !w.files.iconLive("icon-old") {
		t.Fatal("the old icon is gone though the store was down")
	}
}

// ANOTHER APP'S ICON on update is ALREADY_EXISTS, and nothing of the update is written.
func TestAppUpdate_AnotherAppsIconIsAlreadyExists(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	w.appWithIcon(t, "First", "first-icon", showRoot)
	second := w.appWithIcon(t, "Second", "second-icon", showRoot)

	taken := "first-icon"

	_, err := w.update(second, &taken, false)
	wantCode(t, "another app's icon", err, connect.CodeAlreadyExists)
	wantRefusal(t, err, "icon_taken")

	doc, _, usage := iconRow(t, w.db, second.GetId())
	if doc == nil || *doc != "second-icon" || usage == "kept" || len(w.files.iconDeletes()) != 0 {
		t.Fatalf("after the refusal: icon %v usage %q deleted %v", doc, usage, w.files.iconDeletes())
	}
}

// CARA PAKAI is stored as typed — leading spaces, blank lines, marks — and only-blanks is none.
func TestAppUpdate_CaraPakaiIsStoredAsTyped(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Ext", showRoot)
	markdown := "  # Cara pakai\n\n    code block\n\n- **satu**\n"

	for typed, want := range map[string]string{markdown: markdown, " \n\t\n ": ""} {
		_, err := w.svc.AppUpdate(root(), connect.NewRequest(&appv1.AppUpdateRequest{
			AppId: app.GetId(), Name: "Ext", ShowTo: []teamv1.TeamType{showRoot}, Usage: typed,
		}))
		if err != nil {
			t.Fatalf("AppUpdate: %v", err)
		}

		_, _, usage := iconRow(t, w.db, app.GetId())
		if usage != want {
			t.Fatalf("usage %q stored as %q, want %q", typed, usage, want)
		}
	}
}

// DELETING THE APP DELETES ITS ICON's file with the versions' files.
func TestAppDelete_DeletesTheIcon(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.appWithIcon(t, "Ext", "icon-1", showRoot)
	w.version(t, app.GetId(), "1.0", "doc-1")
	other := w.appWithIcon(t, "Other", "icon-2", showRoot)

	_, err := w.svc.AppDelete(root(), connect.NewRequest(&appv1.AppDeleteRequest{AppId: app.GetId()}))
	if err != nil {
		t.Fatalf("AppDelete: %v", err)
	}

	if w.files.iconLive("icon-1") || !slices.Equal(w.files.iconDeletes(), []string{"icon-1"}) {
		t.Fatalf("deleted icons %v — want the app's icon alone", w.files.iconDeletes())
	}

	if !w.files.iconLive("icon-2") || other.GetIconUrl() == "" {
		t.Fatal("another app's icon went with it")
	}

	// A failed icon delete stops the call with the app still there — a retry finds it again (files first, then rows).
	w.files.failIconDelete = errors.New("store down")

	_, err = w.svc.AppDelete(root(), connect.NewRequest(&appv1.AppDeleteRequest{AppId: other.GetId()}))
	wantCode(t, "the store down", err, connect.CodeInternal)

	if n := appCount(t, w.db); n != 1 {
		t.Fatalf("%d apps — the one whose icon could not be deleted must stay", n)
	}
}
