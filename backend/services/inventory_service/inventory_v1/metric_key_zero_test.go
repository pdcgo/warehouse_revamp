package inventory_v1_test

import (
	"testing"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
)

// AN ASKED 0 MATCHES NOTHING (the-headline-is-the-sum-of-its-rows, owner 2026-11-30 — analytic_base's IDList takes 0
// now): inventory's metrics have no row for "none", so a fill of [0] answers key 0 all zero — never the stock naming no
// supplier, which still counts in every other group and in the headline; beside a real key, that key keeps its figures.

// Lost stock (lost_metric_data.go): lostBook loses 3 units worth Rp 44.000 from batches naming no supplier (Kaos Hitam's
// batch 2, Kaos Polos) — by Supplier, key 0 is still nothing.
func TestMetricKeyZero_LostFillsZeroWithNothing(t *testing.T) {
	f := lostBook(t)

	for _, group := range []analytic_basev1.GroupType{
		analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER,
		analytic_basev1.GroupType_GROUP_TYPE_PRODUCT,
		analytic_basev1.GroupType_GROUP_TYPE_TEAM,
		analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE,
	} {
		data, err := lostData(f, otWarehouse, group, ids(0))
		if err != nil {
			t.Fatalf("%s, key [0]: %v", group, err)
		}

		items := data.GetLostById().GetItems()
		if len(items) != 1 {
			t.Fatalf("%s, key [0] = %v — want key 0 alone", group, items)
		}

		wantLost(t, group.String()+", key 0", items[0], 0, 0)
	}

	bySupplier, err := lostData(f, otWarehouse, analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER, ids(0, lostSupplier))
	if err != nil {
		t.Fatalf("by supplier [0, 61]: %v", err)
	}

	wantLost(t, "[0, 61]: key 0", bySupplier.GetLostById().GetItems()[0], 0, 0)
	wantLost(t, "[0, 61]: supplier 61", bySupplier.GetLostById().GetItems()[lostSupplier], 6, 60_000)

	// The no-supplier units still count in the headline.
	wantLost(t, "the headline", lostHeadline(t, f, otWarehouse), lostWantCount, lostWantMoney)
}

// Restock (stockMetricData, inventory_metric_shared.go — Transfer, Returned stock and Ready stock read the same path):
// every line but the first Kaos Hitam names no supplier — 19 units, Rp 208.800, 1 missing — and by Supplier key 0 is
// still nothing.
func TestMetricKeyZero_RestockFillsZeroWithNothing(t *testing.T) {
	svc := restockBook(t)

	for _, group := range []analytic_basev1.GroupType{
		analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER,
		analytic_basev1.GroupType_GROUP_TYPE_PRODUCT,
		analytic_basev1.GroupType_GROUP_TYPE_TEAM,
		analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE,
	} {
		items := mustRead(t, svc, restockSeller, ledgerSellingTeam, restockMetricID, group, ids(0)).GetRestockById().GetItems()
		if len(items) != 1 {
			t.Fatalf("%s, key [0] = %v — want key 0 alone", group, items)
		}

		if got := items[0]; got.GetAcceptedCount() != 0 || got.GetAcceptedValue() != 0 || got.GetBrokenCount() != 0 ||
			got.GetMissingCount() != 0 {
			t.Fatalf("%s, key [0] = %v — want nothing", group, got)
		}
	}

	bySupplier := mustRead(t, svc, restockSeller, ledgerSellingTeam, restockMetricID, analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER,
		ids(0, 61)).GetRestockById().GetItems()

	if got := bySupplier[0]; got.GetAcceptedCount() != 0 || got.GetMissingCount() != 0 {
		t.Fatalf("[0, 61]: key 0 = %v, want nothing", got)
	}

	wantRestock(t, "[0, 61]: supplier 61", bySupplier[61], 9, 91_800, 1, 0)

	// The no-supplier lines still count in the headline.
	summary := mustRead(t, svc, restockSeller, ledgerSellingTeam, restockMetricID, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil)
	wantRestock(t, "the headline", summary.GetRestockSummary(), 28, 300_600, 1, 1)
}
