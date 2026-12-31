package selling_v1_test

import (
	"context"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// the-warehouse-list-filters-by-ship-by-deadline — Batas kirim: past now · the rest of today · from tomorrow on, Asia/
// Jakarta, among the orders whose clock still runs (pending, processed, picked, packed); an order with no deadline is
// under none. The list, its count, the stat and the export read it alike.

// jakarta is UTC+7, no daylight saving — the warehouse's calendar (the-system-runs-on-jakarta-time).
var jakarta = time.FixedZone("WIB", 7*60*60)

// seedDeadlineOrder writes one order of team 2 shipping from testWarehouse, in `status`, with this ship-by deadline —
// nil = none recorded.
func seedDeadlineOrder(t *testing.T, db *gorm.DB, shopID uint64, ref, status string, deadline *time.Time) uint64 {
	t.Helper()

	order := selling_service_models.Order{
		IdempotencyKey: newOrderKey(),
		TeamID:         2, ShopID: shopID, WarehouseID: testWarehouse,
		Status: status, OrderExternalRefID: ref, Address: &selling_service_models.OrderAddress{CustomerName: "Budi"},
		PlatformShipmentDeadline: deadline,
	}

	err := db.Create(&order).Error
	if err != nil {
		t.Fatalf("seed order %s: %v", ref, err)
	}

	return order.ID
}

func at(t time.Time) *time.Time {
	return &t
}

func deadlineFilter(window sellingv1.OrderDeadlineWindow) *sellingv1.OrderListFilter {
	return &sellingv1.OrderListFilter{ShipmentDeadline: window}
}

func TestOrderList_FiltersByTheShipByDeadline(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	// 31 December, 15:00 in Jakarta.
	now := time.Date(2026, time.December, 31, 15, 0, 0, 0, jakarta)
	selling_v1.SetOrderClock(t, now)

	tomorrow := time.Date(2027, time.January, 1, 0, 0, 0, 0, jakarta)

	overdue := seedDeadlineOrder(t, db, shop, "OVERDUE", "processed", at(now.Add(-time.Hour)))
	thisMorning := seedDeadlineOrder(t, db, shop, "THIS-MORNING", "packed", at(now.Add(-14*time.Hour)))
	// Due at this very second: not past yet — today.
	dueNow := seedDeadlineOrder(t, db, shop, "DUE-NOW", "pending", at(now))
	lastSecond := seedDeadlineOrder(t, db, shop, "LAST-SECOND", "picked", at(tomorrow.Add(-time.Second)))
	// Midnight belongs to tomorrow.
	midnight := seedDeadlineOrder(t, db, shop, "MIDNIGHT", "packed", at(tomorrow))
	nextWeek := seedDeadlineOrder(t, db, shop, "NEXT-WEEK", "processed", at(now.Add(7*24*time.Hour)))

	// The clock has stopped: handed over, or cancelled — under none, whatever the deadline says.
	handedOver := seedDeadlineOrder(t, db, shop, "HANDED-OVER", "shipping", at(now.Add(-time.Hour)))
	cancelled := seedDeadlineOrder(t, db, shop, "CANCELLED", "cancel", at(now.Add(time.Hour)))
	// No deadline recorded: under none.
	none := seedDeadlineOrder(t, db, shop, "NONE", "pending", nil)

	// Read from both ends of the order: the warehouse's list (the screen's) and the selling team's.
	for _, team := range []uint64{testWarehouse, 2} {
		wantOrders(t, listFiltered(t, svc, team, deadlineFilter(sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_OVERDUE)),
			overdue, thisMorning)
		wantOrders(t, listFiltered(t, svc, team, deadlineFilter(sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_TODAY)),
			dueNow, lastSecond)
		wantOrders(t, listFiltered(t, svc, team, deadlineFilter(sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_LATER)),
			midnight, nextWeek)

		// No window: every order, those with no live deadline included.
		wantOrders(t, listFiltered(t, svc, team, deadlineFilter(sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_UNSPECIFIED)),
			overdue, thisMorning, dueNow, lastSecond, midnight, nextWeek, handedOver, cancelled, none)
	}

	// ANDed with the tab, like every filter: Selesai dikemas's later ones; Sudah diserahkan has no live deadline at all.
	packedLater := deadlineFilter(sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_LATER)
	packedLater.Status = sellingv1.OrderStatus_ORDER_STATUS_PACKED
	wantOrders(t, listFiltered(t, svc, testWarehouse, packedLater), midnight)

	handedOverdue := deadlineFilter(sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_OVERDUE)
	handedOverdue.Status = sellingv1.OrderStatus_ORDER_STATUS_SHIPPING
	wantOrders(t, listFiltered(t, svc, testWarehouse, handedOverdue))
}

// THE DAY IS JAKARTA'S. Half an hour before Jakarta's midnight it is still afternoon in UTC: a deadline ten minutes
// after Jakarta's midnight is tomorrow's. Half an hour after it, the whole Jakarta day ahead is today — a UTC day would
// end at 07:00 and call the evening's deadline later.
func TestOrderList_TheShipByDayIsJakartas(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	newYear := time.Date(2027, time.January, 1, 0, 0, 0, 0, jakarta)
	justAfter := seedDeadlineOrder(t, db, shop, "JUST-AFTER", "processed", at(newYear.Add(10*time.Minute)))
	evening := seedDeadlineOrder(t, db, shop, "EVENING", "processed", at(newYear.Add(20*time.Hour)))

	today := deadlineFilter(sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_TODAY)
	later := deadlineFilter(sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_LATER)

	selling_v1.SetOrderClock(t, newYear.Add(-30*time.Minute))
	wantOrders(t, listFiltered(t, svc, testWarehouse, today))
	wantOrders(t, listFiltered(t, svc, testWarehouse, later), justAfter, evening)

	selling_v1.SetOrderClock(t, newYear.Add(30*time.Minute))
	wantOrders(t, listFiltered(t, svc, testWarehouse, today), evening)
	wantOrders(t, listFiltered(t, svc, testWarehouse, later))
	wantOrders(t, listFiltered(t, svc, testWarehouse, deadlineFilter(sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_OVERDUE)),
		justAfter)
}

// The stat counts what the list shows, and the export writes it: the same window, the same orders.
func TestOrderStatAndExport_FilterByTheShipByDeadline(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	now := time.Date(2026, time.December, 31, 15, 0, 0, 0, jakarta)
	selling_v1.SetOrderClock(t, now)

	seedDeadlineOrder(t, db, shop, "OVERDUE-1", "processed", at(now.Add(-time.Hour)))
	seedDeadlineOrder(t, db, shop, "OVERDUE-2", "packed", at(now.Add(-2*time.Hour)))
	seedDeadlineOrder(t, db, shop, "TODAY", "picked", at(now.Add(time.Hour)))
	seedDeadlineOrder(t, db, shop, "HANDED-OVER", "shipping", at(now.Add(-time.Hour)))
	seedDeadlineOrder(t, db, shop, "NONE", "pending", nil)

	stat, err := svc.OrderStat(context.Background(), connect.NewRequest(&sellingv1.OrderStatRequest{
		TeamId: testWarehouse,
		Filter: &sellingv1.OrderStatFilter{ShipmentDeadline: sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_OVERDUE},
	}))
	if err != nil {
		t.Fatalf("OrderStat: %v", err)
	}

	counts := map[sellingv1.OrderStatus]int64{}
	for _, row := range stat.Msg.GetByStatus() {
		counts[row.GetStatus()] += row.GetCount()
	}

	want := map[sellingv1.OrderStatus]int64{
		sellingv1.OrderStatus_ORDER_STATUS_PROCESSED: 1,
		sellingv1.OrderStatus_ORDER_STATUS_PACKED:    1,
	}
	for status, n := range want {
		if counts[status] != n {
			t.Fatalf("the stat counts %v, want %v — the same set as the list", counts, want)
		}
	}

	var total int64
	for _, n := range counts {
		total += n
	}

	if total != 2 {
		t.Fatalf("the stat counts %d overdue orders %v, want 2", total, counts)
	}

	store := &fakeExports{}
	run := export(t, db, store, &sellingv1.OrderExportRequest{
		TeamId: testWarehouse,
		Filter: deadlineFilter(sellingv1.OrderDeadlineWindow_ORDER_DEADLINE_WINDOW_OVERDUE),
		View:   sellingv1.OrderExportView_ORDER_EXPORT_VIEW_WAREHOUSE,
	})

	if len(run.rows) != 3 {
		t.Fatalf("%d rows (header included), want 3 — the header and the two overdue orders: %v", len(run.rows), run.rows)
	}
}

// the-warehouse-lists-date-has-a-type-per-status — Pengemasan and Dibatalkan: the FIRST time the order entered `picked`
// or `cancel`, read off the timeline as the other five are.
func TestOrderList_FiltersByTheDayAnOrderEnteredPickedOrCancel(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)
	shop := insertShop(t, db, 2, "Toko A", "TOKO-A", "shopee")

	// Picked on the 11th, sent back to Perlu konfirmasi, picked again on the 20th: it keeps the 11th.
	pickedIn := seedImportOrder(t, db, shop, "PICKED-IN", "picked")
	timelineRow(t, db, pickedIn, "processed", enteredDay(10, 9))
	timelineRow(t, db, pickedIn, "picked", enteredDay(11, 9))
	timelineRow(t, db, pickedIn, "pending", enteredDay(15, 9))
	timelineRow(t, db, pickedIn, "picked", enteredDay(20, 9))

	// Picked on the 5th — before the window — and packed since.
	pickedBefore := seedImportOrder(t, db, shop, "PICKED-BEFORE", "packed")
	timelineRow(t, db, pickedBefore, "picked", enteredDay(5, 9))
	timelineRow(t, db, pickedBefore, "packed", enteredDay(11, 9))

	// Cancelled on the 12th, the window's last day.
	cancelledIn := seedImportOrder(t, db, shop, "CANCELLED-IN", "cancel")
	timelineRow(t, db, cancelledIn, "cancel", enteredDay(12, 23))

	// Cancelled on the 13th — after the window.
	cancelledAfter := seedImportOrder(t, db, shop, "CANCELLED-AFTER", "cancel")
	timelineRow(t, db, cancelledAfter, "cancel", enteredDay(13, 8))

	picked := listFiltered(t, svc, testWarehouse, enteredWindow(sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_PICKED))
	wantOrders(t, picked, pickedIn)

	if got := dateEnteredOf(t, picked, pickedIn); got != enteredDay(11, 9).Unix() {
		t.Fatalf("the re-picked order is dated %v, want its FIRST entry, the 11th", time.Unix(got, 0).UTC())
	}

	cancelled := listFiltered(t, svc, testWarehouse, enteredWindow(sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_CANCEL))
	wantOrders(t, cancelled, cancelledIn)

	if got := dateEnteredOf(t, cancelled, cancelledIn); got != enteredDay(12, 23).Unix() {
		t.Fatalf("the cancelled order is dated %v, want the 12th", time.Unix(got, 0).UTC())
	}

	// The stat counts the same set.
	stat, err := svc.OrderStat(context.Background(), connect.NewRequest(&sellingv1.OrderStatRequest{
		TeamId: testWarehouse,
		Filter: &sellingv1.OrderStatFilter{
			DateField:       sellingv1.OrderDateField_ORDER_DATE_FIELD_ENTERED_CANCEL,
			CreatedFromUnix: enteredDay(10, 0).Unix(),
			CreatedToUnix:   enteredDay(12, 23).Unix(),
		},
	}))
	if err != nil {
		t.Fatalf("OrderStat: %v", err)
	}

	var total int64
	for _, row := range stat.Msg.GetByStatus() {
		total += row.GetCount()
	}

	if total != 1 {
		t.Fatalf("the stat counts %d orders cancelled in the window, want 1", total)
	}
}
