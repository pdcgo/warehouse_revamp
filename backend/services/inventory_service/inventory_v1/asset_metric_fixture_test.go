package inventory_v1_test

import (
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// THE ONGOING STOCK FIXTURE — Analitik's Assets ▸ Ongoing Stock (`metrics/inventory/ongoing`,
// docs/acceptances/analytic/asset_metric.md). The seed's names on this package's numbers:
//
//	Selling 1   octSeller (12) — owns Product 1 (201, Supplier 1 = 32) and Product 2 (202, Supplier 2 = 33), Rp 10.000 a
//	            unit each
//	Selling 2   15
//	Warehouse 1 octPusat (11), Rak og-w1 · Warehouse 2 octCabang (14), Rak og-w2
//
// Every case is made through inventory's REAL writes, each on its moment through the stock transaction's clock
// (inventory_ledgers.WithNow). Two stamps do not read that clock, so the fixture sets them to the step's moment after
// the step, as a run on that day stamps them: a restock accept's `accepted_at` (restock_request_accept.go stamps
// time.Now()), and a transfer's lost and arrived (WarehouseTransferMarkLost / Arrive are no stock transaction). A RETURN
// on the way is an `inventory_ongoing_returns` row (00071 — the sibling's listener writes it from selling's events) over
// a real order take of this fixture.

const ongoingMetricID = "metrics/inventory/ongoing"

const (
	ogSelling1   = octSeller
	ogSelling2   = uint64(15)
	ogWarehouse1 = octPusat
	ogWarehouse2 = octCabang
	ogSupplier1  = uint64(32)
	ogSupplier2  = uint64(33)
)

var (
	ogProduct1 = octProduct{201, "Product 1", 10_000, ogSupplier1}
	ogProduct2 = octProduct{202, "Product 2", 10_000, ogSupplier2}
	// ogProduct1Of2 is Selling 2's Product 1 — a restock carries only its team's own products, so Selling 2 restocks
	// one of its own catalogue.
	ogProduct1Of2 = octProduct{211, "Product 1", 10_000, ogSupplier1}
	// ogProduct3 names no supplier; ogProduct4 is Supplier 2's at Rp 40.000 — the search's ranking fixture.
	ogProduct3 = octProduct{203, "Product 3", 50_000, 0}
	ogProduct4 = octProduct{204, "Product 4", 40_000, ogSupplier2}
)

type ogBook struct {
	db           *gorm.DB
	svc          *inventory_v1.Service
	rack1, rack2 uint64
	orders       uint64
}

func newOgBook(t *testing.T) *ogBook {
	t.Helper()

	db := san_testdb.DB(t)
	svc := inventory_v1.NewService(db, nil, nil, fakeSuppliers{ogSupplier1: true, ogSupplier2: true}, nil, fakeFacts{
		ogProduct1.id:    {TeamID: ogSelling1, ProductCode: "P1", Name: ogProduct1.name},
		ogProduct2.id:    {TeamID: ogSelling1, ProductCode: "P2", Name: ogProduct2.name},
		ogProduct1Of2.id: {TeamID: ogSelling2, ProductCode: "P1", Name: ogProduct1Of2.name},
		ogProduct3.id:    {TeamID: ogSelling1, ProductCode: "P3", Name: ogProduct3.name},
		ogProduct4.id:    {TeamID: ogSelling1, ProductCode: "P4", Name: ogProduct4.name},
	}, nil, nil, nil, nil)

	return &ogBook{
		db:    db,
		svc:   svc,
		rack1: newRack(t, svc, ogWarehouse1, "og-w1"),
		rack2: newRack(t, svc, ogWarehouse2, "og-w2"),
	}
}

// ogAt is noon (Jakarta) of a calendar day.
func ogAt(y int, m time.Month, d int) time.Time {
	return time.Date(y, m, d, 12, 0, 0, 0, metricWIB)
}

func (b *ogBook) must(t *testing.T, what string, err error) {
	t.Helper()

	if err != nil {
		t.Fatalf("%s: %v", what, err)
	}
}

func (b *ogBook) stamp(t *testing.T, table, column string, id uint64, at time.Time) {
	t.Helper()

	b.must(t, fmt.Sprintf("stamp %s.%s", table, column),
		b.db.Exec(`UPDATE `+table+` SET `+column+` = ? WHERE id = ?`, at, id).Error)
}

// restock raises a restock of `team` into `warehouse` at `at`.
func (b *ogBook) restock(t *testing.T, at time.Time, team, warehouse uint64, lines ...octLine) *inventoryv1.RestockRequest {
	t.Helper()

	res, err := b.svc.RestockRequestCreate(inventory_ledgers.WithNow(ctxUser(1), at), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: team, WarehouseId: warehouse, Items: octItems(lines),
	}))
	b.must(t, "restock create", err)

	return res.Msg.GetRequest()
}

