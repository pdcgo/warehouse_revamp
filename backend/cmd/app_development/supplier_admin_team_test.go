package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1/productv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1/supplierv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	product_v1 "github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_service_models"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	team_v1 "github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE ADMIN TEAM MANAGES EVERY SELLING TEAM'S SUPPLIERS — through the real server
// (docs/business/supplier/context_decision.md#the-admin-team-manages-every-teams-suppliers). The REAL access interceptor
// with the real team-type reader (teamKinds over seeded `teams` rows), protovalidate, and the REAL supplier, team,
// inventory and product handlers on one mux — so SupplierCreate's question to team_service rides the admin bearer as
// the page's would — role × RPC, each answer's DATA checked, not only its code:
//
//   - the admin team's Owner and Admin: the six writes land in ANY selling team, sent scoped to the team that keeps the
//     supplier; sent with their own team's id they find nothing to write (refused); never in a warehouse; every other
//     write (a product) still refused.
//   - the page's reads answer: the list (SupplierList EVERY_TEAM + SupplierGoods) from the admin team's OWN team; one
//     supplier's reads (detail, stores, products, by-ids) scoped to the team that keeps it, as a monitor.
//   - a selling Owner of ANOTHER team, the warehouse roles and the team's CS: refused, nothing written.
//   - Root and the root team's Administrator: unchanged — the bypass, as before.

const satSecret = "supplier-admin-team-secret"

// The people.
const (
	satRoot       uint64 = 1
	satAdmin      uint64 = 3
	satAdminOwner uint64 = 569_11
	satAdminAdmin uint64 = 569_12
	satOwnerA     uint64 = 569_21
	satAdminA     uint64 = 569_22
	satCSA        uint64 = 569_23
	satOwnerB     uint64 = 569_31
	satWhOwner    uint64 = 569_41
	satWhAdmin    uint64 = 569_42
	satWhStaff    uint64 = 569_43
)

type satTeams struct {
	sellingA, sellingB, warehouse, admin uint64
}

// satResolver is user_service's resolver for these people: Root and the Administrator hold their role in the root team
// alone; each member holds one role in one team; the admin team's two hold their role in the admin team, which is what
// AdminTeamRole carries for every team.
type satResolver struct {
	teams satTeams
}

func (r satResolver) Resolve(_ context.Context, userID, teamID uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{}

	switch userID {
	case satRoot:
		access.RootRole = role_basev1.Role_ROLE_ROOT
	case satAdmin:
		access.RootRole = role_basev1.Role_ROLE_ADMINISTRATOR
	case satAdminOwner:
		access.AdminTeamRole = role_basev1.Role_ROLE_ADMIN_OWNER
	case satAdminAdmin:
		access.AdminTeamRole = role_basev1.Role_ROLE_ADMIN_ADMINISTRATOR
	}

	if teamID == san_auth.RootTeamID || teamID == 0 {
		access.Role = access.RootRole
	}

	member := map[uint64]struct {
		team uint64
		role role_basev1.Role
	}{
		satAdminOwner: {r.teams.admin, role_basev1.Role_ROLE_ADMIN_OWNER},
		satAdminAdmin: {r.teams.admin, role_basev1.Role_ROLE_ADMIN_ADMINISTRATOR},
		satOwnerA:     {r.teams.sellingA, role_basev1.Role_ROLE_SELLING_OWNER},
		satAdminA:     {r.teams.sellingA, role_basev1.Role_ROLE_SELLING_ADMIN},
		satCSA:        {r.teams.sellingA, role_basev1.Role_ROLE_SELLING_CS},
		satOwnerB:     {r.teams.sellingB, role_basev1.Role_ROLE_SELLING_OWNER},
		satWhOwner:    {r.teams.warehouse, role_basev1.Role_ROLE_WAREHOUSE_OWNER},
		satWhAdmin:    {r.teams.warehouse, role_basev1.Role_ROLE_WAREHOUSE_ADMIN},
		satWhStaff:    {r.teams.warehouse, role_basev1.Role_ROLE_WAREHOUSE_STAFF},
	}[userID]

	if member.team != 0 && member.team == teamID {
		access.Role = member.role
	}

	return access, nil
}

