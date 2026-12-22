package document_v1_test

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	documentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/document_service/docstore"
	"github.com/pdcgo/warehouse_revamp/backend/services/document_service/document_service_models"
	document_v1 "github.com/pdcgo/warehouse_revamp/backend/services/document_service/document_v1"
)

// root-publishes-apps-and-the-teams-download-them, the document side: Root's app files.

const (
	appFileCap     = 50 << 20
	appFileRootID  = 1
	appFileSelling = 2
	appFileWh      = 3
)

// asRoot is Root in the root team, as the access interceptor leaves the request.
func asRoot() context.Context {
	return asCaller(appFileRootID, san_auth.RootTeamID, role_basev1.Role_ROLE_ROOT)
}

func requestAppFile(svc *document_v1.Service, ctx context.Context, teamID uint64, size int64, filename string) (*connect.Response[documentv1.RequestUploadResponse], error) {
	return svc.RequestUpload(ctx, connect.NewRequest(&documentv1.RequestUploadRequest{
		TeamId:       teamID,
		ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_APP_FILE,
		ContentType:  "application/zip",
		SizeBytes:    size,
		Filename:     filename,
	}))
}

// uploadAppFile runs Root's whole upload — request, PUT, confirm — and returns the confirmed document.
func uploadAppFile(t *testing.T, svc *document_v1.Service, cfg docstore.Config, size int, filename string) *documentv1.Document {
	t.Helper()

	up, err := requestAppFile(svc, asRoot(), san_auth.RootTeamID, int64(size), filename)
	if err != nil {
		t.Fatalf("RequestUpload: %v", err)
	}

	putBytes(t, cfg, up.Msg.GetUploadUrl(), make([]byte, size))

	conf, err := svc.ConfirmUpload(context.Background(), connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: up.Msg.GetUploadToken(),
	}))
	if err != nil {
		t.Fatalf("ConfirmUpload: %v", err)
	}

	return conf.Msg.GetDocument()
}

// pendingAppFile is Root's app file requested and PUT but never confirmed.
func pendingAppFile(t *testing.T, svc *document_v1.Service, cfg docstore.Config, filename string) string {
	t.Helper()

	up, err := requestAppFile(svc, asRoot(), san_auth.RootTeamID, 4, filename)
	if err != nil {
		t.Fatalf("RequestUpload: %v", err)
	}

	putBytes(t, cfg, up.Msg.GetUploadUrl(), []byte("half"))

	return documentIDOf(t, up.Msg.GetUploadUrl())
}

// documentIDOf reads the document id out of a signed upload URL (…/incoming/teams/<team>/<id>.<ext>).
func documentIDOf(t *testing.T, uploadURL string) string {
	t.Helper()

	base := filepath.Base(strings.SplitN(uploadURL, "?", 2)[0])

	return strings.TrimSuffix(base, filepath.Ext(base))
}

// appFileOfAnotherTeam writes an ACTIVE `app_file` row (and its object) under a team other than the root team —
// RequestUpload refuses to make one, so it is written directly: the seams must still refuse it.
func appFileOfAnotherTeam(t *testing.T, db *gorm.DB, cfg docstore.Config, id string) document_service_models.Document {
	t.Helper()

	doc := document_service_models.Document{
		ID:           id,
		TeamID:       appFileSelling,
		ResourceType: "app_file",
		ObjectKey:    "assets/teams/2/" + id + ".zip",
		MimeType:     "application/zip",
		SizeBytes:    3,
		Filename:     id + ".zip",
		Status:       "active",
	}

	err := db.Create(&doc).Error
	if err != nil {
		t.Fatalf("insert %s: %v", id, err)
	}

	writeObject(t, cfg, doc.ObjectKey)

	return doc
}

func writeObject(t *testing.T, cfg docstore.Config, key string) {
	t.Helper()

	path := filepath.Join(cfg.Dir, filepath.FromSlash(key))

	err := os.MkdirAll(filepath.Dir(path), 0o755)
	if err != nil {
		t.Fatalf("mkdir: %v", err)
	}

	err = os.WriteFile(path, []byte("zip"), 0o644)
	if err != nil {
		t.Fatalf("write %s: %v", key, err)
	}
}