func (b *ogBook) rackOf(warehouse uint64) uint64 {
	if warehouse == ogWarehouse2 {
		return b.rack2
	}

	return b.rack1
}

// accept counts every line in, all good, at `at`.
func (b *ogBook) accept(t *testing.T, r *inventoryv1.RestockRequest, at time.Time) {
	t.Helper()

	lines := make([]*inventoryv1.RestockRequestReceivedLine, 0, len(r.GetItems()))
	for _, item := range r.GetItems() {
		lines = append(lines, &inventoryv1.RestockRequestReceivedLine{
			ItemId: item.GetId(), ReceivedCount: item.GetCount(), Placements: placedOn(b.rackOf(r.GetWarehouseId()), item.GetCount()),
		})
	}

	_, err := b.svc.RestockRequestAccept(inventory_ledgers.WithNow(ctxUser(7), at), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
		TeamId: r.GetWarehouseId(), RequestId: r.GetId(), Lines: lines,
	}))
	b.must(t, "restock accept", err)

	b.stamp(t, "restocks", "accepted_at", r.GetId(), at)
}

func (b *ogBook) cancel(t *testing.T, r *inventoryv1.RestockRequest, at time.Time) {
	t.Helper()

	_, err := b.svc.RestockRequestCancel(inventory_ledgers.WithNow(ctxUser(1), at), connect.NewRequest(&inventoryv1.RestockRequestCancelRequest{
		TeamId: r.GetRequestingTeamId(), RequestId: r.GetId(),
	}))
	b.must(t, "restock cancel", err)
}

func (b *ogBook) markLost(t *testing.T, r *inventoryv1.RestockRequest, at time.Time) {
	t.Helper()

	_, err := b.svc.RestockRequestMarkLost(inventory_ledgers.WithNow(ctxUser(1), at), connect.NewRequest(&inventoryv1.RestockRequestMarkLostRequest{
		TeamId: r.GetRequestingTeamId(), RequestId: r.GetId(),
	}))
	b.must(t, "restock mark lost", err)
}

func (b *ogBook) arrive(t *testing.T, r *inventoryv1.RestockRequest, at time.Time) {
	t.Helper()

	_, err := b.svc.RestockRequestArrive(inventory_ledgers.WithNow(ctxUser(7), at), connect.NewRequest(&inventoryv1.RestockRequestArriveRequest{
		TeamId: r.GetWarehouseId(), RequestId: r.GetId(),
	}))
	b.must(t, "restock arrive", err)
}

// stock puts `count` of the product on Warehouse 1's rack, Selling 1's, at Rp 10.000 a unit — a restock raised and
// accepted NOW, so it is never on the way at any day's end.
func (b *ogBook) stock(t *testing.T, product octProduct, count int64) {
	t.Helper()

	now := time.Now()
	b.accept(t, b.restock(t, now, ogSelling1, ogWarehouse1, octLine{product, count}), now)
}

