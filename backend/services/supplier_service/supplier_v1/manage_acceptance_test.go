package supplier_v1_test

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
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1/supplierv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_service_models"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE SUPPLIER'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/supplier/manage.md, one test per id
// (TestSupplierAcceptance_<id>_…), one subtest per role the given names (the-cheapest-test-proves-a-then,
// e2e-tests-one-role). Every given of the file names `selling:owner` `selling:admin`.
//
// The WHEN is called as the app serves it: supplier_service's register behind the validator and the REAL access
// interceptor, the caller's role resolved for their own team — so a role's run proves the request_policy lets it in
// (or refuses it, id 0) as well as the handler's answer. The given's act (create, edit, delete) is made the same way, by
// the role under test in Selling 1; what "other teams" read is read by the same role in Selling 2. The case's fixture
// (the seed's Supplier 1, its stores, the restocks naming it) is written straight on the service, as the other tests
// of this package do — a restock naming the supplier reaches supplier_service only as its RestockAccepted, folded by
// the service's own webhook handler.

// THE SEED: Selling 1 (owner, admin, CS), Selling 2 (the other team that finds and names the supplier — a person of
// each selling role, so "other teams" read as the role under test), Warehouse 1 (owner, admin, staff), and Supplier 1
// kept by Selling 1 — on every given but a create's. Ids far from every other test's.
const (
	smaSelling1   uint64 = 9_501
	smaSelling2   uint64 = 9_502
	smaWarehouse1 uint64 = 9_503
	// The admin team — its Owner and Administrator monitor a selling team, and write its suppliers only through #569's
	// exception. Root and the Administrator are the ROOT team's (san_auth.RootTeamID).
	smaAdminTeam uint64 = 9_504

	smaRestock1 uint64 = 9_601 // Selling 1's restock naming Supplier 1
	smaRestock2 uint64 = 9_602 // Selling 2's restock naming Supplier 1
)

var (
	smaOwnerAdmin   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN}
	smaSellingAll   = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN, role_basev1.Role_ROLE_SELLING_CS}
	smaWarehouseAll = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF}
)

// smaPerson is the seed person holding a role in a team — one per (team, role).
func smaPerson(team uint64, role role_basev1.Role) uint64 {
	return team*100 + uint64(role)
}

// smaMember is whether a role is one the seed gives a person in that team.
func smaMember(team uint64, role role_basev1.Role) bool {
	switch team {
	case smaSelling1, smaSelling2:
		return slices.Contains(smaSellingAll, role)
	case smaWarehouse1:
		return slices.Contains(smaWarehouseAll, role)
	case san_auth.RootTeamID:
		return role == role_basev1.Role_ROLE_ROOT || role == role_basev1.Role_ROLE_ADMINISTRATOR
	case smaAdminTeam:
		return access_interceptors.IsAdminTeamRole(role)
	}

	return false
}

// smaSeedRoles is the access interceptor's role lookup over the seed: each person holds their one role in their own
// team, and none anywhere else. As the real resolver, a root-team role rides every answer as RootRole (the global
// bypass) and an admin-team role as AdminTeamRole (the monitor) — facts about the PERSON, not the scoped team.
type smaSeedRoles struct{}

func (smaSeedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	home := user / 100
	role := role_basev1.Role(user % 100)

	if !smaMember(home, role) {
		return access_interceptors.Access{}, nil
	}

	var access access_interceptors.Access
	if home == team {
		access.Role = role
	}

	if home == san_auth.RootTeamID {
		access.RootRole = role
	}

	if access_interceptors.IsAdminTeamRole(role) {
		access.AdminTeamRole = role
	}

	return access, nil
}

func (smaSeedRoles) Invalidate(context.Context, uint64) error { return nil }