func objectKeyOf(t *testing.T, db *gorm.DB, id string) string {
	t.Helper()

	var doc document_service_models.Document

	err := db.Where("id = ?", id).Take(&doc).Error
	if err != nil {
		t.Fatalf("read %s: %v", id, err)
	}

	return doc.ObjectKey
}

// THE CAP: an app file may be 50 MiB — on the size declared AND on the bytes that land — and one byte more is refused
// at both points, with the type's own cap in the words.
func TestRequestUpload_AnAppFileIsUpTo50MiB(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)

	doc := uploadAppFile(t, svc, cfg, appFileCap, "extension.zip")

	if doc.GetSizeBytes() != appFileCap {
		t.Fatalf("size_bytes = %d, want %d", doc.GetSizeBytes(), appFileCap)
	}

	if doc.GetResourceType() != documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_APP_FILE {
		t.Fatalf("resource_type = %v, want APP_FILE", doc.GetResourceType())
	}

	if doc.GetPublicUrl() != "" {
		t.Fatalf("an app file got a public url %q — it is private", doc.GetPublicUrl())
	}

	_, err := requestAppFile(svc, asRoot(), san_auth.RootTeamID, appFileCap+1, "too-big.zip")
	if connect.CodeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), fmt.Sprint(appFileCap)) {
		t.Fatalf("a declared 50 MiB + 1 = %v, want InvalidArgument naming the %d-byte cap", err, appFileCap)
	}

	if refusalOf(t, err).GetFileTooLarge().GetMaxBytes() != appFileCap {
		t.Fatalf("refusal %v, want file_too_large naming the %d-byte cap", refusalOf(t, err), appFileCap)
	}

	// Declared 50 MiB, but 50 MiB + 1 landed: ConfirmUpload refuses it on the bytes.
	up, err := requestAppFile(svc, asRoot(), san_auth.RootTeamID, appFileCap, "grew.zip")
	if err != nil {
		t.Fatalf("RequestUpload: %v", err)
	}

	putBytes(t, cfg, up.Msg.GetUploadUrl(), make([]byte, appFileCap+1))

	_, err = svc.ConfirmUpload(context.Background(), connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: up.Msg.GetUploadToken(),
	}))
	if connect.CodeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), fmt.Sprint(appFileCap)) {
		t.Fatalf("50 MiB + 1 landed = %v, want InvalidArgument naming the %d-byte cap", err, appFileCap)
	}

	if refusalOf(t, err).GetUploadedFileTooLarge().GetMaxBytes() != appFileCap {
		t.Fatalf("refusal %v, want uploaded_file_too_large naming the %d-byte cap", refusalOf(t, err), appFileCap)
	}
}

