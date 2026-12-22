//go:build perfaudit

package main

import (
	"strings"
	"testing"

	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
)

// perfFigScreen is the screen's request once the figures are built: a row, its figures, the totals and the reprint count.
var perfFigScreen = []inventoryv1.WarehouseStockListDataType{
	inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_PRODUCT,
	inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_STOCK,
	inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_FIGURES,
	inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_TOTALS,
	inventoryv1.WarehouseStockListDataType_WAREHOUSE_STOCK_LIST_DATA_TYPE_REPRINT_WAITING,
}

// perfFigScreenCases is today's request with the owner filter, and the screen's request for each narrowing.
func perfFigScreenCases(tag uint64) []perfFigCase {
	return []perfFigCase{
		{"today · owner", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: perfFigOwner}, perfFigToday},
		{"screen · no filter", &inventoryv1.WarehouseStockListFilter{}, perfFigScreen},
		{"screen · owner", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: perfFigOwner}, perfFigScreen},
		{"screen · q=kaos", &inventoryv1.WarehouseStockListFilter{Q: "kaos"}, perfFigScreen},
		{"screen · a tag", &inventoryv1.WarehouseStockListFilter{TagIds: []uint64{tag}}, perfFigScreen},
	}
}

// perfFigExplain EXPLAINs the new SELECTs — the figures for the page, every match's id, the totals both ways.
func perfFigExplain(
	t *testing.T,
	raw *gorm.DB,
	probe *san_perf.Probe,
	list func(*inventoryv1.WarehouseStockListFilter, []inventoryv1.WarehouseStockListDataType) *inventoryv1.WarehouseStockListResponse,
	tag uint64,
) {
	t.Helper()

	for _, filter := range []*inventoryv1.WarehouseStockListFilter{
		{},
		{OwnerTeamId: perfFigOwner},
		{TagIds: []uint64{tag}},
	} {
		probe.Reset()
		res := list(filter, perfFigScreen)
		t.Logf("EXPLAIN %v — totals %v", filter, res.GetTotals())

		for _, q := range probe.Queries() {
			sql := q.SQL
			if !strings.HasPrefix(sql, "SELECT") {
				continue
			}

			isNew := strings.Contains(sql, "stock_valuation") || strings.Contains(sql, "counted_at") ||
				strings.HasPrefix(sql, `SELECT "products"."id"`) || strings.HasPrefix(sql, "SELECT products.id")
			if !isNew {
				continue
			}

			san_perf.Explain(t, raw, sql)
		}
	}
}

// perfFigCandidateIndexes is the audit's question, measured on the same seed — never a migration: would the reads gain
// from `batches (warehouse_id, product_id)` (the held ids, the page's stock value, the totals' value) and
// `opname_session_snapshots (warehouse_id, product_id)` (the page's last count)? Created inside the test's transaction,
// timed, dropped.
func perfFigCandidateIndexes(t *testing.T, raw *gorm.DB, measure func(perfFigCase)) {
	t.Helper()

	for _, statement := range []string{
		`CREATE INDEX perf_fig_batches_product ON batches (warehouse_id, product_id) INCLUDE (stock_valuation)`,
		`CREATE INDEX perf_fig_snapshots_product ON opname_session_snapshots (warehouse_id, product_id)`,
		`ANALYZE batches`,
		`ANALYZE opname_session_snapshots`,
	} {
		err := raw.Exec(statement).Error
		if err != nil {
			t.Fatalf("candidate index: %v", err)
		}
	}

	for _, c := range []perfFigCase{
		{"WITH INDEXES · today · no filter", &inventoryv1.WarehouseStockListFilter{}, perfFigToday},
		{"WITH INDEXES · screen · no filter", &inventoryv1.WarehouseStockListFilter{}, perfFigScreen},
		{"WITH INDEXES · screen · owner", &inventoryv1.WarehouseStockListFilter{OwnerTeamId: perfFigOwner}, perfFigScreen},
		{"WITH INDEXES · screen · q=kaos", &inventoryv1.WarehouseStockListFilter{Q: "kaos"}, perfFigScreen},
	} {
		measure(c)
	}

	for _, statement := range []string{`DROP INDEX perf_fig_batches_product`, `DROP INDEX perf_fig_snapshots_product`} {
		err := raw.Exec(statement).Error
		if err != nil {
			t.Fatalf("drop candidate index: %v", err)
		}
	}
}
