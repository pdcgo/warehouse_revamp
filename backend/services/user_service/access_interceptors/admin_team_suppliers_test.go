package access_interceptors

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1/productv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1/supplierv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
)

// ── the admin team writes every selling team's suppliers (the-admin-team-manages-every-teams-suppliers) ─────────────
//
// Step 8c through REAL Connect handlers behind the REAL interceptor, role × RPC, as monitor_test.go does step 8b: the
// six writes whose policy sets admin_team_manages_selling, each sent scoped to the selling team that keeps the
// supplier. kindsStub answers the team types: monitoredTeam (5) is a selling team, monitoredWarehouse (66) a
// warehouse, adminTeam (9) and secondAdminTeam (77) admin-type teams.

// wrote records what a supplier handler was handed.
type wrote struct {
	reached        bool
	adminTeamWrite bool
	override       bool
	monitor        bool
	role           role_basev1.Role
}

func (w *wrote) hear(ctx context.Context) {
	*w = wrote{
		reached:        true,
		adminTeamWrite: san_auth.IsAdminTeamWrite(ctx),
		override:       san_auth.IsOverride(ctx),
		monitor:        san_auth.IsMonitor(ctx),
		role:           san_auth.GetCallerRole(ctx),
	}
}

type writtenSuppliers struct {
	supplierv1connect.UnimplementedSupplierServiceHandler
	heard *wrote
}

func (s writtenSuppliers) SupplierCreate(
	ctx context.Context,
	_ *connect.Request[supplierv1.SupplierCreateRequest],
) (*connect.Response[supplierv1.SupplierCreateResponse], error) {
	s.heard.hear(ctx)

	return connect.NewResponse(&supplierv1.SupplierCreateResponse{}), nil
}

func (s writtenSuppliers) SupplierUpdate(
	ctx context.Context,
	_ *connect.Request[supplierv1.SupplierUpdateRequest],
) (*connect.Response[supplierv1.SupplierUpdateResponse], error) {
	s.heard.hear(ctx)

	return connect.NewResponse(&supplierv1.SupplierUpdateResponse{}), nil
}

func (s writtenSuppliers) SupplierDelete(
	ctx context.Context,
	_ *connect.Request[supplierv1.SupplierDeleteRequest],
) (*connect.Response[supplierv1.SupplierDeleteResponse], error) {
	s.heard.hear(ctx)

	return connect.NewResponse(&supplierv1.SupplierDeleteResponse{}), nil
}

func (s writtenSuppliers) SupplierList(
	ctx context.Context,
	_ *connect.Request[supplierv1.SupplierListRequest],
) (*connect.Response[supplierv1.SupplierListResponse], error) {
	s.heard.hear(ctx)

	return connect.NewResponse(&supplierv1.SupplierListResponse{}), nil
}

type writtenStores struct {
	supplierv1connect.UnimplementedSupplierChannelServiceHandler
	heard *wrote
}

func (s writtenStores) SupplierChannelCreate(
	ctx context.Context,
	_ *connect.Request[supplierv1.SupplierChannelCreateRequest],
) (*connect.Response[supplierv1.SupplierChannelCreateResponse], error) {
	s.heard.hear(ctx)

	return connect.NewResponse(&supplierv1.SupplierChannelCreateResponse{}), nil
}

func (s writtenStores) SupplierChannelUpdate(
	ctx context.Context,
	_ *connect.Request[supplierv1.SupplierChannelUpdateRequest],
) (*connect.Response[supplierv1.SupplierChannelUpdateResponse], error) {
	s.heard.hear(ctx)

	return connect.NewResponse(&supplierv1.SupplierChannelUpdateResponse{}), nil
}

func (s writtenStores) SupplierChannelDelete(
	ctx context.Context,
	_ *connect.Request[supplierv1.SupplierChannelDeleteRequest],
) (*connect.Response[supplierv1.SupplierChannelDeleteResponse], error) {
	s.heard.hear(ctx)

	return connect.NewResponse(&supplierv1.SupplierChannelDeleteResponse{}), nil
}

type writtenProducts struct {
	productv1connect.UnimplementedProductServiceHandler
	heard *wrote
}

func (p writtenProducts) ProductUpdate(
	ctx context.Context,
	_ *connect.Request[productv1.ProductUpdateRequest],
) (*connect.Response[productv1.ProductUpdateResponse], error) {
	p.heard.hear(ctx)

	return connect.NewResponse(&productv1.ProductUpdateResponse{}), nil
}

