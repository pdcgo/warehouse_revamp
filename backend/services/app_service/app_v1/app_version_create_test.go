package app_v1_test

import (
	"slices"
	"strings"
	"testing"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// ROOT UPLOADS A VERSION (*a version*): the version text trimmed, the note kept, the file's name and size copied from
// the confirmed app file, Root and the time stamped — and it becomes the app's newest, counted.
func TestAppVersionCreate_BecomesTheNewest(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showSelling)
	first := w.version(t, app.GetId(), "1.0.0", "doc-c1")

	w.files.upload("doc-c2", "build.tar.gz", 52_428_800)

	res, err := w.svc.AppVersionCreate(root(), connect.NewRequest(&appv1.AppVersionCreateRequest{
		AppId: app.GetId(), Version: "  1.1.0 ", Note: " fixes the scan ", DocumentId: "doc-c2",
	}))
	if err != nil {
		t.Fatalf("AppVersionCreate: %v", err)
	}

	second := res.Msg.GetVersion()
	if second.GetVersion() != "1.1.0" || second.GetNote() != "fixes the scan" || second.GetFilename() != "build.tar.gz" ||
		second.GetSizeBytes() != 52_428_800 || second.GetUploadedByUserId() != rootUser || second.GetUploadedByName() != "Root" ||
		second.GetUploadedAtUnix() == 0 {
		t.Fatalf("version = %+v", second)
	}

	latest, count := appRow(t, w.db, app.GetId())
	if latest == nil || *latest != second.GetId() || count != 2 {
		t.Fatalf("latest = %v, count = %d — want the second version, 2 (the first was %d)", latest, count, first.GetId())
	}

	if len(w.files.deletes()) != 0 {
		t.Fatalf("a recorded version deleted files: %v", w.files.deletes())
	}
}

// A REFUSED CREATE LEAVES NO ORPHAN: a version text the app already has (whatever the case) and an app that is gone are
// refused AND the uploaded file is deleted — a 50 MB file no version holds would sit in storage for good.
func TestAppVersionCreate_ARefusalDeletesItsFile(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showSelling)
	w.version(t, app.GetId(), "v1.0", "doc-c3")

	w.files.upload("doc-c4", "again.zip", 10)

	_, err := w.svc.AppVersionCreate(root(), connect.NewRequest(&appv1.AppVersionCreateRequest{
		AppId: app.GetId(), Version: " V1.0", DocumentId: "doc-c4",
	}))
	wantCode(t, "a version text the app has", err, connect.CodeAlreadyExists)
	wantRefusal(t, err, "version_taken")

	if !strings.Contains(err.Error(), "already has this version") || w.files.live("doc-c4") {
		t.Fatalf("%v — want the version refusal and its file deleted (live: %v)", err, w.files.live("doc-c4"))
	}

	w.files.upload("doc-c5", "lost.zip", 10)

	_, err = w.svc.AppVersionCreate(root(), connect.NewRequest(&appv1.AppVersionCreateRequest{
		AppId: 9_999_999, Version: "1.0.0", DocumentId: "doc-c5",
	}))
	wantCode(t, "an app that is gone", err, connect.CodeNotFound)
	wantRefusal(t, err, "app_not_found")

	if w.files.live("doc-c5") {
		t.Fatalf("the file of a create refused for a missing app was kept")
	}

	latest, count := appRow(t, w.db, app.GetId())
	if latest == nil || count != 1 || !w.files.live("doc-c3") {
		t.Fatalf("latest %v count %d — want the first version and its file untouched", latest, count)
	}
}

// A FILE ALREADY A VERSION IS NEVER DELETED by a refused create naming it again (a double submit): ALREADY_EXISTS, and
// the version that holds it keeps its file.
func TestAppVersionCreate_AHeldFileIsKept(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showSelling)
	other := w.app(t, "Other", showSelling)
	w.version(t, app.GetId(), "1.0.0", "doc-c6")

	for _, req := range []*appv1.AppVersionCreateRequest{
		{AppId: app.GetId(), Version: "1.0.0", DocumentId: "doc-c6"},   // the very same submit
		{AppId: app.GetId(), Version: "2.0.0", DocumentId: "doc-c6"},   // another version text
		{AppId: other.GetId(), Version: "1.0.0", DocumentId: "doc-c6"}, // another app
	} {
		_, err := w.svc.AppVersionCreate(root(), connect.NewRequest(req))
		wantCode(t, "a file already a version", err, connect.CodeAlreadyExists)
		wantRefusal(t, err, "file_taken")

		if !strings.Contains(err.Error(), "already another version") {
			t.Fatalf("%v — want the file refusal", err)
		}
	}

	if !w.files.live("doc-c6") || len(w.files.deletes()) != 0 {
		t.Fatalf("the held file was deleted: %v", w.files.deletes())
	}
}

// REFUSED BEFORE ANYTHING IS WRITTEN, the file left alone: the Administrator, a file that is not a confirmed app file
// (INVALID_ARGUMENT — the door answers NotFound for a pending upload, another type or team), a blank version text.
func TestAppVersionCreate_RefusedUpFront(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showSelling)
	w.files.upload("doc-c7", "ok.zip", 10)

	_, err := w.svc.AppVersionCreate(administrator(), connect.NewRequest(&appv1.AppVersionCreateRequest{
		AppId: app.GetId(), Version: "1.0.0", DocumentId: "doc-c7",
	}))
	wantCode(t, "the Administrator", err, connect.CodePermissionDenied)

	_, err = w.svc.AppVersionCreate(root(), connect.NewRequest(&appv1.AppVersionCreateRequest{
		AppId: app.GetId(), Version: "1.0.0", DocumentId: "a-receipt-or-pending-upload",
	}))
	wantCode(t, "not a confirmed app file", err, connect.CodeInvalidArgument)
	wantRefusal(t, err, "file_not_confirmed")

	_, err = w.svc.AppVersionCreate(root(), connect.NewRequest(&appv1.AppVersionCreateRequest{
		AppId: app.GetId(), Version: "   ", DocumentId: "doc-c7",
	}))
	wantCode(t, "a blank version", err, connect.CodeInvalidArgument)
	wantRefusal(t, err, "version_empty")

	latest, count := appRow(t, w.db, app.GetId())
	if latest != nil || count != 0 || !w.files.live("doc-c7") || slices.Contains(w.files.deletes(), "doc-c7") {
		t.Fatalf("a refused create wrote %v/%d or touched the file", latest, count)
	}
}

// THE CONTRACT: a version text 1–40, a note ≤ 1000, a document id.
func TestAppVersionCreate_TheContract(t *testing.T) {
	v, err := protovalidate.New()
	if err != nil {
		t.Fatalf("protovalidate: %v", err)
	}

	err = v.Validate(&appv1.AppVersionCreateRequest{AppId: 1, Version: strings.Repeat("9", 40), Note: strings.Repeat("n", 1000), DocumentId: "d"})
	if err != nil {
		t.Fatalf("a valid request refused: %v", err)
	}

	for what, req := range map[string]*appv1.AppVersionCreateRequest{
		"no app":          {Version: "1", DocumentId: "d"},
		"version over 40": {AppId: 1, Version: strings.Repeat("9", 41), DocumentId: "d"},
		"no version":      {AppId: 1, DocumentId: "d"},
		"note over 1000":  {AppId: 1, Version: "1", Note: strings.Repeat("n", 1001), DocumentId: "d"},
		"no document":     {AppId: 1, Version: "1"},
	} {
		if v.Validate(req) == nil {
			t.Errorf("%s: passed the contract", what)
		}
	}
}
