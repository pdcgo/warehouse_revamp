package document_v1_test

import (
	"context"
	"errors"
	"fmt"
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

// apps-get-a-detail-page-an-icon-and-a-markdown-guide, the document side: an app's icon.

const appIconCap = 1 << 20

// The first bytes of each image type an icon may be — all http.DetectContentType needs to name it.
var (
	pngHead  = []byte("\x89PNG\r\n\x1a\n")
	jpegHead = []byte("\xff\xd8\xff\xe0")
	webpHead = []byte("RIFF\x00\x00\x00\x00WEBPVP8 ")
)

// iconBytes is size bytes starting with head.
func iconBytes(head []byte, size int) []byte {
	data := make([]byte, size)
	copy(data, head)

	return data
}

func requestAppIcon(svc *document_v1.Service, ctx context.Context, teamID uint64, contentType string, size int64, filename string) (*connect.Response[documentv1.RequestUploadResponse], error) {
	return svc.RequestUpload(ctx, connect.NewRequest(&documentv1.RequestUploadRequest{
		TeamId:       teamID,
		ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_APP_ICON,
		ContentType:  contentType,
		SizeBytes:    size,
		Filename:     filename,
	}))
}

// confirmAppIcon runs Root's request and PUT of data, then the confirm — its error included.
func confirmAppIcon(t *testing.T, svc *document_v1.Service, cfg docstore.Config, contentType string, data []byte, filename string) (*documentv1.Document, error) {
	t.Helper()

	up, err := requestAppIcon(svc, asRoot(), san_auth.RootTeamID, contentType, int64(len(data)), filename)
	if err != nil {
		t.Fatalf("RequestUpload(%s): %v", filename, err)
	}

	putBytes(t, cfg, up.Msg.GetUploadUrl(), data)

	conf, err := svc.ConfirmUpload(context.Background(), connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: up.Msg.GetUploadToken(),
	}))
	if err != nil {
		return nil, err
	}

	return conf.Msg.GetDocument(), nil
}

// uploadAppIcon is Root's whole icon upload — a small PNG — and the confirmed document.
func uploadAppIcon(t *testing.T, svc *document_v1.Service, cfg docstore.Config, filename string) *documentv1.Document {
	t.Helper()

	doc, err := confirmAppIcon(t, svc, cfg, "image/png", iconBytes(pngHead, 64), filename)
	if err != nil {
		t.Fatalf("ConfirmUpload(%s): %v", filename, err)
	}

	return doc
}

func filenameCount(t *testing.T, db *gorm.DB, filename string) int64 {
	t.Helper()

	var n int64

	err := db.Model(&document_service_models.Document{}).Where("filename = ?", filename).Count(&n).Error
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	return n
}

// THE CAP: an app icon may be 1 MiB — on the size declared AND on the bytes that land — and one byte more is refused at
// both points, with the type's own cap in the words.
func TestRequestUpload_AnAppIconIsUpTo1MiB(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)

	_, err := requestAppIcon(svc, asRoot(), san_auth.RootTeamID, "image/png", appIconCap, "exactly-1mib.png")
	if err != nil {
		t.Fatalf("an icon of exactly 1 MiB: %v", err)
	}

	_, err = requestAppIcon(svc, asRoot(), san_auth.RootTeamID, "image/png", appIconCap+1, "one-byte-over.png")
	if connect.CodeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), fmt.Sprint(appIconCap)) {
		t.Fatalf("a declared icon of 1 MiB + 1: %v, want InvalidArgument naming the %d-byte cap", err, appIconCap)
	}

	if refusalOf(t, err).GetFileTooLarge().GetResourceType() != documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_APP_ICON {
		t.Fatalf("refusal %v, want file_too_large of an app icon", refusalOf(t, err))
	}

	if n := filenameCount(t, db, "one-byte-over.png"); n != 0 {
		t.Fatalf("a refused request left %d row(s)", n)
	}

	_, err = confirmAppIcon(t, svc, cfg, "image/png", iconBytes(pngHead, appIconCap), "landed-1mib.png")
	if err != nil {
		t.Fatalf("1 MiB landed: %v", err)
	}

	// Declared small, but more landed: the confirm holds the cap on what is in storage.
	up, err := requestAppIcon(svc, asRoot(), san_auth.RootTeamID, "image/png", 10, "landed-over.png")
	if err != nil {
		t.Fatalf("RequestUpload: %v", err)
	}

	putBytes(t, cfg, up.Msg.GetUploadUrl(), iconBytes(pngHead, appIconCap+1))

	_, err = svc.ConfirmUpload(context.Background(), connect.NewRequest(&documentv1.ConfirmUploadRequest{
		UploadToken: up.Msg.GetUploadToken(),
	}))
	if connect.CodeOf(err) != connect.CodeInvalidArgument || !strings.Contains(err.Error(), fmt.Sprint(appIconCap)) {
		t.Fatalf("1 MiB + 1 landed: %v, want InvalidArgument naming the %d-byte cap", err, appIconCap)
	}

	if refusalOf(t, err).GetUploadedFileTooLarge().GetMaxBytes() != appIconCap {
		t.Fatalf("refusal %v, want uploaded_file_too_large naming the %d-byte cap", refusalOf(t, err), appIconCap)
	}
}

