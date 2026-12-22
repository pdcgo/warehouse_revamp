package supplier_v1

import (
	"errors"
	"fmt"
	"slices"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
)

// THE ONE METRIC this service serves, `metrics/suppliers` — read off SupplierMetric's own descriptor, so the id, the
// filters, the groups and the sortable fields are stated once, in the proto (docs/business/analytic/rpc_provide.md).
// MetricSearch / MetricData read them through the generated code (supplierv1metric, metric_query.go); the two exports
// read them here.
var (
	supplierMetricDesc   = (&supplierv1.SupplierMetric{}).ProtoReflect().Descriptor()
	supplierMetricOption = san_metric.OptionOf(supplierMetricDesc)
)

var errRangeBackwards = connect.NewError(
	connect.CodeInvalidArgument,
	errors.New("date_min must not be after date_max"),
)

// metricScope is what a request's filters narrow the figures to. Every filter is the metric's own: the screen offers
// only those (the-fill-step-scopes-its-numbers-by-the-filters).
type metricScope struct {
	start, end    time.Time
	restockTeamID uint64 // TEAM — whose restocks; 0 = every team's
	supplierID    uint64 // SUPPLIER — one supplier; 0 = every supplier
	keyword       string // SUPPLIER_KEYWORD — the suppliers the search finds; "" = every supplier
	// WAREHOUSE — a supplier page's warehouse chip (the-supplier-reports-carry-the-warehouse): the restocks received there
	// and the sales taken from there; 0 = every warehouse, the sum over all of them.
	warehouseID uint64
}

// parseFilters reads an EXPORT's filters — the Supplier Report's and the Statistik tab's files take the metric's own
// (MetricSearch / MetricData read theirs in the generated code, the same checks). Each case's field number IS its
// FilterType (a-filter-names-one-id-and-shares-its-types-number), so the type comes off the set case with no table. A
// filter the metric does not support, a repeated one, or a missing required one is InvalidArgument.
func parseFilters(items []*analytic_basev1.FilterItem) (metricScope, error) {
	var scope metricScope

	seen := map[analytic_basev1.FilterType]bool{}

	for _, item := range items {
		reflected := item.ProtoReflect()

		set := reflected.WhichOneof(reflected.Descriptor().Oneofs().ByName("f"))
		if set == nil {
			return scope, invalid("a filter item carries no filter")
		}

		kind := analytic_basev1.FilterType(set.Number())

		if !slices.Contains(supplierMetricOption.GetSupportedFilters(), kind) {
			return scope, invalid("%s does not support %s", supplierMetricOption.GetMetricId(), kind)
		}

		if seen[kind] {
			return scope, invalid("%s is sent twice", kind)
		}

		seen[kind] = true

		switch kind {
		case analytic_basev1.FilterType_FILTER_TYPE_DATE_RANGE:
			window := item.GetDateRangeFilter()

			start, err := parseDate(window.GetDateMin())
			if err != nil {
				return scope, err
			}

			end, err := parseDate(window.GetDateMax())
			if err != nil {
				return scope, err
			}

			if start.After(end) {
				return scope, errRangeBackwards
			}

			// A YEAR AT MOST, both days counted (a-metric-reads-at-most-a-year) — a ranking reads every daily row in its window.
			err = san_metric.CheckRange(start, end)
			if err != nil {
				return scope, connect.NewError(connect.CodeInvalidArgument, err)
			}

			scope.start, scope.end = start, end
		case analytic_basev1.FilterType_FILTER_TYPE_TEAM:
			scope.restockTeamID = item.GetTeamFilter().GetTeamId()
		case analytic_basev1.FilterType_FILTER_TYPE_SUPPLIER:
			scope.supplierID = item.GetSupplierFilter().GetSupplierId()
		case analytic_basev1.FilterType_FILTER_TYPE_SUPPLIER_KEYWORD:
			scope.keyword = item.GetSupplierKeywordFilter().GetQ()
		case analytic_basev1.FilterType_FILTER_TYPE_WAREHOUSE:
			scope.warehouseID = item.GetWarehouseFilter().GetWarehouseId()
		}
	}

	for _, required := range supplierMetricOption.GetRequiredFilters() {
		if !seen[required] {
			return scope, invalid("%s requires %s", supplierMetricOption.GetMetricId(), required)
		}
	}

	return scope, nil
}

// rows is the restock table narrowed by every filter — the window, the team, the supplier, the warehouse and the search;
// salesRows is Penjualan's table narrowed by the same (penjualan-is-the-selling-value-on-the-order-day). With no
// warehouse every warehouse's rows sum — a row folded before the warehouse was recorded (0) included — so the figures are
// the ones read before the reports carried it (the-supplier-reports-carry-the-warehouse).
//
// The search finds suppliers as SupplierList does — name, address, contact, a live store's name
// (the-supplier-report-keeps-its-search). supplier_service holds both tables, so it is a subquery over its own rows, never
// a call; a DELETED supplier is still found, as it is still ranked (a-deleted-supplier-is-kept-for-its-figures).
func (m metricScope) rows(db *gorm.DB) *gorm.DB {
	return m.narrow(window(db, restockTable, m.start, m.end, m.restockTeamID))
}

func (m metricScope) salesRows(db *gorm.DB) *gorm.DB {
	return m.narrow(window(db, salesTable, m.start, m.end, m.restockTeamID))
}

func (m metricScope) narrow(query *gorm.DB) *gorm.DB {
	if m.supplierID != 0 {
		query = query.Where("r.supplier_id = ?", m.supplierID)
	}

	if m.warehouseID != 0 {
		query = query.Where("r.warehouse_id = ?", m.warehouseID)
	}

	if pattern := likePattern(m.keyword); pattern != "" {
		query = query.Where(
			"r.supplier_id IN (SELECT s.id FROM suppliers s WHERE s.name ILIKE ? OR s.address ILIKE ? OR s.contact ILIKE ? "+
				"OR EXISTS (SELECT 1 FROM supplier_channels c WHERE c.supplier_id = s.id AND c.deleted_at IS NULL AND c.name ILIKE ?))",
			pattern, pattern, pattern, pattern,
		)
	}

	return query
}

func invalid(format string, args ...any) error {
	return connect.NewError(connect.CodeInvalidArgument, fmt.Errorf(format, args...))
}