// smaWorld is one role's run: the seed in its own database and the app's handler chain.
type smaWorld struct {
	db     *gorm.DB
	svc    *supplier_v1.Service
	signer *san_auth.Signer

	suppliers supplierv1connect.SupplierServiceClient
	channels  supplierv1connect.SupplierChannelServiceClient
	analytic  supplierv1connect.SupplierAnalyticServiceClient

	supplier supplier_service_models.Supplier // Supplier 1, kept by Selling 1 — zero on a create's given
	stores   []uint64                         // its stores, when the case gives it some
}

// smaCaller is a seed person, signed in.
type smaCaller struct {
	team  uint64
	role  role_basev1.Role
	token string
}

// smaSeed lays the seed; keep says whether Supplier 1 is in it (every given but a create's).
func smaSeed(t *testing.T, keep bool) *smaWorld {
	t.Helper()

	db := san_testdb.DB(t)
	svc := supplier_v1.NewService(db, sellingTeams{selling: map[uint64]bool{smaSelling1: true, smaSelling2: true}}, nil, nil, nil, nil)

	signer := san_auth.NewSigner("supplier-manage-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, smaSeedRoles{}))

	mux := http.NewServeMux()
	supplier_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w := &smaWorld{
		db:        db,
		svc:       svc,
		signer:    signer,
		suppliers: supplierv1connect.NewSupplierServiceClient(server.Client(), server.URL),
		channels:  supplierv1connect.NewSupplierChannelServiceClient(server.Client(), server.URL),
		analytic:  supplierv1connect.NewSupplierAnalyticServiceClient(server.Client(), server.URL),
	}

	if keep {
		w.supplier = insertSupplier(t, db, smaSelling1, "Supplier 1")
	}

	return w
}

// as signs in the seed person holding a role in a team.
func (w *smaWorld) as(t *testing.T, team uint64, role role_basev1.Role) smaCaller {
	t.Helper()

	token, err := w.signer.Sign(&role_basev1.Identity{
		IdentityId:   smaPerson(team, role),
		Username:     fmt.Sprintf("seed-%d", smaPerson(team, role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return smaCaller{team: team, role: role, token: token}
}

// withTwoStores gives Supplier 1 its case's 2 stores.
func (w *smaWorld) withTwoStores(t *testing.T) {
	t.Helper()

	w.stores = []uint64{
		insertChannel(t, w.db, w.supplier.ID, "shopee", "Store 1").ID,
		insertChannel(t, w.db, w.supplier.ID, "tokopedia", "Store 2").ID,
	}
}

// namedOnRestocks folds the accepts of the case's restocks naming Supplier 1 — what a restock leaves in
// supplier_service. Selling 1's: 10 units of product 100 for Rp 100.000 (9 good, 1 broken); Selling 2's: 20 units of
// product 200 for Rp 400.000, all good.
func (w *smaWorld) namedOnRestocks(t *testing.T, teams ...uint64) {
	t.Helper()

	for _, team := range teams {
		switch team {
		case smaSelling1:
			fold(t, w.svc, accept(smaRestock1, smaSelling1, w.supplier.ID, "2026-10-05", line{product: 100, ordered: 10, total: 100_000, accepted: 9, broken: 1}))
		case smaSelling2:
			fold(t, w.svc, accept(smaRestock2, smaSelling2, w.supplier.ID, "2026-10-06", line{product: 200, ordered: 20, total: 400_000, accepted: 20}))
		}
	}
}

// smaCall is an RPC as the app serves it, called by a seed person.
func smaCall[Req, Res any](
	c smaCaller,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) (*Res, error) {
	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+c.token)

	resp, err := rpc(context.Background(), req)
	if err != nil {
		return nil, err
	}

	return resp.Msg, nil
}

func smaMust[Req, Res any](
	t *testing.T,
	c smaCaller,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) *Res {
	t.Helper()

	res, err := smaCall(c, rpc, msg)
	if err != nil {
		if connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("APP BUG — %s of team %d is refused a call its given names it for: %v", c.role, c.team, err)
		}

		t.Fatalf("%s of team %d: %v", c.role, c.team, err)
	}

	return res
}

// smaPolicyRoles is who a request's request_policy admits.
func smaPolicyRoles(t *testing.T, request proto.Message) map[role_basev1.Role]bool {
	t.Helper()

	name := request.ProtoReflect().Descriptor().FullName()

	desc, err := protoregistry.GlobalFiles.FindDescriptorByName(name)
	if err != nil {
		t.Fatalf("%s: %v", name, err)
	}

	policy := san_auth.PolicyOf(desc.(protoreflect.MessageDescriptor))
	if policy == nil {
		t.Fatalf("%s has no request_policy", name)
	}

	out := map[role_basev1.Role]bool{}
	for _, role := range policy.GetRoles() {
		out[role] = true
	}

	return out
}

// smaEachRole runs a given once per role it names, each from a fresh seed — after checking every RPC the run calls
// admits that role (who may call an RPC is read from its policy; a named role it refuses is an app bug).
func smaEachRole(t *testing.T, requests []proto.Message, roles []role_basev1.Role, given func(t *testing.T, role role_basev1.Role)) {
	t.Helper()

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			for _, request := range requests {
				if !smaPolicyRoles(t, request)[role] {
					t.Errorf("APP BUG — %s's request_policy refuses %s, which the given names", request.ProtoReflect().Descriptor().FullName(), role)
				}
			}

			given(t, role)
		})
	}
}

