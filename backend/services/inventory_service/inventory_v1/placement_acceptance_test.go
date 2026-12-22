package inventory_v1_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"slices"
	"sort"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"google.golang.org/protobuf/proto"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE RACK LIST'S `unittest` ACCEPTANCE GIVENS ON WHO SETS RACKS UP — docs/acceptances/inventory/placement.md, one test
// per id (TestPlacementAcceptance_<id>_…), one subtest per role.
//
// The WHEN is called as the app serves it: inventory's register behind the validator and the REAL access interceptor,
// the caller's role resolved in their own warehouse — so a role's run proves the request_policy (rack.proto: RackCreate,
// RackUpdate and RackDelete are root, the administrator, the warehouse owner and admin) as well as the handler's answer.
// The file's lead: an owner and an admin set racks up; every member, staff included, reads them and moves goods.

// THE SEED: Warehouse 1 (owner, admin, staff) with Rack 1, Rack 2 and Rack 3, empty. Ids far from every other test's.
const (
	plaWarehouse1 uint64 = 9_501
)

var plaRoles = []role_basev1.Role{
	role_basev1.Role_ROLE_WAREHOUSE_OWNER,
	role_basev1.Role_ROLE_WAREHOUSE_ADMIN,
	role_basev1.Role_ROLE_WAREHOUSE_STAFF,
}

// plaPerson is the seed person holding a role in Warehouse 1 — one per role.
func plaPerson(role role_basev1.Role) uint64 {
	return 9_520 + uint64(role)
}

// plaSeedRoles is the access interceptor's role lookup over the seed: each person holds their one role in Warehouse 1,
// and none anywhere else.
type plaSeedRoles struct{}

