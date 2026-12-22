package supplier_v1_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	supplierv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/supplier/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_service_models"
	supplier_v1 "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service/supplier_v1"
)

// replayTables is every row a supplier replay deletes or reopens, counted: both reports, their claims, Penjualan's
// order parts, and the orders whose cancel's day the replay forgets.
type replayTables struct {
	figureRows, eventLogs, saleRows, saleOrders, saleParts, cancelledOrders int64
}

func countReplayTables(t *testing.T, db *gorm.DB) replayTables {
	t.Helper()

	var got replayTables

	err := db.Raw(`
SELECT (SELECT COUNT(*) FROM supplier_product_daily_reports)                    AS figure_rows,
       (SELECT COUNT(*) FROM supplier_event_logs)                               AS event_logs,
       (SELECT COUNT(*) FROM supplier_sale_daily_reports)                       AS sale_rows,
       (SELECT COUNT(*) FROM supplier_sale_orders)                              AS sale_orders,
       (SELECT COUNT(*) FROM supplier_sale_order_parts)                         AS sale_parts,
       (SELECT COUNT(*) FROM supplier_sale_orders WHERE cancelled_day IS NOT NULL) AS cancelled_orders`).
		Row().
		Scan(&got.figureRows, &got.eventLogs, &got.saleRows, &got.saleOrders, &got.saleParts, &got.cancelledOrders)
	if err != nil {
		t.Fatalf("count the replay's tables: %v", err)
	}

	return got
}

// A BROKER THAT CANNOT SEEK IS REFUSED BEFORE THE DELETE (backlog #341, settlement's the-replay-seeks-the-broker 🔄
// line, read for the supplier): the local Pub/Sub emulator answers a seek with Unimplemented, so a replay there that
// cleared its day on would leave the restock figures AND Penjualan empty for good. Refused by name instead — every
// figure row, claim, order and cancel's day as they were, no seek, the lock released.
func TestAnalyticReplayCompute_RefusesABrokerThatCannotSeek(t *testing.T) {
	db := replayDB(t)
	broker := &fakeBroker{
		window:     31 * 24 * time.Hour,
		cannotSeek: errors.New("the local Pub/Sub emulator cannot replay"),
	}
	goods := &fakeGoods{takes: map[uint64][]supplier_v1.SaleTakePart{
		7201: {{ProductID: salKaos, SupplierID: salSumber, TeamID: sellingA, WarehouseID: 5, Units: 2}},
		7202: {{ProductID: salKaos, SupplierID: salSumber, TeamID: sellingA, WarehouseID: 5, Units: 3}},
	}}
	svc := replayService(db, broker, goods)

	// A replay starts after the live fold's first day — an accept folded long before, and one in the range.
	fold(t, svc, accept(1, sellingA, 31, jakartaDay(20), line{product: 100, ordered: 1, total: 1000, accepted: 1}))
	fold(t, svc, accept(2, sellingA, 31, jakartaDay(3), line{product: 100, ordered: 1, total: 1000, accepted: 1}))

	// Penjualan: order 1 placed in the range; order 2 placed before it and cancelled in it — the cancel's day a replay
	// would forget.
	salesFold(t, svc, salePlaced(1, 7201, wib(jakartaDay(4), "10:00"), 20_000, saleLine(salKaos, 2, 20_000)))
	salesFold(t, svc, salePlaced(2, 7202, wib(jakartaDay(9), "10:00"), 30_000, saleLine(salKaos, 3, 30_000)))
	salesFold(t, svc, saleCancelled(2, wib(jakartaDay(3), "10:00")))

	before := countReplayTables(t, db)
	if before.figureRows < 2 || before.eventLogs < 2 || before.saleRows == 0 || before.saleOrders != 2 ||
		before.saleParts == 0 || before.cancelledOrders != 1 {
		t.Fatalf("the folds left %+v — want rows in the range in every table the replay deletes", before)
	}

	_, err := svc.AnalyticReplayCompute(context.Background(), connect.NewRequest(&supplierv1.AnalyticReplayComputeRequest{
		StartDate: jakartaDay(5),
	}))

	// The rows first — they are what a missing check loses.
	after := countReplayTables(t, db)
	if after != before {
		t.Fatalf("rows after the refused replay = %+v, want every one kept: %+v (the replay answered %v)", after, before, err)
	}

	if connect.CodeOf(err) != connect.CodeFailedPrecondition || !strings.Contains(err.Error(), "emulator cannot replay") {
		t.Fatalf("a broker that cannot seek: got %v, want FailedPrecondition naming the emulator", err)
	}

	if refusalOf(t, err).GetBrokerCannotSeek() == nil {
		t.Fatalf("a broker that cannot seek: %v carries another case, want broker_cannot_seek", err)
	}

	if !strings.Contains(err.Error(), "before deleting anything") {
		t.Fatalf("the refusal %q does not say the figures were left as they were", err)
	}

	if len(broker.seeked) != 0 {
		t.Fatalf("a refused replay seeked %v", broker.seeked)
	}

	if lock := metadata(t, db, supplier_service_models.MetadataProcessEventLock); lock != `{"lock":false}` {
		t.Fatalf("the lock is %s after the refused replay — the fold is stopped", lock)
	}
}