// ── reads, as the screens make them ───────────────────────────────────────────────────────────────────────────────

func smaPage() *commonv1.CommonPagination {
	return &commonv1.CommonPagination{Page: 1, Limit: 20}
}

// discover is the Discover Supplier list (SupplierList, every team's), searched for q — its rows by id.
func (w *smaWorld) discover(t *testing.T, c smaCaller, q string) map[uint64]*supplierv1.Supplier {
	t.Helper()

	return w.list(t, c, supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_EVERY_TEAM, q)
}

// mySuppliers is the My Supplier list (SupplierList, the caller's own team) — its rows by id.
func (w *smaWorld) mySuppliers(t *testing.T, c smaCaller) map[uint64]*supplierv1.Supplier {
	t.Helper()

	return w.list(t, c, supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_OWN, "")
}

func (w *smaWorld) list(t *testing.T, c smaCaller, scope supplierv1.SupplierListScope, q string) map[uint64]*supplierv1.Supplier {
	t.Helper()

	res := smaMust(t, c, w.suppliers.SupplierList, &supplierv1.SupplierListRequest{
		TeamId: c.team,
		Filter: &supplierv1.SupplierListFilter{Scope: scope, Q: q},
		Page:   smaPage(),
	})

	rows := map[uint64]*supplierv1.Supplier{}
	for _, item := range res.GetItems() {
		for id, row := range item.GetSupplier().GetMapData() {
			rows[id] = row
		}
	}

	for _, id := range res.GetIds() {
		if rows[id] == nil {
			t.Fatalf("SupplierList lists %d with no row", id)
		}
	}

	return rows
}

// detail is the supplier's page (SupplierDetail) — My Supplier's for its keeper, Discover's for another team.
func (w *smaWorld) detail(t *testing.T, c smaCaller, id uint64) *supplierv1.Supplier {
	t.Helper()

	return smaMust(t, c, w.suppliers.SupplierDetail, &supplierv1.SupplierDetailRequest{TeamId: c.team, SupplierId: id}).GetSupplier()
}

// byIDs is what a past restock (or the Supplier Report) shows for a supplier it names (SupplierByIds) — nil when absent.
func (w *smaWorld) byIDs(t *testing.T, c smaCaller, id uint64) *supplierv1.Supplier {
	t.Helper()

	res := smaMust(t, c, w.suppliers.SupplierByIds, &supplierv1.SupplierByIdsRequest{
		TeamId: c.team,
		Filter: &supplierv1.SupplierByIdsFilter{Ids: []uint64{id}},
	})

	for _, item := range res.GetItems()[id].GetItems() {
		if row := item.GetSupplier().GetMapData()[id]; row != nil {
			return row
		}
	}

	return nil
}

