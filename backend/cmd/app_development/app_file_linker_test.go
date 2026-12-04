package main

import (
	"context"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	documentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/document/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	app_v1 "github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/document_service/docstore"
	"github.com/pdcgo/warehouse_revamp/backend/services/document_service/document_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
)

// ROOT PUBLISHES, A SELLING TEAM DOWNLOADS — THROUGH THE REAL WIRING (root-publishes-apps-and-the-teams-download-them):
// Root uploads the zip as an APP_FILE of the root team (RequestUpload → PUT → ConfirmUpload), records it as a version,
// and a selling team's CS gets a link that names the file `<app name>-<version>.zip` — the composition root's linker
// over the real document_service, the real team-type reader over a seeded team. A refused create (the version text
// taken) and a version delete each take their file out of storage, row and object; a receipt is no app file.
func TestAppFileLinker_RootPublishesASellingTeamDownloads(t *testing.T) {
	db := san_testdb.DB(t)

	err := db.Exec(`DELETE FROM apps`).Error
	if err != nil {
		t.Fatalf("emptying apps: %v", err)
	}

	selling := team_service_models.Team{Type: "selling", Name: "apps wiring seller", TeamCode: "AWS"}

	err = db.Create(&selling).Error
	if err != nil {
		t.Fatalf("selling team: %v", err)
	}

	cfg := docstore.DefaultConfig(docstore.Config{Dir: t.TempDir(), BaseURL: "http://test.local/files", TokenSecret: "test"})
	documents := document_v1.NewService(db, cfg)
	apps := app_v1.NewService(db, NewAppFileLinker(documents), NewTeamKinds(db), amNames{})

	rootCtx := san_auth.WithCallerRole(
		san_auth.WithScope(san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: amRoot}), san_auth.RootTeamID),
		role_basev1.Role_ROLE_ROOT,
	)

	upload := func(filename string, resource documentv1.DocumentResourceType) string {
		t.Helper()

		up, err := documents.RequestUpload(rootCtx, connect.NewRequest(&documentv1.RequestUploadRequest{
			TeamId: san_auth.RootTeamID, ResourceType: resource, ContentType: "application/zip", SizeBytes: 4, Filename: filename,
		}))
		if err != nil {
			t.Fatalf("RequestUpload(%s): %v", filename, err)
		}

		key := strings.TrimPrefix(strings.SplitN(up.Msg.GetUploadUrl(), "?", 2)[0], cfg.BaseURL+"/")
		path := filepath.Join(cfg.Dir, filepath.FromSlash(key))

		err = os.MkdirAll(filepath.Dir(path), 0o755)
		if err == nil {
			err = os.WriteFile(path, []byte("PK.."), 0o644)
		}

		if err != nil {
			t.Fatalf("PUT %s: %v", filename, err)
		}

		conf, err := documents.ConfirmUpload(context.Background(), connect.NewRequest(&documentv1.ConfirmUploadRequest{UploadToken: up.Msg.GetUploadToken()}))
		if err != nil {
			t.Fatalf("ConfirmUpload(%s): %v", filename, err)
		}

		return conf.Msg.GetDocument().GetId()
	}

	live := func(documentID string) bool {
		t.Helper()

		var rows int64

		err := db.Raw(`SELECT count(*) FROM documents WHERE id = ?`, documentID).Scan(&rows).Error
		if err != nil {
			t.Fatalf("read document %s: %v", documentID, err)
		}

		return rows > 0
	}

	created, err := apps.AppCreate(rootCtx, connect.NewRequest(&appv1.AppCreateRequest{
		Name: "San Warehouse Extension", ShowTo: []teamv1.TeamType{teamv1.TeamType_TEAM_TYPE_SELLING},
	}))
	if err != nil {
		t.Fatalf("AppCreate: %v", err)
	}

	appID := created.Msg.GetApp().GetId()
	first := upload("san_warehouse_extension.zip", documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_APP_FILE)

	version, err := apps.AppVersionCreate(rootCtx, connect.NewRequest(&appv1.AppVersionCreateRequest{
		AppId: appID, Version: "1.0.0", DocumentId: first,
	}))
	if err != nil {
		t.Fatalf("AppVersionCreate: %v", err)
	}

	if version.Msg.GetVersion().GetFilename() != "san_warehouse_extension.zip" || version.Msg.GetVersion().GetSizeBytes() != 4 {
		t.Fatalf("version = %+v — want the file's name and size copied", version.Msg.GetVersion())
	}

	// The selling team's CS — the real reader names its type.
	csCtx := san_auth.WithCallerRole(
		san_auth.WithScope(san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: amSellCS}), selling.ID),
		role_basev1.Role_ROLE_SELLING_CS,
	)

	list, err := apps.AppList(csCtx, connect.NewRequest(&appv1.AppListRequest{TeamId: selling.ID, Page: &commonv1.CommonPagination{Page: 1, Limit: 20}}))
	if err != nil || len(list.Msg.GetItems()) != 1 {
		t.Fatalf("the selling team's list = %v (%v)", list, err)
	}

	link, err := apps.AppVersionDownloadUrl(csCtx, connect.NewRequest(&appv1.AppVersionDownloadUrlRequest{
		TeamId: selling.ID, VersionId: version.Msg.GetVersion().GetId(),
	}))
	if err != nil {
		t.Fatalf("AppVersionDownloadUrl: %v", err)
	}

	signed, err := url.Parse(link.Msg.GetUrl())
	if err != nil || signed.Query().Get(docstore.DownloadNameParam) != "San Warehouse Extension-1.0.0.zip" {
		t.Fatalf("link = %s — want it named San Warehouse Extension-1.0.0.zip", link.Msg.GetUrl())
	}

	// A receipt is no app file.
	receipt := upload("resi.pdf", documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_ORDER_RECEIPT)

	_, err = apps.AppVersionCreate(rootCtx, connect.NewRequest(&appv1.AppVersionCreateRequest{AppId: appID, Version: "1.0.1", DocumentId: receipt}))
	if connect.CodeOf(err) != connect.CodeInvalidArgument || !live(receipt) {
		t.Fatalf("a receipt as a version: %v (receipt kept %v) — want InvalidArgument and the receipt untouched", err, live(receipt))
	}

	// A refused create — the version text taken — takes its upload out of storage.
	again := upload("again.zip", documentv1.DocumentResourceType_DOCUMENT_RESOURCE_TYPE_APP_FILE)

	_, err = apps.AppVersionCreate(rootCtx, connect.NewRequest(&appv1.AppVersionCreateRequest{AppId: appID, Version: "1.0.0", DocumentId: again}))
	if connect.CodeOf(err) != connect.CodeAlreadyExists || live(again) || !live(first) {
		t.Fatalf("a taken version: %v — want AlreadyExists, its upload deleted (%v), the first kept (%v)", err, live(again), live(first))
	}

	// Deleting the version deletes its file.
	_, err = apps.AppVersionDelete(rootCtx, connect.NewRequest(&appv1.AppVersionDeleteRequest{VersionId: version.Msg.GetVersion().GetId()}))
	if err != nil || live(first) {
		t.Fatalf("AppVersionDelete: %v — the file kept: %v", err, live(first))
	}
}
