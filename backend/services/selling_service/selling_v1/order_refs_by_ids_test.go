package selling_v1_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"testing"
	"time"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/descriptorpb"
	"gorm.io/gorm"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	// The settlement list's request — only its descriptor, to pin that this read's readers are that list's.
	_ "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE SETTLEMENT LIST'S REFS (the-settlement-list-reads-each-orders-ref-and-shop): OrderRefsByIds answers the marketplace
// reference of each order on one page of the settlement list — the selling team's own orders only, in the asked order, in
// ONE statement, and nothing but the ref.

// orbiTeam is the selling team whose orders the list names; orbiOther a second selling team.
const (
	orbiTeam  uint64 = 2
	orbiOther uint64 = 3
)

// orbiInsertOrder writes an order of `team` with the marketplace ref `ref` ("" = placed before the ref was required) —
// money on it, so a leak into the answer would show.
func orbiInsertOrder(t *testing.T, db *gorm.DB, team uint64, ref string) uint64 {
	t.Helper()

	shop := insertShop(t, db, team, "Toko Ref", "REF-"+newOrderKey(), "shopee")

	order := selling_service_models.Order{
		IdempotencyKey:     newOrderKey(),
		TeamID:             team,
		ShopID:             shop,
		WarehouseID:        testWarehouse,
		Status:             "pending",
		OrderExternalRefID: ref,
		ShipmentChannelID:  testShipmentChannel,
		PlatformTotal:      150_000,
		GoodsCost:          90_000,
		TotalCost:          120_000,
		Address:            &selling_service_models.OrderAddress{CustomerName: "Budi"},
	}

	err := db.Create(&order).Error
	if err != nil {
		t.Fatalf("insert order: %v", err)
	}

	return order.ID
}

func orbiRead(t *testing.T, db *gorm.DB, teamID uint64, orderIDs ...uint64) []*sellingv1.OrderRef {
	t.Helper()

	res, err := newService(t, db).OrderRefsByIds(context.Background(), connect.NewRequest(&sellingv1.OrderRefsByIdsRequest{
		TeamId:   teamID,
		OrderIds: orderIDs,
	}))
	if err != nil {
		t.Fatalf("OrderRefsByIds(team %d, %v): %v", teamID, orderIDs, err)
	}

	return res.Msg.GetRefs()
}

// orbiPairs is the answer as `id=ref` lines, in its order.
func orbiPairs(refs []*sellingv1.OrderRef) []string {
	out := make([]string, 0, len(refs))
	for _, r := range refs {
		out = append(out, orbiPair(r.GetOrderId(), r.GetOrderExternalRefId()))
	}

	return out
}

func orbiPair(id uint64, ref string) string {
	return strconv.FormatUint(id, 10) + "=" + ref
}

// Each asked order of the team, IN THE ASKED ORDER (the list's), with its ref as it is now — and an order with NO
// marketplace ref (placed before the ref was required) is answered with its "", so the screen reads it as the order
// list's row does instead of keeping the id it shows while the refs load.
func TestOrderRefsByIds_EachOrderInTheAskedOrder(t *testing.T) {
	db := san_testdb.DB(t)

	first := orbiInsertOrder(t, db, orbiTeam, "SP-2409-8841")
	noRef := orbiInsertOrder(t, db, orbiTeam, "")
	last := orbiInsertOrder(t, db, orbiTeam, "LZ-4471955")

	got := orbiPairs(orbiRead(t, db, orbiTeam, last, noRef, first))
	want := []string{orbiPair(last, "LZ-4471955"), orbiPair(noRef, ""), orbiPair(first, "SP-2409-8841")}

	if !slices.Equal(got, want) {
		t.Fatalf("refs = %v, want the asked order %v", got, want)
	}

	// CURRENT, NOT FROZEN: a ref corrected on the order reads corrected on the next ask.
	err := db.
		Model(&selling_service_models.Order{}).
		Where("id = ?", first).
		Update("order_external_ref_id", "SP-2409-9999").
		Error
	if err != nil {
		t.Fatalf("correct the ref: %v", err)
	}

	if got := orbiPairs(orbiRead(t, db, orbiTeam, first)); !slices.Equal(got, []string{orbiPair(first, "SP-2409-9999")}) {
		t.Fatalf("refs after the correction = %v, want the new ref", got)
	}
}