// transfer sends `count` Product 1 of Selling 1 from Warehouse 1 to Warehouse 2 at `at` — its out-leg — and ships it.
func (b *ogBook) transfer(t *testing.T, at time.Time, count int64) *inventoryv1.WarehouseTransfer {
	t.Helper()

	res, err := b.svc.WarehouseTransferCreate(inventory_ledgers.WithNow(ctxUser(8), at), connect.NewRequest(&inventoryv1.WarehouseTransferCreateRequest{
		TeamId: ogSelling1, FromWarehouseId: ogWarehouse1, ToWarehouseId: ogWarehouse2,
		Lines: []*inventoryv1.WarehouseTransferLine{wtLine(ogProduct1.id, count)}, Note: "to Warehouse 2",
	}))
	b.must(t, "transfer create", err)

	tr := res.Msg.GetTransfer()

	_, err = b.svc.WarehouseTransferProcess(ctxUser(31), connect.NewRequest(&inventoryv1.WarehouseTransferProcessRequest{
		TeamId: ogWarehouse1, TransferId: tr.GetId(),
	}))
	b.must(t, "transfer process", err)

	_, err = b.svc.WarehouseTransferShip(ctxUser(31), connect.NewRequest(&inventoryv1.WarehouseTransferShipRequest{
		TeamId: ogWarehouse1, TransferId: tr.GetId(),
	}))
	b.must(t, "transfer ship", err)

	return tr
}

func (b *ogBook) transferAccept(t *testing.T, tr *inventoryv1.WarehouseTransfer, at time.Time) {
	t.Helper()

	item := itemOf(t, tr, ogProduct1.id)

	_, err := b.svc.WarehouseTransferAccept(inventory_ledgers.WithNow(ctxUser(41), at), connect.NewRequest(&inventoryv1.WarehouseTransferAcceptRequest{
		TeamId: ogWarehouse2, TransferId: tr.GetId(),
		Lines: []*inventoryv1.WarehouseTransferCountedLine{counted(item, item.GetCount(), 0, b.rack2)},
	}))
	b.must(t, "transfer accept", err)
}

func (b *ogBook) transferLost(t *testing.T, tr *inventoryv1.WarehouseTransfer, at time.Time) {
	t.Helper()

	_, err := b.svc.WarehouseTransferMarkLost(ctxUser(8), connect.NewRequest(&inventoryv1.WarehouseTransferMarkLostRequest{
		TeamId: ogSelling1, TransferId: tr.GetId(),
	}))
	b.must(t, "transfer mark lost", err)

	b.stamp(t, "warehouse_transfers", "lost_at", tr.GetId(), at)
}

func (b *ogBook) transferArrive(t *testing.T, tr *inventoryv1.WarehouseTransfer, at time.Time) {
	t.Helper()

	_, err := b.svc.WarehouseTransferArrive(ctxUser(41), connect.NewRequest(&inventoryv1.WarehouseTransferArriveRequest{
		TeamId: ogWarehouse2, TransferId: tr.GetId(),
	}))
	b.must(t, "transfer arrive", err)

	b.stamp(t, "warehouse_transfers", "arrived_at", tr.GetId(), at)
}

// take is Selling 1's order taking `qty` of the product from Warehouse 1 — the take's transaction.
func (b *ogBook) take(t *testing.T, product octProduct, qty int64) uint64 {
	t.Helper()

	b.orders++

	res, err := b.svc.OrderTransactionCreate(ctxUser(8), connect.NewRequest(&inventoryv1.OrderTransactionCreateRequest{
		TeamId: ogSelling1, IdempotencyKey: fmt.Sprintf("og-order-%d", b.orders), WarehouseId: ogWarehouse1,
		Lines: []*inventoryv1.OrderTransactionLine{line(product.id, qty)},
	}))
	b.must(t, "order take", err)

	return res.Msg.GetTransactionId()
}

// returning is the order's return on its way back to Warehouse 2 — the row inventory keeps from selling's events:
// marked at `marked` (nil = the mark has not arrived), ended at `ended` (nil = still on the way).
func (b *ogBook) returning(t *testing.T, order, take uint64, marked, ended *time.Time) {
	t.Helper()

	b.must(t, "ongoing return row", b.db.Create(&models.OngoingReturn{
		OrderID: order, TeamID: ogSelling1, WarehouseID: ogWarehouse2, TakeTransactionID: take, MarkedAt: marked, EndedAt: ended,
	}).Error)
}

func ogTime(at time.Time) *time.Time {
	return &at
}