// WHO UPLOADS: only Root, in the root team — the same gate as an app file. The root team's Administrator passes the
// policy and is refused here; so is Root acting in a selling team, and every team's own roles. Nothing is written.
func TestRequestUpload_AnAppIconIsRootsInTheRootTeam(t *testing.T) {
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
		filename := "refused-icon-" + strings.ReplaceAll(c.name, " ", "-") + ".png"

		_, err := requestAppIcon(svc, c.ctx, c.team, "image/png", 10, filename)
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Errorf("%s: %v, want PermissionDenied", c.name, err)
		}

		if n := filenameCount(t, db, filename); n != 0 {
			t.Errorf("%s: a refused upload left %d row(s)", c.name, n)
		}
	}

	_, err := requestAppIcon(svc, asRoot(), san_auth.RootTeamID, "image/png", 10, "allowed.png")
	if err != nil {
		t.Fatalf("Root in the root team: %v", err)
	}
}

// THE TYPES: a PNG, JPEG or WebP — the type declared is checked at the request, the bytes that land at the confirm (a
// file declared image/png that is not one is refused). Any other type keeps taking any content type.
func TestRequestUpload_AnAppIconIsAPngJpegOrWebp(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)

	for _, refused := range []string{"image/gif", "application/zip", "image/svg+xml", "text/html", "image/pngx"} {
		_, err := requestAppIcon(svc, asRoot(), san_auth.RootTeamID, refused, 10, "declared.bin")
		if connect.CodeOf(err) != connect.CodeInvalidArgument || refusalOf(t, err).GetAppIconWrongType() == nil {
			t.Errorf("declared %s: %v, want InvalidArgument app_icon_wrong_type", refused, err)
		}
	}

	if n := filenameCount(t, db, "declared.bin"); n != 0 {
		t.Fatalf("a refused type left %d row(s)", n)
	}

	for _, c := range []struct {
		contentType string
		head        []byte
	}{
		{"image/png", pngHead},
		{"image/jpeg", jpegHead},
		{"image/webp", webpHead},
		{"IMAGE/PNG; charset=binary", pngHead},
	} {
		_, err := confirmAppIcon(t, svc, cfg, c.contentType, iconBytes(c.head, 128), "ok-"+filepath.Base(c.contentType))
		if err != nil {
			t.Errorf("%s: %v", c.contentType, err)
		}
	}

	// Declared a PNG, landed a zip — and a GIF: refused at the confirm, the row left pending.
	for name, head := range map[string][]byte{"a zip": []byte("PK\x03\x04"), "a gif": []byte("GIF89a")} {
		_, err := confirmAppIcon(t, svc, cfg, "image/png", iconBytes(head, 128), "liar.png")
		if connect.CodeOf(err) != connect.CodeInvalidArgument || refusalOf(t, err).GetAppIconWrongType() == nil {
			t.Errorf("%s declared image/png: %v, want InvalidArgument app_icon_wrong_type", name, err)
		}
	}

	var active int64

	err := db.Model(&document_service_models.Document{}).Where("filename = ? AND status = ?", "liar.png", "active").Count(&active).Error
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	if active != 0 {
		t.Fatalf("%d refused icon(s) confirmed", active)
	}

	// Every other type is untouched: a GIF stays a fine general file.
	_, err = svc.RequestUpload(asCaller(42, appFileSelling, role_basev1.Role_ROLE_SELLING_OWNER),
		connect.NewRequest(&documentv1.RequestUploadRequest{
			TeamId:       appFileSelling,
			ResourceType: documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_GENERAL,
			ContentType:  "image/gif",
			SizeBytes:    10,
			Filename:     "sellers-own.gif",
		}))
	if err != nil {
		t.Fatalf("a selling owner's general gif: %v", err)
	}
}