// The old ceiling is untouched: any other type stays at 15 MiB — declared or landed, the root team's Root included.
func TestRequestUpload_EveryOtherTypeKeeps15MiB(t *testing.T) {
	const ceiling = 15 << 20

	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)

	for _, c := range []struct {
		name string
		ctx  context.Context
		team uint64
	}{
		{"a seller's order receipt", asCaller(42, appFileSelling, role_basev1.Role_ROLE_SELLING_OWNER), appFileSelling},
		{"Root's order receipt in the root team", asRoot(), san_auth.RootTeamID},
	} {
		_, err := svc.RequestUpload(c.ctx, connect.NewRequest(&documentv1.RequestUploadRequest{
			TeamId:       c.team,
			ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_ORDER_RECEIPT,
			ContentType:  "application/pdf",
			SizeBytes:    ceiling + 1,
			Filename:     "label.pdf",
		}))
		if connect.CodeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), fmt.Sprint(ceiling)) {
			t.Fatalf("%s at 15 MiB + 1 = %v, want InvalidArgument naming the %d-byte cap", c.name, err, ceiling)
		}

		if refusalOf(t, err).GetFileTooLarge().GetMaxBytes() != ceiling {
			t.Fatalf("%s: refusal %v, want file_too_large naming the %d-byte cap", c.name, refusalOf(t, err), ceiling)
		}
	}

	up, err := svc.RequestUpload(asRoot(), connect.NewRequest(&documentv1.RequestUploadRequest{
		TeamId:       san_auth.RootTeamID,
		ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_GENERAL,
		ContentType:  "application/zip",
		SizeBytes:    ceiling,
		Filename:     "not-an-app.zip",
	}))
	if err != nil {
		t.Fatalf("RequestUpload: %v", err)
	}

	putBytes(t, cfg, up.Msg.GetUploadUrl(), make([]byte, ceiling+1))

	_, err = svc.ConfirmUpload(context.Background(), connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: up.Msg.GetUploadToken(),
	}))
	if connect.CodeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), fmt.Sprint(ceiling)) {
		t.Fatalf("a general file of 15 MiB + 1 landed = %v, want InvalidArgument naming the %d-byte cap", err, ceiling)
	}

	if refusalOf(t, err).GetUploadedFileTooLarge().GetMaxBytes() != ceiling {
		t.Fatalf("refusal %v, want uploaded_file_too_large naming the %d-byte cap", refusalOf(t, err), ceiling)
	}
}

// WHO UPLOADS: only Root, in the root team. The root team's Administrator passes RequestUpload's policy (the root-team
// bypass) and is refused here; so is Root acting in a selling team, and every team's own roles. Nothing is written for
// a refused upload.
func TestRequestUpload_AnAppFileIsRootsInTheRootTeam(t *testing.T) {
	db := san_testdb.DB(t)
	svc, _ := newService(t, db)

	for _, c := range []struct {
		name string
		ctx  context.Context
		team uint64
	}{
		{"the root team's Administrator", asCaller(7, san_auth.RootTeamID, role_basev1.Role_ROLE_ADMINISTRATOR), san_auth.RootTeamID},
		{"Root acting in a selling team", asCaller(appFileRootID, appFileSelling, role_basev1.Role_ROLE_UNSPECIFIED), appFileSelling},
		{"Root's role in a selling team's scope", asCaller(appFileRootID, appFileSelling, role_basev1.Role_ROLE_ROOT), appFileSelling},
		{"a selling owner", asCaller(42, appFileSelling, role_basev1.Role_ROLE_SELLING_OWNER), appFileSelling},
		{"a warehouse owner", asCaller(43, appFileWh, role_basev1.Role_ROLE_WAREHOUSE_OWNER), appFileWh},
		{"no caller at all", context.Background(), san_auth.RootTeamID},
	} {
		filename := "refused-" + strings.ReplaceAll(c.name, " ", "-") + ".zip"

		_, err := requestAppFile(svc, c.ctx, c.team, 10, filename)
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Errorf("%s: %v, want PermissionDenied", c.name, err)
		}

		var n int64

		err = db.Model(&document_service_models.Document{}).Where("filename = ?", filename).Count(&n).Error
		if err != nil {
			t.Fatalf("count: %v", err)
		}

		if n != 0 {
			t.Errorf("%s: a refused upload left %d row(s)", c.name, n)
		}
	}

	_, err := requestAppFile(svc, asRoot(), san_auth.RootTeamID, 10, "allowed.zip")
	if err != nil {
		t.Fatalf("Root in the root team: %v", err)
	}

	// Every other type is unchanged: the selling owner still uploads its own file.
	_, err = svc.RequestUpload(asCaller(42, appFileSelling, role_basev1.Role_ROLE_SELLING_OWNER),
		connect.NewRequest(&documentv1.RequestUploadRequest{
			TeamId:       appFileSelling,
			ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_GENERAL,
			ContentType:  "application/zip",
			SizeBytes:    10,
			Filename:     "sellers-own.zip",
		}))
	if err != nil {
		t.Fatalf("a selling owner's general file: %v", err)
	}
}

