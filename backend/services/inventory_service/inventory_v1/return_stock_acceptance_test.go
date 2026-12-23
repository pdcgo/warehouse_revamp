package inventory_v1_test

import (
	"context"
	"fmt"
	"testing"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// RETURN STOCK — the owner's fourteen fields (docs/business/analytic/rpc_provide_decision.md —
// return-stock-is-the-owners-fourteen-fields): docs/acceptances/analytic/inventory_metric.md's `unittest` givens 26 and
// 28–31 (4 is with the other inventory givens in inventory_metric_acceptance_test.go; 24, 25 and 27 are app_development's
// `integration` givens, through selling's RPCs), then the writes' own rules — the events in any order, a redelivery, a
// transaction in each product row, the two warehouses, the filters.
//
// The case is made through inventory's REAL writes and listeners: Melati's order takes Product 1 (Kaos Hitam, one batch
// at Rp 10.000 a unit — and Kemeja at Rp 20.000) from Gudang 5; selling's events arrive as the broker delivers them
// (OrderStatusChanged into `return` naming the take, the return warehouse Gudang 6, the shop and the order's creator;
// `return → lost`; OrderReturnAccepted with the courier's ask), each at its instant; the return warehouse's accept is
// OrderTransactionReturn on the stock transaction's clock.

const (
	rsmShop1 = uint64(9_522_011)
	rsmShop2 = uint64(9_522_012)
	// The order's creator — the selling team's CS — and the owner who marks the return.
	rsmCS    = uint64(9_522_021)
	rsmOwner = uint64(9_522_022)
	// Melati's second product, at Rp 20.000 a unit.
	rsmKemeja = uint64(9_522_701)
	// A warehouse the selling team named as its return warehouse at the mark, before it moved the setting to Gudang 6.
	rsmOldReturnWarehouse = uint64(9_522_007)
)

type rsmBook struct {
	svc  *inventory_v1.Service
	db   *gorm.DB
	rack uint64
	n    uint64
}

// rsmStocked is Melati's stock in Gudang 5 — 10 Kaos Hitam at Rp 10.000 and 10 Kemeja at Rp 20.000, one batch each — and
// a rack at her return warehouse, Gudang 6.
func rsmStocked(t *testing.T) *rsmBook {
	t.Helper()

	b := &rsmBook{db: san_testdb.DB(t)}
	b.svc = inventory_v1.NewService(b.db, &recordingPoster{}, &recordingExpense{}, nil, nil, fakeFacts{
		otKaosHitam: {TeamID: otMelati, ProductCode: "KH-001", Name: "Kaos Hitam"},
		rsmKemeja:   {TeamID: otMelati, ProductCode: "KM-001", Name: "Kemeja"},
	}, nil, nil, nil, nil)

	rakA := newRack(t, b.svc, rtShipWarehouse, "rak-a")
	b.rack = newRack(t, b.svc, rtReturnWarehouse, "rak-r1")

	otRestock(t, b.svc, otMelati, otKaosHitam, 10, 100_000, []*inventoryv1.RestockPlacement{{PlacementId: rakA, Quantity: 10}})
	otRestock(t, b.svc, otMelati, rsmKemeja, 10, 200_000, []*inventoryv1.RestockPlacement{{PlacementId: rakA, Quantity: 10}})

	return b
}

// order is one of Melati's orders taking `lines` from Gudang 5: its id and its take.
func (b *rsmBook) order(t *testing.T, lines ...*inventoryv1.OrderTransactionLine) (uint64, uint64) {
	t.Helper()

	b.n++

	res, err := take(b.svc, fmt.Sprintf("key-rs-%d", b.n), lines...)
	if err != nil {
		t.Fatalf("order %d's take: %v", b.n, err)
	}

	return 9_522_100 + b.n, res.GetTransactionId()
}

// markAt is selling's OrderStatusChanged into `return`, `n` days ago, as the owner moved it: the order's take, the
// return warehouse `warehouse`, its shop and its creator.
func (b *rsmBook) markAt(t *testing.T, order, take, warehouse, shop, creator uint64, n int) {
	t.Helper()

	err := b.svc.OrderStatusChanged(context.Background(), timestamppb.New(daysAgo(n)), &eventsv1.OrderStatusChanged{
		TeamId: otMelati, OrderId: order, FromStatus: "shipped", ToStatus: "return", ActorId: rsmOwner,
		TakeTransactionId: take, ReturnWarehouseId: warehouse, ShopId: shop, CreatedByUserId: creator,
	})
	if err != nil {
		t.Fatalf("order %d marked return: %v", order, err)
	}
}

// mark is markAt with Gudang 6, Shop 1 and the CS who created the order.
func (b *rsmBook) mark(t *testing.T, order, take uint64, n int) {
	t.Helper()

	b.markAt(t, order, take, rtReturnWarehouse, rsmShop1, rsmCS, n)
}

// lost is selling's OrderStatusChanged `return → lost`, `n` days ago — the parcel never came back.
func (b *rsmBook) lost(t *testing.T, order uint64, n int) {
	t.Helper()

	err := b.svc.OrderStatusChanged(context.Background(), timestamppb.New(daysAgo(n)), &eventsv1.OrderStatusChanged{
		TeamId: otMelati, OrderId: order, FromStatus: "return", ToStatus: "lost", ActorId: rsmOwner,
	})
	if err != nil {
		t.Fatalf("order %d marked lost: %v", order, err)
	}
}

// accept is the return warehouse's accept, `n` days ago — OrderTransactionReturn as selling's accept calls it.
func (b *rsmBook) accept(t *testing.T, take uint64, n int, lines ...*inventoryv1.OrderTransactionReturnLine) uint64 {
	t.Helper()

	res, err := b.svc.OrderTransactionReturn(on(ctxUser(rtCrew), n), connect.NewRequest(&inventoryv1.OrderTransactionReturnRequest{
		TeamId: rtReturnWarehouse, SellingTeamId: otMelati, TakeTransactionId: take, Description: "return", Lines: lines,
	}))
	if err != nil {
		t.Fatalf("accept take %d: %v", take, err)
	}

	return res.Msg.GetTransactionId()
}

// accepted is selling's OrderReturnAccepted, `n` days ago, with the courier's ask.
func (b *rsmBook) accepted(t *testing.T, order uint64, cod float64, n int) {
	t.Helper()

	err := b.svc.OrderReturnAccepted(context.Background(), timestamppb.New(daysAgo(n)), &eventsv1.OrderReturnAccepted{
		TeamId: otMelati, OrderId: order, WarehouseId: rtReturnWarehouse, ActorId: rtCrew, CourierCharge: cod,
	})
	if err != nil {
		t.Fatalf("order %d's accept event: %v", order, err)
	}
}

// read is Return Stock as `who` (a role in Melati or in Gudang 6) over the window `from`..`to` days ago.
func (b *rsmBook) read(
	t *testing.T,
	role role_basev1.Role,
	group analytic_basev1.GroupType,
	keys *analytic_basev1.MetricKeys,
	from, to int,
	filters ...*analytic_basev1.FilterItem,
) *inventoryv1.MetricData {
	t.Helper()

	return imServe(t, b.svc, otMelati, rtReturnWarehouse, role).
		read(t, returnMetricID, group, keys, append([]*analytic_basev1.FilterItem{windowOf(dayOf(from), dayOf(to))}, filters...)...)
}

// day is Return Stock's row for `n` days ago, by day over the last week, as the selling owner.
func (b *rsmBook) day(t *testing.T, n int) *inventoryv1.InventoryReturnMetric {
	t.Helper()

	return b.read(t, role_basev1.Role_ROLE_SELLING_OWNER, analytic_basev1.GroupType_GROUP_TYPE_DAILY, dayKeys(dayOf(n)), 7, 0).
		GetReturnByDay().GetItems()[dayOf(n)]
}

// headline is Return Stock's headline over the last week, as the selling owner.
func (b *rsmBook) headline(t *testing.T) *inventoryv1.InventoryReturnMetric {
	t.Helper()

	return b.read(t, role_basev1.Role_ROLE_SELLING_OWNER, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil, 7, 0).
		GetReturnSummary()
}

// rsmFigs is the fourteen as one comparable line — money to 4 places, an unset amount as "-".
func rsmFigs(m *inventoryv1.InventoryReturnMetric) string {
	money := func(v *float64) string {
		if v == nil {
			return "-"
		}

		return fmt.Sprintf("%.4f", *v)
	}

	return fmt.Sprintf("created %d %s %d · accepted %d %s cod %.4f %d · missing %d %s · broken %d %s · cancel %d %s %d",
		m.GetCreatedCount(), money(m.CreatedValue), m.GetCreatedTransactionCount(),
		m.GetBackCount(), money(m.BackValue), m.GetAcceptedCodAmount(), m.GetAcceptedTransactionCount(),
		m.GetMissingCount(), money(m.MissingValue), m.GetBrokenCount(), money(m.BrokenValue),
		m.GetCancelCount(), money(m.CancelValue), m.GetCancelTransactionCount())
}

func wantFourteen(t *testing.T, what string, got *inventoryv1.InventoryReturnMetric, want string) {
	t.Helper()

	if rsmFigs(got) != want {
		t.Errorf("%s\n   got  %s\n   want %s", what, rsmFigs(got), want)
	}
}

// ═════ the givens ════════════════════════════════════════════════════════════════════════════════════════════════

// 26 — selling:all (group daily, return stock; a return of 3 Product 1 accepted today · 1 never came back · Rp 10.000 a
// unit, the price the order took), call MetricData → missing count 1, missing amount Rp 10.000.
func TestInventoryMetricAcceptance_26_TheMissingAndItsAmount(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := rsmStocked(t)
		order, taken := b.order(t, line(otKaosHitam, 3))
		b.mark(t, order, taken, 0)
		b.accept(t, taken, 0, rtLine(otKaosHitam, otKaosHitam, 0, 2, 0, 1, b.rack))

		row := b.read(t, role, analytic_basev1.GroupType_GROUP_TYPE_DAILY, dayKeys(dayOf(0)), 3, 0).
			GetReturnByDay().GetItems()[dayOf(0)]

		imCount(t, "missing count 1", row.GetMissingCount(), 1)
		imMoney(t, "missing amount Rp 10.000", row.MissingValue, 10_000)
	})
}

