package product_v1_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1/productv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_service_models"
	product_v1 "github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// A ROOT EDIT OF A PRODUCT WRITES A RIWAYAT LINE (backlog #179 part B, a-root-edit-of-a-product-writes-a-riwayat-line):
// Root or the System Administrator editing a selling team's product from OUTSIDE it writes one `updated` line on the
// product's history — each changed field old → new, the person, the override flag — in the edit's own transaction; the
// team's own Owner and Admin write none, and neither does an edit that changes nothing or one that fails. Every call goes
// through the app's handler chain (the access interceptor decides who is an override — san_auth.IsOverride), and the line
// is read back the way the team's Riwayat Produk card reads it: ProductLogList, as the team's Owner.

// The people: Root and the Administrator hold their role in the root team and none in Melati; Melati's Owner and Admin
// are members.
const (
	rlRoot  uint64 = 9_461
	rlAdmin uint64 = 9_462
	rlOwner uint64 = 9_463
	rlStaff uint64 = 9_464
)

type rlAccess struct{}

func (rlAccess) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{
		RootRole: map[uint64]role_basev1.Role{
			rlRoot:  role_basev1.Role_ROLE_ROOT,
			rlAdmin: role_basev1.Role_ROLE_ADMINISTRATOR,
		}[user],
	}

	if team == san_auth.RootTeamID {
		access.Role = access.RootRole
	}

	if team == melati {
		access.Role = map[uint64]role_basev1.Role{
			rlOwner: role_basev1.Role_ROLE_SELLING_OWNER,
			rlStaff: role_basev1.Role_ROLE_SELLING_ADMIN,
		}[user]
	}

	return access, nil
}

func (rlAccess) Invalidate(context.Context, uint64) error { return nil }

// rlRun is the app's handler chain over one test database, and a signed token per person.
type rlRun struct {
	db      *gorm.DB
	client  productv1connect.ProductServiceClient
	signer  *san_auth.Signer
	history fakeHistory
}

