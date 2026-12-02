package warehouse_v1_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	warehousev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/warehouse/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/warehouse/v1/warehousev1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
	"github.com/pdcgo/warehouse_revamp/backend/services/warehouse_service"
)

// WAREHOUSE STAFF GET NO HOURS WRITE (the-warehouse-sets-its-own-hours-in-settings: the warehouse's Owner and Admin set
// the receiving hours, the operating hours, the closures and the location on their own Settings; root and the
// administrator keep Teams → Edit warehouse; "Warehouse staff get no editor") — and the server agrees with the screen:
// WarehouseInfoUpdate and WarehouseClosureAdd refuse a staff member's own token in their own warehouse, so a hand-made
// call writes nothing either. Pinned twice: the two request_policies' roles read off the descriptors, and one call per
// role through warehouse_service's register behind the validator and the REAL access interceptor.

// whsPolicyRoles is the request_policy's roles of the message named `fullName`, as the access interceptor reads them.
func whsPolicyRoles(t *testing.T, fullName string) map[role_basev1.Role]bool {
	t.Helper()

	desc, err := protoregistry.GlobalFiles.FindDescriptorByName(protoreflect.FullName(fullName))
	if err != nil {
		t.Fatalf("%s: %v", fullName, err)
	}

	policy := san_auth.PolicyOf(desc.(protoreflect.MessageDescriptor))
	if policy == nil {
		t.Fatalf("%s has no request_policy", fullName)
	}

	out := map[role_basev1.Role]bool{}
	for _, role := range policy.GetRoles() {
		out[role] = true
	}

	return out
}

// The two hours writes take exactly root, the administrator, and the warehouse's Owner and Admin — never its Staff —
// scoped by team_id, so a warehouse role is held to its own warehouse.
func TestWarehouseHoursPolicy_StaffGetNoHoursWrite(t *testing.T) {
	want := []role_basev1.Role{
		role_basev1.Role_ROLE_ROOT,
		role_basev1.Role_ROLE_ADMINISTRATOR,
		role_basev1.Role_ROLE_WAREHOUSE_OWNER,
		role_basev1.Role_ROLE_WAREHOUSE_ADMIN,
	}

	for _, msg := range []string{
		"warehouse.warehouse.v1.WarehouseInfoUpdateRequest",
		"warehouse.warehouse.v1.WarehouseClosureAddRequest",
	} {
		got := whsPolicyRoles(t, msg)

		if got[role_basev1.Role_ROLE_WAREHOUSE_STAFF] {
			t.Errorf("%s lets warehouse staff in (%v) — staff get no hours editor", msg, got)
		}

		if len(got) != len(want) {
			t.Errorf("%s roles = %v, want exactly %v", msg, got, want)
		}

		for _, role := range want {
			if !got[role] {
				t.Errorf("%s roles = %v — %v is missing", msg, got, role)
			}
		}
	}

	scope, ok := san_auth.ScopeOf(&warehousev1.WarehouseInfoUpdateRequest{TeamId: 12})
	if !ok || scope != 12 {
		t.Errorf("WarehouseInfoUpdate's scope = %d (%v), want team_id 12", scope, ok)
	}

	scope, ok = san_auth.ScopeOf(&warehousev1.WarehouseClosureAddRequest{TeamId: 12})
	if !ok || scope != 12 {
		t.Errorf("WarehouseClosureAdd's scope = %d (%v), want team_id 12", scope, ok)
	}
}

// THE SEED: one warehouse (owner, admin, staff — one person each, holding that one role there and nowhere else). Ids far
// from every other test's.
const whsWarehouse uint64 = 9_196_151

// whsPerson is the seed person holding `role` in the warehouse.
func whsPerson(role role_basev1.Role) uint64 {
	return 9_196_160 + uint64(role)
}

// whsSeedRoles is the access interceptor's role lookup over the seed.
type whsSeedRoles struct{}

func (whsSeedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{}
	if team != whsWarehouse {
		return access, nil
	}

	for _, role := range []role_basev1.Role{
		role_basev1.Role_ROLE_WAREHOUSE_OWNER,
		role_basev1.Role_ROLE_WAREHOUSE_ADMIN,
		role_basev1.Role_ROLE_WAREHOUSE_STAFF,
	} {
		if whsPerson(role) == user {
			access.Role = role
		}
	}

	return access, nil
}

func (whsSeedRoles) Invalidate(context.Context, uint64) error { return nil }

// whsWorld is one run: its own database, the app's handler chain on a server, and the signer of the seed's bearers.
type whsWorld struct {
	client warehousev1connect.WarehouseInfoServiceClient
	signer *san_auth.Signer
}