// 28 — selling:all (group shop, return stock; returns marked today: 3 units from Shop 1 · 2 units from Shop 2), call
// MetricData → Shop 1's row created count 3 · Shop 2's row created count 2.
func TestInventoryMetricAcceptance_28_ByShop(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := rsmStocked(t)
		one, takeOne := b.order(t, line(otKaosHitam, 3))
		two, takeTwo := b.order(t, line(otKaosHitam, 2))
		b.markAt(t, one, takeOne, rtReturnWarehouse, rsmShop1, rsmCS, 0)
		b.markAt(t, two, takeTwo, rtReturnWarehouse, rsmShop2, rsmCS, 0)

		rows := b.read(t, role, analytic_basev1.GroupType_GROUP_TYPE_SHOP, ids(rsmShop1, rsmShop2), 3, 0).
			GetReturnById().GetItems()

		imCount(t, "Shop 1 row: created count 3", rows[rsmShop1].GetCreatedCount(), 3)
		imCount(t, "Shop 2 row: created count 2", rows[rsmShop2].GetCreatedCount(), 2)
	})
}

// 29 — selling:all (group user, return stock; an order made by the CS · marked return by the owner), call MetricData →
// the units count in the CS's row, the order's creator.
func TestInventoryMetricAcceptance_29_ByUserIsTheOrdersCreator(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := rsmStocked(t)
		order, taken := b.order(t, line(otKaosHitam, 3))
		b.markAt(t, order, taken, rtReturnWarehouse, rsmShop1, rsmCS, 0) // ActorId: the owner (markAt)

		rows := b.read(t, role, analytic_basev1.GroupType_GROUP_TYPE_USER, ids(rsmCS, rsmOwner), 3, 0).
			GetReturnById().GetItems()

		imCount(t, "the CS's row (the order's creator): created count 3", rows[rsmCS].GetCreatedCount(), 3)
		imCount(t, "the owner's row (who marked it): created count 0", rows[rsmOwner].GetCreatedCount(), 0)
	})
}

