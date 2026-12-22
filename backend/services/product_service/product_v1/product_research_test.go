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
	"gorm.io/gorm"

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

// THE PRODUCT'S RISET SWITCH (a-research-team-marks-its-research-products): only while its team is a research team can
// a product be marked Riset (or the mark taken off) — by ProductUpdate's own roles, the team's Selling Owner and Selling
// Admin, Root and the Administrator (owner A). Every call goes through the app's handler chain (the validator and the
// REAL access interceptor), so a role's run proves the request_policy lets it in as well as the answer.

// The people: Root and the Administrator hold their role in the root team only; the research team's Owner, Admin and CS
// are members of it.
const (
	rsTeam  uint64 = 934_301 // a selling team, a research team unless a test switches it off
	rsRoot  uint64 = 934_311
	rsAdmin uint64 = 934_312
	rsOwner uint64 = 934_313
	rsSAdm  uint64 = 934_314
	rsCS    uint64 = 934_315
)

type rsAccess struct{}

func (rsAccess) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{
		RootRole: map[uint64]role_basev1.Role{
			rsRoot:  role_basev1.Role_ROLE_ROOT,
			rsAdmin: role_basev1.Role_ROLE_ADMINISTRATOR,
		}[user],
	}

	if team == san_auth.RootTeamID {
		access.Role = access.RootRole
	}

	if team == rsTeam {
		access.Role = map[uint64]role_basev1.Role{
			rsOwner: role_basev1.Role_ROLE_SELLING_OWNER,
			rsSAdm:  role_basev1.Role_ROLE_SELLING_ADMIN,
			rsCS:    role_basev1.Role_ROLE_SELLING_CS,
		}[user]
	}

	return access, nil
}

func (rsAccess) Invalidate(context.Context, uint64) error { return nil }

type rsRun struct {
	db     *gorm.DB
	marks  *fakeMarks
	client productv1connect.ProductServiceClient
	signer *san_auth.Signer
}

// rsServe is the app's handler chain over one test database; `marks` nil wires no reader at all.
func rsServe(t *testing.T, marks *fakeMarks) *rsRun {
	t.Helper()

	run := &rsRun{db: san_testdb.DB(t), marks: marks}

	var reader product_v1.TeamMarks
	if marks != nil {
		reader = marks
	}

	svc := product_v1.NewService(run.db, history, teamCodes, nil, categories, reader)

	run.signer = san_auth.NewSigner("product-research-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(run.signer, rsAccess{}))

	mux := http.NewServeMux()
	product_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	run.client = productv1connect.NewProductServiceClient(server.Client(), server.URL)

	return run
}

func researchTeamMarks() *fakeMarks {
	return &fakeMarks{marks: product_v1.MarkedTeams{Research: []uint64{rsTeam}}}
}

// mark is ProductUpdate of the product's Riset switch (and nothing else) by `person`, as the product page sends it.
func (run *rsRun) mark(t *testing.T, person, productID uint64, on bool) (*productv1.Product, error) {
	t.Helper()

	token, err := run.signer.Sign(&role_basev1.Identity{
		IdentityId:   person,
		Username:     fmt.Sprintf("seed-%d", person),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	req := connect.NewRequest(&productv1.ProductUpdateRequest{TeamId: rsTeam, ProductId: productID, Research: &on})
	req.Header().Set("Authorization", "Bearer "+token)

	resp, err := run.client.ProductUpdate(context.Background(), req)
	if err != nil {
		return nil, err
	}

	return resp.Msg.GetProduct(), nil
}

func (run *rsRun) product(t *testing.T, research bool) uint64 {
	t.Helper()

	p := product_service_models.Product{TeamID: rsTeam, ProductCode: fmt.Sprintf("T%d-RS-%d", rsTeam, time.Now().UnixNano()),
		Name: "Riset Sample", Research: research}

	err := run.db.Create(&p).Error
	if err != nil {
		t.Fatalf("seed product: %v", err)
	}

	return p.ID
}

func (run *rsRun) stored(t *testing.T, productID uint64) bool {
	t.Helper()

	var p product_service_models.Product

	err := run.db.Where("id = ?", productID).Take(&p).Error
	if err != nil {
		t.Fatalf("read product: %v", err)
	}

	return p.Research
}

// The team's Selling Owner and Selling Admin, Root and the Administrator mark a research team's product Riset, and take
// the mark off; the answer and the row agree.
func TestProductResearch_TheWritersMarkItInAResearchTeam(t *testing.T) {
	for name, person := range map[string]uint64{"SELLING_OWNER": rsOwner, "SELLING_ADMIN": rsSAdm, "ROOT": rsRoot, "ADMINISTRATOR": rsAdmin} {
		t.Run(name, func(t *testing.T) {
			run := rsServe(t, researchTeamMarks())
			id := run.product(t, false)

			got, err := run.mark(t, person, id, true)
			if err != nil {
				t.Fatalf("mark Riset: %v", err)
			}

			if !got.GetResearch() || !run.stored(t, id) {
				t.Fatalf("after marking: answer %v, stored %v — want both true", got.GetResearch(), run.stored(t, id))
			}

			got, err = run.mark(t, person, id, false)
			if err != nil {
				t.Fatalf("take the mark off: %v", err)
			}

			if got.GetResearch() || run.stored(t, id) {
				t.Errorf("after taking it off: answer %v, stored %v — want both false", got.GetResearch(), run.stored(t, id))
			}
		})
	}
}

// The team's Customer Service never edits a product — ProductUpdate's policy refuses it.
func TestProductResearch_CustomerServiceCannot(t *testing.T) {
	run := rsServe(t, researchTeamMarks())
	id := run.product(t, false)

	_, err := run.mark(t, rsCS, id, true)
	if connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Errorf("CS marking Riset: %v, want PermissionDenied", err)
	}

	if run.stored(t, id) {
		t.Error("a refused CS call marked the product")
	}
}

// Outside a research team the switch does not change: marking (or unmarking a stored mark) is FailedPrecondition, the
// stored mark untouched — the mark it has already is no change, asks nothing, and still saves.
func TestProductResearch_OnlyInAResearchTeam(t *testing.T) {
	marks := &fakeMarks{} // no research team at all
	run := rsServe(t, marks)

	plain := run.product(t, false)

	_, err := run.mark(t, rsOwner, plain, true)
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Errorf("marking Riset outside a research team: %v, want FailedPrecondition", err)
	} else {
		wantRefusal(t, err, "not_a_research_team")
	}

	if run.stored(t, plain) {
		t.Error("a refused mark was stored")
	}

	kept := run.product(t, true) // a mark kept from when the team was a research team

	_, err = run.mark(t, rsOwner, kept, false)
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Errorf("taking a stored mark off outside a research team: %v, want FailedPrecondition", err)
	}

	if !run.stored(t, kept) {
		t.Error("the stored mark was cleared while the team is not a research team — switched back on, it must read again")
	}

	asked := marks.asks()

	for _, c := range []struct {
		id uint64
		on bool
	}{{plain, false}, {kept, true}} {
		_, err = run.mark(t, rsOwner, c.id, c.on)
		if err != nil {
			t.Errorf("sending the mark it has already (%v): %v, want it saved", c.on, err)
		}
	}

	if marks.asks() != asked {
		t.Errorf("a no-change mark asked team_service %d times", marks.asks()-asked)
	}
}

