package selling_v1_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// ROOT MANAGES EVERY TEAM'S ORDERS FROM THE ROOT TEAM (root-manages-every-teams-orders-from-the-root-team).
//
// From the root team, the order screens send every selling write with the ORDER's own selling team as `team_id`. These
// tests make those calls the way the app does — a bearer token, through the REAL access interceptor, into a served
// OrderService — as Root and as the Administrator, each a member of the root team only: every one gets in by the
// root-team bypass (root-can-do-anything) and is stamped as an override (an-override-is-stamped-in-every-service).
// Nothing here is new on the server; the tests pin that the screens' new requests are taken. The root team's OWN id finds
// no order (`loadScopedOrder` reads `team_id = ?`) — the reason the screens send the order's team.

const (
	rtRoot  uint64 = 1 // Root, in the root team only
	rtAdmin uint64 = 3 // the Administrator, in the root team only
)

const rtSecret = "root-team-test-secret"

// rtPlatform is each caller's role in the root team.
var rtPlatform = map[uint64]role_basev1.Role{
	rtRoot:  role_basev1.Role_ROLE_ROOT,
	rtAdmin: role_basev1.Role_ROLE_ADMINISTRATOR,
}

// rtResolver is user_service's resolver for these two people: a role in the root team, none in any other.
type rtResolver struct{}

func (rtResolver) Resolve(_ context.Context, userID, teamID uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{RootRole: rtPlatform[userID]}
	if teamID == san_auth.RootTeamID {
		access.Role = rtPlatform[userID]
	}

	return access, nil
}

func (rtResolver) Invalidate(context.Context, uint64) error { return nil }

// rtService is the service with the same two people as its shop-write roles: neither holds a role in team 2, both are
// Root or the Administrator in the root team — so the shop gate reads them as managers (isManager), as it would live.
func rtService(t *testing.T, db *gorm.DB) *selling_v1.Service {
	t.Helper()

	return newServiceWithRoles(t, db, fakeRoles{
		{rtRoot, san_auth.RootTeamID}:  role_basev1.Role_ROLE_ROOT,
		{rtAdmin, san_auth.RootTeamID}: role_basev1.Role_ROLE_ADMINISTRATOR,
	})
}

// rtClient serves svc behind the real access interceptor, over HTTP — the imports are server streams, which only a
// served handler can answer.
func rtClient(t *testing.T, svc *selling_v1.Service) sellingv1connect.OrderServiceClient {
	t.Helper()

	signer := san_auth.NewSigner(rtSecret, time.Hour)

	mux := http.NewServeMux()
	mux.Handle(sellingv1connect.NewOrderServiceHandler(svc,
		connect.WithInterceptors(access_interceptors.NewInterceptor(signer, rtResolver{}))))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return sellingv1connect.NewOrderServiceClient(server.Client(), server.URL)
}

