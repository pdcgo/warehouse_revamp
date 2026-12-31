package supplier_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_service_models"
)

// WHO ARCHIVES (a-supplier-and-its-store-can-be-archived, its *who* row): whoever may edit the supplier — the four writes
// carry SupplierUpdate's request_policy. Each role × RPC is called as the app serves it, through manage_acceptance_test.go's
// harness (supplier_service's register behind the validator and the REAL access interceptor). The admin team joins only
// through #569's exception, so for now its two roles are refused like anyone outside the team.

// smaArchive is the seed of one role's run: Supplier 1 (Selling 1) live with its two live stores and an archived third,
// and Supplier 2 (Selling 1) archived — one row for each of the four writes to move.
type smaArchive struct {
	w             *smaWorld
	archived      supplier_service_models.Supplier
	archivedStore uint64
}

func smaArchiveSeed(t *testing.T) smaArchive {
	t.Helper()

	w := smaSeed(t, true)
	w.withTwoStores(t)

	a := smaArchive{w: w, archived: insertSupplier(t, w.db, smaSelling1, "Supplier 2")}
	markArchived(t, w.db, &supplier_service_models.Supplier{}, a.archived.ID)

	a.archivedStore = insertChannel(t, w.db, w.supplier.ID, "lazada", "Store 3").ID
	markArchived(t, w.db, &supplier_service_models.SupplierChannel{}, a.archivedStore)

	return a
}

// calls are the four writes made by c naming `team` as its scope: archive Supplier 1, unarchive Supplier 2, archive
// Store 1, unarchive Store 3.
func (a smaArchive) calls(c smaCaller, team uint64) map[string]func() error {
	w := a.w

	return map[string]func() error{
		"SupplierArchive": func() error {
			_, err := smaCall(c, w.suppliers.SupplierArchive, &supplierv1.SupplierArchiveRequest{TeamId: team, SupplierId: w.supplier.ID})
			return err
		},
		"SupplierUnarchive": func() error {
			_, err := smaCall(c, w.suppliers.SupplierUnarchive, &supplierv1.SupplierUnarchiveRequest{TeamId: team, SupplierId: a.archived.ID})
			return err
		},
		"SupplierChannelArchive": func() error {
			_, err := smaCall(c, w.channels.SupplierChannelArchive, &supplierv1.SupplierChannelArchiveRequest{TeamId: team, ChannelId: w.stores[0]})
			return err
		},
		"SupplierChannelUnarchive": func() error {
			_, err := smaCall(c, w.channels.SupplierChannelUnarchive, &supplierv1.SupplierChannelUnarchiveRequest{TeamId: team, ChannelId: a.archivedStore})
			return err
		},
	}
}

// flags reads the four rows' archive flags: Supplier 1, Supplier 2, Store 1, Store 3.
func (a smaArchive) flags(t *testing.T) [4]bool {
	t.Helper()

	return [4]bool{
		loadSupplier(t, a.w.db, a.w.supplier.ID).Archived,
		loadSupplier(t, a.w.db, a.archived.ID).Archived,
		loadChannel(t, a.w.db, a.w.stores[0]).Archived,
		loadChannel(t, a.w.db, a.archivedStore).Archived,
	}
}

var (
	smaArchiveSeeded  = [4]bool{false, true, false, true}
	smaArchiveWritten = [4]bool{true, false, true, false}
)

// The four requests admit exactly SupplierUpdate's roles — whoever may edit the supplier.
func TestSupplierArchiveAccess_ThePolicyIsSupplierUpdates(t *testing.T) {
	want := smaPolicyRoles(t, &supplierv1.SupplierUpdateRequest{})

	for name, got := range map[string]map[role_basev1.Role]bool{
		"SupplierArchive":          smaPolicyRoles(t, &supplierv1.SupplierArchiveRequest{}),
		"SupplierUnarchive":        smaPolicyRoles(t, &supplierv1.SupplierUnarchiveRequest{}),
		"SupplierChannelArchive":   smaPolicyRoles(t, &supplierv1.SupplierChannelArchiveRequest{}),
		"SupplierChannelUnarchive": smaPolicyRoles(t, &supplierv1.SupplierChannelUnarchiveRequest{}),
	} {
		if len(got) != len(want) {
			t.Errorf("%s admits %v, want SupplierUpdate's %v", name, got, want)

			continue
		}

		for role := range want {
			if !got[role] {
				t.Errorf("%s does not admit %s, which SupplierUpdate does", name, role)
			}
		}
	}
}

