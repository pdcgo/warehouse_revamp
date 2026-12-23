package inventory_v1

import (
	"fmt"
	"strings"
	"time"

	"google.golang.org/protobuf/reflect/protoreflect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
)

// LOST STOCK — `metrics/inventory/lost` (docs/business/analytic/rpc_provide_decision.md —
// inventory-lost-counts-the-warehouses-custody-losses, inventory-lost-is-gross,
// inventory-lost-groups-and-sits-under-inventory, a-warehouse-sees-its-lost-amount), read from
// `inventory_lost_daily_reports`, which inventory_mutations.foldLost writes in the loss's own transaction.

// lostDateLayout is a Jakarta day as the analytic contract writes it (a-day-is-a-jakarta-date-string).
const lostDateLayout = "2006-01-02"

var _ inventoryv1connect.InventoryAnalyticServiceHandler = (*Service)(nil)

// lostReader is WHO reads (a-warehouse-sees-its-lost-amount): the warehouse that held the stock and the seller that
// owns it — one condition, `warehouse_id = T OR team_id = T`, so the service never needs the team's type; both read
// both fields. The root team reads every team's, as it does the order metrics. Any other team matches no row.
type lostReader struct {
	all    bool
	teamID uint64
}

func lostReaderOf(teamID uint64) lostReader {
	return lostReader{all: teamID == san_auth.RootTeamID, teamID: teamID}
}

// lostFilters is what the filters narrow the figures to — each a dimension, never the scope. Inventory's five metrics
// share the set (the-four-inventory-metrics-filter-like-lost-stock); the generated code checks them
// (inventoryv1metric) and hands each to the query.
type lostFilters struct {
	start, end  time.Time
	teamID      uint64 // TEAM — the seller owning the stock
	warehouseID uint64
	productID   uint64
	supplierID  uint64
	// Return Stock's only (return-stock-is-the-owners-fourteen-fields): the order's shop and its creator.
	shopID uint64
	userID uint64
}

// lostRows is the report narrowed to the reader and every filter.
//
// ⚠ THE TWO DATES ARE LITERALS, NOT PARAMETERS, for the reason supplier's window gives
// (audits/services/supplier_service/performances/AnalyticGroupSearch.md, finding 2): a prepared statement may be planned
// once for any window. Safe: both are formatted here from a parsed time — only digits and dashes reach SQL.
func lostRows(db *gorm.DB, reader lostReader, filters lostFilters) *gorm.DB {
	query := db.
		Table("inventory_lost_daily_reports AS r").
		Where(fmt.Sprintf("r.day BETWEEN DATE '%s' AND DATE '%s'",
			filters.start.Format(lostDateLayout), filters.end.Format(lostDateLayout)))

	if !reader.all {
		// The warehouse that held it, or the seller that owns it — a BitmapOr of the two (…, day) indexes.
		query = query.Where("(r.warehouse_id = ? OR r.team_id = ?)", reader.teamID, reader.teamID)
	}

	if filters.teamID != 0 {
		query = query.Where("r.team_id = ?", filters.teamID)
	}

	if filters.warehouseID != 0 {
		query = query.Where("r.warehouse_id = ?", filters.warehouseID)
	}

	if filters.productID != 0 {
		query = query.Where("r.product_id = ?", filters.productID)
	}

	if filters.supplierID != 0 {
		query = query.Where("r.supplier_id = ?", filters.supplierID)
	}

	return query
}

// lostKey is what a row of the table IS — the SQL a report row rolls up into.
type lostKey struct {
	sql   string
	isDay bool
}

// metricKey is a group's key as SQL over a row aliased `r` — every inventory metric's rows carry the day and the four
// dimensions. SUMMARY has no key; the generated code hands the query only a group the metric supports. A week runs
// Monday to Sunday (a-week-is-monday-to-sunday-jakarta) — date_trunc('week') is ISO, Monday — and the days are already
// Jakarta days.
func metricKey(group analytic_basev1.GroupType) lostKey {
	switch group {
	case analytic_basev1.GroupType_GROUP_TYPE_DAILY:
		return lostKey{sql: "r.day", isDay: true}
	case analytic_basev1.GroupType_GROUP_TYPE_WEEKLY:
		return lostKey{sql: "date_trunc('week', r.day)::date", isDay: true}
	case analytic_basev1.GroupType_GROUP_TYPE_MONTHLY:
		return lostKey{sql: "date_trunc('month', r.day)::date", isDay: true}
	case analytic_basev1.GroupType_GROUP_TYPE_YEARLY:
		return lostKey{sql: "date_trunc('year', r.day)::date", isDay: true}
	case analytic_basev1.GroupType_GROUP_TYPE_PRODUCT:
		return lostKey{sql: "r.product_id"}
	case analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER:
		return lostKey{sql: "r.supplier_id"}
	case analytic_basev1.GroupType_GROUP_TYPE_TEAM:
		return lostKey{sql: "r.team_id"}
	case analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE:
		return lostKey{sql: "r.warehouse_id"}
	case analytic_basev1.GroupType_GROUP_TYPE_SHOP:
		// Return Stock's only (return-stock-is-the-owners-fourteen-fields): the order's shop.
		return lostKey{sql: "r.shop_id"}
	case analytic_basev1.GroupType_GROUP_TYPE_USER:
		// Return Stock's only: the order's creator (a-metrics-user-is-the-orders-creator).
		return lostKey{sql: "r.user_id"}
	default:
		return lostKey{}
	}
}

// lostSums is the sums of the fields a Lost stock read builds, each named after its field.
func lostSums(fields []protoreflect.Name) string {
	sums := make([]string, 0, len(fields))

	for _, field := range fields {
		switch field {
		case "lost_count":
			sums = append(sums, "COALESCE(SUM(r.lost_count), 0) AS lost_count")
		case "lost_amount":
			sums = append(sums, "COALESCE(SUM(r.lost_amount), 0)::float8 AS lost_amount")
		}
	}

	return strings.Join(sums, ", ")
}