// supplierCall is one of the six writes, sent scoped to `team` with `token`.
type supplierCall struct {
	rpc  string
	call func(team uint64, token string) error
}

type supplierWorld struct {
	calls    []supplierCall
	list     func(team uint64, token string) error
	product  func(team uint64, token string) error
	recorded *wrote
}

func supplierServer(t *testing.T, resolver RoleResolver) *supplierWorld {
	t.Helper()

	return supplierServerWith(t, resolver, WithTeamKinds(kindsStub{secondAdminTeam: false}))
}

func supplierServerWith(t *testing.T, resolver RoleResolver, kinds Option) *supplierWorld {
	t.Helper()

	interceptors := connect.WithInterceptors(NewInterceptor(testSigner(), resolver, WithAgentVerifier(agents), kinds))
	record := &wrote{}

	mux := http.NewServeMux()
	mux.Handle(supplierv1connect.NewSupplierServiceHandler(writtenSuppliers{heard: record}, interceptors))
	mux.Handle(supplierv1connect.NewSupplierChannelServiceHandler(writtenStores{heard: record}, interceptors))
	mux.Handle(productv1connect.NewProductServiceHandler(writtenProducts{heard: record}, interceptors))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	suppliers := supplierv1connect.NewSupplierServiceClient(server.Client(), server.URL)
	stores := supplierv1connect.NewSupplierChannelServiceClient(server.Client(), server.URL)
	products := productv1connect.NewProductServiceClient(server.Client(), server.URL)
	ctx := context.Background()

	return &supplierWorld{
		recorded: record,
		calls: []supplierCall{
			{"SupplierCreate", func(team uint64, token string) error {
				_, err := suppliers.SupplierCreate(ctx, bearer(&supplierv1.SupplierCreateRequest{TeamId: team, Name: "PT Sumber"}, token))

				return err
			}},
			{"SupplierUpdate", func(team uint64, token string) error {
				_, err := suppliers.SupplierUpdate(ctx, bearer(&supplierv1.SupplierUpdateRequest{TeamId: team, SupplierId: 1}, token))

				return err
			}},
			{"SupplierDelete", func(team uint64, token string) error {
				_, err := suppliers.SupplierDelete(ctx, bearer(&supplierv1.SupplierDeleteRequest{TeamId: team, SupplierId: 1}, token))

				return err
			}},
			{"SupplierChannelCreate", func(team uint64, token string) error {
				_, err := stores.SupplierChannelCreate(ctx, bearer(&supplierv1.SupplierChannelCreateRequest{TeamId: team, SupplierId: 1}, token))

				return err
			}},
			{"SupplierChannelUpdate", func(team uint64, token string) error {
				_, err := stores.SupplierChannelUpdate(ctx, bearer(&supplierv1.SupplierChannelUpdateRequest{TeamId: team, ChannelId: 1}, token))

				return err
			}},
			{"SupplierChannelDelete", func(team uint64, token string) error {
				_, err := stores.SupplierChannelDelete(ctx, bearer(&supplierv1.SupplierChannelDeleteRequest{TeamId: team, ChannelId: 1}, token))

				return err
			}},
		},
		list: func(team uint64, token string) error {
			_, err := suppliers.SupplierList(ctx, bearer(&supplierv1.SupplierListRequest{
				TeamId: team,
				Filter: &supplierv1.SupplierListFilter{Scope: supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_EVERY_TEAM},
				Page:   &commonv1.CommonPagination{Page: 1, Limit: 10},
			}, token))

			return err
		},
		product: func(team uint64, token string) error {
			_, err := products.ProductUpdate(ctx, bearer(&productv1.ProductUpdateRequest{TeamId: team, ProductId: 1}, token))

			return err
		},
	}
}

func bearer[T any](msg *T, token string) *connect.Request[T] {
	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	return req
}

// BOTH admin-team roles write every one of the six in a SELLING team they hold no role in — as the admin team's write:
// no role there, no monitor, and no override (Root's alone).
func TestAdminTeamSuppliers_BothRolesWriteASellingTeam(t *testing.T) {
	for _, role := range []role_basev1.Role{role_basev1.Role_ROLE_ADMIN_OWNER, role_basev1.Role_ROLE_ADMIN_ADMINISTRATOR} {
		world := supplierServer(t, adminTeamMember(role))

		for _, c := range world.calls {
			*world.recorded = wrote{}

			err := c.call(monitoredTeam, tokenFor(t, monitorPerson))
			if err != nil {
				t.Errorf("%s · %s in a selling team was refused: %v", role, c.rpc, err)

				continue
			}

			got := *world.recorded
			if !got.reached || !got.adminTeamWrite || got.override || got.monitor || got.role != role_basev1.Role_ROLE_UNSPECIFIED {
				t.Errorf("%s · %s: the handler heard %+v, want the admin team's write (role UNSPECIFIED, no override, no monitor)",
					role, c.rpc, got)
			}
		}
	}
}