// ogRead is one role's MetricData of Ongoing stock as the app serves it (imServe: the validator and the real access
// interceptor), Selling 1 and Warehouse 1 the fixture's teams.
func (b *ogBook) ogRead(
	t *testing.T,
	role role_basev1.Role,
	group analytic_basev1.GroupType,
	keys *analytic_basev1.MetricKeys,
	filters ...*analytic_basev1.FilterItem,
) *inventoryv1.MetricData {
	t.Helper()

	return imServe(t, b.svc, ogSelling1, ogWarehouse1, role).read(t, ongoingMetricID, group, keys, filters...)
}

// today is the role's daily row for today, over the last few days.
func (b *ogBook) today(t *testing.T, role role_basev1.Role) *inventoryv1.InventoryOngoingMetric {
	t.Helper()

	return b.ogRead(t, role, analytic_basev1.GroupType_GROUP_TYPE_DAILY, dayKeys(dayOf(0)), windowOf(dayOf(3), dayOf(0))).
		GetOngoingByDay().GetItems()[dayOf(0)]
}

// ═════ ready stock (givens 21–25) ══════════════════════════════════════════════════════════════════════════════

// stockAt puts `count` of the product on Warehouse 1's rack, Selling 1's, at Rp 10.000 a unit — a restock raised and
// accepted at `at`, so the units are READY from that day on.
func (b *ogBook) stockAt(t *testing.T, at time.Time, product octProduct, count int64) {
	t.Helper()

	b.accept(t, b.restock(t, at, ogSelling1, ogWarehouse1, octLine{product, count}), at)
}

// takeAt is Selling 1's order taking `qty` of the product from Warehouse 1 at `at` — a sale, on the stock
// transaction's clock.
func (b *ogBook) takeAt(t *testing.T, at time.Time, product octProduct, qty int64) {
	t.Helper()

	b.orders++

	_, err := b.svc.OrderTransactionCreate(inventory_ledgers.WithNow(ctxUser(8), at), connect.NewRequest(&inventoryv1.OrderTransactionCreateRequest{
		TeamId: ogSelling1, IdempotencyKey: fmt.Sprintf("og-order-%d", b.orders), WarehouseId: ogWarehouse1,
		Lines: []*inventoryv1.OrderTransactionLine{line(product.id, qty)},
	}))
	b.must(t, "order take", err)
}

// revalue corrects Selling 1's batch of the product at Warehouse 1 to `price` a unit at `at` — a price correction
// (BatchRevalue), which moves the units left's value and no unit.
func (b *ogBook) revalue(t *testing.T, at time.Time, product octProduct, price float64) {
	t.Helper()

	var batch models.Batch

	err := b.db.
		Where("product_id = ? AND warehouse_id = ?", product.id, ogWarehouse1).
		First(&batch).
		Error
	b.must(t, "the batch to revalue", err)

	_, err = b.svc.BatchRevalue(inventory_ledgers.WithNow(ctxUser(8), at), connect.NewRequest(&inventoryv1.BatchRevalueRequest{
		TeamId: ogSelling1, BatchId: batch.ID, ExpectedPriceUnit: batch.PriceUnit, NewPriceUnit: price,
		Reason: "the invoice said otherwise",
	}))
	b.must(t, "revalue", err)
}

// readyRead is one role's MetricData of Ready stock as the app serves it (imServe), Selling 1 and Warehouse 1 the
// fixture's teams.
func (b *ogBook) readyRead(
	t *testing.T,
	role role_basev1.Role,
	group analytic_basev1.GroupType,
	keys *analytic_basev1.MetricKeys,
	filters ...*analytic_basev1.FilterItem,
) *inventoryv1.MetricData {
	t.Helper()

	return imServe(t, b.svc, ogSelling1, ogWarehouse1, role).read(t, readyMetricID, group, keys, filters...)
}

// readyToday is the role's Ready stock daily row for today, over the last few days.
func (b *ogBook) readyToday(t *testing.T, role role_basev1.Role) *inventoryv1.InventoryReadyMetric {
	t.Helper()

	return b.readyRead(t, role, analytic_basev1.GroupType_GROUP_TYPE_DAILY, dayKeys(dayOf(0)), windowOf(dayOf(3), dayOf(0))).
		GetReadyByDay().GetItems()[dayOf(0)]
}
