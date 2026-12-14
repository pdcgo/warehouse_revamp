package inventory_v1_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/descriptorpb"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// WHO ADDS AND WHO READS A RESTOCK'S NOTES (a-restocks-notes-are-a-timeline-added-to-never-edited — *who adds*): the
// raising selling team's writers (Owner, Admin, CS) add as *selling*, the receiving warehouse's members (Owner, Admin,
// Staff) as *warehouse*, Root and the Administrator as an override on the side of the team they act in; a monitoring role
// reads, never adds. Whoever reads the restock reads its notes (RestockRequestDetail's policy).

// rnPolicy is a request message's roles, and whether its method is marked a read.
func rnPolicy(t *testing.T, message, method string) ([]role_basev1.Role, bool) {
	t.Helper()

	desc, err := protoregistry.GlobalFiles.FindDescriptorByName(protoreflect.FullName("warehouse.inventory.v1." + message))
	if err != nil {
		t.Fatal(err)
	}

	policy := san_auth.PolicyOf(desc.(protoreflect.MessageDescriptor))
	if policy == nil {
		t.Fatalf("%s has no policy", message)
	}

	md, err := protoregistry.GlobalFiles.FindDescriptorByName(protoreflect.FullName("warehouse.inventory.v1.RestockRequestService." + method))
	if err != nil {
		t.Fatal(err)
	}

	opts, _ := md.(protoreflect.MethodDescriptor).Options().(*descriptorpb.MethodOptions)

	return policy.GetRoles(), opts.GetIdempotencyLevel() == descriptorpb.MethodOptions_NO_SIDE_EFFECTS
}

// THE PROTO SAYS IT: Add's roles are the roles of the two one-note writes it replaced — the raising selling team's
// writers (RestockRequestUpdate's: Root, the Administrator, Owner, Admin, CS), then the receiving warehouse's members
// (Owner, Admin, Staff) — and it is not a read; List's roles are exactly Detail's and it is a read. The two old note sets
// are gone from the service (backlog #218): their names are reserved by empty tombstone messages.
func TestRestockNotes_Policy(t *testing.T) {
	addRoles, addRead := rnPolicy(t, "RestockRequestNoteAddRequest", "RestockRequestNoteAdd")
	updateRoles, _ := rnPolicy(t, "RestockRequestUpdateRequest", "RestockRequestUpdate")

	want := append(slices.Clone(updateRoles),
		role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, role_basev1.Role_ROLE_WAREHOUSE_STAFF)

	if !slices.Equal(addRoles, want) {
		t.Fatalf("NoteAdd's roles %v, want the selling writers then the warehouse's members %v", addRoles, want)
	}

	service, err := protoregistry.GlobalFiles.FindDescriptorByName("warehouse.inventory.v1.RestockRequestService")
	if err != nil {
		t.Fatal(err)
	}

	for _, gone := range []string{"RestockRequestNoteSet", "RestockRequestWarehouseNoteSet"} {
		if service.(protoreflect.ServiceDescriptor).Methods().ByName(protoreflect.Name(gone)) != nil {
			t.Fatalf("%s is still on the service", gone)
		}

		for _, suffix := range []string{"Request", "Response"} {
			desc, err := protoregistry.GlobalFiles.FindDescriptorByName(protoreflect.FullName("warehouse.inventory.v1." + gone + suffix))
			if err != nil {
				t.Fatalf("%s%s's tombstone is gone — its name is no longer reserved: %v", gone, suffix, err)
			}

			msg := desc.(protoreflect.MessageDescriptor)
			if msg.Fields().Len() != 0 || msg.ReservedNames().Len() == 0 {
				t.Fatalf("%s%s is not an empty tombstone: %d fields, %d reserved names", gone, suffix, msg.Fields().Len(), msg.ReservedNames().Len())
			}
		}
	}

	if addRead {
		t.Fatal("RestockRequestNoteAdd writes — it must not be marked NO_SIDE_EFFECTS")
	}

	listRoles, listRead := rnPolicy(t, "RestockRequestNoteListRequest", "RestockRequestNoteList")
	detailRoles, _ := rnPolicy(t, "RestockRequestDetailRequest", "RestockRequestDetail")

	if !slices.Equal(listRoles, detailRoles) {
		t.Fatalf("NoteList's roles %v, want Detail's %v", listRoles, detailRoles)
	}

	if !listRead {
		t.Fatal("RestockRequestNoteList reads — it must be marked NO_SIDE_EFFECTS")
	}
}