func (satResolver) Invalidate(context.Context, uint64) error { return nil }

func satReq[T any](t *testing.T, userID uint64, msg *T) *connect.Request[T] {
	t.Helper()

	token, err := san_auth.NewSigner(satSecret, time.Hour).Sign(&role_basev1.Identity{
		IdentityId:   userID,
		Username:     "supplier-admin-team",
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	return req
}

type satWorld struct {
	db        *gorm.DB
	teams     satTeams
	suppliers supplierv1connect.SupplierServiceClient
	stores    supplierv1connect.SupplierChannelServiceClient
	inventory inventoryv1connect.InventoryServiceClient
	products  productv1connect.ProductServiceClient

	// supplierA is team A's supplier, with storeA; supplierB is team B's.
	supplierA, storeA, supplierB uint64
}

func satSetup(t *testing.T) *satWorld {
	t.Helper()

	db := san_testdb.DB(t)
	w := &satWorld{db: db}

	for i, kind := range []string{"selling", "selling", "warehouse", "admin"} {
		team := team_service_models.Team{Type: kind, Name: "supplier admin team " + kind, TeamCode: []string{"QSA", "QSB", "QSW", "QSD"}[i]}

		err := db.Create(&team).Error
		if err != nil {
			t.Fatalf("team %s: %v", kind, err)
		}

		switch i {
		case 0:
			w.teams.sellingA = team.ID
		case 1:
			w.teams.sellingB = team.ID
		case 2:
			w.teams.warehouse = team.ID
		case 3:
			w.teams.admin = team.ID
		}
	}

	supplierA := supplier_service_models.Supplier{TeamID: w.teams.sellingA, Name: "PT Sumber Makmur"}
	supplierB := supplier_service_models.Supplier{TeamID: w.teams.sellingB, Name: "CV Kancing Mas"}

	for _, s := range []*supplier_service_models.Supplier{&supplierA, &supplierB} {
		err := db.Create(s).Error
		if err != nil {
			t.Fatalf("supplier %s: %v", s.Name, err)
		}
	}

	storeA := supplier_service_models.SupplierChannel{SupplierID: supplierA.ID, ChannelType: "shopee", Name: "Sumber Makmur Store"}

	err := db.Create(&storeA).Error
	if err != nil {
		t.Fatalf("store: %v", err)
	}

	w.supplierA, w.storeA, w.supplierB = supplierA.ID, storeA.ID, supplierB.ID

	opts := connect.WithInterceptors(
		validate.NewInterceptor(),
		access_interceptors.NewInterceptor(san_auth.NewSigner(satSecret, time.Hour), satResolver{teams: w.teams},
			access_interceptors.WithTeamKinds(NewTeamKinds(db)),
		),
	)

	mux := http.NewServeMux()
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	inventory := inventory_v1.NewService(db, nil, nil, nil, nil, nil, nil, nil, nil, nil)
	products := product_v1.NewService(db, nil, nil, nil, nil, nil)
	teams := teamv1connect.NewTeamServiceClient(http.DefaultClient, server.URL)
	svc := supplier_v1.NewService(db, NewSupplierSellingTeams(teams), nil, NewSupplierGoodsReader(inventory, db), nil,
		NewSupplierProductCatalog(products))

	mux.Handle(supplierv1connect.NewSupplierServiceHandler(svc, opts))
	mux.Handle(supplierv1connect.NewSupplierChannelServiceHandler(svc, opts))
	mux.Handle(teamv1connect.NewTeamServiceHandler(team_v1.NewService(db, nil, nil), opts))
	mux.Handle(inventoryv1connect.NewInventoryServiceHandler(inventory, opts))
	mux.Handle(productv1connect.NewProductServiceHandler(products, opts))

	w.suppliers = supplierv1connect.NewSupplierServiceClient(http.DefaultClient, server.URL)
	w.stores = supplierv1connect.NewSupplierChannelServiceClient(http.DefaultClient, server.URL)
	w.inventory = inventoryv1connect.NewInventoryServiceClient(http.DefaultClient, server.URL)
	w.products = productv1connect.NewProductServiceClient(http.DefaultClient, server.URL)

	return w
}

// row reads a supplier as the table holds it.
func (w *satWorld) row(t *testing.T, id uint64) supplier_service_models.Supplier {
	t.Helper()

	var s supplier_service_models.Supplier

	err := w.db.Where("id = ?", id).Find(&s).Error
	if err != nil {
		t.Fatalf("reading supplier %d: %v", id, err)
	}

	return s
}

func (w *satWorld) store(t *testing.T, id uint64) supplier_service_models.SupplierChannel {
	t.Helper()

	var c supplier_service_models.SupplierChannel

	err := w.db.Where("id = ?", id).Find(&c).Error
	if err != nil {
		t.Fatalf("reading store %d: %v", id, err)
	}

	return c
}

func satName(name string) *string { return &name }

func satWho(person uint64) string {
	return map[uint64]string{
		satRoot: "Root", satAdmin: "the Administrator", satAdminOwner: "the admin team's Owner", satAdminAdmin: "the admin team's Admin",
	}[person]
}

// THE SIX WRITES LAND, for both admin roles, in ANY selling team — each sent scoped to the team that keeps the supplier,
// as the page sends them — and each lands in the table: a supplier added to the picked team, renamed, a store added,
// renamed and deleted, the supplier deleted (soft).
func TestSupplierAdminTeam_TheSixWritesLandInAnySellingTeam(t *testing.T) {
	ctx := context.Background()

	for _, person := range []uint64{satAdminOwner, satAdminAdmin} {
		t.Run(satWho(person), func(t *testing.T) {
			satSixWrites(t, ctx, person)
		})
	}
}

// satSixWrites runs the six writes as `person` in both selling teams, on a world of its own: two san_testdb txs open at
// once would insert the same team codes and the second would wait on the first's unique index until the test ends.
func satSixWrites(t *testing.T, ctx context.Context, person uint64) {
	t.Helper()

	{
		w := satSetup(t)

		for _, team := range []uint64{w.teams.sellingA, w.teams.sellingB} {
			created, err := w.suppliers.SupplierCreate(ctx, satReq(t, person, &supplierv1.SupplierCreateRequest{TeamId: team, Name: "Pemasok Baru"}))
			if err != nil {
				t.Fatalf("person %d · SupplierCreate in team %d: %v", person, team, err)
			}

			id := created.Msg.GetSupplier().GetId()
			if got := w.row(t, id); got.TeamID != team || got.Name != "Pemasok Baru" {
				t.Fatalf("person %d · SupplierCreate wrote %+v, want it kept by team %d", person, got, team)
			}

			_, err = w.suppliers.SupplierUpdate(ctx, satReq(t, person, &supplierv1.SupplierUpdateRequest{TeamId: team, SupplierId: id, Name: satName("Pemasok Diubah")}))
			if err != nil || w.row(t, id).Name != "Pemasok Diubah" || w.row(t, id).TeamID != team {
				t.Fatalf("person %d · SupplierUpdate: %v (row %+v), want renamed and still team %d's", person, err, w.row(t, id), team)
			}

			store, err := w.stores.SupplierChannelCreate(ctx, satReq(t, person, &supplierv1.SupplierChannelCreateRequest{
				TeamId: team, SupplierId: id, ChannelType: marketplacev1.Marketplace_MARKETPLACE_SHOPEE, Name: "Toko Baru",
			}))
			if err != nil {
				t.Fatalf("person %d · SupplierChannelCreate: %v", person, err)
			}

			storeID := store.Msg.GetChannel().GetId()
			if got := w.store(t, storeID); got.SupplierID != id || got.Name != "Toko Baru" {
				t.Fatalf("person %d · SupplierChannelCreate wrote %+v", person, got)
			}

			_, err = w.stores.SupplierChannelUpdate(ctx, satReq(t, person, &supplierv1.SupplierChannelUpdateRequest{TeamId: team, ChannelId: storeID, Name: satName("Toko Diubah")}))
			if err != nil || w.store(t, storeID).Name != "Toko Diubah" {
				t.Fatalf("person %d · SupplierChannelUpdate: %v (store %+v)", person, err, w.store(t, storeID))
			}

			_, err = w.stores.SupplierChannelDelete(ctx, satReq(t, person, &supplierv1.SupplierChannelDeleteRequest{TeamId: team, ChannelId: storeID}))
			if err != nil || w.store(t, storeID).DeletedAt == nil {
				t.Fatalf("person %d · SupplierChannelDelete: %v (store %+v), want it soft-deleted", person, err, w.store(t, storeID))
			}

			_, err = w.suppliers.SupplierDelete(ctx, satReq(t, person, &supplierv1.SupplierDeleteRequest{TeamId: team, SupplierId: id}))
			if err != nil || w.row(t, id).DeletedAt == nil {
				t.Fatalf("person %d · SupplierDelete: %v (row %+v), want it soft-deleted", person, err, w.row(t, id))
			}
		}
	}
}

// THE ARCHIVE'S FOUR LAND TOO (#571, a-supplier-and-its-store-can-be-archived — whichever of #569 / #571 landed second
// adds them to the exception): both admin roles archive and unarchive a store and a supplier of EITHER selling team,
// each sent scoped to the team that keeps it, and each flag moves in the table — the store's own, then the supplier's,
// which touches no store.
func TestSupplierAdminTeam_TheArchiveWritesLandInAnySellingTeam(t *testing.T) {
	ctx := context.Background()

	for _, person := range []uint64{satAdminOwner, satAdminAdmin} {
		t.Run(satWho(person), func(t *testing.T) {
			w := satSetup(t)

			_, err := w.stores.SupplierChannelArchive(ctx, satReq(t, person, &supplierv1.SupplierChannelArchiveRequest{TeamId: w.teams.sellingA, ChannelId: w.storeA}))
			if err != nil || !w.store(t, w.storeA).Archived {
				t.Fatalf("person %d · SupplierChannelArchive in team A: %v (store %+v), want it archived", person, err, w.store(t, w.storeA))
			}

			_, err = w.stores.SupplierChannelUnarchive(ctx, satReq(t, person, &supplierv1.SupplierChannelUnarchiveRequest{TeamId: w.teams.sellingA, ChannelId: w.storeA}))
			if err != nil || w.store(t, w.storeA).Archived {
				t.Fatalf("person %d · SupplierChannelUnarchive in team A: %v (store %+v), want it live", person, err, w.store(t, w.storeA))
			}

			for _, s := range []struct{ team, id uint64 }{{w.teams.sellingA, w.supplierA}, {w.teams.sellingB, w.supplierB}} {
				_, err = w.suppliers.SupplierArchive(ctx, satReq(t, person, &supplierv1.SupplierArchiveRequest{TeamId: s.team, SupplierId: s.id}))
				if err != nil || !w.row(t, s.id).Archived || w.row(t, s.id).TeamID != s.team {
					t.Fatalf("person %d · SupplierArchive in team %d: %v (row %+v), want it archived and still the team's", person, s.team, err, w.row(t, s.id))
				}

				if w.store(t, w.storeA).Archived {
					t.Fatalf("person %d · SupplierArchive moved a store's flag", person)
				}

				_, err = w.suppliers.SupplierUnarchive(ctx, satReq(t, person, &supplierv1.SupplierUnarchiveRequest{TeamId: s.team, SupplierId: s.id}))
				if err != nil || w.row(t, s.id).Archived {
					t.Fatalf("person %d · SupplierUnarchive in team %d: %v (row %+v), want it live", person, s.team, err, w.row(t, s.id))
				}
			}
		})
	}
}

// satRefusals sends the six writes — and the archive's four — on team A's supplier and store, scoped to `team`, and
// returns each one's error.
func (w *satWorld) satRefusals(t *testing.T, person, team uint64) map[string]error {
	t.Helper()

	ctx := context.Background()
	out := map[string]error{}

	_, out["SupplierCreate"] = w.suppliers.SupplierCreate(ctx, satReq(t, person, &supplierv1.SupplierCreateRequest{TeamId: team, Name: "Ditolak"}))
	_, out["SupplierUpdate"] = w.suppliers.SupplierUpdate(ctx, satReq(t, person, &supplierv1.SupplierUpdateRequest{TeamId: team, SupplierId: w.supplierA, Name: satName("Ditolak")}))
	_, out["SupplierChannelCreate"] = w.stores.SupplierChannelCreate(ctx, satReq(t, person, &supplierv1.SupplierChannelCreateRequest{
		TeamId: team, SupplierId: w.supplierA, ChannelType: marketplacev1.Marketplace_MARKETPLACE_SHOPEE, Name: "Ditolak",
	}))
	_, out["SupplierChannelUpdate"] = w.stores.SupplierChannelUpdate(ctx, satReq(t, person, &supplierv1.SupplierChannelUpdateRequest{TeamId: team, ChannelId: w.storeA, Name: satName("Ditolak")}))
	_, out["SupplierChannelArchive"] = w.stores.SupplierChannelArchive(ctx, satReq(t, person, &supplierv1.SupplierChannelArchiveRequest{TeamId: team, ChannelId: w.storeA}))
	_, out["SupplierChannelUnarchive"] = w.stores.SupplierChannelUnarchive(ctx, satReq(t, person, &supplierv1.SupplierChannelUnarchiveRequest{TeamId: team, ChannelId: w.storeA}))
	_, out["SupplierArchive"] = w.suppliers.SupplierArchive(ctx, satReq(t, person, &supplierv1.SupplierArchiveRequest{TeamId: team, SupplierId: w.supplierA}))
	_, out["SupplierUnarchive"] = w.suppliers.SupplierUnarchive(ctx, satReq(t, person, &supplierv1.SupplierUnarchiveRequest{TeamId: team, SupplierId: w.supplierA}))
	_, out["SupplierChannelDelete"] = w.stores.SupplierChannelDelete(ctx, satReq(t, person, &supplierv1.SupplierChannelDeleteRequest{TeamId: team, ChannelId: w.storeA}))
	_, out["SupplierDelete"] = w.suppliers.SupplierDelete(ctx, satReq(t, person, &supplierv1.SupplierDeleteRequest{TeamId: team, SupplierId: w.supplierA}))

	return out
}

// untouched asserts team A's supplier and store are as seeded, and no supplier named "Ditolak" was added anywhere.
func (w *satWorld) untouched(t *testing.T, who string) {
	t.Helper()

	s := w.row(t, w.supplierA)
	c := w.store(t, w.storeA)

	if s.Name != "PT Sumber Makmur" || s.DeletedAt != nil || s.Archived || c.Name != "Sumber Makmur Store" || c.DeletedAt != nil || c.Archived {
		t.Errorf("%s: team A's supplier or store changed — %+v · %+v", who, s, c)
	}

	var added int64

	err := w.db.Model(&supplier_service_models.Supplier{}).Where("name = ?", "Ditolak").Count(&added).Error
	if err != nil || added != 0 {
		t.Errorf("%s: %d refused suppliers were added (%v)", who, added, err)
	}

	err = w.db.Model(&supplier_service_models.SupplierChannel{}).Where("name = ?", "Ditolak").Count(&added).Error
	if err != nil || added != 0 {
		t.Errorf("%s: %d refused stores were added (%v)", who, added, err)
	}
}

// NOBODY ELSE WRITES TEAM A's SUPPLIER: a selling Owner of team B (scoped to A — refused; scoped to its own team — A's
// supplier is not there), the warehouse roles, A's own CS — and the admin team itself when it sends ITS OWN team's id
// (the page must scope the write to the team that keeps the supplier) or a warehouse's. Nothing is written.
func TestSupplierAdminTeam_NobodyElseAndNoOtherScopeWrites(t *testing.T) {
	w := satSetup(t)

	cases := []struct {
		who    string
		person uint64
		team   uint64
		code   connect.Code
	}{
		{"team B's Owner, scoped to A", satOwnerB, w.teams.sellingA, connect.CodePermissionDenied},
		{"a warehouse Owner, scoped to A", satWhOwner, w.teams.sellingA, connect.CodePermissionDenied},
		{"a warehouse Admin, scoped to A", satWhAdmin, w.teams.sellingA, connect.CodePermissionDenied},
		{"warehouse staff, scoped to A", satWhStaff, w.teams.sellingA, connect.CodePermissionDenied},
		{"A's CS", satCSA, w.teams.sellingA, connect.CodePermissionDenied},
		{"a warehouse Owner, in its own warehouse", satWhOwner, w.teams.warehouse, connect.CodePermissionDenied},
		{"the admin team's Owner, scoped to its own team", satAdminOwner, w.teams.admin, connect.CodePermissionDenied},
		{"the admin team's Admin, scoped to its own team", satAdminAdmin, w.teams.admin, connect.CodePermissionDenied},
		{"the admin team's Owner, scoped to a warehouse", satAdminOwner, w.teams.warehouse, connect.CodePermissionDenied},
		{"the admin team's Owner, scoped to the root team", satAdminOwner, san_auth.RootTeamID, connect.CodePermissionDenied},
	}

	for _, c := range cases {
		for rpc, err := range w.satRefusals(t, c.person, c.team) {
			if connect.CodeOf(err) != c.code {
				t.Errorf("%s · %s: %v, want %v", c.who, rpc, err, c.code)
			}
		}

		w.untouched(t, c.who)
	}

	// Team B's Owner in its OWN team: create is its right (a supplier of B — then removed from the check); A's supplier
	// and store are not B's, so every other write finds nothing.
	for rpc, err := range w.satRefusals(t, satOwnerB, w.teams.sellingB) {
		if rpc == "SupplierCreate" {
			continue
		}

		if connect.CodeOf(err) != connect.CodeNotFound {
			t.Errorf("team B's Owner in its own team · %s on A's supplier: %v, want NotFound", rpc, err)
		}
	}

	err := w.db.Where("name = ? AND team_id = ?", "Ditolak", w.teams.sellingB).Delete(&supplier_service_models.Supplier{}).Error
	if err != nil {
		t.Fatalf("removing B's own supplier: %v", err)
	}

	w.untouched(t, "team B's Owner in its own team")
}

// ⚠ EVERY OTHER WRITE STAYS REFUSED: the admin team, in the same selling team, writing a product — its policy opens
// nothing to the admin team, so the monitor's write is refused as it always was.
func TestSupplierAdminTeam_AProductWriteIsStillRefused(t *testing.T) {
	w := satSetup(t)

	for _, person := range []uint64{satAdminOwner, satAdminAdmin} {
		_, err := w.products.ProductUpdate(context.Background(), satReq(t, person, &productv1.ProductUpdateRequest{
			TeamId: w.teams.sellingA, ProductId: 1, Name: satName("Ditolak"),
		}))
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Errorf("person %d · ProductUpdate in a selling team: %v, want PermissionDenied", person, err)
		}
	}
}

// THE PAGE'S READS ANSWER for both admin roles: the list from the admin team's OWN team — every selling team's
// suppliers (EVERY_TEAM, its team filter too) and their Terjual / Siap (SupplierGoods) — and one supplier's reads
// scoped to the team that keeps it (detail, stores, products, by-ids), as a monitor. A detail sent with the admin
// team's own id is refused: one supplier's reads ride the keeping team's scope, as its writes do.
func TestSupplierAdminTeam_ThePagesReadsAnswer(t *testing.T) {
	ctx := context.Background()
	page := &commonv1.CommonPagination{Page: 1, Limit: 100}

	for _, person := range []uint64{satAdminOwner, satAdminAdmin} {
		t.Run(satWho(person), func(t *testing.T) {
			satPageReads(t, ctx, person, page)
		})
	}
}

func satPageReads(t *testing.T, ctx context.Context, person uint64, page *commonv1.CommonPagination) {
	t.Helper()

	{
		w := satSetup(t)

		list, err := w.suppliers.SupplierList(ctx, satReq(t, person, &supplierv1.SupplierListRequest{
			TeamId: w.teams.admin,
			Filter: &supplierv1.SupplierListFilter{Scope: supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_EVERY_TEAM},
			Page:   page,
		}))
		if err != nil {
			t.Fatalf("person %d · SupplierList EVERY_TEAM from its own team: %v", person, err)
		}

		if !slices.Contains(list.Msg.GetIds(), w.supplierA) || !slices.Contains(list.Msg.GetIds(), w.supplierB) {
			t.Errorf("person %d · SupplierList = %v, want both teams' suppliers (%d, %d)", person, list.Msg.GetIds(), w.supplierA, w.supplierB)
		}

		filtered, err := w.suppliers.SupplierList(ctx, satReq(t, person, &supplierv1.SupplierListRequest{
			TeamId: w.teams.admin,
			Filter: &supplierv1.SupplierListFilter{Scope: supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_EVERY_TEAM, OwnerTeamId: w.teams.sellingB},
			Page:   page,
		}))
		if err != nil || slices.Contains(filtered.Msg.GetIds(), w.supplierA) || !slices.Contains(filtered.Msg.GetIds(), w.supplierB) {
			t.Errorf("person %d · SupplierList filtered to team B: %v (%v), want B's supplier alone", person, filtered.Msg.GetIds(), err)
		}

		_, err = w.inventory.SupplierGoods(ctx, satReq(t, person, &inventoryv1.SupplierGoodsRequest{
			TeamId: w.teams.admin, SupplierIds: []uint64{w.supplierA, w.supplierB}, Group: inventoryv1.SupplierGoodsGroup_SUPPLIER_GOODS_GROUP_SUPPLIER,
		}))
		if err != nil {
			t.Errorf("person %d · SupplierGoods from its own team: %v", person, err)
		}

		detail, err := w.suppliers.SupplierDetail(ctx, satReq(t, person, &supplierv1.SupplierDetailRequest{TeamId: w.teams.sellingA, SupplierId: w.supplierA}))
		if err != nil || detail.Msg.GetSupplier().GetTeamId() != w.teams.sellingA {
			t.Errorf("person %d · SupplierDetail scoped to the keeping team: %v (%v)", person, detail, err)
		}

		stores, err := w.stores.SupplierChannelList(ctx, satReq(t, person, &supplierv1.SupplierChannelListRequest{
			TeamId: w.teams.sellingA, Filter: &supplierv1.SupplierChannelListFilter{SupplierId: w.supplierA}, Page: page,
		}))
		if err != nil || !slices.Contains(stores.Msg.GetIds(), w.storeA) {
			t.Errorf("person %d · SupplierChannelList: %v (%v), want store %d", person, stores, err, w.storeA)
		}

		_, err = w.stores.SupplierProductList(ctx, satReq(t, person, &supplierv1.SupplierProductListRequest{
			TeamId: w.teams.sellingA, Filter: &supplierv1.SupplierProductListFilter{SupplierId: w.supplierA}, Page: page,
		}))
		if err != nil {
			t.Errorf("person %d · SupplierProductList: %v", person, err)
		}

		_, err = w.suppliers.SupplierByIds(ctx, satReq(t, person, &supplierv1.SupplierByIdsRequest{
			TeamId: w.teams.sellingA, Filter: &supplierv1.SupplierByIdsFilter{Ids: []uint64{w.supplierA}},
		}))
		if err != nil {
			t.Errorf("person %d · SupplierByIds: %v", person, err)
		}

		_, err = w.stores.SupplierChannelByIds(ctx, satReq(t, person, &supplierv1.SupplierChannelByIdsRequest{TeamId: w.teams.sellingA, Ids: []uint64{w.storeA}}))
		if err != nil {
			t.Errorf("person %d · SupplierChannelByIds: %v", person, err)
		}

		_, err = w.suppliers.SupplierDetail(ctx, satReq(t, person, &supplierv1.SupplierDetailRequest{TeamId: w.teams.admin, SupplierId: w.supplierA}))
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Errorf("person %d · SupplierDetail sent with its own team's id: %v, want PermissionDenied", person, err)
		}
	}
}