// ONLY THE TEAM'S OWN ORDERS: another selling team's order and an id that names nothing are left out alike — no error,
// so ids cannot be probed — and the other team, asking as itself, reads only its own.
func TestOrderRefsByIds_AnotherTeamsOrderAndAnUnknownIdAreLeftOut(t *testing.T) {
	db := san_testdb.DB(t)

	mine := orbiInsertOrder(t, db, orbiTeam, "SP-MINE")
	theirs := orbiInsertOrder(t, db, orbiOther, "SP-THEIRS")

	if got := orbiPairs(orbiRead(t, db, orbiTeam, theirs, mine, 999_999_999)); !slices.Equal(got, []string{orbiPair(mine, "SP-MINE")}) {
		t.Fatalf("team %d read %v, want only its own order %d", orbiTeam, got, mine)
	}

	if got := orbiRead(t, db, orbiOther, mine, 999_999_999); len(got) != 0 {
		t.Fatalf("team %d read %v of another team's order and an unknown id, want nothing", orbiOther, orbiPairs(got))
	}

	// The root team's own id holds no orders — it reads a team's refs by naming that team, as the settlement list does.
	if got := orbiRead(t, db, san_auth.RootTeamID, mine, theirs); len(got) != 0 {
		t.Fatalf("the root team's own id read %v, want nothing", orbiPairs(got))
	}
}

// A WHOLE PAGE, ONE STATEMENT: 50 orders — the screen's largest page — come back whole, in the asked order, from one
// read of the orders by primary key, never one per row.
func TestOrderRefsByIds_APageInOneStatement(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))

	asked := make([]uint64, 0, 50)
	want := make([]string, 0, 50)

	for i := range 50 {
		ref := "SP-" + strconv.FormatUint(uint64(i), 10)
		id := orbiInsertOrder(t, db, orbiTeam, ref)
		asked = append([]uint64{id}, asked...)
		want = append([]string{orbiPair(id, ref)}, want...)
	}

	probe.Reset()

	got := orbiPairs(orbiRead(t, db, orbiTeam, asked...))
	if !slices.Equal(got, want) {
		t.Fatalf("read %d refs %v, want all 50 in the asked order", len(got), got)
	}

	if n := probe.Count(); n != 1 {
		t.Fatalf("%d statements for 50 orders, want 1: %v", n, probe.Queries())
	}
}

// THE CAP: 1 to 200 ids — the largest page OrderSettlementList answers — each once and each a real id; 201 is refused
// before the handler runs, so the answer stays a detail read of the asked orders. A team is required.
func TestOrderRefsByIds_TwoHundredIdsAtMost(t *testing.T) {
	ids := func(n int) []uint64 {
		out := make([]uint64, n)
		for i := range out {
			out[i] = uint64(i + 1)
		}

		return out
	}

	for _, ok := range [][]uint64{ids(1), ids(200)} {
		err := protovalidate.Validate(&sellingv1.OrderRefsByIdsRequest{TeamId: orbiTeam, OrderIds: ok})
		if err != nil {
			t.Fatalf("%d ids were refused: %v", len(ok), err)
		}
	}

	for name, bad := range map[string][]uint64{
		"none":      nil,
		"201":       ids(201),
		"twice":     {7, 7},
		"a zero id": {7, 0},
	} {
		err := protovalidate.Validate(&sellingv1.OrderRefsByIdsRequest{TeamId: orbiTeam, OrderIds: bad})
		if err == nil {
			t.Fatalf("%s passed validation", name)
		}
	}

	err := protovalidate.Validate(&sellingv1.OrderRefsByIdsRequest{OrderIds: ids(1)})
	if err == nil {
		t.Fatal("no team passed validation")
	}
}

// NOTHING BUT THE REF: the answer carries exactly the order id and its marketplace ref — no money, no customer, no shop.
// A field added later has to change this list on purpose.
func TestOrderRefsByIds_CarriesOnlyTheRef(t *testing.T) {
	desc, err := protoregistry.GlobalFiles.FindDescriptorByName("warehouse.selling.v1.OrderRef")
	if err != nil {
		t.Fatal(err)
	}

	got := []string{}
	all := desc.(protoreflect.MessageDescriptor).Fields()
	for i := range all.Len() {
		got = append(got, string(all.Get(i).Name()))
	}

	if want := []string{"order_id", "order_external_ref_id"}; !slices.Equal(got, want) {
		t.Fatalf("OrderRef fields = %v, want exactly %v", got, want)
	}
}