// update is SupplierUpdate on Supplier 1, made by the caller.
func (w *smaWorld) update(t *testing.T, c smaCaller, msg *supplierv1.SupplierUpdateRequest) *supplierv1.Supplier {
	t.Helper()

	msg.TeamId = c.team
	msg.SupplierId = w.supplier.ID

	return smaMust(t, c, w.suppliers.SupplierUpdate, msg).GetSupplier()
}

// remove is SupplierDelete, made by the caller.
func (w *smaWorld) remove(t *testing.T, c smaCaller) {
	t.Helper()

	smaMust(t, c, w.suppliers.SupplierDelete, &supplierv1.SupplierDeleteRequest{TeamId: c.team, SupplierId: w.supplier.ID})
}

// ═════ create ════════════════════════════════════════════════════════════════════════════════════════════════════

// id 2 — `selling:owner` `selling:admin` wants to buy from a new supplier (name Supplier 1, contact, address), call
// SupplierList → other teams find it in Discover Supplier: Selling 2's list of every team's suppliers holds it, with
// its contact and address and the team that keeps it, and its search finds it — while Selling 2's own My Supplier
// does not (it is found, not kept).
func TestSupplierAcceptance_2_OtherTeamsFindItInDiscover(t *testing.T) {
	requests := []proto.Message{&supplierv1.SupplierCreateRequest{}, &supplierv1.SupplierListRequest{}}

	smaEachRole(t, requests, smaOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := smaSeed(t, false)
		keeper := w.as(t, smaSelling1, role)
		other := w.as(t, smaSelling2, role)

		made := smaMust(t, keeper, w.suppliers.SupplierCreate, &supplierv1.SupplierCreateRequest{
			TeamId:  smaSelling1,
			Name:    "Supplier 1",
			Contact: "0811-1000-0001",
			Address: "Jl. Pemasok 1, Bandung",
		}).GetSupplier()

		for _, q := range []string{"", "Supplier 1"} {
			got := w.discover(t, other, q)[made.GetId()]
			if got == nil {
				t.Fatalf("Selling 2's Discover (q %q) does not find Supplier 1", q)
			}

			if got.GetName() != "Supplier 1" || got.GetContact() != "0811-1000-0001" || got.GetAddress() != "Jl. Pemasok 1, Bandung" {
				t.Errorf("Discover shows %q · %q · %q, want Supplier 1 · its contact · its address", got.GetName(), got.GetContact(), got.GetAddress())
			}

			if got.GetTeamId() != smaSelling1 {
				t.Errorf("Discover names team %d as its keeper, want Selling 1 (%d)", got.GetTeamId(), smaSelling1)
			}
		}

		if _, kept := w.mySuppliers(t, other)[made.GetId()]; kept {
			t.Error("Supplier 1 is on Selling 2's own My Supplier — another team finds it, it does not keep it")
		}
	})
}

// id 3, its server half (the split's go_only: "SupplierCreate with a name only → created, contact / address /
// description empty") — `selling:owner` `selling:admin` wants to buy from a new supplier (a name only; no contact,
// address or description), create supplier → created with its name only, and My Supplier lists it so. The row's own
// proof is its `frontend` story (pages/suppliers/stories/Actions.stories.tsx › manage.md 3).
func TestSupplierAcceptance_3_TheCreateKeepsANameOnly(t *testing.T) {
	requests := []proto.Message{&supplierv1.SupplierCreateRequest{}, &supplierv1.SupplierListRequest{}}

	smaEachRole(t, requests, smaOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := smaSeed(t, false)
		keeper := w.as(t, smaSelling1, role)

		made := smaMust(t, keeper, w.suppliers.SupplierCreate, &supplierv1.SupplierCreateRequest{TeamId: smaSelling1, Name: "Supplier 1"}).GetSupplier()

		listed := w.mySuppliers(t, keeper)[made.GetId()]
		if listed == nil {
			t.Fatal("the supplier created with a name only is not on My Supplier")
		}

		for where, got := range map[string]*supplierv1.Supplier{"the create's answer": made, "My Supplier": listed} {
			if got.GetName() != "Supplier 1" || got.GetContact() != "" || got.GetAddress() != "" || got.GetDescription() != "" {
				t.Errorf("%s reads %q · %q · %q · %q, want Supplier 1 and nothing else",
					where, got.GetName(), got.GetContact(), got.GetAddress(), got.GetDescription())
			}
		}
	})
}