// ROOT AND THE ADMINISTRATOR ARE UNCHANGED: from the root team the list reads every team's, and inside team A the six
// writes land through the bypass, as before this rung existed.
func TestSupplierAdminTeam_RootAndTheAdministratorAreUnchanged(t *testing.T) {
	ctx := context.Background()

	for _, person := range []uint64{satRoot, satAdmin} {
		t.Run(satWho(person), func(t *testing.T) {
			satRootUnchanged(t, ctx, person)
		})
	}
}

func satRootUnchanged(t *testing.T, ctx context.Context, person uint64) {
	t.Helper()

	{
		w := satSetup(t)

		list, err := w.suppliers.SupplierList(ctx, satReq(t, person, &supplierv1.SupplierListRequest{
			TeamId: san_auth.RootTeamID,
			Filter: &supplierv1.SupplierListFilter{Scope: supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_EVERY_TEAM},
			Page:   &commonv1.CommonPagination{Page: 1, Limit: 100},
		}))
		if err != nil || !slices.Contains(list.Msg.GetIds(), w.supplierA) || !slices.Contains(list.Msg.GetIds(), w.supplierB) {
			t.Errorf("person %d · SupplierList from the root team: %v (%v)", person, list, err)
		}

		_, err = w.suppliers.SupplierUpdate(ctx, satReq(t, person, &supplierv1.SupplierUpdateRequest{TeamId: w.teams.sellingA, SupplierId: w.supplierA, Name: satName("Root Mengubah")}))
		if err != nil || w.row(t, w.supplierA).Name != "Root Mengubah" {
			t.Errorf("person %d · SupplierUpdate inside team A: %v", person, err)
		}

		_, err = w.stores.SupplierChannelUpdate(ctx, satReq(t, person, &supplierv1.SupplierChannelUpdateRequest{TeamId: w.teams.sellingA, ChannelId: w.storeA, Name: satName("Root Mengubah")}))
		if err != nil || w.store(t, w.storeA).Name != "Root Mengubah" {
			t.Errorf("person %d · SupplierChannelUpdate inside team A: %v", person, err)
		}

		created, err := w.suppliers.SupplierCreate(ctx, satReq(t, person, &supplierv1.SupplierCreateRequest{TeamId: w.teams.sellingA, Name: "Root Menambah"}))
		if err != nil || w.row(t, created.Msg.GetSupplier().GetId()).TeamID != w.teams.sellingA {
			t.Errorf("person %d · SupplierCreate inside team A: %v", person, err)
		}

		// Still refused in a warehouse — by the handler (only-a-selling-team-has-suppliers), as before.
		_, err = w.suppliers.SupplierCreate(ctx, satReq(t, person, &supplierv1.SupplierCreateRequest{TeamId: w.teams.warehouse, Name: "Ditolak"}))
		if err == nil {
			t.Errorf("person %d · SupplierCreate in a warehouse was accepted", person)
		}

		_, err = w.stores.SupplierChannelDelete(ctx, satReq(t, person, &supplierv1.SupplierChannelDeleteRequest{TeamId: w.teams.sellingA, ChannelId: w.storeA}))
		if err != nil || w.store(t, w.storeA).DeletedAt == nil {
			t.Errorf("person %d · SupplierChannelDelete inside team A: %v", person, err)
		}

		_, err = w.suppliers.SupplierDelete(ctx, satReq(t, person, &supplierv1.SupplierDeleteRequest{TeamId: w.teams.sellingA, SupplierId: w.supplierA}))
		if err != nil || w.row(t, w.supplierA).DeletedAt == nil {
			t.Errorf("person %d · SupplierDelete inside team A: %v", person, err)
		}
	}
}