// NEVER A WAREHOUSE, THE ROOT TEAM OR AN ADMIN TEAM — named, or the root team reached by leaving the scope unset (step 4
// sends 0 there). Its OWN admin team refuses too: there it is a member, whose role no supplier policy names.
func TestAdminTeamSuppliers_OnlyASellingTeam(t *testing.T) {
	world := supplierServer(t, adminTeamMember(role_basev1.Role_ROLE_ADMIN_OWNER))

	for _, team := range []uint64{monitoredWarehouse, san_auth.RootTeamID, 0, secondAdminTeam, adminTeam} {
		for _, c := range world.calls {
			*world.recorded = wrote{}

			err := c.call(team, tokenFor(t, monitorPerson))
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Errorf("%s scoped to team %d answered %v, want PermissionDenied", c.rpc, team, err)
			}

			if world.recorded.reached {
				t.Errorf("%s scoped to team %d reached its handler", c.rpc, team)
			}
		}
	}
}

// NOBODY ELSE: a selling Owner of ANOTHER team, the warehouse roles, the team's own CS, and a person with no admin-team
// role — each refused all six in a selling team the admin team may write.
func TestAdminTeamSuppliers_NobodyElseWritesAnotherTeam(t *testing.T) {
	const anotherSellingTeam = uint64(55)

	callers := map[string]RoleResolver{
		"a selling Owner of another team": memberOf(anotherSellingTeam, role_basev1.Role_ROLE_SELLING_OWNER),
		"a selling Admin of another team": memberOf(anotherSellingTeam, role_basev1.Role_ROLE_SELLING_ADMIN),
		"a warehouse Owner":               memberOf(monitoredWarehouse, role_basev1.Role_ROLE_WAREHOUSE_OWNER),
		"a warehouse Admin":               memberOf(monitoredWarehouse, role_basev1.Role_ROLE_WAREHOUSE_ADMIN),
		"warehouse staff":                 memberOf(monitoredWarehouse, role_basev1.Role_ROLE_WAREHOUSE_STAFF),
		"the team's own CS":               memberOf(monitoredTeam, role_basev1.Role_ROLE_SELLING_CS),
	}

	for who, resolver := range callers {
		world := supplierServer(t, resolver)

		for _, c := range world.calls {
			*world.recorded = wrote{}

			err := c.call(monitoredTeam, tokenFor(t, monitorPerson))
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Errorf("%s · %s answered %v, want PermissionDenied", who, c.rpc, err)
			}

			if world.recorded.reached {
				t.Errorf("%s · %s reached its handler", who, c.rpc)
			}
		}
	}
}

// A TEAM THEY ARE IN is written as that member — the admin team's rung never shadows a membership: an admin-team Owner
// who is CS in the selling team is held to CS there, and CS writes no supplier.
func TestAdminTeamSuppliers_AMembershipIsNeverShadowed(t *testing.T) {
	cs := adminTeamMember(role_basev1.Role_ROLE_ADMIN_OWNER)
	cs.roles[monitoredTeam] = role_basev1.Role_ROLE_SELLING_CS

	world := supplierServer(t, cs)

	for _, c := range world.calls {
		*world.recorded = wrote{}

		err := c.call(monitoredTeam, tokenFor(t, monitorPerson))
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Errorf("%s by a CS of the team (also in the admin team) answered %v, want PermissionDenied", c.rpc, err)
		}

		if world.recorded.reached {
			t.Errorf("%s by a CS of the team reached its handler", c.rpc)
		}
	}
}

// ⚠ EVERY OTHER WRITE STAYS REFUSED: the same person, the same selling team, a product write — the policy carries no
// admin_team_manages_selling, so it falls through to step 10 as a monitor's write always has.
func TestAdminTeamSuppliers_AnyOtherWriteIsStillRefused(t *testing.T) {
	for _, role := range []role_basev1.Role{role_basev1.Role_ROLE_ADMIN_OWNER, role_basev1.Role_ROLE_ADMIN_ADMINISTRATOR} {
		world := supplierServer(t, adminTeamMember(role))

		err := world.product(monitoredTeam, tokenFor(t, monitorPerson))
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Errorf("%s · ProductUpdate in a selling team answered %v, want PermissionDenied", role, err)
		}

		if world.recorded.reached {
			t.Errorf("%s · ProductUpdate reached its handler", role)
		}
	}
}