// ═════ edit ══════════════════════════════════════════════════════════════════════════════════════════════════════

// id 6 — `selling:owner` `selling:admin` wants to keep a supplier's details right (Supplier 1, name changed, already
// named on restocks), call SupplierUpdate → other teams see the new name on Discover Supplier, and find it by it.
func TestSupplierAcceptance_6_OtherTeamsSeeTheNewName(t *testing.T) {
	requests := []proto.Message{&supplierv1.SupplierUpdateRequest{}, &supplierv1.SupplierListRequest{}}

	smaEachRole(t, requests, smaOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := smaSeed(t, true)
		w.namedOnRestocks(t, smaSelling1)
		keeper := w.as(t, smaSelling1, role)
		other := w.as(t, smaSelling2, role)

		renamed := "Supplier 1 Jaya"
		w.update(t, keeper, &supplierv1.SupplierUpdateRequest{Name: &renamed})

		for _, q := range []string{"", "Jaya"} {
			got := w.discover(t, other, q)[w.supplier.ID]
			if got == nil {
				t.Fatalf("Selling 2's Discover (q %q) does not find the renamed supplier", q)
			}

			if got.GetName() != renamed {
				t.Errorf("Selling 2's Discover (q %q) shows %q, want the new name %q", q, got.GetName(), renamed)
			}
		}
	})
}

// id 7 — `selling:owner` `selling:admin` wants to keep a supplier's details right (Supplier 1, name changed, already
// named on restocks), call SupplierByIds → past restocks show the new name: the id a past restock holds resolves to it.
func TestSupplierAcceptance_7_PastRestocksShowTheNewName(t *testing.T) {
	requests := []proto.Message{&supplierv1.SupplierUpdateRequest{}, &supplierv1.SupplierByIdsRequest{}}

	smaEachRole(t, requests, smaOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := smaSeed(t, true)
		w.namedOnRestocks(t, smaSelling1)
		keeper := w.as(t, smaSelling1, role)

		if before := w.byIDs(t, keeper, w.supplier.ID); before.GetName() != "Supplier 1" {
			t.Fatalf("before the edit the restock shows %q, want Supplier 1", before.GetName())
		}

		renamed := "Supplier 1 Jaya"
		w.update(t, keeper, &supplierv1.SupplierUpdateRequest{Name: &renamed})

		got := w.byIDs(t, keeper, w.supplier.ID)
		if got == nil {
			t.Fatal("the past restock's supplier resolves to nothing after the edit")
		}

		if got.GetName() != renamed {
			t.Errorf("the past restock shows %q, want the new name %q", got.GetName(), renamed)
		}
	})
}