// PUBLIC, like a profile picture: the confirmed icon carries its stable public URL (the signer's PublicURL of its asset
// key) — no signing, no expiry.
func TestConfirmUpload_AnAppIconIsPublic(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)

	doc := uploadAppIcon(t, svc, cfg, "icon.png")

	if doc.GetResourceType() != documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_APP_ICON {
		t.Fatalf("resource type %v", doc.GetResourceType())
	}

	want := docstore.NewLocalSigner(cfg).PublicURL(objectKeyOf(t, db, doc.GetId()))
	if doc.GetPublicUrl() == "" || doc.GetPublicUrl() != want {
		t.Fatalf("public URL %q, want %q", doc.GetPublicUrl(), want)
	}

	if strings.Contains(doc.GetPublicUrl(), "expires") || strings.Contains(doc.GetPublicUrl(), "sig") {
		t.Fatalf("public URL %q is signed", doc.GetPublicUrl())
	}
}

// AppIcon answers a confirmed app icon of the root team — its public URL, type, size — a NotFound (ErrAppIconNotFound)
// for a pending upload, another team's icon or an unknown id, and an InvalidArgument (ErrNotAnAppIcon) for a confirmed
// document of another type: an app's version file is never taken as an icon.
func TestAppIcon_AnswersOnlyAConfirmedAppIconOfTheRootTeam(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)

	icon := uploadAppIcon(t, svc, cfg, "icon.png")

	info, err := svc.AppIcon(context.Background(), icon.GetId())
	if err != nil {
		t.Fatalf("AppIcon: %v", err)
	}

	if info.PublicURL != icon.GetPublicUrl() || info.PublicURL == "" || info.MimeType != "image/png" || info.SizeBytes != 64 {
		t.Fatalf("AppIcon = %+v, want the confirmed icon's URL %q, image/png, 64 bytes", info, icon.GetPublicUrl())
	}

	appFile := uploadAppFile(t, svc, cfg, 8, "v1.zip").GetId()

	_, err = svc.AppIcon(context.Background(), appFile)
	if connect.CodeOf(err) != connect.CodeInvalidArgument || !errors.Is(err, document_v1.ErrNotAnAppIcon) {
		t.Fatalf("an app file as an icon: %v, want InvalidArgument ErrNotAnAppIcon", err)
	}

	if refusalOf(t, err).GetNotAnAppIcon() == nil {
		t.Fatalf("refusal %v, want not_an_app_icon", refusalOf(t, err))
	}

	up, err := requestAppIcon(svc, asRoot(), san_auth.RootTeamID, "image/png", 8, "pending.png")
	if err != nil {
		t.Fatalf("RequestUpload: %v", err)
	}

	otherTeam := document_service_models.Document{
		ID: "app-icon-of-team-2", TeamID: appFileSelling, ResourceType: "app_icon", ObjectKey: "assets/teams/2/x.png",
		MimeType: "image/png", SizeBytes: 3, Filename: "x.png", Status: "active", PublicURL: "http://x/x.png",
	}

	err = db.Create(&otherTeam).Error
	if err != nil {
		t.Fatalf("insert: %v", err)
	}

	for name, id := range map[string]string{
		"a pending icon":     documentIDOf(t, up.Msg.GetUploadUrl()),
		"another team's":     otherTeam.ID,
		"an id nothing has":  "nope",
		"a general document": uploadAs(t, svc, cfg, appFileSelling, documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_GENERAL, "g.pdf"),
	} {
		_, err = svc.AppIcon(context.Background(), id)
		if connect.CodeOf(err) != connect.CodeNotFound || !errors.Is(err, document_v1.ErrAppIconNotFound) {
			t.Errorf("%s: %v, want NotFound ErrAppIconNotFound", name, err)
		}

		if refusalOf(t, err).GetAppIconNotFound() == nil {
			t.Errorf("%s: refusal %v, want app_icon_not_found", name, refusalOf(t, err))
		}
	}
}