// WHO MAY ASK: exactly the settlement list's own readers (OrderSettlementListRequest's roles), scoped to the selling
// team; a read, so an agent and the admin team's monitor may call it, as they call that list.
func TestOrderRefsByIds_Policy(t *testing.T) {
	rolesOf := func(name protoreflect.FullName) []role_basev1.Role {
		desc, err := protoregistry.GlobalFiles.FindDescriptorByName(name)
		if err != nil {
			t.Fatal(err)
		}

		policy := san_auth.PolicyOf(desc.(protoreflect.MessageDescriptor))
		if policy == nil {
			t.Fatalf("%s has no policy", name)
		}

		return policy.GetRoles()
	}

	got := rolesOf("warehouse.selling.v1.OrderRefsByIdsRequest")
	list := rolesOf("warehouse.settlement.v1.OrderSettlementListRequest")

	want := []role_basev1.Role{
		role_basev1.Role_ROLE_ROOT,
		role_basev1.Role_ROLE_ADMINISTRATOR,
		role_basev1.Role_ROLE_SELLING_OWNER,
		role_basev1.Role_ROLE_SELLING_ADMIN,
		role_basev1.Role_ROLE_SELLING_CS,
	}
	if !slices.Equal(got, want) || !slices.Equal(got, list) {
		t.Fatalf("roles = %v, want %v — the settlement list's %v", got, want, list)
	}

	scope, ok := san_auth.ScopeOf(&sellingv1.OrderRefsByIdsRequest{TeamId: 77, OrderIds: []uint64{9}})
	if !ok || scope != 77 {
		t.Fatalf("scope = %d (ok %v), want the selling team 77", scope, ok)
	}

	method, err := protoregistry.GlobalFiles.FindDescriptorByName("warehouse.selling.v1.OrderService.OrderRefsByIds")
	if err != nil {
		t.Fatal(err)
	}

	opts, _ := method.(protoreflect.MethodDescriptor).Options().(*descriptorpb.MethodOptions)
	if opts.GetIdempotencyLevel() != descriptorpb.MethodOptions_NO_SIDE_EFFECTS {
		t.Fatal("OrderRefsByIds must be marked NO_SIDE_EFFECTS")
	}
}

// ── Through the real access interceptor ─────────────────────────────────────────────────────────────────────────────

const orbiSecret = "order-refs-test-secret"

// The callers: one person per role, each holding it in one team only.
const (
	orbiOwner          uint64 = 7_232_001 // selling owner of orbiTeam
	orbiAdmin          uint64 = 7_232_002 // selling admin of orbiTeam
	orbiCS             uint64 = 7_232_003 // selling CS of orbiTeam
	orbiRoot           uint64 = 7_232_004 // Root, in the root team only
	orbiAdministrator  uint64 = 7_232_005 // the Administrator, in the root team only
	orbiWarehouseOwner uint64 = 7_232_006 // warehouse owner of testWarehouse, which ships the team's orders
	orbiOtherOwner     uint64 = 7_232_007 // selling owner of orbiOther
)

// orbiRoles is each caller's one role and the team it is held in.
var orbiRoles = map[uint64]struct {
	team uint64
	role role_basev1.Role
}{
	orbiOwner:          {orbiTeam, role_basev1.Role_ROLE_SELLING_OWNER},
	orbiAdmin:          {orbiTeam, role_basev1.Role_ROLE_SELLING_ADMIN},
	orbiCS:             {orbiTeam, role_basev1.Role_ROLE_SELLING_CS},
	orbiRoot:           {san_auth.RootTeamID, role_basev1.Role_ROLE_ROOT},
	orbiAdministrator:  {san_auth.RootTeamID, role_basev1.Role_ROLE_ADMINISTRATOR},
	orbiWarehouseOwner: {testWarehouse, role_basev1.Role_ROLE_WAREHOUSE_OWNER},
	orbiOtherOwner:     {orbiOther, role_basev1.Role_ROLE_SELLING_OWNER},
}