// id 8 — `selling:owner` `selling:admin` wants to keep a supplier's details right (Supplier 1, contact and address
// changed), call SupplierUpdate → the new contact and address on its page (its keeper's and Discover's detail) and on
// Discover Supplier — its name untouched.
func TestSupplierAcceptance_8_NewContactAndAddressEverywhere(t *testing.T) {
	requests := []proto.Message{&supplierv1.SupplierUpdateRequest{}, &supplierv1.SupplierDetailRequest{}, &supplierv1.SupplierListRequest{}}

	smaEachRole(t, requests, smaOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := smaSeed(t, true)
		keeper := w.as(t, smaSelling1, role)
		other := w.as(t, smaSelling2, role)

		contact, address := "0812-8000-0008", "Jl. Baru 8, Bandung"
		w.update(t, keeper, &supplierv1.SupplierUpdateRequest{Contact: &contact, Address: &address})

		shown := map[string]*supplierv1.Supplier{
			"its page (My Supplier)":       w.detail(t, keeper, w.supplier.ID),
			"its page (Discover Supplier)": w.detail(t, other, w.supplier.ID),
			"Discover Supplier":            w.discover(t, other, "")[w.supplier.ID],
		}

		for where, got := range shown {
			if got == nil {
				t.Fatalf("%s does not show the supplier", where)
			}

			if got.GetContact() != contact || got.GetAddress() != address {
				t.Errorf("%s shows %q · %q, want the new %q · %q", where, got.GetContact(), got.GetAddress(), contact, address)
			}

			if got.GetName() != "Supplier 1" {
				t.Errorf("%s shows the name %q — the edit sent no name, want Supplier 1", where, got.GetName())
			}
		}
	})
}

// ═════ delete ════════════════════════════════════════════════════════════════════════════════════════════════════

// id 11 — `selling:owner` `selling:admin` wants to stop buying from a supplier (Supplier 1 with 2 stores, named on
// restocks of Selling 1 and of Selling 2), call SupplierChannelList → its 2 stores can no longer be chosen on create
// restock either: the restock form's store read answers NotFound for every team, where it listed both before.
func TestSupplierAcceptance_11_ItsStoresCanNoLongerBeChosen(t *testing.T) {
	requests := []proto.Message{&supplierv1.SupplierDeleteRequest{}, &supplierv1.SupplierChannelListRequest{}}

	smaEachRole(t, requests, smaOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := smaSeed(t, true)
		w.withTwoStores(t)
		w.namedOnRestocks(t, smaSelling1, smaSelling2)
		keeper := w.as(t, smaSelling1, role)
		readers := []smaCaller{keeper, w.as(t, smaSelling2, role)}

		stores := func(c smaCaller) (*supplierv1.SupplierChannelListResponse, error) {
			return smaCall(c, w.channels.SupplierChannelList, &supplierv1.SupplierChannelListRequest{
				TeamId: c.team,
				Filter: &supplierv1.SupplierChannelListFilter{SupplierId: w.supplier.ID},
				Page:   smaPage(),
			})
		}

		for _, c := range readers {
			before, err := stores(c)
			if err != nil {
				t.Fatalf("before the delete, team %d's store read: %v", c.team, err)
			}

			if got := before.GetIds(); !equalIDs(slices.Sorted(slices.Values(got)), slices.Sorted(slices.Values(w.stores))) {
				t.Fatalf("before the delete team %d is offered stores %v, want both %v", c.team, got, w.stores)
			}
		}

		w.remove(t, keeper)

		for _, c := range readers {
			after, err := stores(c)
			if connect.CodeOf(err) != connect.CodeNotFound {
				t.Errorf("after the delete team %d's store read answered %v (stores %v), want not_found — nothing to choose",
					c.team, err, after.GetIds())
			} else {
				wantRefusal(t, err, "supplier_not_found")
			}
		}
	})
}