func (plaSeedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range plaRoles {
		if plaPerson(role) == user && team == plaWarehouse1 {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (plaSeedRoles) Invalidate(context.Context, uint64) error { return nil }

// plaWorld is one role's run: the seed in its own database, the app's handler chain, and that role's bearer.
type plaWorld struct {
	db     *gorm.DB
	svc    *inventory_v1.Service
	client inventoryv1connect.RackServiceClient
	token  string
	racks  map[string]uint64 // seed name → id
}

func plaSeed(t *testing.T, role role_basev1.Role) *plaWorld {
	t.Helper()

	db := san_testdb.DB(t)
	svc := newService(t, db)

	w := &plaWorld{db: db, svc: svc, racks: map[string]uint64{}}
	for i, name := range []string{"Rack 1", "Rack 2", "Rack 3"} {
		w.racks[name] = insertRack(t, db, plaWarehouse1, fmt.Sprintf("a-01-%d", i+5))
	}

	signer := san_auth.NewSigner("placement-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, plaSeedRoles{}))

	mux := http.NewServeMux()
	san_grpc.Register(mux, inventory_service.NewRegister(mux, svc, chain))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.client = inventoryv1connect.NewRackServiceClient(server.Client(), server.URL)

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   plaPerson(role),
		Username:     fmt.Sprintf("seed-%d", plaPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	w.token = token

	return w
}

// plaCall is an RPC as the app serves it, called by the role's person.
func plaCall[Req, Res any](
	w *plaWorld,
	rpc func(context.Context, *connect.Request[Req]) (*connect.Response[Res], error),
	msg *Req,
) (*Res, error) {
	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+w.token)

	resp, err := rpc(context.Background(), req)
	if err != nil {
		return nil, err
	}

	return resp.Msg, nil
}

// liveRacks is how many live racks of Warehouse 1 carry this code.
func (w *plaWorld) liveRacks(t *testing.T, code string) int64 {
	t.Helper()

	var n int64

	err := w.db.
		Model(&inventory_service_models.Rack{}).
		Where("warehouse_id = ? AND code = ? AND deleted_at IS NULL", plaWarehouse1, code).
		Count(&n).
		Error
	if err != nil {
		t.Fatalf("count racks %q: %v", code, err)
	}

	return n
}

// 10 — warehouse:staff wants to set up the racks (code "A-01-2"), calls RackCreate → cannot create rack. Beside it, the
// roles the file lets set racks up (1, 3: the owner and the admin) create the same rack.
func TestPlacementAcceptance_10_StaffCannotCreateRack(t *testing.T) {
	for _, role := range plaRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := plaSeed(t, role)

			got, err := plaCall(w, w.client.RackCreate, &inventoryv1.RackCreateRequest{TeamId: plaWarehouse1, Code: "A-01-2"})

			if role == role_basev1.Role_ROLE_WAREHOUSE_STAFF {
				if connect.CodeOf(err) != connect.CodePermissionDenied {
					t.Fatalf("staff's RackCreate answered %v, want permission_denied", err)
				}

				if n := w.liveRacks(t, "a-01-2"); n != 0 {
					t.Errorf("the refused create left %d racks coded a-01-2, want 0", n)
				}

				return
			}

			if err != nil {
				t.Fatalf("%s's RackCreate: %v", role, err)
			}

			if got.GetRack().GetCode() != "a-01-2" || w.liveRacks(t, "a-01-2") != 1 {
				t.Errorf("%s's RackCreate: rack %q, %d live — want a-01-2, 1", role, got.GetRack().GetCode(), w.liveRacks(t, "a-01-2"))
			}
		})
	}
}

// THE SERVER SIDE OF 9 (a `frontend` given — its stories are pages/racks/stories/Roles.stories.tsx): the screen hides a
// row's Edit and Delete from staff because RackUpdate and RackDelete refuse them too; the owner and the admin keep both.
// Staff still READ the list (13: every member).
func TestRackPolicy_StaffCannotEditOrDeleteARack(t *testing.T) {
	for _, role := range plaRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := plaSeed(t, role)
			rack1 := w.racks["Rack 1"]

			list, err := plaCall(w, w.client.RackList, &inventoryv1.RackListRequest{TeamId: plaWarehouse1, Page: page1()})
			if err != nil {
				t.Fatalf("%s's RackList: %v", role, err)
			}

			if len(list.GetIds()) != 3 {
				t.Errorf("%s's RackList: %d racks, want the seed's 3", role, len(list.GetIds()))
			}

			_, editErr := plaCall(w, w.client.RackUpdate, &inventoryv1.RackUpdateRequest{
				TeamId: plaWarehouse1, RackId: rack1, Name: proto.String("Aisle A bawah"),
			})
			_, deleteErr := plaCall(w, w.client.RackDelete, &inventoryv1.RackDeleteRequest{TeamId: plaWarehouse1, RackId: rack1})

			if role == role_basev1.Role_ROLE_WAREHOUSE_STAFF {
				if connect.CodeOf(editErr) != connect.CodePermissionDenied {
					t.Errorf("staff's RackUpdate answered %v, want permission_denied", editErr)
				}

				if connect.CodeOf(deleteErr) != connect.CodePermissionDenied {
					t.Errorf("staff's RackDelete answered %v, want permission_denied", deleteErr)
				}

				if n := w.liveRacks(t, "a-01-5"); n != 1 {
					t.Errorf("after staff's refused delete Rack 1 has %d live rows, want 1", n)
				}

				return
			}

			if editErr != nil {
				t.Errorf("%s's RackUpdate: %v", role, editErr)
			}

			if deleteErr != nil {
				t.Errorf("%s's RackDelete of the empty Rack 1: %v", role, deleteErr)
			}
		})
	}
}

// ── #196: the rest of placement.md's `unittest` givens — racks (3, 6, 7, 8, 13) and a rack (16, 18, 19, 20, 21, 23) ──
//
// The same world: the WHEN as each role of the given, through the validator and the real interceptor; the given's setup
// (goods received onto a rack, a count started, an order's take) made in-process as the earlier steps of the story.

// plaSetUp is the two roles the file lets set racks up (rack.proto: RackCreate / RackDelete are the owner and admin's).
var plaSetUp = []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER, role_basev1.Role_ROLE_WAREHOUSE_ADMIN}

const (
	plaProduct1 uint64 = 9_531
	plaProduct2 uint64 = 9_532
)

// plaEach runs a given once per role, each in a database of its own.
func plaEach(t *testing.T, roles []role_basev1.Role, run func(t *testing.T, w *plaWorld, role role_basev1.Role)) {
	t.Helper()

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			run(t, plaSeed(t, role), role)
		})
	}
}

// plaOn puts `qty` of a product on a seed rack — a restock received onto it, as goods really come in.
func (w *plaWorld) plaOn(t *testing.T, product uint64, rack string, qty int64) {
	t.Helper()

	receiveOn(t, w.svc, ctxUser(1), plaWarehouse1, product, w.racks[rack], qty)
}