// No reader wired: a change of the switch is refused (ours — Internal), the mark it has already still saves.
func TestProductResearch_AChangeNeedsTheReader(t *testing.T) {
	run := rsServe(t, nil)
	id := run.product(t, false)

	_, err := run.mark(t, rsOwner, id, true)
	if connect.CodeOf(err) != connect.CodeInternal {
		t.Errorf("a change with no reader: %v, want Internal", err)
	}

	_, err = run.mark(t, rsOwner, id, false)
	if err != nil {
		t.Errorf("the mark it has already, with no reader: %v, want it saved", err)
	}
}

// Root or the Administrator changing the switch from OUTSIDE the team writes its Riwayat line, the field old → new
// (a-root-edit-of-a-product-writes-a-riwayat-line); the team's own change writes none.
func TestProductResearch_AnOverrideWritesItsRiwayatLine(t *testing.T) {
	run := rsServe(t, researchTeamMarks())
	id := run.product(t, false)

	_, err := run.mark(t, rsOwner, id, true)
	if err != nil {
		t.Fatalf("the team's own mark: %v", err)
	}

	var lines []product_service_models.ProductLog

	err = run.db.Where("product_id = ?", id).Order("id").Find(&lines).Error
	if err != nil {
		t.Fatalf("read lines: %v", err)
	}

	if len(lines) != 0 {
		t.Fatalf("the team's own mark wrote %d history lines, want none", len(lines))
	}

	_, err = run.mark(t, rsAdmin, id, false)
	if err != nil {
		t.Fatalf("the Administrator's change: %v", err)
	}

	err = run.db.Where("product_id = ?", id).Order("id").Find(&lines).Error
	if err != nil {
		t.Fatalf("read lines: %v", err)
	}

	if len(lines) != 1 || !lines[0].IsOverride || lines[0].ActorID != rsAdmin {
		t.Fatalf("lines after the Administrator's change = %+v, want one override line by them", lines)
	}

	want := product_service_models.ProductLogChanges{{Field: product_service_models.ProductLogFieldResearch, Old: "true", New: "false"}}
	if !slices.Equal(lines[0].Changes, want) {
		t.Errorf("the line's changes = %+v, want %+v", lines[0].Changes, want)
	}
}