// 30 — warehouse:all (group daily, return stock; a return accepted at Warehouse 1 today · the courier asked Rp 8.000),
// call MetricData → the counts, the transactions and the accepted COD amount Rp 8.000 given · no amount given.
func TestInventoryMetricAcceptance_30_AWarehouseReadsCountsAndTheCOD(t *testing.T) {
	imEachRole(t, imWarehouseAll, func(t *testing.T, role role_basev1.Role) {
		b := rsmStocked(t)
		order, taken := b.order(t, line(otKaosHitam, 3))
		b.mark(t, order, taken, 0)
		b.accept(t, taken, 0, rtLine(otKaosHitam, otKaosHitam, 0, 2, 1, 0, b.rack))
		b.accepted(t, order, 8_000, 0)

		row := b.read(t, role, analytic_basev1.GroupType_GROUP_TYPE_DAILY, dayKeys(dayOf(0)), 3, 0).
			GetReturnByDay().GetItems()[dayOf(0)]

		wantFourteen(t, "Gudang 6's day: counts, transactions and the COD — no amount", row,
			"created 3 - 1 · accepted 2 - cod 8000.0000 1 · missing 0 - · broken 1 - · cancel 0 - 0")
	})
}

// 31 — selling:all (group daily, return stock; a return of 3 Product 1 marked on Monday · accepted today), call
// MetricData → Monday's created count still 3, never lowered. "Monday" is three days ago.
func TestInventoryMetricAcceptance_31_TheAcceptNeverLowersCreated(t *testing.T) {
	imEachRole(t, imSellingAll, func(t *testing.T, role role_basev1.Role) {
		b := rsmStocked(t)
		order, taken := b.order(t, line(otKaosHitam, 3))
		b.mark(t, order, taken, 3)
		b.accept(t, taken, 0, rtLine(otKaosHitam, otKaosHitam, 0, 3, 0, 0, b.rack))
		b.accepted(t, order, 0, 0)

		byDay := b.read(t, role, analytic_basev1.GroupType_GROUP_TYPE_DAILY, dayKeys(dayOf(3), dayOf(0)), 3, 0).
			GetReturnByDay().GetItems()

		imCount(t, "Monday's created count still 3", byDay[dayOf(3)].GetCreatedCount(), 3)
		imCount(t, "today's created count 0", byDay[dayOf(0)].GetCreatedCount(), 0)
		imCount(t, "today's accepted count 3", byDay[dayOf(0)].GetBackCount(), 3)
	})
}