// notAppFiles is one of each id the read seams must answer NotFound for: another type in the root team, an app file of
// another team, a pending upload, and an id nothing holds.
func notAppFiles(t *testing.T, db *gorm.DB, svc *document_v1.Service, cfg docstore.Config) map[string]string {
	t.Helper()

	return map[string]string{
		"another type":  uploadAs(t, svc, cfg, san_auth.RootTeamID, documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_GENERAL, "general.zip"),
		"another team":  appFileOfAnotherTeam(t, db, cfg, "app-file-of-team-2").ID,
		"pending":       pendingAppFile(t, svc, cfg, "pending.zip"),
		"no such thing": "nope",
	}
}

// AppFile answers a confirmed app file of the root team — its name, size and type — and NotFound for anything else.
func TestAppFile_AnswersOnlyAConfirmedAppFileOfTheRootTeam(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)

	doc := uploadAppFile(t, svc, cfg, 2048, "san-warehouse-extension.zip")

	info, err := svc.AppFile(context.Background(), doc.GetId())
	if err != nil {
		t.Fatalf("AppFile: %v", err)
	}

	want := document_v1.AppFileInfo{Filename: "san-warehouse-extension.zip", SizeBytes: 2048, MimeType: "application/zip"}
	if info != want {
		t.Fatalf("AppFile = %+v, want %+v", info, want)
	}

	for name, id := range notAppFiles(t, db, svc, cfg) {
		_, err = svc.AppFile(context.Background(), id)
		if connect.CodeOf(err) != connect.CodeNotFound || refusalOf(t, err).GetDocumentNotFound() == nil {
			t.Errorf("%s: %v, want NotFound document_not_found", name, err)
		}
	}
}

// AppFileURL signs the confirmed app file under the name the app service gives — `<app>-<version>.<ext>` — and
// NotFound for anything else, through the same gate as AppFile.
func TestAppFileURL_SignsTheFileUnderTheGivenName(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)

	doc := uploadAppFile(t, svc, cfg, 16, "build-output.zip")
	key := objectKeyOf(t, db, doc.GetId())

	before := time.Now()

	link, expiresAt, err := svc.AppFileURL(context.Background(), doc.GetId(), "San Warehouse Extension-1.2.0.zip")
	if err != nil {
		t.Fatalf("AppFileURL: %v", err)
	}

	parsed, err := url.Parse(link)
	if err != nil {
		t.Fatalf("parse %q: %v", link, err)
	}

	if !strings.HasPrefix(link, testBaseURL+"/"+key+"?") {
		t.Fatalf("url = %q, want the asset %s", link, key)
	}

	if got := parsed.Query().Get(docstore.DownloadNameParam); got != "San Warehouse Extension-1.2.0.zip" {
		t.Fatalf("the link's file name = %q, want the name the app service gave", got)
	}

	if expiresAt.Before(before.Add(cfg.URLTTL-time.Minute)) || expiresAt.After(time.Now().Add(cfg.URLTTL)) {
		t.Fatalf("expires %v, want about %v from now", expiresAt, cfg.URLTTL)
	}

	// No name given: the file keeps its own.
	link, _, err = svc.AppFileURL(context.Background(), doc.GetId(), "")
	if err != nil {
		t.Fatalf("AppFileURL with no name: %v", err)
	}

	if !strings.Contains(link, docstore.DownloadNameParam+"=build-output.zip") {
		t.Fatalf("url = %q, want the file's own name", link)
	}

	for name, id := range notAppFiles(t, db, svc, cfg) {
		_, _, err = svc.AppFileURL(context.Background(), id, "x.zip")
		if connect.CodeOf(err) != connect.CodeNotFound || refusalOf(t, err).GetDocumentNotFound() == nil {
			t.Errorf("%s: %v, want NotFound document_not_found", name, err)
		}
	}
}