func whsSeed(t *testing.T) *whsWorld {
	t.Helper()

	db := san_testdb.DB(t)
	svc := newService(t, db)

	signer := san_auth.NewSigner("warehouse-hours-staff-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, whsSeedRoles{}))

	mux := http.NewServeMux()
	warehouse_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return &whsWorld{
		client: warehousev1connect.NewWarehouseInfoServiceClient(server.Client(), server.URL),
		signer: signer,
	}
}

// whsAs is a request carrying the person's bearer, as the app's client sends it.
func whsAs[T any](t *testing.T, w *whsWorld, person uint64, msg *T) *connect.Request[T] {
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

// whsWrites are the two hours writes the Settings editors send: receiving Mon–Sat 08:00–17:00 (Sunday closed), and a
// closure 10–17 days from now, "Idul Fitri".
func whsWrites() (*warehousev1.WarehouseInfoUpdateRequest, *warehousev1.WarehouseClosureAddRequest) {
	days := make([]*warehousev1.DayHours, 0, 7)
	for d := warehousev1.Weekday_WEEKDAY_MONDAY; d <= warehousev1.Weekday_WEEKDAY_SATURDAY; d++ {
		days = append(days, &warehousev1.DayHours{Weekday: d, Open: true, OpenTime: "08:00", CloseTime: "17:00"})
	}

	days = append(days, &warehousev1.DayHours{Weekday: warehousev1.Weekday_WEEKDAY_SUNDAY, Open: false})

	update := &warehousev1.WarehouseInfoUpdateRequest{TeamId: whsWarehouse, ReceivingHours: days}
	closure := &warehousev1.WarehouseClosureAddRequest{
		TeamId:   whsWarehouse,
		FirstDay: time.Now().AddDate(0, 0, 10).Format("2006-01-02"),
		LastDay:  time.Now().AddDate(0, 0, 17).Format("2006-01-02"),
		Reason:   "Idul Fitri",
	}

	return update, closure
}

// whsProfile is the warehouse's profile as its owner reads it back (WarehouseInfoDetail): the open receiving days and
// the closures still to come.
func whsProfile(t *testing.T, w *whsWorld) (open int, closures []string) {
	t.Helper()

	read, err := w.client.WarehouseInfoDetail(context.Background(), whsAs(t, w, whsPerson(role_basev1.Role_ROLE_WAREHOUSE_OWNER),
		&warehousev1.WarehouseInfoDetailRequest{TeamId: whsWarehouse}))
	if err != nil {
		t.Fatalf("the owner's WarehouseInfoDetail: %v", err)
	}

	for _, d := range read.Msg.GetInfo().GetReceivingHours() {
		if d.GetOpen() {
			open++
		}
	}

	for _, c := range read.Msg.GetInfo().GetClosures() {
		closures = append(closures, c.GetReason())
	}

	return open, closures
}

// warehouse:staff, with their own token in their own warehouse, calls WarehouseInfoUpdate and WarehouseClosureAdd →
// each is refused PermissionDenied "insufficient role" (the role policy, not a validation or a scope miss), and the
// profile the owner reads back holds no hours and no closure. The warehouse's owner and admin send the same two calls →
// both pass, and the profile holds the six open days and the closure.
func TestWarehouseHoursAccess_StaffAreRefusedTheOwnerAndAdminPass(t *testing.T) {
	t.Run(role_basev1.Role_ROLE_WAREHOUSE_STAFF.String(), func(t *testing.T) {
		w := whsSeed(t)
		staff := whsPerson(role_basev1.Role_ROLE_WAREHOUSE_STAFF)
		update, closure := whsWrites()

		_, err := w.client.WarehouseInfoUpdate(context.Background(), whsAs(t, w, staff, update))
		if connect.CodeOf(err) != connect.CodePermissionDenied || !strings.Contains(err.Error(), "insufficient role") {
			t.Errorf("staff's WarehouseInfoUpdate: %v, want PermissionDenied \"insufficient role\"", err)
		}

		_, err = w.client.WarehouseClosureAdd(context.Background(), whsAs(t, w, staff, closure))
		if connect.CodeOf(err) != connect.CodePermissionDenied || !strings.Contains(err.Error(), "insufficient role") {
			t.Errorf("staff's WarehouseClosureAdd: %v, want PermissionDenied \"insufficient role\"", err)
		}

		open, closures := whsProfile(t, w)
		if open != 0 || len(closures) != 0 {
			t.Errorf("after staff's refused writes the profile holds %d open receiving days and closures %v, want none", open, closures)
		}
	})

	for _, role := range []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN} {
		t.Run(role.String(), func(t *testing.T) {
			w := whsSeed(t)
			update, closure := whsWrites()

			_, err := w.client.WarehouseInfoUpdate(context.Background(), whsAs(t, w, whsPerson(role), update))
			if err != nil {
				t.Fatalf("%s's WarehouseInfoUpdate: %v", role, err)
			}

			_, err = w.client.WarehouseClosureAdd(context.Background(), whsAs(t, w, whsPerson(role), closure))
			if err != nil {
				t.Fatalf("%s's WarehouseClosureAdd: %v", role, err)
			}

			open, closures := whsProfile(t, w)
			if open != 6 || len(closures) != 1 || closures[0] != "Idul Fitri" {
				t.Errorf("after %s's writes the profile holds %d open receiving days and closures %v, want 6 and [Idul Fitri]", role, open, closures)
			}
		})
	}
}