// ═════ the writes' own rules ═════════════════════════════════════════════════════════════════════════════════════

// THE FOURTEEN ON THEIR DAYS: an order of 3 marked three days ago, accepted yesterday — 1 broken, 1 missing, the courier
// asked Rp 8.000; another of 2 marked two days ago and lost today. Each fact on its own day, every amount at the batch
// price the order took (Rp 10.000).
func TestReturnStock_EachFieldOnItsDay(t *testing.T) {
	b := rsmStocked(t)

	one, takeOne := b.order(t, line(otKaosHitam, 3))
	b.mark(t, one, takeOne, 3)
	b.accept(t, takeOne, 1, rtLine(otKaosHitam, otKaosHitam, 0, 1, 1, 1, b.rack))
	b.accepted(t, one, 8_000, 1)

	two, takeTwo := b.order(t, line(otKaosHitam, 2))
	b.mark(t, two, takeTwo, 2)
	b.lost(t, two, 0)

	wantFourteen(t, "three days ago — the first marked", b.day(t, 3),
		"created 3 30000.0000 1 · accepted 0 0.0000 cod 0.0000 0 · missing 0 0.0000 · broken 0 0.0000 · cancel 0 0.0000 0")
	wantFourteen(t, "two days ago — the second marked", b.day(t, 2),
		"created 2 20000.0000 1 · accepted 0 0.0000 cod 0.0000 0 · missing 0 0.0000 · broken 0 0.0000 · cancel 0 0.0000 0")
	wantFourteen(t, "yesterday — the first accepted", b.day(t, 1),
		"created 0 0.0000 0 · accepted 1 10000.0000 cod 8000.0000 1 · missing 1 10000.0000 · broken 1 10000.0000 · cancel 0 0.0000 0")
	wantFourteen(t, "today — the second never arrived", b.day(t, 0),
		"created 0 0.0000 0 · accepted 0 0.0000 cod 0.0000 0 · missing 0 0.0000 · broken 0 0.0000 · cancel 2 20000.0000 1")
	wantFourteen(t, "the week", b.headline(t),
		"created 5 50000.0000 2 · accepted 1 10000.0000 cod 8000.0000 1 · missing 1 10000.0000 · broken 1 10000.0000 · cancel 2 20000.0000 1")
}

