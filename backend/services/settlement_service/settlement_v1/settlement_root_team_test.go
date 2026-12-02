package settlement_v1_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"connectrpc.com/connect"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1/settlementv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE ORDER PAGE'S SETTLEMENT, FROM THE ROOT TEAM (root-manages-every-teams-orders-from-the-root-team, backlog #186).
//
// From the root team the order page reads the ledger and posts to it as the ORDER's own selling team (`actingTeamFor`),
// the way its other selling actions already go. These tests make those two calls the way the app does — a bearer token,
// through the REAL access interceptor, into a served SettlementService / SettlementWriteService — as Root and as the
// Administrator, each a member of the root team only: both pass the root-team bypass (root-can-do-anything) and the
// post is stamped as an override (an-override-is-stamped-in-every-service). Nothing on the server is new; the tests pin
// that the page's new requests are taken. The root team's OWN id is refused by the account check — the reason the page
// said *Not settled yet* for a settled order.

const (
	srtRoot  uint64 = 1 // Root, in the root team only
	srtAdmin uint64 = 3 // the Administrator, in the root team only
)

const srtSecret = "settlement-root-team-test-secret"

// srtPlatform is each caller's role in the root team.
var srtPlatform = map[uint64]role_basev1.Role{
	srtRoot:  role_basev1.Role_ROLE_ROOT,
	srtAdmin: role_basev1.Role_ROLE_ADMINISTRATOR,
}

// srtResolver is user_service's resolver for these two people: a role in the root team, none in any other.
type srtResolver struct{}

func (srtResolver) Resolve(_ context.Context, userID, teamID uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{RootRole: srtPlatform[userID]}
	if teamID == san_auth.RootTeamID {
		access.Role = srtPlatform[userID]
	}

	return access, nil
}

func (srtResolver) Invalidate(context.Context, uint64) error { return nil }

// srtClients serves svc's read and write services behind the real access interceptor, over HTTP.
func srtClients(
	t *testing.T,
	svc *settlement_v1.Service,
) (settlementv1connect.SettlementServiceClient, settlementv1connect.SettlementWriteServiceClient) {
	t.Helper()

	signer := san_auth.NewSigner(srtSecret, time.Hour)
	opts := connect.WithInterceptors(access_interceptors.NewInterceptor(signer, srtResolver{}))

	mux := http.NewServeMux()
	mux.Handle(settlementv1connect.NewSettlementServiceHandler(svc, opts))
	mux.Handle(settlementv1connect.NewSettlementWriteServiceHandler(svc, opts))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return settlementv1connect.NewSettlementServiceClient(server.Client(), server.URL),
		settlementv1connect.NewSettlementWriteServiceClient(server.Client(), server.URL)
}

func srtBearer(t *testing.T, userID uint64) string {
	t.Helper()

	token, err := san_auth.NewSigner(srtSecret, time.Hour).Sign(&role_basev1.Identity{
		IdentityId:   userID,
		Username:     "platform",
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return token
}

// srtAs is a request carrying the caller's bearer, as the app sends it.
func srtAs[T any](token string, msg *T) *connect.Request[T] {
	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	return req
}

// From the root team, Root and the Administrator read team 2's settled order as team 2 and get its ledger, and a row
// they post as team 2 lands on the account, theirs and stamped as an override. Asked as the root team itself, the same
// read is refused (PermissionDenied) — never answered NotFound, which the page would read as *not settled*.
func TestRootTeam_ReadsAndPostsAnOrdersSettlementAsItsTeam(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	read, write := srtClients(t, svc)
	ctx := context.Background()

	// Team 2's order 5001 is settled: the account opened from the order's event.
	_, err := post(t, svc, initialTotal("order-5001-initial"))
	if err != nil {
		t.Fatalf("open the account: %v", err)
	}

	callers := []struct {
		name string
		user uint64
	}{
		{"root", srtRoot},
		{"the administrator", srtAdmin},
	}

	for _, caller := range callers {
		token := srtBearer(t, caller.user)

		// THE READ, as the order's own team: the ledger, not an absent account.
		got, err := read.OrderSettlementDetail(ctx, srtAs(token, &settlementv1.OrderSettlementDetailRequest{
			TeamId: team, OrderId: order,
		}))
		if err != nil {
			t.Fatalf("%s: OrderSettlementDetail as team %d: %v", caller.name, team, err)
		}

		if got.Msg.GetSettlement().GetTeamId() != team || got.Msg.GetSettlement().GetInitialTotal() != sale {
			t.Errorf("%s: read the account of team %d with initial_total %v, want team %d with %v", caller.name,
				got.Msg.GetSettlement().GetTeamId(), got.Msg.GetSettlement().GetInitialTotal(), team, sale)
		}

		if len(got.Msg.GetEntries()) == 0 {
			t.Errorf("%s: the ledger came back with no rows", caller.name)
		}

		// THE ROOT TEAM'S OWN ID: refused by the account check, and NOT the never-settled answer.
		_, err = read.OrderSettlementDetail(ctx, srtAs(token, &settlementv1.OrderSettlementDetailRequest{
			TeamId: san_auth.RootTeamID, OrderId: order,
		}))
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Errorf("%s: OrderSettlementDetail as the root team answered %v, want permission_denied", caller.name, err)
		}

		// THE POST, as the order's own team.
		uniqueID := "manual-root-team-" + caller.name

		_, err = write.SettlementPost(ctx, srtAs(token, &settlementv1.SettlementPostRequest{
			TeamId:         team,
			OrderId:        order,
			ShopId:         shop,
			UniqueId:       uniqueID,
			SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
			SourceType:     settlementv1.SourceType_SOURCE_TYPE_MANUAL,
			Change:         arrived,
			OccurredOn:     "2026-08-29",
		}))
		if err != nil {
			t.Fatalf("%s: SettlementPost as team %d: %v", caller.name, team, err)
		}

		var row settlement_service_models.SettlementLog

		err = db.
			Where("unique_id = ?", uniqueID).
			Take(&row).
			Error
		if err != nil {
			t.Fatalf("%s: read the posted row: %v", caller.name, err)
		}

		if row.TeamID != team || row.ActorID != caller.user || !row.IsOverride {
			t.Errorf("%s: the row is team %d by %d (override %v), want team %d by %d (true)", caller.name, row.TeamID,
				row.ActorID, row.IsOverride, team, caller.user)
		}
	}

	// Nothing went to the root team: the one account is team 2's, with both rows on it.
	var state settlement_service_models.OrderSettlement

	err = db.
		Where("order_id = ?", order).
		Take(&state).
		Error
	if err != nil {
		t.Fatalf("read the account: %v", err)
	}

	if state.TeamID != team {
		t.Errorf("the account is team %d's, want %d", state.TeamID, team)
	}
}
