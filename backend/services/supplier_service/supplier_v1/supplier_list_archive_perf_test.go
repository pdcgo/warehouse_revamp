//go:build perfaudit

// THE ARCHIVE's reads and the candidate index (a-supplier-and-its-store-can-be-archived, a-pure-index-is-added-without-asking).
//
//	go test -tags perfaudit -run 'TestPerf_SupplierList_Archive' -v ./backend/services/supplier_service/supplier_v1/
package supplier_v1_test

import (
	"context"
	"fmt"
	"testing"

	"connectrpc.com/connect"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
)

// perfArchiveIndex is the candidate: the archived suppliers alone, as suppliers_team_live_idx is the live ones. A
// partial index on a literal predicate — the handler writes `suppliers.archived` / `NOT suppliers.archived` unbound so
// it can match.
const perfArchiveIndex = "CREATE INDEX perf_suppliers_archived_idx ON suppliers (team_id, id DESC) " +
	"WHERE deleted_at IS NULL AND archived"

// perfArchiveReads is the Arsip Pemasok page under each scope (a selling team's under OWN, the admin team's under
// EVERY_TEAM, with and without its team filter, and the search) plus the two live defaults every picker reads.
func perfArchiveReads(t *testing.T, b perfBook, pass string) {
	t.Helper()

	own := supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_OWN
	every := supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_EVERY_TEAM
	others := supplierv1.SupplierListScope_SUPPLIER_LIST_SCOPE_OTHER_TEAMS
	archived := supplierv1.SupplierStatus_SUPPLIER_STATUS_ARCHIVED
	live := supplierv1.SupplierStatus_SUPPLIER_STATUS_UNSPECIFIED

	cases := []struct {
		name   string
		filter *supplierv1.SupplierListFilter
		sizes  []uint32
	}{
		{"own/default", &supplierv1.SupplierListFilter{Scope: own, Status: live}, []uint32{20}},
		{"every/default", &supplierv1.SupplierListFilter{Scope: every, Status: live}, []uint32{20}},
		{"own/archived", &supplierv1.SupplierListFilter{Scope: own, Status: archived}, []uint32{20, 200}},
		{"every/archived", &supplierv1.SupplierListFilter{Scope: every, Status: archived}, []uint32{20, 200}},
		{"every/archived/owner-team", &supplierv1.SupplierListFilter{Scope: every, Status: archived, OwnerTeamId: b.team + 7}, []uint32{20}},
		{"every/archived/q", &supplierv1.SupplierListFilter{Scope: every, Status: archived, Q: perfQ}, []uint32{20}},
		{"others/archived", &supplierv1.SupplierListFilter{Scope: others, Status: archived}, []uint32{20}},
	}

	for _, c := range cases {
		for _, size := range c.sizes {
			perfRun(t, b, fmt.Sprintf("SupplierList[%s]/%s/limit=%d", pass, c.name, size), func(int) error {
				_, err := b.svc.SupplierList(context.Background(), connect.NewRequest(&supplierv1.SupplierListRequest{
					TeamId: b.team,
					Filter: c.filter,
					DataRequest: []supplierv1.SupplierListDataType{
						supplierv1.SupplierListDataType_SUPPLIER_LIST_DATA_TYPE_SUPPLIER,
						supplierv1.SupplierListDataType_SUPPLIER_LIST_DATA_TYPE_CHANNELS,
					},
					Page: perfPage(1, size),
				}))

				return err
			})
		}
	}
}

// perfArchiveWriters times every writer of `suppliers` — a pass takes its own rows (`from`), each run its own one.
func perfArchiveWriters(t *testing.T, b perfBook, pass string, from int) {
	t.Helper()

	ctx := context.Background()

	perfRun(t, b, "SupplierCreate["+pass+"]", func(i int) error {
		_, err := b.svc.SupplierCreate(ctx, connect.NewRequest(&supplierv1.SupplierCreateRequest{
			TeamId: b.team, Name: fmt.Sprintf("PT Perf Arsip %s %d", pass, i),
		}))

		return err
	})

	perfRun(t, b, "SupplierUpdate["+pass+"]", func(i int) error {
		name := fmt.Sprintf("PT Perf Ubah %s %d", pass, i)

		_, err := b.svc.SupplierUpdate(ctx, connect.NewRequest(&supplierv1.SupplierUpdateRequest{
			TeamId: b.team, SupplierId: b.own[from+1+i], Name: &name,
		}))

		return err
	})

	perfRun(t, b, "SupplierArchive["+pass+"]", func(i int) error {
		_, err := b.svc.SupplierArchive(ctx, connect.NewRequest(&supplierv1.SupplierArchiveRequest{
			TeamId: b.team, SupplierId: b.own[from+11+i],
		}))

		return err
	})

	perfRun(t, b, "SupplierUnarchive["+pass+"]", func(i int) error {
		_, err := b.svc.SupplierUnarchive(ctx, connect.NewRequest(&supplierv1.SupplierUnarchiveRequest{
			TeamId: b.team, SupplierId: b.own[from+11+i],
		}))

		return err
	})

	perfRun(t, b, "SupplierDelete["+pass+"]", func(i int) error {
		_, err := b.svc.SupplierDelete(ctx, connect.NewRequest(&supplierv1.SupplierDeleteRequest{
			TeamId: b.team, SupplierId: b.own[from+21+i],
		}))

		return err
	})
}

// The archive page and the live defaults at volume, then the candidate index PROBED on the same seed, in one process:
// reads and every writer of `suppliers` without it, then with it (created inside this test's transaction, rolled back
// with it — never a migration unless it measures a gain at no write cost past the noise).
func TestPerf_SupplierList_ArchiveIndexProbe(t *testing.T) {
	b := perfSetup(t)
	t.Logf("SEED own live=%d own archived=%d own deleted=%d", len(b.own), len(b.ownArchived), len(b.ownDeleted))

	perfArchiveReads(t, b, "no-index")
	perfArchiveWriters(t, b, "no-index", 0)

	for _, ddl := range []string{perfArchiveIndex, "ANALYZE suppliers"} {
		err := b.db.Exec(ddl).Error
		if err != nil {
			t.Fatalf("%s: %v", ddl, err)
		}
	}

	perfArchiveReads(t, b, "index")
	perfArchiveWriters(t, b, "index", 40)
}