// rnAccess is user_service's answer for the interceptor test: a member's role per team, the admin team's role riding
// every team's answer, and Root / the Administrator in the root team (the bypass) for any team asked.
type rnAccess struct {
	roles map[[2]uint64]access_interceptors.Access
	roots map[uint64]role_basev1.Role
}

func (a rnAccess) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	access := a.roles[[2]uint64{user, team}]

	if root, ok := a.roots[user]; ok {
		access.RootRole = root
		if team == san_auth.RootTeamID {
			access.Role = root
		}
	}

	return access, nil
}

func (rnAccess) Invalidate(context.Context, uint64) error { return nil }

// MOUNTED AS THE APP MOUNTS IT — inventory's register behind the validator and the access interceptor, the admin team's
// monitoring switched on. Every role × the raising selling team, the receiving warehouse and an unrelated team:
//
//   - the selling team's Owner, Admin and CS add as *selling* on their restock, and read;
//   - the warehouse's Owner, Admin and Staff add as *warehouse* on the restock coming to them, and read;
//   - Root and the Administrator add on either side, stamped the override, and read;
//   - the admin team's monitor reads both sides and is refused every add;
//   - a member of an unrelated team reads NotFound on the restock in their own team, and is refused in a team they are
//     not in;
//   - a 1001-character note, an empty one and a blank one are InvalidArgument.
func TestRestockNotes_ThroughTheInterceptor(t *testing.T) {
	db := san_testdb.DB(t)
	svc := nsService(t, db, &sentEvents{})
	r := nsRaise(t, svc, "")

	const (
		sOwner, sAdmin, sCS    uint64 = 71, 72, 73
		wOwner, wAdmin, wStaff uint64 = 74, 75, 76
		monitor, otherSelling  uint64 = 77, 78
		otherKeeper            uint64 = 79
		root, administrator    uint64 = 80, 81
		otherSellingTeam       uint64 = 3
		otherWarehouseTeam            = arrOtherHouse
		sellingTeam, warehouse        = arrSellingTeam, arrWarehouse

		okay, denied, notFound, invalid = "ok", "denied", "not found", "invalid"
	)

	access := rnAccess{
		roles: map[[2]uint64]access_interceptors.Access{
			{sOwner, sellingTeam}:             {Role: role_basev1.Role_ROLE_SELLING_OWNER},
			{sAdmin, sellingTeam}:             {Role: role_basev1.Role_ROLE_SELLING_ADMIN},
			{sCS, sellingTeam}:                {Role: role_basev1.Role_ROLE_SELLING_CS},
			{wOwner, warehouse}:               {Role: role_basev1.Role_ROLE_WAREHOUSE_OWNER},
			{wAdmin, warehouse}:               {Role: role_basev1.Role_ROLE_WAREHOUSE_ADMIN},
			{wStaff, warehouse}:               {Role: role_basev1.Role_ROLE_WAREHOUSE_STAFF},
			{monitor, sellingTeam}:            {AdminTeamRole: role_basev1.Role_ROLE_ADMIN_OWNER},
			{monitor, warehouse}:              {AdminTeamRole: role_basev1.Role_ROLE_ADMIN_OWNER},
			{otherSelling, otherSellingTeam}:  {Role: role_basev1.Role_ROLE_SELLING_OWNER},
			{otherKeeper, otherWarehouseTeam}: {Role: role_basev1.Role_ROLE_WAREHOUSE_STAFF},
		},
		roots: map[uint64]role_basev1.Role{root: role_basev1.Role_ROLE_ROOT, administrator: role_basev1.Role_ROLE_ADMINISTRATOR},
	}

	signer := san_auth.NewSigner("restock-notes-test", time.Hour)
	chain := connect.WithInterceptors(
		validate.NewInterceptor(),
		access_interceptors.NewInterceptor(signer, access, access_interceptors.WithTeamKinds(everyTeamMonitorable{})),
	)

	mux := http.NewServeMux()
	san_grpc.Register(mux, inventory_service.NewRegister(mux, svc, chain))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	client := inventoryv1connect.NewRestockRequestServiceClient(server.Client(), server.URL)

	signed := func(user uint64, req interface{ Header() http.Header }) {
		t.Helper()

		token, err := signer.Sign(&role_basev1.Identity{
			IdentityId:   user,
			Username:     fmt.Sprintf("u%d", user),
			IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
		}, time.Now())
		if err != nil {
			t.Fatal(err)
		}

		req.Header().Set("Authorization", "Bearer "+token)
	}

	outcome := func(err error) string {
		switch connect.CodeOf(err) {
		case connect.CodePermissionDenied:
			return denied
		case connect.CodeNotFound:
			return notFound
		case connect.CodeInvalidArgument:
			return invalid
		}

		if err != nil {
			return err.Error()
		}

		return okay
	}

	add := func(user, team uint64, note string) (string, *inventoryv1.RestockNote) {
		req := connect.NewRequest(&inventoryv1.RestockRequestNoteAddRequest{TeamId: team, RequestId: r.GetId(), Note: note})
		signed(user, req)

		resp, err := client.RestockRequestNoteAdd(context.Background(), req)
		if err != nil {
			return outcome(err), nil
		}

		return okay, resp.Msg.GetNote()
	}

	list := func(user, team uint64) string {
		req := connect.NewRequest(&inventoryv1.RestockRequestNoteListRequest{
			TeamId: team, RequestId: r.GetId(), Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
		})
		signed(user, req)

		_, err := client.RestockRequestNoteList(context.Background(), req)

		return outcome(err)
	}

	selling, house := inventoryv1.RestockNoteSide_RESTOCK_NOTE_SIDE_SELLING, inventoryv1.RestockNoteSide_RESTOCK_NOTE_SIDE_WAREHOUSE
	none := inventoryv1.RestockNoteSide_RESTOCK_NOTE_SIDE_UNSPECIFIED

	cases := []struct {
		name     string
		user     uint64
		team     uint64
		add      string
		side     inventoryv1.RestockNoteSide
		override bool
		list     string
	}{
		{"selling Owner", sOwner, sellingTeam, okay, selling, false, okay},
		{"selling Admin", sAdmin, sellingTeam, okay, selling, false, okay},
		{"selling CS", sCS, sellingTeam, okay, selling, false, okay},
		{"selling Owner in the warehouse", sOwner, warehouse, denied, none, false, denied},
		{"warehouse Owner", wOwner, warehouse, okay, house, false, okay},
		{"warehouse Admin", wAdmin, warehouse, okay, house, false, okay},
		{"warehouse Staff", wStaff, warehouse, okay, house, false, okay},
		{"warehouse Staff in the selling team", wStaff, sellingTeam, denied, none, false, denied},
		{"Root in the selling team", root, sellingTeam, okay, selling, true, okay},
		{"Root in the warehouse", root, warehouse, okay, house, true, okay},
		{"Administrator in the selling team", administrator, sellingTeam, okay, selling, true, okay},
		{"Administrator in the warehouse", administrator, warehouse, okay, house, true, okay},
		{"monitor on the selling team", monitor, sellingTeam, denied, none, false, okay},
		{"monitor on the warehouse", monitor, warehouse, denied, none, false, okay},
		{"an unrelated selling team's Owner", otherSelling, otherSellingTeam, notFound, none, false, notFound},
		{"an unrelated warehouse's Staff", otherKeeper, otherWarehouseTeam, notFound, none, false, notFound},
		{"an unrelated selling team's Owner in the selling team", otherSelling, sellingTeam, denied, none, false, denied},
	}

	for _, c := range cases {
		got, n := add(c.user, c.team, "catatan "+c.name)
		if got != c.add {
			t.Errorf("%s adding: %s, want %s", c.name, got, c.add)

			continue
		}

		if got == okay && (n.GetSide() != c.side || n.GetIsOverride() != c.override || n.GetCreatedByUserId() != c.user) {
			t.Errorf("%s's note reads %+v, want side %v, override %v, by %d", c.name, n, c.side, c.override, c.user)
		}

		if got := list(c.user, c.team); got != c.list {
			t.Errorf("%s reading: %s, want %s", c.name, got, c.list)
		}
	}

	for _, bad := range []string{"", "   ", strings.Repeat("a", 1001)} {
		if got, _ := add(sOwner, sellingTeam, bad); got != invalid {
			t.Errorf("a %d-character note %q…: %s, want %s", len(bad), bad[:min(len(bad), 5)], got, invalid)
		}
	}

	if got, _ := add(sOwner, sellingTeam, strings.Repeat("a", 1000)); got != okay {
		t.Errorf("a 1000-character note: %s, want %s", got, okay)
	}
}