// plaCount starts a stock count of a seed rack, by Warehouse 1's admin.
func (w *plaWorld) plaCount(t *testing.T, rack string) *inventoryv1.OpnameSession {
	t.Helper()

	admin := ctxAs(plaPerson(role_basev1.Role_ROLE_WAREHOUSE_ADMIN), plaWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_ADMIN)

	res, err := w.svc.OpnameSessionCreate(admin, connect.NewRequest(&inventoryv1.OpnameSessionCreateRequest{
		TeamId: plaWarehouse1, Plan: inventoryv1.OpnamePlan_OPNAME_PLAN_PLACEMENT, FilterPlacementId: w.racks[rack],
	}))
	if err != nil {
		t.Fatalf("start the count of %s: %v", rack, err)
	}

	return res.Msg.GetSession()
}

// plaOnRack is the units of a product on a seed rack.
func (w *plaWorld) plaOnRack(t *testing.T, product uint64, rack string) int64 {
	t.Helper()

	var n int64

	err := w.db.Raw(`SELECT COALESCE(SUM(stock_count), 0) FROM product_placements WHERE placement_id = ? AND product_id = ?`,
		w.racks[rack], product).Scan(&n).Error
	if err != nil {
		t.Fatalf("read %s: %v", rack, err)
	}

	return n
}

// plaBatches is a product's ready stock in Warehouse 1 and its value — the sum of its batches.
func (w *plaWorld) plaBatches(t *testing.T, product uint64) (count int64, value float64) {
	t.Helper()

	var row struct {
		N int64
		V float64
	}

	err := w.db.Raw(`SELECT COALESCE(SUM(stock_count), 0) AS n, COALESCE(SUM(stock_count * price_unit), 0) AS v
		FROM batches WHERE warehouse_id = ? AND product_id = ?`, plaWarehouse1, product).Scan(&row).Error
	if err != nil {
		t.Fatalf("read the batches: %v", err)
	}

	return row.N, row.V
}

// plaHistory is a seed rack's history as the role reads it, oldest first.
func (w *plaWorld) plaHistory(t *testing.T, rack string) []*inventoryv1.StockMovement {
	t.Helper()

	res, err := plaCall(w, w.client.RackHistory, &inventoryv1.RackHistoryRequest{
		TeamId: plaWarehouse1, Filter: &inventoryv1.RackHistoryFilter{RackId: w.racks[rack]}, Page: page1(),
	})
	if err != nil {
		t.Fatalf("RackHistory of %s: %v", rack, err)
	}

	rows := rackHistoryRows(res)
	sort.Slice(rows, func(i, j int) bool { return rows[i].GetId() < rows[j].GetId() })

	return rows
}

func plaRefused(t *testing.T, what string, err error, want string) {
	t.Helper()

	if err == nil || connect.CodeOf(err) == connect.CodePermissionDenied {
		t.Fatalf("%s answered %v, want refused by the handler", what, err)
	}

	if !strings.Contains(err.Error(), want) {
		t.Fatalf("%s: message %q, want it to say %q", what, err.Error(), want)
	}
}

// 3 — warehouse:owner warehouse:admin set up the racks with a code Rack 1 already uses, call RackCreate → cannot create
// rack · message says the code already exists.
func TestPlacementAcceptance_3_ATakenCodeIsRefused(t *testing.T) {
	plaEach(t, plaSetUp, func(t *testing.T, w *plaWorld, role role_basev1.Role) {
		_, err := plaCall(w, w.client.RackCreate, &inventoryv1.RackCreateRequest{TeamId: plaWarehouse1, Code: "A-01-5"})

		// The refusal is the unique index's — it aborts the test's one transaction, so nothing is read after it.
		plaRefused(t, role.String()+"'s RackCreate of Rack 1's code", err, "already exists")
	})
}

// 6 — warehouse:owner warehouse:admin delete the empty Rack 1, call RackDelete → its code can be used again.
func TestPlacementAcceptance_6_ADeletedRacksCodeIsFree(t *testing.T) {
	plaEach(t, plaSetUp, func(t *testing.T, w *plaWorld, role role_basev1.Role) {
		_, err := plaCall(w, w.client.RackDelete, &inventoryv1.RackDeleteRequest{TeamId: plaWarehouse1, RackId: w.racks["Rack 1"]})
		if err != nil {
			t.Fatalf("%s's RackDelete of the empty Rack 1: %v", role, err)
		}

		_, err = plaCall(w, w.client.RackCreate, &inventoryv1.RackCreateRequest{TeamId: plaWarehouse1, Code: "A-01-5"})
		if err != nil {
			t.Fatalf("%s's RackCreate with the deleted Rack 1's code: %v, want it free again", role, err)
		}

		if n := w.liveRacks(t, "a-01-5"); n != 1 {
			t.Errorf("%d live racks coded a-01-5, want the new one", n)
		}
	})
}

