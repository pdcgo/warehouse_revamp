package inventory_v1

import (
	"context"
	"fmt"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// SupplierFigure names one of the two figures the supplier list filters by.
type SupplierFigure int

const (
	// SupplierFigureSold is Terjual — every unit an order took from the supplier's batches, all time, a cancel counted
	// back (SupplierGoods' `sold_units`, read from the same running sold totals).
	SupplierFigureSold SupplierFigure = iota + 1
	// SupplierFigureReady is Siap — the units on a shelf in the supplier's batches (SupplierGoods' `ready_units`).
	SupplierFigureReady
)

// SupplierIDsByFigure lists the suppliers whose figure lies in [lo, hi) — `hi` 0 is no upper edge — over EVERY
// team's goods (every-selling-team-sees-every-teams-figures), ascending. An IN-PROCESS seam, not an RPC: supplier_service's
// list narrows by the range pills before it pages (the-range-pills-are-a-fixed-set).
//
// ⚠ Only suppliers WITH goods can be listed here: one whose batches never sold (or that has none) reads 0 and is never
// returned for a band from 0. The caller asks for the complement instead — the ids at or above the band's top — and
// keeps everyone else.
//
// ONE statement. Sold sums the supplier's RUNNING SOLD TOTALS, `inventory_supplier_sold_totals`
// (a-supplier-keeps-running-sold-totals, which the-terjual-band-reads-the-daily-sold-fold waited for): every take and
// every rollback adds its units to its keys' rows in its own stock transaction, so Σ sold_units per supplier is the
// ledger's Terjual exactly — a cancelled order nets to 0 — read from rows that grow with the supplier's store × product
// × warehouse keys, not with orders or sale-days (the equality tests keep the old fold query and the ledger query
// before it verbatim). Over every warehouse: the band tests the supplier's whole figure, even under the list's Gudang
// filter (the-warehouse-filter-narrows-only-the-rows). Ready sums the batches still holding stock.
func (s *Service) SupplierIDsByFigure(ctx context.Context, figure SupplierFigure, lo, hi int64) ([]uint64, error) {
	db := s.db.WithContext(ctx)

	var (
		query    *gorm.DB
		sum      string
		supplier string
	)

	switch figure {
	case SupplierFigureSold:
		sum = "SUM(t.sold_units)"
		supplier = "t.supplier_id"
		query = db.
			Table(inventory_service_models.SupplierSoldTotal{}.TableName() + " AS t")
	case SupplierFigureReady:
		sum = "SUM(b.stock_count)"
		supplier = "b.supplier_id"
		query = db.
			Table(inventory_service_models.Batch{}.TableName() + " AS b").
			Where("b.stock_count > 0")
	default:
		return nil, fmt.Errorf("supplier ids by figure: unknown figure %d", figure)
	}

	query = query.
		Select(supplier).
		Where(supplier+" <> 0").
		Group(supplier).
		Having(sum+" >= ?", lo)

	if hi > 0 {
		query = query.Having(sum+" < ?", hi)
	}

	var ids []uint64

	err := query.
		Order(supplier).
		Pluck(supplier, &ids).
		Error
	if err != nil {
		return nil, fmt.Errorf("supplier ids by figure: %w", err)
	}

	return ids, nil
}