// The selling Owner and Admin of the supplier's team, and Root and the Administrator (the root team) from it, write all
// four — and each row is moved.
func TestSupplierArchiveAccess_TheOwnerAdminRootAndAdministratorWrite(t *testing.T) {
	for _, who := range []smaCaller{
		{team: smaSelling1, role: role_basev1.Role_ROLE_SELLING_OWNER},
		{team: smaSelling1, role: role_basev1.Role_ROLE_SELLING_ADMIN},
		{team: san_auth.RootTeamID, role: role_basev1.Role_ROLE_ROOT},
		{team: san_auth.RootTeamID, role: role_basev1.Role_ROLE_ADMINISTRATOR},
	} {
		t.Run(who.role.String(), func(t *testing.T) {
			a := smaArchiveSeed(t)
			c := a.w.as(t, who.team, who.role)

			for rpc, call := range a.calls(c, smaSelling1) {
				err := call()
				if err != nil {
					t.Errorf("APP BUG — %s of team %d is refused %s: %v", who.role, who.team, rpc, err)
				}
			}

			if got := a.flags(t); got != smaArchiveWritten {
				t.Fatalf("flags after the writes = %v, want %v", got, smaArchiveWritten)
			}
		})
	}
}

// Selling CS and every warehouse role are refused each write in their own team, and the admin team's two in ITS OWN
// team (no supplier policy names an admin role) — and nothing moves. The admin team's pass in a SELLING team (#569's
// exception, `admin_team_manages_selling`) needs the interceptor's team kinds, which this harness does not wire: it is
// pinned in backend/cmd/app_development/supplier_admin_team_test.go (TestSupplierAdminTeam_TheArchiveWritesLandInAnySellingTeam).
func TestSupplierArchiveAccess_CSWarehouseAndTheAdminTeamAreRefused(t *testing.T) {
	type refusal struct {
		who   smaCaller
		scope uint64
	}

	cases := []refusal{{smaCaller{team: smaSelling1, role: role_basev1.Role_ROLE_SELLING_CS}, smaSelling1}}
	for _, role := range smaWarehouseAll {
		cases = append(cases, refusal{smaCaller{team: smaWarehouse1, role: role}, smaWarehouse1})
	}

	for _, role := range []role_basev1.Role{role_basev1.Role_ROLE_ADMIN_OWNER, role_basev1.Role_ROLE_ADMIN_ADMINISTRATOR} {
		cases = append(cases, refusal{smaCaller{team: smaAdminTeam, role: role}, smaAdminTeam})
	}

	for _, c := range cases {
		t.Run(c.who.role.String(), func(t *testing.T) {
			a := smaArchiveSeed(t)
			caller := a.w.as(t, c.who.team, c.who.role)

			for rpc, call := range a.calls(caller, c.scope) {
				err := call()
				if connect.CodeOf(err) != connect.CodePermissionDenied {
					t.Errorf("%s naming team %d: %s answered %v, want permission_denied", c.who.role, c.scope, rpc, err)
				}
			}

			if got := a.flags(t); got != smaArchiveSeeded {
				t.Fatalf("flags after the refused writes = %v, want the seed's %v", got, smaArchiveSeeded)
			}
		})
	}
}

// A selling Owner of ANOTHER team: naming its own team the writes reach no row of it — the typed NotFound; naming the
// supplier's team it holds no role there — PermissionDenied. Nothing moves either way.
func TestSupplierArchiveAccess_AnotherTeamsOwnerIsRefused(t *testing.T) {
	a := smaArchiveSeed(t)
	c := a.w.as(t, smaSelling2, role_basev1.Role_ROLE_SELLING_OWNER)

	notFound := map[string]string{
		"SupplierArchive":          "supplier_not_found",
		"SupplierUnarchive":        "supplier_not_found",
		"SupplierChannelArchive":   "channel_not_found",
		"SupplierChannelUnarchive": "channel_not_found",
	}

	for rpc, call := range a.calls(c, smaSelling2) {
		err := call()
		if connect.CodeOf(err) != connect.CodeNotFound {
			t.Errorf("own team: %s answered %v, want not_found", rpc, err)

			continue
		}

		wantRefusal(t, err, notFound[rpc])
	}

	for rpc, call := range a.calls(c, smaSelling1) {
		err := call()
		if connect.CodeOf(err) != connect.CodePermissionDenied {
			t.Errorf("the supplier's team: %s answered %v, want permission_denied", rpc, err)
		}
	}

	if got := a.flags(t); got != smaArchiveSeeded {
		t.Fatalf("flags after the refused writes = %v, want the seed's %v", got, smaArchiveSeeded)
	}
}
