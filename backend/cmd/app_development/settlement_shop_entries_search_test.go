package main

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
)

// THE SEARCH'S HOP (shop-entries-search-the-reference), over a real import on settlement_importer_acceptance_test.go's
// world: Entri Toko's `q` finds an imported shop row by its statement line's ORDER REF — which only the importer holds,
// asked through StatementSources (NewSettlementStatementSources → SettlementLogIdsByOrderRef) — and by its statement
// description, which the row's note carries. The payout's description below names no ref, so only the hop can find it.
func TestShopEntrySearch_FindsAnImportedRowByItsLinesRefAndItsDescription(t *testing.T) {
	person := ssaPerson(role_basev1.Role_ROLE_SELLING_OWNER)
	w := ssaSeed(t, ssaPerson(role_basev1.Role_ROLE_SELLING_CS))

	payout := ssaRow{"2026-09-02 10:00:00", "Penghasilan dari Pesanan", "Penghasilan dari Pesanan", "2609SRCH1", "Transaksi Masuk", "40000.00", "Transaksi Selesai"}
	withdrawal := ssaRow{"2026-09-02 11:00:00", "Penarikan Dana", "Penarikan Dana ke BCA", "-", "Transaksi Keluar", "-100000.00", "Transaksi Selesai"}

	end := w.importShopee(t, person, w.shop1, ssaStatement(t, payout, withdrawal))
	if end != "Done — 2 posted, 0 already there, 0 held, 0 skipped" {
		t.Fatalf("the import ended %q", end)
	}

	search := func(q string) []*settlementv1.ShopSettlementEntry {
		t.Helper()

		req := connect.NewRequest(&settlementv1.ShopSettlementEntryListRequest{
			TeamId:      ssaSelling1,
			Filter:      &settlementv1.ShopSettlementEntryListFilter{Q: q},
			DataRequest: []settlementv1.ShopSettlementEntryListDataType{settlementv1.ShopSettlementEntryListDataType_SHOP_SETTLEMENT_ENTRY_LIST_DATA_TYPE_ENTRY},
			Page:        &commonv1.CommonPagination{Page: 1, Limit: 100},
		})
		req.Header().Set("Authorization", "Bearer "+w.tokenOf(t, person))

		resp, err := w.reads.ShopSettlementEntryList(context.Background(), req)
		if err != nil {
			t.Fatalf("ShopSettlementEntryList(%q): %v", q, err)
		}

		return shopRows(resp.Msg)
	}

	// The ref, by a part and in lower case — found on the importer's line, never on the row.
	byRef := search("srch1")
	if len(byRef) != 1 || byRef[0].GetEntry().GetChange() != 40_000 || byRef[0].GetStatement().GetOrderRef() != "2609SRCH1" ||
		byRef[0].GetStatement().GetReason() != settlementv1.ShopEntryStatementReason_SHOP_ENTRY_STATEMENT_REASON_NO_ORDER {
		t.Fatalf("\"srch1\" = %+v, want the 40.000 payout whose ref found no order", byRef)
	}

	// The description: the row's note.
	byWords := search("KE BCA")
	if len(byWords) != 1 || byWords[0].GetEntry().GetChange() != -100_000 {
		t.Fatalf("\"KE BCA\" = %+v, want the withdrawal", byWords)
	}

	if all := search(""); len(all) != 2 {
		t.Errorf("no search = %d rows, want both", len(all))
	}

	if none := search("tidak ada"); len(none) != 0 {
		t.Errorf("\"tidak ada\" = %+v, want nothing", none)
	}
}
