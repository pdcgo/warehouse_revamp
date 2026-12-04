package app_v1_test

import (
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// THE DOWNLOAD (*the download*): a member of a ticked team type gets a short-lived signed link from document_service,
// the file named `<app name>-<version>.<ext>` — any version of the history, not only the newest.
func TestAppVersionDownloadUrl_ATickedTeamGetsALink(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "San Warehouse Extension", showWarehouse)
	old := w.version(t, app.GetId(), "1.0.0", "doc-g1")
	w.version(t, app.GetId(), "1.1.0", "doc-g2")

	staff := as(241_021, warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_STAFF)

	res, err := w.svc.AppVersionDownloadUrl(staff, connect.NewRequest(&appv1.AppVersionDownloadUrlRequest{
		TeamId: warehouseTeam, VersionId: old.GetId(),
	}))
	if err != nil {
		t.Fatalf("AppVersionDownloadUrl: %v", err)
	}

	if !strings.HasPrefix(res.Msg.GetUrl(), "https://files.test/doc-g1?") || res.Msg.GetExpiresAtUnix() <= time.Now().Unix() {
		t.Fatalf("link = %+v — want doc-g1's signed link, expiring later", res.Msg)
	}

	if len(w.files.signed) != 1 || w.files.signed[0] != "San Warehouse Extension-1.0.0.zip" {
		t.Fatalf("download names = %v — want San Warehouse Extension-1.0.0.zip", w.files.signed)
	}
}

// NO LINK FOR AN APP THE CALLER MAY NOT SEE — NOT_FOUND, as for a version that does not exist or a file that is gone;
// the admin team monitoring is refused. Root in the root team gets a link to any app's version, a Root-unticked one too.
func TestAppVersionDownloadUrl_NotShownIsNotFound(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	sellingApp := w.app(t, "Seller Tool", showSelling)
	version := w.version(t, sellingApp.GetId(), "1.0.0", "doc-g3")

	link := func(ctx_scope uint64, role role_basev1.Role, versionID uint64) error {
		_, err := w.svc.AppVersionDownloadUrl(as(rootUser, ctx_scope, role), connect.NewRequest(&appv1.AppVersionDownloadUrlRequest{
			TeamId: ctx_scope, VersionId: versionID,
		}))

		return err
	}

	wantCode(t, "a warehouse", link(warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, version.GetId()), connect.CodeNotFound)
	wantCode(t, "the Administrator", link(rootTeam, role_basev1.Role_ROLE_ADMINISTRATOR, version.GetId()), connect.CodeNotFound)
	wantCode(t, "Root inside the admin team", link(adminTeam, role_basev1.Role_ROLE_UNSPECIFIED, version.GetId()), connect.CodeNotFound)
	wantCode(t, "an unknown version", link(sellingTeam, role_basev1.Role_ROLE_SELLING_OWNER, 9_999_999), connect.CodeNotFound)

	_, err := w.svc.AppVersionDownloadUrl(monitor(sellingTeam), connect.NewRequest(&appv1.AppVersionDownloadUrlRequest{
		TeamId: sellingTeam, VersionId: version.GetId(),
	}))
	wantCode(t, "a monitor", err, connect.CodePermissionDenied)

	if len(w.files.signed) != 0 {
		t.Fatalf("a refused caller got a link signed: %v", w.files.signed)
	}

	err = link(rootTeam, role_basev1.Role_ROLE_ROOT, version.GetId())
	if err != nil {
		t.Fatalf("Root in the root team: %v", err)
	}

	err = link(sellingTeam, role_basev1.Role_ROLE_UNSPECIFIED, version.GetId())
	if err != nil {
		t.Fatalf("Root acting inside a selling team: %v", err)
	}

	w.files.failDelete = nil
	delete(w.files.files, "doc-g3")

	wantCode(t, "a file that is gone", link(sellingTeam, role_basev1.Role_ROLE_SELLING_CS, version.GetId()), connect.CodeNotFound)
}

// THE DOWNLOAD NAME is `<app name>-<version>.<ext>`, cleaned for a file system: each of / \ : * ? " < > | and every
// control character becomes `-`, spaces and dots come off the ends; `.tar.gz` stays whole; no extension, none added.
func TestAppVersionDownloadUrl_TheName(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	for _, c := range []struct {
		app, version, filename, want string
	}{
		{"San Warehouse Extension", "1.2.0", "build.zip", "San Warehouse Extension-1.2.0.zip"},
		{"Tools: A/B", "v2 \"beta\"", "x.ZIP", "Tools- A-B-v2 -beta-.ZIP"},
		{"Backup", "1.0", "dump.tar.gz", "Backup-1.0.tar.gz"},
		{"Readme", "1", "README", "Readme-1"},
		{"Weird", "1", "file.thisisnotanextensionatall", "Weird-1"},
		{"Dots", "1.", "a.apk", "Dots-1.apk"},
		{"Tab\tName", "1", "C:\\fakepath\\setup.exe", "Tab-Name-1.exe"},
	} {
		app := w.app(t, c.app, showRoot)

		w.files.upload("doc-n-"+c.app, c.filename, 1)

		res, err := w.svc.AppVersionCreate(root(), connect.NewRequest(&appv1.AppVersionCreateRequest{
			AppId: app.GetId(), Version: c.version, DocumentId: "doc-n-" + c.app,
		}))
		if err != nil {
			t.Fatalf("%s: AppVersionCreate: %v", c.app, err)
		}

		w.files.signed = nil

		_, err = w.svc.AppVersionDownloadUrl(root(), connect.NewRequest(&appv1.AppVersionDownloadUrlRequest{
			TeamId: rootTeam, VersionId: res.Msg.GetVersion().GetId(),
		}))
		if err != nil {
			t.Fatalf("%s: AppVersionDownloadUrl: %v", c.app, err)
		}

		if len(w.files.signed) != 1 || w.files.signed[0] != c.want {
			t.Errorf("%s %s %s: name = %v, want %q", c.app, c.version, c.filename, w.files.signed, c.want)
		}
	}
}