// AppFileDelete removes app files of the root team — every stored key, then the row (a share with it) — confirmed or
// pending; skips every other id; and a second call is a no-op.
func TestAppFileDelete_DeletesOnlyTheRootTeamsAppFiles(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)

	confirmed := uploadAppFile(t, svc, cfg, 32, "v1.zip").GetId()
	confirmedKey := objectKeyOf(t, db, confirmed)
	pending := pendingAppFile(t, svc, cfg, "v2.zip")
	pendingKey := objectKeyOf(t, db, pending)

	// A share of the confirmed one (Root may share a root-team file like any other) goes with it.
	err := share(svc, confirmed, san_auth.RootTeamID, appFileSelling)
	if err != nil {
		t.Fatalf("ShareDocument: %v", err)
	}

	general := uploadAs(t, svc, cfg, san_auth.RootTeamID, documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_GENERAL, "keep.zip")
	generalKey := objectKeyOf(t, db, general)
	otherTeam := appFileOfAnotherTeam(t, db, cfg, "app-file-of-team-2")

	err = svc.AppFileDelete(context.Background(), confirmed, pending, general, otherTeam.ID, "nope")
	if err != nil {
		t.Fatalf("AppFileDelete: %v", err)
	}

	for id, key := range map[string]string{confirmed: confirmedKey, pending: pendingKey} {
		if rowExists(db, id) {
			t.Errorf("%s: its row is still there", id)
		}

		if fileExists(cfg, key) {
			t.Errorf("%s: %s is still stored", id, key)
		}
	}

	var shares int64

	err = db.Model(&document_service_models.DocumentShare{}).Where("document_id = ?", confirmed).Count(&shares).Error
	if err != nil {
		t.Fatalf("count shares: %v", err)
	}

	if shares != 0 {
		t.Errorf("%d share row(s) of the deleted app file left", shares)
	}

	for id, key := range map[string]string{general: generalKey, otherTeam.ID: otherTeam.ObjectKey} {
		if !rowExists(db, id) || !fileExists(cfg, key) {
			t.Errorf("%s was not an app file of the root team, and was deleted", id)
		}
	}

	// Again, and with nothing: no-ops, not errors.
	err = svc.AppFileDelete(context.Background(), confirmed, pending)
	if err != nil {
		t.Fatalf("a second AppFileDelete: %v", err)
	}

	err = svc.AppFileDelete(context.Background())
	if err != nil {
		t.Fatalf("AppFileDelete of nothing: %v", err)
	}
}

// failingStore refuses to delete one key — the store being down for that file.
type failingStore struct {
	docstore.ObjectStore
	key string
}

var errStoreDown = errors.New("the store is down")

func (f failingStore) Delete(key string) error {
	if key == f.key {
		return errStoreDown
	}

	return f.ObjectStore.Delete(key)
}

// FILES FIRST, THEN ROWS: a file the store fails to delete stops the call with its row still there, so a retry finds
// it again; the retry, with the store back, deletes both.
func TestAppFileDelete_AFileTheStoreCannotDeleteKeepsItsRow(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)

	doc := uploadAppFile(t, svc, cfg, 8, "stuck.zip").GetId()
	key := objectKeyOf(t, db, doc)

	localStore := document_v1.SetStore(svc, failingStore{ObjectStore: docstore.NewLocalStore(cfg), key: key})

	err := svc.AppFileDelete(context.Background(), doc)
	if connect.CodeOf(err) != connect.CodeInternal || !errors.Is(err, errStoreDown) {
		t.Fatalf("AppFileDelete with the store down = %v, want Internal wrapping the store's error", err)
	}

	if !rowExists(db, doc) {
		t.Fatal("the row was deleted though its file was not — nothing can find that file again")
	}

	document_v1.SetStore(svc, localStore)

	err = svc.AppFileDelete(context.Background(), doc)
	if err != nil {
		t.Fatalf("the retry: %v", err)
	}

	if rowExists(db, doc) || fileExists(cfg, key) {
		t.Fatal("the retry left the row or the file")
	}
}