// id 12 — `selling:owner` `selling:admin` wants to stop buying from a supplier (Supplier 1 with 2 stores, named on
// restocks of Selling 1 and of Selling 2), call SupplierByIds → past restocks of every team still show its name,
// marked deleted.
func TestSupplierAcceptance_12_PastRestocksOfEveryTeamKeepItsName(t *testing.T) {
	requests := []proto.Message{&supplierv1.SupplierDeleteRequest{}, &supplierv1.SupplierByIdsRequest{}}

	smaEachRole(t, requests, smaOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := smaSeed(t, true)
		w.withTwoStores(t)
		w.namedOnRestocks(t, smaSelling1, smaSelling2)
		keeper := w.as(t, smaSelling1, role)

		w.remove(t, keeper)

		for _, c := range []smaCaller{keeper, w.as(t, smaSelling2, role)} {
			got := w.byIDs(t, c, w.supplier.ID)
			if got == nil {
				t.Fatalf("team %d's past restock resolves its deleted supplier to nothing", c.team)
			}

			if got.GetName() != "Supplier 1" || !got.GetDeleted() {
				t.Errorf("team %d's past restock shows %q (deleted %v), want Supplier 1, marked deleted", c.team, got.GetName(), got.GetDeleted())
			}
		}
	})
}

// id 13 — `selling:owner` `selling:admin` wants to stop buying from a supplier (Supplier 1 with 2 stores, named on
// restocks of Selling 1 and of Selling 2), call MetricSearch → its figures still shown under its name on the Supplier
// Report: the report's three reads (MetricSearch ranks it, MetricData fills the same figures as before the delete,
// SupplierByIds names it), and its search still finds it by name.
func TestSupplierAcceptance_13_TheReportKeepsItsFiguresUnderItsName(t *testing.T) {
	requests := []proto.Message{
		&supplierv1.SupplierDeleteRequest{}, &supplierv1.MetricSearchRequest{},
		&supplierv1.MetricDataRequest{}, &supplierv1.SupplierByIdsRequest{},
	}

	smaEachRole(t, requests, smaOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := smaSeed(t, true)
		w.withTwoStores(t)
		w.namedOnRestocks(t, smaSelling1, smaSelling2)
		keeper := w.as(t, smaSelling1, role)
		readers := []smaCaller{keeper, w.as(t, smaSelling2, role)}

		// 9 + 20 good units at Rp 10.000 and Rp 20.000, 1 broken at Rp 10.000 — both teams' restocks.
		want := metric(29, 490_000, 0, 0, 1, 10_000)

		report := func(c smaCaller, q string) *supplierv1.SupplierMetric {
			t.Helper()

			search := october()
			if q != "" {
				search = append(search, &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_SupplierKeywordFilter{
					SupplierKeywordFilter: &analytic_basev1.SupplierKeywordFilter{Q: q},
				}})
			}

			ranked := smaMust(t, c, w.analytic.MetricSearch, &supplierv1.MetricSearchRequest{
				TeamId: c.team, GroupBy: bySupplier, Filters: search,
				Sort: sortBy("restock_valuation", desc), Page: window(0, 20),
			}).GetKeys().GetIds().GetIds()
			if !slices.Contains(ranked, w.supplier.ID) {
				t.Fatalf("team %d's Supplier Report (q %q) ranks %v — Supplier 1 (%d) is not on it", c.team, q, ranked, w.supplier.ID)
			}

			filled := smaMust(t, c, w.analytic.MetricData, &supplierv1.MetricDataRequest{
				TeamId: c.team, GroupBy: bySupplier, Filters: search, Keys: idKeys(ranked...), MetricIds: []string{suppliersMetric},
			})

			return filled.GetMetricDatas()[0].GetSupplierById().GetItems()[w.supplier.ID]
		}

		for _, c := range readers {
			if got := report(c, ""); !proto.Equal(got, want) {
				t.Fatalf("before the delete team %d's report shows %v, want %v", c.team, got, want)
			}
		}

		w.remove(t, keeper)

		for _, c := range readers {
			for _, q := range []string{"", "Supplier 1"} {
				if got := report(c, q); !proto.Equal(got, want) {
					t.Errorf("after the delete team %d's report (q %q) shows %v, want its figures as before %v", c.team, q, got, want)
				}
			}

			named := w.byIDs(t, c, w.supplier.ID)
			if named.GetName() != "Supplier 1" || !named.GetDeleted() {
				t.Errorf("team %d's report names it %q (deleted %v), want Supplier 1, marked deleted", c.team, named.GetName(), named.GetDeleted())
			}
		}
	})
}