func rlServe(t *testing.T) *rlRun {
	t.Helper()

	run := &rlRun{db: san_testdb.DB(t), history: fakeHistory{}}
	svc := product_v1.NewService(run.db, run.history, teamCodes, nil, categories, nil)

	run.signer = san_auth.NewSigner("product-update-log-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(run.signer, rlAccess{}))

	mux := http.NewServeMux()
	product_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	run.client = productv1connect.NewProductServiceClient(server.Client(), server.URL)

	return run
}

// rlRequest is `msg` as `person` sends it — signed in.
func rlRequest[Req any](t *testing.T, run *rlRun, person uint64, msg *Req) *connect.Request[Req] {
	t.Helper()

	token, err := run.signer.Sign(&role_basev1.Identity{
		IdentityId:   person,
		Username:     fmt.Sprintf("seed-%d", person),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	return req
}

// rlEdit is a ProductUpdate of a Melati product by `person`.
func rlEdit(t *testing.T, run *rlRun, person uint64, msg *productv1.ProductUpdateRequest) error {
	t.Helper()

	msg.TeamId = melati

	_, err := run.client.ProductUpdate(context.Background(), rlRequest(t, run, person, msg))

	return err
}

// rlLines is the product's history as Melati's Owner reads it on the Riwayat Produk card — newest first.
func rlLines(t *testing.T, run *rlRun, productID uint64) []*productv1.ProductLog {
	t.Helper()

	resp, err := run.client.ProductLogList(context.Background(), rlRequest(t, run, rlOwner, &productv1.ProductLogListRequest{
		TeamId:    melati,
		ProductId: productID,
		Page:      &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("ProductLogList: %v", err)
	}

	return resp.Msg.GetLogs()
}

// rlProduct is Gula Aren Cair 500ml, as the team saved it: T12-GAC-500, category 7, 10% markup, open, no minimum, one
// picture.
func rlProduct(t *testing.T, db *gorm.DB) uint64 {
	t.Helper()

	p := product_service_models.Product{
		TeamID: melati, ProductCode: "T12-GAC-500", Name: "Gula Aren Cair 500ml", Description: "Botol plastik.",
		CategoryID: 7, CrossMarkupBps: 1000, DefaultImageURL: "https://cdn/gac.jpg", DefaultImageThumbnailURL: "https://cdn/gac_t.jpg",
	}

	err := db.Create(&p).Error
	if err != nil {
		t.Fatalf("seed product: %v", err)
	}

	err = db.Create(&product_service_models.ProductImage{
		ProductID: p.ID, URL: "https://cdn/gac.jpg", ThumbnailURL: "https://cdn/gac_t.jpg",
	}).Error
	if err != nil {
		t.Fatalf("seed picture: %v", err)
	}

	return p.ID
}

// rlChanges is a line's changes as "field old→new", in their order.
func rlChanges(line *productv1.ProductLog) []string {
	out := make([]string, 0, len(line.GetChanges()))
	for _, c := range line.GetChanges() {
		out = append(out, fmt.Sprintf("%s %s→%s", c.GetField(), c.GetOldValue(), c.GetNewValue()))
	}

	return out
}

// rlNoLine fails when the product has any history line.
func rlNoLine(t *testing.T, run *rlRun, productID uint64, why string) {
	t.Helper()

	lines := rlLines(t, run, productID)
	if len(lines) != 0 {
		t.Fatalf("%s: %d history lines, want none: %v", why, len(lines), rlChanges(lines[0]))
	}
}

// ROOT EDITS EVERY FIELD from outside Melati: ONE `updated` line, by Root, badged, each field in the form's order — the
// code, name, category, markup, lock and minimum old → new as stored; the description and the pictures named only.
// Melati's Owner reads it.
func TestProductUpdate_ARootEditWritesARiwayatLine(t *testing.T) {
	run := rlServe(t)
	id := rlProduct(t, run.db)

	err := rlEdit(t, run, rlRoot, &productv1.ProductUpdateRequest{
		ProductId:       id,
		ProductCodePart: proto.String("GAC-1L"),
		Name:            proto.String("Gula Aren Cair 1L"),
		Description:     proto.String("Botol kaca."),
		CategoryId:      proto.Uint64(8),
		Images:          &productv1.ProductImages{Items: []*productv1.ProductImage{{Url: "https://cdn/gac-1l.jpg"}}},
		CrossMarkupBps:  proto.Uint32(1250),
		CrossLocked:     proto.Bool(true),
		ReservedStock:   proto.Uint32(4),
	})
	if err != nil {
		t.Fatalf("Root's edit: %v", err)
	}

	lines := rlLines(t, run, id)
	if len(lines) != 1 {
		t.Fatalf("%d lines, want one", len(lines))
	}

	line := lines[0]
	if line.GetKind() != productv1.ProductLogKind_PRODUCT_LOG_KIND_UPDATED || line.GetActorId() != rlRoot ||
		!line.GetIsOverride() || line.GetOldCode() != "" || line.GetNewCode() != "" || line.GetCreatedAtUnix() == 0 ||
		line.GetProductId() != id {
		t.Errorf("line = %+v, want `updated` by Root (%d), badged, no codes, dated", line, rlRoot)
	}

	want := []string{
		"PRODUCT_LOG_FIELD_PRODUCT_CODE T12-GAC-500→T12-GAC-1L",
		"PRODUCT_LOG_FIELD_NAME Gula Aren Cair 500ml→Gula Aren Cair 1L",
		"PRODUCT_LOG_FIELD_DESCRIPTION →",
		"PRODUCT_LOG_FIELD_CATEGORY 7→8",
		"PRODUCT_LOG_FIELD_IMAGES →",
		"PRODUCT_LOG_FIELD_CROSS_MARKUP 1000→1250",
		"PRODUCT_LOG_FIELD_CROSS_LOCKED false→true",
		"PRODUCT_LOG_FIELD_RESERVED_STOCK 0→4",
	}
	if got := rlChanges(line); !slices.Equal(got, want) {
		t.Errorf("changes =\n%v\nwant\n%v", got, want)
	}

	// A second edit names only what IT changed: the name, not the markup sent again as it is.
	err = rlEdit(t, run, rlRoot, &productv1.ProductUpdateRequest{
		ProductId: id, Name: proto.String("Gula Aren Cair 1 Liter"), CrossMarkupBps: proto.Uint32(1250),
	})
	if err != nil {
		t.Fatalf("Root's second edit: %v", err)
	}

	lines = rlLines(t, run, id)
	if len(lines) != 2 || !slices.Equal(rlChanges(lines[0]),
		[]string{"PRODUCT_LOG_FIELD_NAME Gula Aren Cair 1L→Gula Aren Cair 1 Liter"}) {
		t.Errorf("after the second edit: %d lines, newest %v — want two, the newest the name alone", len(lines),
			rlChanges(lines[0]))
	}
}

// THE ADMINISTRATOR is the other root-team role that reaches Melati from outside: the same line, under their name.
func TestProductUpdate_TheAdministratorsEditWritesTheLineToo(t *testing.T) {
	run := rlServe(t)
	id := rlProduct(t, run.db)

	err := rlEdit(t, run, rlAdmin, &productv1.ProductUpdateRequest{ProductId: id, CrossLocked: proto.Bool(true)})
	if err != nil {
		t.Fatalf("the Administrator's edit: %v", err)
	}

	lines := rlLines(t, run, id)
	if len(lines) != 1 || lines[0].GetActorId() != rlAdmin || !lines[0].GetIsOverride() ||
		!slices.Equal(rlChanges(lines[0]), []string{"PRODUCT_LOG_FIELD_CROSS_LOCKED false→true"}) {
		t.Fatalf("lines = %+v, want one by the Administrator (%d), badged, the lock false→true", lines, rlAdmin)
	}
}

// THE TEAM'S OWN EDITS write no line (option B, not chosen) — its Owner renaming it and its Admin locking it — though
// both edits land.
func TestProductUpdate_TheTeamsOwnEditWritesNoLine(t *testing.T) {
	run := rlServe(t)
	id := rlProduct(t, run.db)

	err := rlEdit(t, run, rlOwner, &productv1.ProductUpdateRequest{
		ProductId: id, Name: proto.String("Gula Aren 1L"), CrossMarkupBps: proto.Uint32(1500),
	})
	if err != nil {
		t.Fatalf("the Owner's edit: %v", err)
	}

	err = rlEdit(t, run, rlStaff, &productv1.ProductUpdateRequest{ProductId: id, CrossLocked: proto.Bool(true)})
	if err != nil {
		t.Fatalf("the Admin's edit: %v", err)
	}

	var p product_service_models.Product

	err = run.db.First(&p, id).Error
	if err != nil {
		t.Fatal(err)
	}

	if p.Name != "Gula Aren 1L" || p.CrossMarkupBps != 1500 || !p.CrossLocked {
		t.Fatalf("the team's edits did not land: %+v", p)
	}

	rlNoLine(t, run, id, "the team's own edits")
}

// AN EDIT THAT CHANGES NOTHING writes no line: Root sending every field as it already is — the same code part, name,
// category, markup, lock, minimum and the same picture — and Root sending nothing at all.
func TestProductUpdate_ARootEditThatChangesNothingWritesNoLine(t *testing.T) {
	run := rlServe(t)
	id := rlProduct(t, run.db)

	for _, msg := range []*productv1.ProductUpdateRequest{
		{
			ProductId:       id,
			ProductCodePart: proto.String("GAC-500"),
			Name:            proto.String("Gula Aren Cair 500ml"),
			Description:     proto.String("Botol plastik."),
			CategoryId:      proto.Uint64(7),
			Images: &productv1.ProductImages{Items: []*productv1.ProductImage{
				{Url: "https://cdn/gac.jpg", ThumbnailUrl: "https://cdn/gac_t.jpg"},
			}},
			CrossMarkupBps: proto.Uint32(1000),
			CrossLocked:    proto.Bool(false),
			ReservedStock:  proto.Uint32(0),
		},
		{ProductId: id},
	} {
		err := rlEdit(t, run, rlRoot, msg)
		if err != nil {
			t.Fatalf("Root's no-op edit: %v", err)
		}
	}

	rlNoLine(t, run, id, "an edit that changes nothing")
}

// A ROOT EDIT THAT FAILS writes no line — the line is in the edit's transaction: a rename sent with a code correction
// onto a code another product holds (AlreadyExists), and one with a correction of a product that has a history
// (FailedPrecondition). The name stays as it was.
func TestProductUpdate_AFailedRootEditWritesNoLine(t *testing.T) {
	run := rlServe(t)
	id := rlProduct(t, run.db)
	insertProduct(t, run.db, melati, "T12-TAKEN", "Sudah ada")

	err := rlEdit(t, run, rlRoot, &productv1.ProductUpdateRequest{
		ProductId: id, Name: proto.String("Gula Aren Cair 1L"), ProductCodePart: proto.String("TAKEN"),
	})
	if codeOf(err) != connect.CodeAlreadyExists {
		t.Fatalf("a correction onto a taken code = %v, want AlreadyExists", err)
	}

	run.history[id] = true

	err = rlEdit(t, run, rlRoot, &productv1.ProductUpdateRequest{
		ProductId: id, Name: proto.String("Gula Aren Cair 1L"), ProductCodePart: proto.String("GAC-1L"),
	})
	if codeOf(err) != connect.CodeFailedPrecondition {
		t.Fatalf("a correction of a used product = %v, want FailedPrecondition", err)
	}

	var p product_service_models.Product

	err = run.db.First(&p, id).Error
	if err != nil {
		t.Fatal(err)
	}

	if p.Name != "Gula Aren Cair 500ml" || p.ProductCode != "T12-GAC-500" {
		t.Fatalf("a refused edit landed: %+v", p)
	}

	rlNoLine(t, run, id, "a refused edit")
}