// AppIconDelete removes app icons of the root team — every stored key, then the row — confirmed or pending; skips every
// other id (an app's version file above all); and a second call is a no-op.
func TestAppIconDelete_DeletesOnlyTheRootTeamsAppIcons(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)

	icon := uploadAppIcon(t, svc, cfg, "icon.png").GetId()
	iconKey := objectKeyOf(t, db, icon)

	up, err := requestAppIcon(svc, asRoot(), san_auth.RootTeamID, "image/png", 8, "pending.png")
	if err != nil {
		t.Fatalf("RequestUpload: %v", err)
	}

	putBytes(t, cfg, up.Msg.GetUploadUrl(), iconBytes(pngHead, 8))

	pending := documentIDOf(t, up.Msg.GetUploadUrl())
	pendingKey := objectKeyOf(t, db, pending)

	appFile := uploadAppFile(t, svc, cfg, 8, "v1.zip").GetId()
	appFileKey := objectKeyOf(t, db, appFile)

	err = svc.AppIconDelete(context.Background(), icon, pending, appFile, "nope")
	if err != nil {
		t.Fatalf("AppIconDelete: %v", err)
	}

	for id, key := range map[string]string{icon: iconKey, pending: pendingKey} {
		if rowExists(db, id) {
			t.Errorf("%s: its row is still there", id)
		}

		if fileExists(cfg, key) {
			t.Errorf("%s: %s is still stored", id, key)
		}
	}

	if !rowExists(db, appFile) || !fileExists(cfg, appFileKey) {
		t.Fatalf("the app file %s was deleted as an icon", appFile)
	}

	// The reverse holds too: AppFileDelete never takes an icon.
	other := uploadAppIcon(t, svc, cfg, "other.png").GetId()

	err = svc.AppFileDelete(context.Background(), other)
	if err != nil {
		t.Fatalf("AppFileDelete: %v", err)
	}

	if !rowExists(db, other) {
		t.Fatalf("AppFileDelete deleted the icon %s", other)
	}

	err = svc.AppIconDelete(context.Background(), icon, pending)
	if err != nil {
		t.Fatalf("a second AppIconDelete: %v", err)
	}

	err = svc.AppIconDelete(context.Background())
	if err != nil {
		t.Fatalf("AppIconDelete of nothing: %v", err)
	}
}

// generated-files-are-kept-seven-days sweeps only what the system MADE: an app icon is kept until Root replaces or
// removes it, however old.
func TestSweepGeneratedFiles_NeverTakesAnAppIcon(t *testing.T) {
	db := san_testdb.DB(t)
	svc, cfg := newService(t, db)
	now := time.Now()

	icon := storedFile(t, db, cfg, "sweep-app-icon", "app_icon", now, 3*365*day, false)
	generated := storedFile(t, db, cfg, "sweep-beside-app-icon", "order_export", now, 30*day, false)

	if result := sweep(t, svc, document_v1.GeneratedSweepInput{Now: now}); result.Swept != 1 {
		t.Fatalf("swept %d, want only the export", result.Swept)
	}

	assertGone(t, db, cfg, generated)
	assertKept(t, db, cfg, icon)
}

// 00014 re-applied in the test's own transaction — Down, Up, Down, Up — from the FILE: after Down an `app_icon` row is
// refused by the CHECK, after Up it is accepted, and an `app_file` is accepted both ways.
func TestMigration00014_AllowsAppIconUpAndDown(t *testing.T) {
	db := san_testdb.DB(t)

	raw, err := os.ReadFile(filepath.Join("..", "db_migrations", "00014_allow_app_icon_resource_type.sql"))
	if err != nil {
		t.Fatalf("read the migration: %v", err)
	}

	upAndDown := strings.SplitN(strings.ReplaceAll(string(raw), "\r\n", "\n"), "-- +goose Down", 2)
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
			ObjectKey:    "assets/teams/1/probe.png",
			Status:       "active",
		}).Error

		err = db.RollbackTo("probe").Error
		if err != nil {
			t.Fatalf("rollback to savepoint: %v", err)
		}

		return insertErr == nil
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
		for _, sql := range step.sqls {
			err = db.Exec(sql).Error
			if err != nil {
				t.Fatalf("%s: %v", sql, err)
			}
		}

		label := fmt.Sprintf("%d-%s", i, step.name)

		if got := accepts(label, "app_icon"); got != step.allow {
			t.Fatalf("after %s an app_icon row accepted = %v, want %v", label, got, step.allow)
		}

		if !accepts(label, "app_file") {
			t.Fatalf("after %s an app_file row is refused", label)
		}
	}
}