// ═════ who writes (the split's go_only id 0) ═════════════════════════════════════════════════════════════════════

// id 0 — the request_policy of the writes: SupplierCreate / SupplierUpdate / SupplierDelete and the store writes take
// `selling:owner` `selling:admin` (every id above runs as both); `selling:cs` and every warehouse role CANNOT — each is
// refused in its own team, and nothing is written.
func TestSupplierAcceptance_0_OnlyTheOwnerAndAdminWrite(t *testing.T) {
	refused := []smaCaller{{team: smaSelling1, role: role_basev1.Role_ROLE_SELLING_CS}}
	for _, role := range smaWarehouseAll {
		refused = append(refused, smaCaller{team: smaWarehouse1, role: role})
	}

	for _, who := range refused {
		t.Run(who.role.String(), func(t *testing.T) {
			w := smaSeed(t, true)
			w.withTwoStores(t)
			c := w.as(t, who.team, who.role)

			name := "Renamed"
			writes := map[string]func() error{
				"SupplierCreate": func() error {
					_, err := smaCall(c, w.suppliers.SupplierCreate, &supplierv1.SupplierCreateRequest{TeamId: c.team, Name: "Supplier 2"})
					return err
				},
				"SupplierUpdate": func() error {
					_, err := smaCall(c, w.suppliers.SupplierUpdate, &supplierv1.SupplierUpdateRequest{TeamId: c.team, SupplierId: w.supplier.ID, Name: &name})
					return err
				},
				"SupplierDelete": func() error {
					_, err := smaCall(c, w.suppliers.SupplierDelete, &supplierv1.SupplierDeleteRequest{TeamId: c.team, SupplierId: w.supplier.ID})
					return err
				},
				"SupplierChannelCreate": func() error {
					_, err := smaCall(c, w.channels.SupplierChannelCreate, &supplierv1.SupplierChannelCreateRequest{
						TeamId: c.team, SupplierId: w.supplier.ID, ChannelType: marketplacev1.Marketplace_MARKETPLACE_SHOPEE, Name: "Store 3",
					})
					return err
				},
				"SupplierChannelUpdate": func() error {
					_, err := smaCall(c, w.channels.SupplierChannelUpdate, &supplierv1.SupplierChannelUpdateRequest{TeamId: c.team, ChannelId: w.stores[0], Name: &name})
					return err
				},
				"SupplierChannelDelete": func() error {
					_, err := smaCall(c, w.channels.SupplierChannelDelete, &supplierv1.SupplierChannelDeleteRequest{TeamId: c.team, ChannelId: w.stores[1]})
					return err
				},
			}

			for rpc, write := range writes {
				err := write()
				if connect.CodeOf(err) != connect.CodePermissionDenied {
					t.Errorf("%s's %s answered %v, want permission_denied", who.role, rpc, err)
				}
			}

			kept := loadSupplier(t, w.db, w.supplier.ID)
			if kept.Name != "Supplier 1" || kept.DeletedAt != nil {
				t.Errorf("after the refused writes Supplier 1 reads %q (deleted %v), want it untouched", kept.Name, kept.DeletedAt)
			}

			if n := countRows(t, w.db, &supplier_service_models.Supplier{}); n != 1 {
				t.Errorf("%d suppliers after the refused create, want 1", n)
			}

			if n := countRows(t, w.db, &supplier_service_models.SupplierChannel{}); n != 2 {
				t.Errorf("%d stores after the refused store writes, want 2", n)
			}

			for _, id := range w.stores {
				store := loadChannel(t, w.db, id)
				if store.Name == name || store.DeletedAt != nil {
					t.Errorf("store %d reads %q (deleted %v) after the refused writes, want it untouched", id, store.Name, store.DeletedAt)
				}
			}
		})
	}
}