// EVENTS IN ANY ORDER (ordering-is-each-services-job): the accept, its event and a lost end all before their marks — the
// figures land when the mark does, the accept's rows gain the order's shop and creator, and a REDELIVERY of every event
// adds nothing.
func TestReturnStock_EventsInAnyOrderAndRedelivered(t *testing.T) {
	b := rsmStocked(t)

	one, takeOne := b.order(t, line(otKaosHitam, 3))
	b.accept(t, takeOne, 1, rtLine(otKaosHitam, otKaosHitam, 0, 2, 1, 0, b.rack))
	b.accepted(t, one, 6_000, 1)

	two, takeTwo := b.order(t, line(otKaosHitam, 2))
	b.lost(t, two, 0)

	// Before any mark: the accept is counted (it is inventory's own write), under no shop yet; nothing else is known.
	wantFourteen(t, "before the marks", b.headline(t),
		"created 0 0.0000 0 · accepted 2 20000.0000 cod 0.0000 1 · missing 0 0.0000 · broken 1 10000.0000 · cancel 0 0.0000 0")

	b.mark(t, one, takeOne, 2)
	b.mark(t, two, takeTwo, 1)

	want := "created 5 50000.0000 2 · accepted 2 20000.0000 cod 6000.0000 1 · missing 0 0.0000 · broken 1 10000.0000 · cancel 2 20000.0000 1"
	wantFourteen(t, "after the marks", b.headline(t), want)

	shop := b.read(t, role_basev1.Role_ROLE_SELLING_OWNER, analytic_basev1.GroupType_GROUP_TYPE_SHOP, ids(rsmShop1), 7, 0).
		GetReturnById().GetItems()[rsmShop1]
	wantFourteen(t, "Shop 1 — the accept's rows named by the late mark", shop, want)

	// Every event again, as a broker redelivers.
	b.mark(t, one, takeOne, 2)
	b.mark(t, two, takeTwo, 1)
	b.lost(t, two, 0)
	b.accepted(t, one, 6_000, 1)

	wantFourteen(t, "after every event again", b.headline(t), want)
}

// A TRANSACTION COUNTS ONCE IN EACH ROW IT TOUCHES: an order of 2 Kaos Hitam and 1 Kemeja is one created transaction on
// the headline, and one in each product's row.
func TestReturnStock_AReturnOfTwoProductsIsOneTransactionInEachRow(t *testing.T) {
	b := rsmStocked(t)

	order, taken := b.order(t, line(otKaosHitam, 2), line(rsmKemeja, 1))
	b.mark(t, order, taken, 0)

	imCount(t, "the headline's created transaction", b.headline(t).GetCreatedTransactionCount(), 1)

	rows := b.read(t, role_basev1.Role_ROLE_SELLING_OWNER, analytic_basev1.GroupType_GROUP_TYPE_PRODUCT,
		ids(otKaosHitam, rsmKemeja), 7, 0).GetReturnById().GetItems()

	wantFourteen(t, "Kaos Hitam", rows[otKaosHitam],
		"created 2 20000.0000 1 · accepted 0 0.0000 cod 0.0000 0 · missing 0 0.0000 · broken 0 0.0000 · cancel 0 0.0000 0")
	wantFourteen(t, "Kemeja", rows[rsmKemeja],
		"created 1 20000.0000 1 · accepted 0 0.0000 cod 0.0000 0 · missing 0 0.0000 · broken 0 0.0000 · cancel 0 0.0000 0")
}