// 7 — warehouse:owner warehouse:admin delete Rack 1 holding 5 of Product 1, call RackDelete → delete refused, message says
// to move the stock off first.
func TestPlacementAcceptance_7_ARackHoldingStockIsNotDeleted(t *testing.T) {
	plaEach(t, plaSetUp, func(t *testing.T, w *plaWorld, role role_basev1.Role) {
		w.plaOn(t, plaProduct1, "Rack 1", 5)

		_, err := plaCall(w, w.client.RackDelete, &inventoryv1.RackDeleteRequest{TeamId: plaWarehouse1, RackId: w.racks["Rack 1"]})

		plaRefused(t, role.String()+"'s RackDelete of Rack 1 holding 5", err, "move it off the rack first")

		if n := w.liveRacks(t, "a-01-5"); n != 1 || w.plaOnRack(t, plaProduct1, "Rack 1") != 5 {
			t.Errorf("after the refusal Rack 1 has %d live rows and %d units, want 1 and 5", n, w.plaOnRack(t, plaProduct1, "Rack 1"))
		}
	})
}

// 8 — warehouse:owner warehouse:admin delete Rack 1 while a stock count runs on it, call RackDelete → delete refused. The
// rack holds goods too, so the refusal is pinned to the count: its message names count #<id>.
func TestPlacementAcceptance_8_ACountedRackIsNotDeleted(t *testing.T) {
	plaEach(t, plaSetUp, func(t *testing.T, w *plaWorld, role role_basev1.Role) {
		w.plaOn(t, plaProduct1, "Rack 1", 2)
		session := w.plaCount(t, "Rack 1")

		_, err := plaCall(w, w.client.RackDelete, &inventoryv1.RackDeleteRequest{TeamId: plaWarehouse1, RackId: w.racks["Rack 1"]})

		plaRefused(t, role.String()+"'s RackDelete of the counted Rack 1", err, fmt.Sprintf("count #%d", session.GetId()))

		if n := w.liveRacks(t, "a-01-5"); n != 1 {
			t.Errorf("Rack 1 has %d live rows after the refusal, want 1", n)
		}
	})
}

// 13 — warehouse:all list the racks, filter search: a-01, call RackList → only matching racks listed. B-02-1 is added
// beside the seed's three a-01 racks.
func TestPlacementAcceptance_13_TheSearchListsOnlyMatchingRacks(t *testing.T) {
	plaEach(t, plaRoles, func(t *testing.T, w *plaWorld, role role_basev1.Role) {
		other := insertRack(t, w.db, plaWarehouse1, "b-02-1")

		res, err := plaCall(w, w.client.RackList, &inventoryv1.RackListRequest{
			TeamId: plaWarehouse1, Filter: &inventoryv1.RackListFilter{Q: "a-01"}, Page: page1(),
		})
		if err != nil {
			t.Fatalf("%s's RackList: %v", role, err)
		}

		got := res.GetIds()
		want := []uint64{w.racks["Rack 1"], w.racks["Rack 2"], w.racks["Rack 3"]}

		if len(got) != len(want) || slices.Contains(got, other) {
			t.Fatalf("%s's search a-01 listed %v, want the three a-01 racks %v and not B-02-1 (%d)", role, got, want, other)
		}

		for _, id := range want {
			if !slices.Contains(got, id) {
				t.Errorf("%s's search a-01 left out rack %d", role, id)
			}
		}
	})
}

