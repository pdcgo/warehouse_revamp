package main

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

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1/productv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	product_service "github.com/pdcgo/warehouse_revamp/backend/services/product_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	team_service "github.com/pdcgo/warehouse_revamp/backend/services/team_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE TEAM MARKS ACROSS THE COMPOSITION ROOT (an-administrator-marks-a-team-prioritas,
// a-research-team-marks-its-research-products, backlog #342): team_service's TeamPrioritySet / TeamResearchSet and
// product_service's Discover division and Riset switch, served as the app serves them — both registers behind the
// validator and the REAL access interceptor on one server — with product_service reading the marks through the REAL
// productTeamMarks (TeamList over the wire, the caller's bearer forwarded), as wire_gen.go wires it. So a role's run
// proves the request_policy as well as the answer, and a mark set on the Teams page is read by the very next Discover.

// The seed: the root team's Root and System Administrator; Selling A (owner, admin, CS) and Selling B; Warehouse W's
// owner; the admin team's owner, who monitors. Ids far from every other test's.
const (
	tmSellingA  uint64 = 9_342_001
	tmSellingB  uint64 = 9_342_002
	tmWarehouse uint64 = 9_342_003
	tmAdminTeam uint64 = 9_342_004

	tmRoot         uint64 = 9_342_101
	tmAdministator uint64 = 9_342_102
	tmOwnerA       uint64 = 9_342_103
	tmAdminA       uint64 = 9_342_104
	tmCSA          uint64 = 9_342_105
	tmOwnerW       uint64 = 9_342_106
	tmAdminOwner   uint64 = 9_342_107
)

type tmRoles struct{}

func (tmRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{}

	switch user {
	case tmRoot:
		access.RootRole = role_basev1.Role_ROLE_ROOT
	case tmAdministator:
		access.RootRole = role_basev1.Role_ROLE_ADMINISTRATOR
	case tmAdminOwner:
		access.AdminTeamRole = role_basev1.Role_ROLE_ADMIN_OWNER
	}

	if team == san_auth.RootTeamID {
		access.Role = access.RootRole
	}

	member := map[uint64]map[uint64]role_basev1.Role{
		tmSellingA: {
			tmOwnerA: role_basev1.Role_ROLE_SELLING_OWNER,
			tmAdminA: role_basev1.Role_ROLE_SELLING_ADMIN,
			tmCSA:    role_basev1.Role_ROLE_SELLING_CS,
		},
		tmWarehouse: {tmOwnerW: role_basev1.Role_ROLE_WAREHOUSE_OWNER},
		tmAdminTeam: {tmAdminOwner: role_basev1.Role_ROLE_ADMIN_OWNER},
	}

	if role, ok := member[team][user]; ok {
		access.Role = role
	}

	return access, nil
}

func (tmRoles) Invalidate(context.Context, uint64) error { return nil }

type tmWorld struct {
	db       *gorm.DB
	signer   *san_auth.Signer
	teams    teamv1connect.TeamServiceClient
	products productv1connect.ProductServiceClient
}

func tmSeed(t *testing.T) *tmWorld {
	t.Helper()

	db := san_testdb.DB(t)

	// productTeamMarks first, its client set once the server is up: it asks team_service on the same server.
	marks := &productTeamMarks{}
	products := product_v1.NewService(db, nil, nil, nil, nil, marks)
	teams := team_v1.NewService(db, nil, nil)

	signer := san_auth.NewSigner("team-marks-test", time.Hour)
	chain := connect.WithInterceptors(
		validate.NewInterceptor(),
		// The real team-type reader, so the admin team's monitor rule runs as it does in the app.
		access_interceptors.NewInterceptor(signer, tmRoles{}, access_interceptors.WithTeamKinds(NewTeamKinds(db))),
	)

	mux := http.NewServeMux()
	team_service.NewRegister(mux, teams, chain)()
	product_service.NewRegister(mux, products, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	marks.teams = teamv1connect.NewTeamServiceClient(server.Client(), server.URL, connect.WithInterceptors(san_auth.ForwardBearer()))

	for _, team := range []team_service_models.Team{
		{ID: tmSellingA, Type: "selling", Name: "Selling A", TeamCode: "TMA342"},
		{ID: tmSellingB, Type: "selling", Name: "Selling B", TeamCode: "TMB342"},
		{ID: tmWarehouse, Type: "warehouse", Name: "Warehouse W", TeamCode: "TMW342"},
		{ID: tmAdminTeam, Type: "admin", Name: "Admin Team", TeamCode: "TMD342"},
	} {
		err := db.Create(&team).Error
		if err != nil {
			t.Fatalf("seed %s: %v", team.Name, err)
		}
	}

	return &tmWorld{
		db:       db,
		signer:   signer,
		teams:    teamv1connect.NewTeamServiceClient(server.Client(), server.URL),
		products: productv1connect.NewProductServiceClient(server.Client(), server.URL),
	}
}

func tmAs[T any](t *testing.T, w *tmWorld, person uint64, msg *T) *connect.Request[T] {
	t.Helper()

	token, err := w.signer.Sign(&role_basev1.Identity{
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

func (w *tmWorld) setPriority(t *testing.T, person, team uint64, on bool) error {
	t.Helper()

	_, err := w.teams.TeamPrioritySet(context.Background(), tmAs(t, w, person, &teamv1.TeamPrioritySetRequest{TeamId: team, Priority: on}))

	return err
}

func (w *tmWorld) setResearch(t *testing.T, person, team uint64, on bool) error {
	t.Helper()

	_, err := w.teams.TeamResearchSet(context.Background(), tmAs(t, w, person, &teamv1.TeamResearchSetRequest{TeamId: team, Research: on}))

	return err
}

func (w *tmWorld) product(t *testing.T, team uint64, code string) uint64 {
	t.Helper()

	p := product_service_models.Product{TeamID: team, ProductCode: code, Name: code}

	err := w.db.Create(&p).Error
	if err != nil {
		t.Fatalf("seed %s: %v", code, err)
	}

	return p.ID
}

// discover is Selling A's owner on Discover, over the seed's two selling teams — the ids, sorted, and each row's divisions.
func (w *tmWorld) discover(t *testing.T, division productv1.ProductDivision) ([]uint64, map[uint64][]productv1.ProductDivision) {
	t.Helper()

	res, err := w.products.ProductDiscover(context.Background(), tmAs(t, w, tmOwnerA, &productv1.ProductDiscoverRequest{
		TeamId:       tmSellingA,
		OwnerTeamIds: []uint64{tmSellingA, tmSellingB},
		Division:     division,
		Page:         &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("ProductDiscover(%v): %v", division, err)
	}

	ids := slices.Clone(res.Msg.GetIds())
	slices.Sort(ids)

	divisions := map[uint64][]productv1.ProductDivision{}

	for _, item := range res.Msg.GetItems() {
		for id, row := range item.GetProduct().GetMapData() {
			divisions[id] = row.GetDivisions()
		}
	}

	return ids, divisions
}

// WHO sets a mark: Root and the System Administrator, on any selling team; never a team's own Owner or Admin (not even
// on their own team), a warehouse's Owner, or the admin team that monitors — PermissionDenied, nothing written.
func TestTeamMarks_OnlyRootAndTheAdministratorSetThem(t *testing.T) {
	w := tmSeed(t)

	sets := map[string]func(person uint64, on bool) error{
		"TeamPrioritySet": func(person uint64, on bool) error { return w.setPriority(t, person, tmSellingA, on) },
		"TeamResearchSet": func(person uint64, on bool) error { return w.setResearch(t, person, tmSellingA, on) },
	}

	for rpc, set := range sets {
		for name, person := range map[string]uint64{"ROOT": tmRoot, "ADMINISTRATOR": tmAdministator} {
			for _, on := range []bool{true, false} {
				err := set(person, on)
				if err != nil {
					t.Errorf("%s's %s(%v): %v, want it set", name, rpc, on, err)
				}
			}
		}

		for name, person := range map[string]uint64{
			"SELLING_OWNER (own team)": tmOwnerA, "SELLING_ADMIN (own team)": tmAdminA, "SELLING_CS (own team)": tmCSA,
			"WAREHOUSE_OWNER": tmOwnerW, "ADMIN_OWNER (monitors)": tmAdminOwner,
		} {
			err := set(person, true)
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Errorf("%s's %s: %v, want PermissionDenied", name, rpc, err)
			}
		}
	}

	var team team_service_models.Team

	err := w.db.Where("id = ?", tmSellingA).Take(&team).Error
	if err != nil {
		t.Fatalf("read Selling A: %v", err)
	}

	if team.PriorityProduct || team.Research {
		t.Errorf("Selling A after the refused calls: priority=%v research=%v, want neither", team.PriorityProduct, team.Research)
	}
}

// A mark set on the Teams page is read by the very next Discover — no cache between: Prioritas, then research with a
// marked product, then each taken away.
func TestTeamMarks_DiscoverReadsThemThroughTheRoot(t *testing.T) {
	w := tmSeed(t)

	a1 := w.product(t, tmSellingA, "TMA342-1")
	b1 := w.product(t, tmSellingB, "TMB342-1")
	b2 := w.product(t, tmSellingB, "TMB342-2")

	prioritas := productv1.ProductDivision_PRODUCT_DIVISION_PRIORITY
	riset := productv1.ProductDivision_PRODUCT_DIVISION_RESEARCH
	umum := productv1.ProductDivision_PRODUCT_DIVISION_GENERAL

	ids, _ := w.discover(t, prioritas)
	if len(ids) != 0 {
		t.Fatalf("Prioritas before any mark = %v, want none", ids)
	}

	err := w.setPriority(t, tmRoot, tmSellingB, true)
	if err != nil {
		t.Fatalf("Root marks Selling B Prioritas: %v", err)
	}

	ids, divisions := w.discover(t, prioritas)
	if !slices.Equal(ids, []uint64{b1, b2}) || !slices.Equal(divisions[b1], []productv1.ProductDivision{prioritas}) {
		t.Errorf("Prioritas after Root's mark = %v (b1 %v), want b1, b2", ids, divisions[b1])
	}

	err = w.setResearch(t, tmAdministator, tmSellingA, true)
	if err != nil {
		t.Fatalf("the Administrator makes Selling A a research team: %v", err)
	}

	on := true

	_, err = w.products.ProductUpdate(context.Background(), tmAs(t, w, tmOwnerA, &productv1.ProductUpdateRequest{
		TeamId: tmSellingA, ProductId: a1, Research: &on,
	}))
	if err != nil {
		t.Fatalf("Selling A's owner marks a1 Riset: %v", err)
	}

	ids, divisions = w.discover(t, riset)
	if !slices.Equal(ids, []uint64{a1}) || !slices.Equal(divisions[a1], []productv1.ProductDivision{riset}) {
		t.Errorf("Riset after the mark = %v (a1 %v), want a1", ids, divisions[a1])
	}

	err = w.setResearch(t, tmRoot, tmSellingA, false)
	if err != nil {
		t.Fatalf("Root switches Selling A off: %v", err)
	}

	ids, _ = w.discover(t, riset)
	general, divisions := w.discover(t, umum)

	if len(ids) != 0 || !slices.Contains(general, a1) || !slices.Equal(divisions[a1], []productv1.ProductDivision{umum}) {
		t.Errorf("Selling A switched off: Riset %v, Umum %v (a1 %v), want a1 Umum", ids, general, divisions[a1])
	}

	_, err = w.products.ProductUpdate(context.Background(), tmAs(t, w, tmOwnerA, &productv1.ProductUpdateRequest{
		TeamId: tmSellingA, ProductId: a1, Research: new(bool),
	}))
	if connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Errorf("unmarking a1 while Selling A is not a research team: %v, want FailedPrecondition", err)
	}
}

// The real reader pages TeamList to its end: more marked teams than one page holds are all read.
func TestTeamMarks_TheReaderPagesThroughEveryMarkedTeam(t *testing.T) {
	w := tmSeed(t)

	old := teamMarksPage
	teamMarksPage = 1

	t.Cleanup(func() { teamMarksPage = old })

	marked := []uint64{tmSellingA, tmSellingB}
	for i := range 3 {
		id := uint64(9_342_010 + i)

		err := w.db.Create(&team_service_models.Team{ID: id, Type: "selling", Name: fmt.Sprintf("Selling M%d", i),
			TeamCode: fmt.Sprintf("TMM342%d", i)}).Error
		if err != nil {
			t.Fatalf("seed: %v", err)
		}

		marked = append(marked, id)
	}

	for _, id := range marked {
		err := w.setPriority(t, tmRoot, id, true)
		if err != nil {
			t.Fatalf("mark %d: %v", id, err)
		}

		err = w.setResearch(t, tmRoot, id, true)
		if err != nil {
			t.Fatalf("research %d: %v", id, err)
		}
	}

	for _, id := range marked {
		w.product(t, id, fmt.Sprintf("TMP342-%d", id))
	}

	res, err := w.products.ProductDiscover(context.Background(), tmAs(t, w, tmOwnerA, &productv1.ProductDiscoverRequest{
		TeamId:       tmSellingA,
		OwnerTeamIds: marked,
		Division:     productv1.ProductDivision_PRODUCT_DIVISION_PRIORITY,
		Page:         &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("ProductDiscover: %v", err)
	}

	if got := res.Msg.GetPageInfo().GetTotalItems(); got != uint64(len(marked)) {
		t.Errorf("Prioritas over %d marked teams read one per page = %d products, want %d", len(marked), got, len(marked))
	}
}