func rtBearer(t *testing.T, userID uint64) string {
	t.Helper()

	token, err := san_auth.NewSigner(rtSecret, time.Hour).Sign(&role_basev1.Identity{
		IdentityId:   userID,
		Username:     "platform",
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return token
}

// rtAs is a request carrying the caller's bearer, as the app sends it.
func rtAs[T any](token string, msg *T) *connect.Request[T] {
	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	return req
}

// rtCallerRows is every timeline row of the order the caller wrote, oldest first.
func rtCallerRows(t *testing.T, db *gorm.DB, orderID, userID uint64) []selling_service_models.OrderTimelineLog {
	t.Helper()

	var rows []selling_service_models.OrderTimelineLog

	err := db.
		Where("order_id = ? AND actor_id = ?", orderID, userID).
		Order("id").
		Find(&rows).
		Error
	if err != nil {
		t.Fatalf("read order %d's timeline: %v", orderID, err)
	}

	return rows
}

var rtCallers = []struct {
	name string
	user uint64
}{
	{"root", rtRoot},
	{"the administrator", rtAdmin},
}

// Every selling action the root team's screens offer, sent as team 2 — New Order, Edit Resi, a note, a tag on and
// off, the seller's move out of handover, Ganti toko, and Batalkan — is taken, and each row it writes is an override.
func TestRootTeam_ManagesASellingTeamsOrderAsThatTeam(t *testing.T) {
	db := san_testdb.DB(t)
	svc := rtService(t, db)
	client := rtClient(t, svc)
	shop := insertShop(t, db, 2, "Toko Melati", "MEL-RT", "shopee")
	second := insertShop(t, db, 2, "Melati Kedua", "MEL-RT2", "shopee")
	ctx := context.Background()

	for _, caller := range rtCallers {
		token := rtBearer(t, caller.user)

		// NEW ORDER, placed FOR team 2.
		created, err := client.OrderCreate(ctx, rtAs(token, orderReq(shop)))
		if err != nil {
			t.Fatalf("%s: OrderCreate as team 2: %v", caller.name, err)
		}

		id := created.Msg.GetOrder().GetId()
		if !orderOverride(t, db, id) {
			t.Errorf("%s: the order placed for team 2 is not stamped as an override", caller.name)
		}

		_, err = client.OrderReceiptUpdate(ctx, rtAs(token, &sellingv1.OrderReceiptUpdateRequest{
			TeamId: 2, OrderId: id, ReceiptCode: str("JNE-RT-" + caller.name),
		}))
		if err != nil {
			t.Fatalf("%s: OrderReceiptUpdate as team 2: %v", caller.name, err)
		}

		_, err = client.OrderNoteCreate(ctx, rtAs(token, &sellingv1.OrderNoteCreateRequest{
			TeamId: 2, OrderId: id, Note: "dicek dari tim root",
		}))
		if err != nil {
			t.Fatalf("%s: OrderNoteCreate as team 2: %v", caller.name, err)
		}

		// A TAG, on and off again.
		tag, err := client.OrderTagCreate(ctx, rtAs(token, &sellingv1.OrderTagCreateRequest{TeamId: 2, Name: "Cek " + caller.name}))
		if err != nil {
			t.Fatalf("%s: OrderTagCreate as team 2: %v", caller.name, err)
		}

		tagID := tag.Msg.GetTag().GetId()

		_, err = client.OrderTagAdd(ctx, rtAs(token, &sellingv1.OrderTagAddRequest{TeamId: 2, OrderId: id, TagId: tagID}))
		if err != nil {
			t.Fatalf("%s: OrderTagAdd as team 2: %v", caller.name, err)
		}

		var link selling_service_models.OrderTagLink

		err = db.
			Where("order_id = ? AND tag_id = ?", id, tagID).
			Take(&link).
			Error
		if err != nil {
			t.Fatalf("%s: read the tag link: %v", caller.name, err)
		}

		if link.AddedByUserID != caller.user || !link.AddedByIsOverride {
			t.Errorf("%s: the tag was put on by %d (override %v), want %d (true)", caller.name, link.AddedByUserID,
				link.AddedByIsOverride, caller.user)
		}

		_, err = client.OrderTagRemove(ctx, rtAs(token, &sellingv1.OrderTagRemoveRequest{TeamId: 2, OrderId: id, TagId: tagID}))
		if err != nil {
			t.Fatalf("%s: OrderTagRemove as team 2: %v", caller.name, err)
		}

		var links int64

		err = db.
			Model(&selling_service_models.OrderTagLink{}).
			Where("order_id = ? AND tag_id = ?", id, tagID).
			Count(&links).
			Error
		if err != nil || links != 0 {
			t.Fatalf("%s: %d links left after OrderTagRemove (%v), want 0", caller.name, links, err)
		}

		// The warehouse walks it to handover — its own moves, not the root team's.
		moveOrder(t, svc, testWarehouse, id, sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, "")
		moveOrder(t, svc, testWarehouse, id, sellingv1.OrderStatus_ORDER_STATUS_PACKED, "")
		moveOrder(t, svc, testWarehouse, id, sellingv1.OrderStatus_ORDER_STATUS_SHIPPING, "")

		// THE SELLER'S MOVE — Jadikan Dikirim — as team 2.
		moved, err := client.OrderStatusChange(ctx, rtAs(token, &sellingv1.OrderStatusChangeRequest{
			TeamId: 2, OrderIds: []uint64{id}, To: sellingv1.OrderStatus_ORDER_STATUS_SHIPPED,
		}))
		if err != nil {
			t.Fatalf("%s: OrderStatusChange as team 2: %v", caller.name, err)
		}

		if !moved.Msg.GetResults()[0].GetMoved() {
			t.Fatalf("%s: the seller's move was refused: %s", caller.name, moved.Msg.GetResults()[0].GetRefusedReason())
		}

		// GANTI TOKO, from handover on.
		_, err = client.OrderShopUpdate(ctx, rtAs(token, &sellingv1.OrderShopUpdateRequest{TeamId: 2, OrderId: id, ShopId: second}))
		if err != nil {
			t.Fatalf("%s: OrderShopUpdate as team 2: %v", caller.name, err)
		}

		changes := shopChanges(t, db, id)
		if len(changes) != 1 || changes[0].ActorID != caller.user || !changes[0].IsOverride {
			t.Errorf("%s: shop changes %+v, want one by %d stamped as an override", caller.name, changes, caller.user)
		}

		// Placed, Edit Resi, the note, shipped, the shop fix: five rows by the caller, every one an override.
		rows := rtCallerRows(t, db, id, caller.user)
		if len(rows) != 5 {
			t.Fatalf("%s: %d timeline rows by the caller, want 5", caller.name, len(rows))
		}

		for i, row := range rows {
			if !row.IsOverride {
				t.Errorf("%s: timeline row %d (%q %q) is not stamped as an override", caller.name, i, row.Status, row.Note)
			}
		}

		// BATALKAN, on another of team 2's pending orders.
		pending, err := client.OrderCreate(ctx, rtAs(token, orderReq(shop)))
		if err != nil {
			t.Fatalf("%s: OrderCreate as team 2: %v", caller.name, err)
		}

		pendingID := pending.Msg.GetOrder().GetId()

		_, err = client.OrderCancel(ctx, rtAs(token, &sellingv1.OrderCancelRequest{TeamId: 2, OrderId: pendingID}))
		if err != nil {
			t.Fatalf("%s: OrderCancel as team 2: %v", caller.name, err)
		}

		cancelled := rtCallerRows(t, db, pendingID, caller.user)
		if len(cancelled) != 2 || cancelled[1].Status != "cancel" || !cancelled[1].IsOverride {
			t.Errorf("%s: the cancelled order's rows by the caller are %+v, want placed then a stamped cancel", caller.name, cancelled)
		}
	}
}

// THE IMPORT into a selling team, from the root team: the file's moves are made as team 2's, each stamped.
func TestRootTeam_ImportsIntoASellingTeamAsAnOverride(t *testing.T) {
	for _, caller := range rtCallers {
		t.Run(caller.name, func(t *testing.T) {
			db := san_testdb.DB(t)
			client := rtClient(t, rtService(t, db))
			shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")
			inTransit := seedImportOrder(t, db, shop, "2610212N1P2Q3R", "shipping")

			stream, err := client.ShopeeOrderImport(context.Background(), rtAs(rtBearer(t, caller.user),
				&sellingv1.ShopeeOrderImportRequest{TeamId: 2, ShopId: shop, FileContent: orderSample(t, "shopee", shopeeLate)}))
			if err != nil {
				t.Fatalf("ShopeeOrderImport as team 2: %v", err)
			}
			defer stream.Close()

			run := collectImport(t, stream.Receive, func() importMessage { return stream.Msg() }, stream.Err)
			if len(run.errors) > 0 {
				t.Fatalf("errors: %v", run.errors)
			}

			if got := statusOf(t, db, inTransit); got != "shipped" {
				t.Fatalf("the order in transit is %s after the import, want shipped", got)
			}

			rows := rtCallerRows(t, db, inTransit, caller.user)
			if len(rows) != 1 || rows[0].Status != "shipped" || !rows[0].IsOverride {
				t.Fatalf("the import's rows by the caller are %+v, want one stamped shipped move", rows)
			}
		})
	}
}

// THE ROOT TEAM'S OWN ID finds no order: a write is scoped to the order's two ends, which is why the screens send the
// order's selling team instead (the gap this decision closes).
func TestRootTeam_ItsOwnIdFindsNoOrder(t *testing.T) {
	db := san_testdb.DB(t)
	client := rtClient(t, rtService(t, db))
	shop := insertShop(t, db, 2, "Toko Melati", "MEL-RT", "shopee")
	token := rtBearer(t, rtRoot)
	ctx := context.Background()

	created, err := client.OrderCreate(ctx, rtAs(token, orderReq(shop)))
	if err != nil {
		t.Fatalf("OrderCreate as team 2: %v", err)
	}

	id := created.Msg.GetOrder().GetId()

	_, err = client.OrderNoteCreate(ctx, rtAs(token, &sellingv1.OrderNoteCreateRequest{
		TeamId: san_auth.RootTeamID, OrderId: id, Note: "as the root team",
	}))
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("a note scoped to the root team answered %v, want NotFound", err)
	}
	wantRefusal(t, err, "order_not_found")

	_, err = client.OrderCancel(ctx, rtAs(token, &sellingv1.OrderCancelRequest{TeamId: san_auth.RootTeamID, OrderId: id}))
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("a cancel scoped to the root team answered %v, want NotFound", err)
	}
	wantRefusal(t, err, "order_not_found")

	if got := statusOf(t, db, id); got != "pending" {
		t.Fatalf("the order is %s, want it untouched (pending)", got)
	}
}