// orbiResolver is user_service's role lookup over orbiRoles: a caller's role in the team they hold it in, none anywhere
// else — and Root and the Administrator as the root team's.
type orbiResolver struct{}

func (orbiResolver) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{}

	held, ok := orbiRoles[user]
	if !ok {
		return access, nil
	}

	if held.team == san_auth.RootTeamID {
		access.RootRole = held.role
	}

	if held.team == team {
		access.Role = held.role
	}

	return access, nil
}

func (orbiResolver) Invalidate(context.Context, uint64) error { return nil }

// orbiClient serves the service behind the real access interceptor, over HTTP, as the app reaches it.
func orbiClient(t *testing.T, db *gorm.DB) sellingv1connect.OrderServiceClient {
	t.Helper()

	signer := san_auth.NewSigner(orbiSecret, time.Hour)

	mux := http.NewServeMux()
	mux.Handle(sellingv1connect.NewOrderServiceHandler(newService(t, db),
		connect.WithInterceptors(access_interceptors.NewInterceptor(signer, orbiResolver{}))))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return sellingv1connect.NewOrderServiceClient(server.Client(), server.URL)
}

// orbiAsk is OrderRefsByIds as `user` sends it, with their bearer, naming `team`.
func orbiAsk(
	t *testing.T,
	client sellingv1connect.OrderServiceClient,
	user, team uint64,
	ids ...uint64,
) (*connect.Response[sellingv1.OrderRefsByIdsResponse], error) {
	t.Helper()

	token, err := san_auth.NewSigner(orbiSecret, time.Hour).Sign(&role_basev1.Identity{
		IdentityId:   user,
		Username:     "u" + strconv.FormatUint(user, 10),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	req := connect.NewRequest(&sellingv1.OrderRefsByIdsRequest{TeamId: team, OrderIds: ids})
	req.Header().Set("Authorization", "Bearer "+token)

	return client.OrderRefsByIds(context.Background(), req)
}

// Every role the settlement list allows reads the team's refs — its selling owner, admin and CS in the team, and Root
// and the Administrator from the root team naming it — and the answer is the refs and nothing else. The warehouse that
// SHIPS the orders is refused (a warehouse sees no seller's settlement list), and so is another selling team's owner
// naming this team; asking as their own team, that owner reads nothing of it.
func TestOrderRefsByIds_ThroughTheInterceptor(t *testing.T) {
	db := san_testdb.DB(t)

	order := orbiInsertOrder(t, db, orbiTeam, "SP-2409-8841")
	noRef := orbiInsertOrder(t, db, orbiTeam, "")
	want := []string{orbiPair(order, "SP-2409-8841"), orbiPair(noRef, "")}

	client := orbiClient(t, db)

	for _, user := range []uint64{orbiOwner, orbiAdmin, orbiCS, orbiRoot, orbiAdministrator} {
		res, err := orbiAsk(t, client, user, orbiTeam, order, noRef)
		if err != nil {
			t.Fatalf("%s: %v", orbiRoles[user].role, err)
		}

		if got := orbiPairs(res.Msg.GetRefs()); !slices.Equal(got, want) {
			t.Fatalf("%s read %v, want %v", orbiRoles[user].role, got, want)
		}
	}

	for name, call := range map[string]struct{ user, team uint64 }{
		"the shipping warehouse's owner, as the warehouse": {orbiWarehouseOwner, testWarehouse},
		"the shipping warehouse's owner, naming the team":  {orbiWarehouseOwner, orbiTeam},
		"another selling team's owner, naming the team":    {orbiOtherOwner, orbiTeam},
	} {
		_, err := orbiAsk(t, client, call.user, call.team, order, noRef)
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Fatalf("%s: err = %v, want permission_denied", name, err)
		}
	}

	res, err := orbiAsk(t, client, orbiOtherOwner, orbiOther, order, noRef)
	if err != nil {
		t.Fatalf("another selling team's owner, as their team: %v", err)
	}

	if got := res.Msg.GetRefs(); len(got) != 0 {
		t.Fatalf("another selling team's owner read %v of this team's orders, want nothing", orbiPairs(got))
	}
}