// 16 — warehouse:all read a rack's history: a restock of 10 of Product 1 accepted onto Rack 1, 3 moved to Rack 2, 1 given
// as a sample, call RackHistory → each shown in its history with the change and what is on the shelf after.
func TestPlacementAcceptance_16_EachMoveIsInTheRacksHistory(t *testing.T) {
	plaEach(t, plaRoles, func(t *testing.T, w *plaWorld, role role_basev1.Role) {
		w.plaOn(t, plaProduct1, "Rack 1", 10)

		staff := ctxAs(plaPerson(role_basev1.Role_ROLE_WAREHOUSE_STAFF), plaWarehouse1, role_basev1.Role_ROLE_WAREHOUSE_STAFF)

		_, err := w.svc.RackMove(staff, connect.NewRequest(&inventoryv1.RackMoveRequest{
			TeamId: plaWarehouse1, FromRackId: w.racks["Rack 1"],
			Lines: []*inventoryv1.RackMoveLine{{ProductId: plaProduct1, Quantity: 3, ToRackId: w.racks["Rack 2"]}},
		}))
		if err == nil {
			_, err = w.svc.RackSample(staff, connect.NewRequest(&inventoryv1.RackSampleRequest{
				TeamId: plaWarehouse1, RackId: w.racks["Rack 1"], Recipient: "Pak Budi",
				Lines: []*inventoryv1.RackSampleLine{{ProductId: plaProduct1, Quantity: 1}},
			}))
		}

		if err != nil {
			t.Fatalf("the given's move and sample: %v", err)
		}

		type step struct{ delta, balance int64 }

		var rack1 []step
		for _, m := range w.plaHistory(t, "Rack 1") {
			rack1 = append(rack1, step{m.GetDelta(), m.GetBalance()})
		}

		if want := []step{{10, 10}, {-3, 7}, {-1, 6}}; !slices.Equal(rack1, want) {
			t.Errorf("%s reads Rack 1's history as %v, want %v — the accept, the move, the sample", role, rack1, want)
		}

		var rack2 []step
		for _, m := range w.plaHistory(t, "Rack 2") {
			rack2 = append(rack2, step{m.GetDelta(), m.GetBalance()})
		}

		if want := []step{{3, 3}}; !slices.Equal(rack2, want) {
			t.Errorf("%s reads Rack 2's history as %v, want %v — the move in", role, rack2, want)
		}
	})
}

// 18 — warehouse:all tidy the racks: 4 of Product 1 on Rack 1, all to Rack 2, call RackMove → batches and value unchanged
// · move in both racks' history with who moved it.
func TestPlacementAcceptance_18_AMoveKeepsTheBatchesAndNamesTheMover(t *testing.T) {
	plaEach(t, plaRoles, func(t *testing.T, w *plaWorld, role role_basev1.Role) {
		w.plaOn(t, plaProduct1, "Rack 1", 4)
		count, value := w.plaBatches(t, plaProduct1)

		_, err := plaCall(w, w.client.RackMove, &inventoryv1.RackMoveRequest{
			TeamId: plaWarehouse1, FromRackId: w.racks["Rack 1"],
			Lines: []*inventoryv1.RackMoveLine{{ProductId: plaProduct1, Quantity: 4, ToRackId: w.racks["Rack 2"]}},
		})
		if err != nil {
			t.Fatalf("%s's RackMove: %v", role, err)
		}

		if c, v := w.plaBatches(t, plaProduct1); c != count || v != value {
			t.Errorf("batches went %d units Rp %v → %d units Rp %v, want unchanged", count, value, c, v)
		}

		for rack, delta := range map[string]int64{"Rack 1": -4, "Rack 2": 4} {
			rows := w.plaHistory(t, rack)
			last := rows[len(rows)-1]

			if last.GetDelta() != delta || last.GetActorUserId() != plaPerson(role) {
				t.Errorf("%s's last history row: %+d by %d, want %+d by %s (%d)", rack, last.GetDelta(), last.GetActorUserId(), delta, role, plaPerson(role))
			}
		}
	})
}

// 19 — warehouse:all tidy the racks: 6 of Product 1 on Rack 1, 4 to Rack 2 and 2 to Rack 3, call RackMove → Rack 2 +4,
// Rack 3 +2.
func TestPlacementAcceptance_19_OneMoveToTwoRacks(t *testing.T) {
	plaEach(t, plaRoles, func(t *testing.T, w *plaWorld, role role_basev1.Role) {
		w.plaOn(t, plaProduct1, "Rack 1", 6)

		_, err := plaCall(w, w.client.RackMove, &inventoryv1.RackMoveRequest{
			TeamId: plaWarehouse1, FromRackId: w.racks["Rack 1"],
			Lines: []*inventoryv1.RackMoveLine{
				{ProductId: plaProduct1, Quantity: 4, ToRackId: w.racks["Rack 2"]},
				{ProductId: plaProduct1, Quantity: 2, ToRackId: w.racks["Rack 3"]},
			},
		})
		if err != nil {
			t.Fatalf("%s's RackMove: %v", role, err)
		}

		got := [3]int64{w.plaOnRack(t, plaProduct1, "Rack 1"), w.plaOnRack(t, plaProduct1, "Rack 2"), w.plaOnRack(t, plaProduct1, "Rack 3")}
		if got != [3]int64{0, 4, 2} {
			t.Errorf("Rack 1 / 2 / 3 hold %v after the move, want [0 4 2]", got)
		}
	})
}