// generated-files-are-kept-seven-days sweeps only what the system MADE: an app file is kept until Root deletes it,
// however old.
func TestSweepGeneratedFiles_NeverTakesAnAppFile(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)
	now := time.Now()

	app := storedFile(t, db, cfg, "sweep-app-file", "app_file", now, 3*365*day, false)
	generated := storedFile(t, db, cfg, "sweep-beside-app-file", "order_export", now, 30*day, false)

	dry := sweep(t, svc, document_v1.GeneratedSweepInput{Now: now, DryRun: true})
	if dry.Swept != 1 {
		t.Fatalf("a dry run counts %d, want only the export", dry.Swept)
	}

	if result := sweep(t, svc, document_v1.GeneratedSweepInput{Now: now}); result.Swept != 1 {
		t.Fatalf("swept %d, want only the export", result.Swept)
	}

	assertGone(t, db, cfg, generated)
	assertKept(t, db, cfg, app)
}

// 00013 re-applied in the test's own transaction — Down, Up, Down, Up — from the FILE, so the test pins the SQL itself
// rather than what goose applied to warehouse_test earlier: after Down an `app_file` row is refused by the CHECK, after
// Up it is accepted, and every other type is accepted both ways.
func TestMigration00013_AllowsAppFileUpAndDown(t *testing.T) {
	db := san_testdb.DB(t)

	raw, err := os.ReadFile(filepath.Join("..", "db_migrations", "00013_allow_app_file_resource_type.sql"))
	if err != nil {
		t.Fatalf("read the migration: %v", err)
	}

	text := strings.ReplaceAll(string(raw), "\r\n", "\n")

	upAndDown := strings.SplitN(text, "-- +goose Down", 2)
	if len(upAndDown) != 2 {
		t.Fatal("the migration has no Down section")
	}

	up, down := statements(upAndDown[0]), statements(upAndDown[1])
	if len(up) != 2 || len(down) != 2 {
		t.Fatalf("%d up and %d down statements, want 2 and 2", len(up), len(down))
	}

	accepts := func(step, resourceType string) bool {
		t.Helper()

		err := db.SavePoint("probe").Error
		if err != nil {
			t.Fatalf("savepoint: %v", err)
		}

		insertErr := db.Create(&document_service_models.Document{
			ID:           "migration-probe-" + step + "-" + resourceType,
			TeamID:       san_auth.RootTeamID,
			ResourceType: resourceType,
			ObjectKey:    "assets/teams/1/probe.zip",
			Status:       "active",
		}).Error

		err = db.RollbackTo("probe").Error
		if err != nil {
			t.Fatalf("rollback to savepoint: %v", err)
		}

		return insertErr == nil
	}

	run := func(sqls []string) {
		t.Helper()

		for _, sql := range sqls {
			err := db.Exec(sql).Error
			if err != nil {
				t.Fatalf("%s: %v", sql, err)
			}
		}
	}

	for i, step := range []struct {
		name  string
		sqls  []string
		allow bool
	}{
		{"down", down, false},
		{"up", up, true},
		{"down", down, false},
		{"up", up, true},
	} {
		run(step.sqls)

		label := fmt.Sprintf("%d-%s", i, step.name)

		if got := accepts(label, "app_file"); got != step.allow {
			t.Fatalf("after %s an app_file row accepted = %v, want %v", label, got, step.allow)
		}

		if !accepts(label, "order_labels") {
			t.Fatalf("after %s an order_labels row is refused", label)
		}
	}
}

// statements splits one goose section into its SQL statements, comment lines dropped.
func statements(section string) []string {
	var body strings.Builder

	for _, line := range strings.Split(section, "\n") {
		if strings.HasPrefix(strings.TrimSpace(line), "--") {
			continue
		}

		body.WriteString(line)
		body.WriteString("\n")
	}

	var out []string

	for _, sql := range strings.Split(body.String(), ";") {
		sql = strings.TrimSpace(sql)
		if sql != "" {
			out = append(out, sql)
		}
	}

	return out
}