// THE TWO WAREHOUSES: created and cancel under the return warehouse the mark named, the door's figures and the COD under
// the warehouse that accepted. Melati moved her return setting between the two: the mark named the old one.
func TestReturnStock_CreatedUnderTheReturnWarehouseTheDoorUnderTheAccepting(t *testing.T) {
	b := rsmStocked(t)

	order, taken := b.order(t, line(otKaosHitam, 3))
	b.markAt(t, order, taken, rsmOldReturnWarehouse, rsmShop1, rsmCS, 1)
	b.accept(t, taken, 0, rtLine(otKaosHitam, otKaosHitam, 0, 3, 0, 0, b.rack))
	b.accepted(t, order, 5_000, 0)

	rows := b.read(t, role_basev1.Role_ROLE_SELLING_OWNER, analytic_basev1.GroupType_GROUP_TYPE_WAREHOUSE,
		ids(rsmOldReturnWarehouse, rtReturnWarehouse), 7, 0).GetReturnById().GetItems()

	wantFourteen(t, "the return warehouse the mark named", rows[rsmOldReturnWarehouse],
		"created 3 30000.0000 1 · accepted 0 0.0000 cod 0.0000 0 · missing 0 0.0000 · broken 0 0.0000 · cancel 0 0.0000 0")
	wantFourteen(t, "the warehouse that accepted", rows[rtReturnWarehouse],
		"created 0 0.0000 0 · accepted 3 30000.0000 cod 5000.0000 1 · missing 0 0.0000 · broken 0 0.0000 · cancel 0 0.0000 0")
}

// A LATE MARK NAMES THE ACCEPT'S ROWS — an accept with no courier's ask, its event and the accept all before the mark:
// the accept's rows are written under no shop and no creator, and the mark names them (no COD fold to do it on its way).
func TestReturnStock_ALateMarkNamesTheAcceptsRows(t *testing.T) {
	b := rsmStocked(t)

	order, taken := b.order(t, line(otKaosHitam, 3))
	b.accept(t, taken, 0, rtLine(otKaosHitam, otKaosHitam, 0, 3, 0, 0, b.rack))
	b.accepted(t, order, 0, 0)
	b.mark(t, order, taken, 1)

	want := "created 0 0.0000 0 · accepted 3 30000.0000 cod 0.0000 1 · missing 0 0.0000 · broken 0 0.0000 · cancel 0 0.0000 0"

	shop := b.read(t, role_basev1.Role_ROLE_SELLING_OWNER, analytic_basev1.GroupType_GROUP_TYPE_SHOP, ids(rsmShop1), 0, 0).
		GetReturnById().GetItems()[rsmShop1]
	wantFourteen(t, "today under Shop 1", shop, want)

	user := b.read(t, role_basev1.Role_ROLE_SELLING_OWNER, analytic_basev1.GroupType_GROUP_TYPE_USER, ids(rsmCS), 0, 0).
		GetReturnById().GetItems()[rsmCS]
	wantFourteen(t, "today under the order's creator", user, want)
}

// THE SHOP AND USER FILTERS narrow to the order's shop and creator; the supplier group and filter are gone (the owner's
// B) — refused, never read.
func TestReturnStock_FiltersByShopAndUserAndNoSupplier(t *testing.T) {
	b := rsmStocked(t)

	one, takeOne := b.order(t, line(otKaosHitam, 3))
	two, takeTwo := b.order(t, line(otKaosHitam, 2))
	b.markAt(t, one, takeOne, rtReturnWarehouse, rsmShop1, rsmCS, 0)
	b.markAt(t, two, takeTwo, rtReturnWarehouse, rsmShop2, rsmOwner, 0)

	shop2 := &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_ShopFilter{ShopFilter: &analytic_basev1.ShopFilter{ShopId: rsmShop2}}}
	cs := &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_UserFilter{UserFilter: &analytic_basev1.UserFilter{UserId: rsmCS}}}

	imCount(t, "Shop 2 only", b.read(t, role_basev1.Role_ROLE_SELLING_OWNER, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
		nil, 7, 0, shop2).GetReturnSummary().GetCreatedCount(), 2)
	imCount(t, "the CS's orders only", b.read(t, role_basev1.Role_ROLE_SELLING_OWNER, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
		nil, 7, 0, cs).GetReturnSummary().GetCreatedCount(), 3)

	_, err := readMetric(b.svc, asRole(1, role_basev1.Role_ROLE_SELLING_OWNER), otMelati, returnMetricID,
		analytic_basev1.GroupType_GROUP_TYPE_SUPPLIER, ids(41), lastWeek())
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Errorf("grouped by supplier: %v — want InvalidArgument, the group is gone", err)
	}

	_, err = readMetric(b.svc, asRole(1, role_basev1.Role_ROLE_SELLING_OWNER), otMelati, returnMetricID,
		analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil, lastWeek(), supplierFilter(41))
	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Errorf("filtered by supplier: %v — want InvalidArgument, the filter is gone", err)
	}
}