// 20 — warehouse:all move Product 1 off Rack 1 while a stock count runs on it, call RackMove → move refused, message says
// it is being counted.
func TestPlacementAcceptance_20_ACountedRackRefusesTheMove(t *testing.T) {
	plaEach(t, plaRoles, func(t *testing.T, w *plaWorld, role role_basev1.Role) {
		w.plaOn(t, plaProduct1, "Rack 1", 3)
		w.plaCount(t, "Rack 1")

		_, err := plaCall(w, w.client.RackMove, &inventoryv1.RackMoveRequest{
			TeamId: plaWarehouse1, FromRackId: w.racks["Rack 1"],
			Lines: []*inventoryv1.RackMoveLine{{ProductId: plaProduct1, Quantity: 1, ToRackId: w.racks["Rack 2"]}},
		})

		plaRefused(t, role.String()+"'s RackMove off the counted Rack 1", err, "being counted")

		if code := connect.CodeOf(err); code != connect.CodeFailedPrecondition {
			t.Errorf("%s's refused move is %v, want failed_precondition — the count holds the rack", role, code)
		}
		wantCase(t, err, "stock_on_opname")

		if got := w.plaOnRack(t, plaProduct1, "Rack 1"); got != 3 {
			t.Errorf("Rack 1 holds %d after the refused move, want 3", got)
		}
	})
}

// 21 — warehouse:all move 3 of Product 1 and 2 of Product 2 from Rack 1 to Rack 2, while an order takes 1 of Product 2
// with the dialog open, call RackMove → nothing moved, both stay on the rack.
func TestPlacementAcceptance_21_AShortLineMovesNothing(t *testing.T) {
	plaEach(t, plaRoles, func(t *testing.T, w *plaWorld, role role_basev1.Role) {
		w.plaOn(t, plaProduct1, "Rack 1", 3)
		w.plaOn(t, plaProduct2, "Rack 1", 2)

		_, err := w.svc.OrderTransactionCreate(ctxUser(8), connect.NewRequest(&inventoryv1.OrderTransactionCreateRequest{
			TeamId: seedOwner, IdempotencyKey: "pla-21-take", WarehouseId: plaWarehouse1,
			Lines: []*inventoryv1.OrderTransactionLine{{ProductId: plaProduct2, Quantity: 1}},
		}))
		if err != nil {
			t.Fatalf("the order's take of 1 Product 2: %v", err)
		}

		_, err = plaCall(w, w.client.RackMove, &inventoryv1.RackMoveRequest{
			TeamId: plaWarehouse1, FromRackId: w.racks["Rack 1"],
			Lines: []*inventoryv1.RackMoveLine{
				{ProductId: plaProduct1, Quantity: 3, ToRackId: w.racks["Rack 2"]},
				{ProductId: plaProduct2, Quantity: 2, ToRackId: w.racks["Rack 2"]},
			},
		})
		if err == nil || connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("%s's RackMove of 2 Product 2 with 1 left: %v, want refused", role, err)
		}

		got := [4]int64{
			w.plaOnRack(t, plaProduct1, "Rack 1"), w.plaOnRack(t, plaProduct2, "Rack 1"),
			w.plaOnRack(t, plaProduct1, "Rack 2"), w.plaOnRack(t, plaProduct2, "Rack 2"),
		}
		if got != [4]int64{3, 1, 0, 0} {
			t.Errorf("Rack 1 (P1, P2) / Rack 2 (P1, P2) hold %v, want [3 1 0 0] — nothing moved", got)
		}
	})
}

// 23 — warehouse:all give 1 of Product 1 on Rack 1 (5 there) to Pak Budi as a sample, call RackSample → ready stock down
// by 1.
func TestPlacementAcceptance_23_ASampleTakesOneFromReady(t *testing.T) {
	plaEach(t, plaRoles, func(t *testing.T, w *plaWorld, role role_basev1.Role) {
		w.plaOn(t, plaProduct1, "Rack 1", 5)

		_, err := plaCall(w, w.client.RackSample, &inventoryv1.RackSampleRequest{
			TeamId: plaWarehouse1, RackId: w.racks["Rack 1"], Recipient: "Pak Budi",
			Lines: []*inventoryv1.RackSampleLine{{ProductId: plaProduct1, Quantity: 1}},
		})
		if err != nil {
			t.Fatalf("%s's RackSample: %v", role, err)
		}

		if ready, _ := w.plaBatches(t, plaProduct1); ready != 4 {
			t.Errorf("ready stock %d after the sample, want 4", ready)
		}
	})
}
