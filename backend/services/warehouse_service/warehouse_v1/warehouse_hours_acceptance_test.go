package warehouse_v1_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	warehousev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/warehouse/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/warehouse/v1/warehousev1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
	"github.com/pdcgo/warehouse_revamp/backend/services/warehouse_service"
)

// THE WAREHOUSE HOURS' `unittest` ACCEPTANCE GIVENS — docs/acceptances/teams/warehouse_hours.md, one test per id
// (TestWarehouseHoursAcceptance_<id>_…), one subtest per role the given names.
//
// The WHEN is called as the app serves it: warehouse_service's register behind the validator and the REAL access
// interceptor, each caller's role resolved in their own team — so a role's run proves the request_policy lets it in as
// well as the handler's answer (the-warehouse-sets-its-own-hours-in-settings: the warehouse's Owner and Admin set them in
// their own Settings, root and the administrator on Teams → Edit warehouse, which reads WarehouseInfoDetail).

// THE SEED: Warehouse 1 (owner, admin, staff), and the root team's Root and System Administrator. Ids far from every
// other test's.
const (
	whaWarehouse1 uint64 = 9_196_101

	whaRoot  uint64 = 9_196_111 // Root, in the root team only
	whaAdmin uint64 = 9_196_113 // the System Administrator, in the root team only
)

// whaPerson is the seed person holding a warehouse role in Warehouse 1 — one per role.
func whaPerson(role role_basev1.Role) uint64 {
	return 9_196_120 + uint64(role)
}

// whaSeedRoles is the access interceptor's role lookup over the seed: each warehouse person holds their one role in
// Warehouse 1; Root and the Administrator hold theirs in the root team alone.
type whaSeedRoles struct{}

func (whaSeedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{}

	switch user {
	case whaRoot:
		access.RootRole = role_basev1.Role_ROLE_ROOT
	case whaAdmin:
		access.RootRole = role_basev1.Role_ROLE_ADMINISTRATOR
	}

	if team == san_auth.RootTeamID {
		access.Role = access.RootRole
	}

	for _, role := range []role_basev1.Role{
		role_basev1.Role_ROLE_WAREHOUSE_OWNER,
		role_basev1.Role_ROLE_WAREHOUSE_ADMIN,
		role_basev1.Role_ROLE_WAREHOUSE_STAFF,
	} {
		if whaPerson(role) == user && team == whaWarehouse1 {
			access.Role = role
		}
	}

	return access, nil
}

func (whaSeedRoles) Invalidate(context.Context, uint64) error { return nil }

// whaWorld is one run: the seed in its own database, the app's handler chain, and a bearer per seed person.
type whaWorld struct {
	client warehousev1connect.WarehouseInfoServiceClient
	signer *san_auth.Signer
}

func whaSeed(t *testing.T) *whaWorld {
	t.Helper()

	db := san_testdb.DB(t)
	svc := newService(t, db)

	signer := san_auth.NewSigner("warehouse-hours-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, whaSeedRoles{}))

	mux := http.NewServeMux()
	warehouse_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return &whaWorld{
		client: warehousev1connect.NewWarehouseInfoServiceClient(server.Client(), server.URL),
		signer: signer,
	}
}

// as is a request carrying the seed person's bearer, as the app's client sends it.
func whaAs[T any](t *testing.T, w *whaWorld, person uint64, msg *T) *connect.Request[T] {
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

// whaMonToSat is the case's grid: receiving Mon–Sat 08:00–17:00, Sunday closed.
func whaMonToSat() []*warehousev1.DayHours {
	out := make([]*warehousev1.DayHours, 0, 7)
	for d := warehousev1.Weekday_WEEKDAY_MONDAY; d <= warehousev1.Weekday_WEEKDAY_SATURDAY; d++ {
		out = append(out, &warehousev1.DayHours{Weekday: d, Open: true, OpenTime: "08:00", CloseTime: "17:00"})
	}

	return append(out, &warehousev1.DayHours{Weekday: warehousev1.Weekday_WEEKDAY_SUNDAY, Open: false})
}

// whaGrid is a grid as "Mon 08:00–17:00" lines, one per open day, in weekday order — what a person reads off the editor.
func whaGrid(days []*warehousev1.DayHours) []string {
	out := make([]string, 0, len(days))
	for _, d := range days {
		if d.GetOpen() {
			out = append(out, fmt.Sprintf("%s %s–%s", d.GetWeekday(), d.GetOpenTime(), d.GetCloseTime()))
		}
	}

	return out
}

// 4 — warehouse:owner and warehouse:admin want to set their hours (receiving Mon–Sat 08:00–17:00), call
// WarehouseInfoUpdate → root's Edit warehouse shows the same hours: Root and the System Administrator, on Teams → Edit
// warehouse, read WarehouseInfoDetail for Warehouse 1 and get the six days 08:00–17:00 and Sunday closed.
func TestWarehouseHoursAcceptance_4_RootsEditWarehouseShowsTheSameHours(t *testing.T) {
	want := whaGrid(whaMonToSat())

	for _, role := range []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN} {
		t.Run(role.String(), func(t *testing.T) {
			w := whaSeed(t)

			saved, err := w.client.WarehouseInfoUpdate(context.Background(), whaAs(t, w, whaPerson(role),
				&warehousev1.WarehouseInfoUpdateRequest{TeamId: whaWarehouse1, ReceivingHours: whaMonToSat()}))
			if err != nil {
				t.Fatalf("%s's WarehouseInfoUpdate: %v", role, err)
			}

			if got := whaGrid(saved.Msg.GetInfo().GetReceivingHours()); fmt.Sprint(got) != fmt.Sprint(want) {
				t.Errorf("%s's save answered receiving %v, want %v", role, got, want)
			}

			for _, reader := range []struct {
				name   string
				person uint64
			}{{"root", whaRoot}, {"the administrator", whaAdmin}} {
				read, err := w.client.WarehouseInfoDetail(context.Background(), whaAs(t, w, reader.person,
					&warehousev1.WarehouseInfoDetailRequest{TeamId: whaWarehouse1}))
				if err != nil {
					t.Fatalf("%s's Edit warehouse read: %v", reader.name, err)
				}

				info := read.Msg.GetInfo()
				if got := whaGrid(info.GetReceivingHours()); fmt.Sprint(got) != fmt.Sprint(want) {
					t.Errorf("%s's Edit warehouse shows receiving %v, want %v", reader.name, got, want)
				}

				if n := len(info.GetReceivingHours()); n != 7 {
					t.Errorf("%s's Edit warehouse shows %d receiving days, want 7 (Sunday closed)", reader.name, n)
				}
			}
		})
	}
}