// AN AGENT NEVER WRITES — an admin-team person's credential for the selling team is refused all six (step 3a: an agent
// only reads); the admin team's rung does not reopen it.
func TestAdminTeamSuppliers_AnAgentNeverWrites(t *testing.T) {
	world := supplierServer(t, adminTeamMember(role_basev1.Role_ROLE_ADMIN_OWNER))

	for _, c := range world.calls {
		err := c.call(agentTeam, agentToken)
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Errorf("%s with an admin-team person's agent credential answered %v, want PermissionDenied", c.rpc, err)
		}
	}

	if world.recorded.reached {
		t.Fatal("an agent's supplier write reached its handler")
	}
}

// A SUSPENDED admin-team person writes nothing; with NO team-kinds reader nobody passes step 8c — it fails closed.
func TestAdminTeamSuppliers_SuspendedOrNoReaderIsRefused(t *testing.T) {
	suspended := adminTeamMember(role_basev1.Role_ROLE_ADMIN_OWNER)
	suspended.suspended = true

	worlds := map[string]*supplierWorld{
		"suspended": supplierServer(t, suspended),
		"no reader": supplierServerWith(t, adminTeamMember(role_basev1.Role_ROLE_ADMIN_OWNER), func(*interceptor) {}),
	}

	for what, world := range worlds {
		for _, c := range world.calls {
			err := c.call(monitoredTeam, tokenFor(t, monitorPerson))
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Errorf("%s · %s answered %v, want PermissionDenied", what, c.rpc, err)
			}
		}

		if world.recorded.reached {
			t.Errorf("%s: a supplier write reached its handler", what)
		}
	}
}

// ROOT AND THE ADMINISTRATOR ARE UNCHANGED: they pass all six in the selling team by the bypass (step 8), as before —
// an override, never the admin team's mark. The selling team's own Owner and Admin write as members.
func TestAdminTeamSuppliers_RootAndTheTeamAreUnchanged(t *testing.T) {
	callers := []struct {
		who      string
		resolver RoleResolver
		role     role_basev1.Role
		override bool
	}{
		{"Root", memberOf(san_auth.RootTeamID, role_basev1.Role_ROLE_ROOT), role_basev1.Role_ROLE_UNSPECIFIED, true},
		{"the Administrator", memberOf(san_auth.RootTeamID, role_basev1.Role_ROLE_ADMINISTRATOR), role_basev1.Role_ROLE_UNSPECIFIED, true},
		{"the team's Owner", memberOf(monitoredTeam, role_basev1.Role_ROLE_SELLING_OWNER), role_basev1.Role_ROLE_SELLING_OWNER, false},
		{"the team's Admin", memberOf(monitoredTeam, role_basev1.Role_ROLE_SELLING_ADMIN), role_basev1.Role_ROLE_SELLING_ADMIN, false},
	}

	for _, c := range callers {
		world := supplierServer(t, c.resolver)

		for _, call := range world.calls {
			*world.recorded = wrote{}

			err := call.call(monitoredTeam, tokenFor(t, monitorPerson))
			if err != nil {
				t.Errorf("%s · %s was refused: %v", c.who, call.rpc, err)

				continue
			}

			got := *world.recorded
			if got.adminTeamWrite || got.monitor || got.override != c.override || got.role != c.role {
				t.Errorf("%s · %s: the handler heard %+v, want role %v, override %v, no admin-team mark",
					c.who, call.rpc, got, c.role, c.override)
			}
		}
	}
}

// THE LIST FROM ITS OWN TEAM: the admin team's Supplier page reads SupplierList EVERY_TEAM scoped to the admin team —
// as a MEMBER there (its policy names both admin roles), not as a monitor.
func TestAdminTeamSuppliers_TheListReadsFromItsOwnTeam(t *testing.T) {
	for _, role := range []role_basev1.Role{role_basev1.Role_ROLE_ADMIN_OWNER, role_basev1.Role_ROLE_ADMIN_ADMINISTRATOR} {
		world := supplierServer(t, adminTeamMember(role))

		err := world.list(adminTeam, tokenFor(t, monitorPerson))
		if err != nil {
			t.Errorf("%s · SupplierList from its own team was refused: %v", role, err)

			continue
		}

		got := *world.recorded
		if got.monitor || got.adminTeamWrite || got.role != role {
			t.Errorf("%s · SupplierList: the handler heard %+v, want the member's own role", role, got)
		}
	}
}
