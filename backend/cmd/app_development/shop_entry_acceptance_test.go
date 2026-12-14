package main

import (
	"slices"
	"testing"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
)

// THE SHOP ENTRIES' `integration` ACCEPTANCE GIVEN — docs/acceptances/settlement/shop_entry.md 4
// (TestShopEntryAcceptance_4_…), one subtest per role the given names (selling:owner, selling:admin), on
// settlement_importer_acceptance_test.go's world. The orders a ref matched are the importer's; settlement reads them
// through StatementSources (NewSettlementStatementSources) — the hop this given is about.

// 4 — selling:owner and selling:admin want to see money not tied to an order (imported row matching 2 active orders of
// Shop 1: payout Rp 50.000), call ShopeeSettlementImport → row shows its Order ID and both orders: the payout lands on
// the shop, and its entry carries the statement's ref, the several-orders reason and both order ids.
func TestShopEntryAcceptance_4_ARowMatchingTwoOrdersShowsBoth(t *testing.T) {
	for _, role := range ssaOwnerAdmin {
		t.Run(role.String(), func(t *testing.T) {
			w := ssaSeed(t, ssaPerson(role_basev1.Role_ROLE_SELLING_CS))
			person := ssaPerson(role)

			first := w.order(t, w.shop1, "2609SSAE4", 100_000, person)
			second := w.order(t, w.shop1, "2609SSAE4", 100_000, person)

			end := w.importShopee(t, person, w.shop1, ssaStatement(t, ssaIncome("2026-09-02 10:00:00", "2609SSAE4", "50000.00")))
			if end != "Done — 1 posted, 0 already there, 0 held, 0 skipped" {
				t.Fatalf("the import ended %q", end)
			}

			rows := shopRows(w.shopEntries(t, person, w.shop1))
			if len(rows) != 1 || rows[0].GetEntry().GetChange() != 50_000 || rows[0].GetEntry().GetOrderId() != 0 {
				t.Fatalf("Shop 1's entries = %+v, want the one 50.000 payout on the shop", rows)
			}

			statement := rows[0].GetStatement()
			found := slices.Clone(statement.GetFoundOrderIds())
			slices.Sort(found)

			if statement.GetOrderRef() != "2609SSAE4" ||
				statement.GetReason() != settlementv1.ShopEntryStatementReason_SHOP_ENTRY_STATEMENT_REASON_SEVERAL_ORDERS ||
				!slices.Equal(found, []uint64{first, second}) {
				t.Fatalf("the row's statement = %+v, want ref 2609SSAE4, several orders, both %d and %d", statement, first, second)
			}
		})
	}
}
