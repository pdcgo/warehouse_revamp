package selling_v1_test

import (
	"os"
	"strconv"
	"strings"
	"testing"
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_event"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// THE ORDER STATUS `picked` IS `packed` (the-picked-status-is-renamed-packed-inside-too, owner "B"): selling 00057 run
// for real inside this test's transaction — its Down first, so the rows are written the old way, then its Up, then its
// Down again. Every place selling keeps an order status by its text moves, and nothing else does:
//
//	orders.status                'picked' → 'packed'; a processed order stays processed
//	order_timeline_logs.status   a move into picked → packed; a note row ('') stays a note
//	order_daily_reports.metric   moves_picked → moves_packed, and the CHECK refuses the old value
//	order_event_logs.raw         a claimed OrderStatusChanged's fromStatus / toStatus, protojson's spacing either way
//	orders_reprint_label_idx     its predicate names packed (the list's filter literal), never picked
//
// All of it rolls back with the test.
func TestPackedMigration_EveryStoredPickedBecomesPacked(t *testing.T) {
	db := san_testdb.DB(t)

	up, down := packedMigration(t)

	err := db.Exec(down).Error
	if err != nil {
		t.Fatalf("run the migration's Down: %v", err)
	}

	shop := insertShop(t, db, 2, "Toko Kemas", "TOKO-KEMAS", "shopee")
	picked := seedImportOrder(t, db, shop, "MIG-PICKED", "picked")
	processed := seedImportOrder(t, db, shop, "MIG-PROCESSED", "processed")

	at := time.Date(2026, time.November, 30, 9, 0, 0, 0, time.UTC)
	timelineRow(t, db, picked, "processed", at)
	timelineRow(t, db, picked, "picked", at.Add(time.Hour))

	err = db.Exec(`INSERT INTO order_timeline_logs (order_id, status, note, "from") VALUES (?, '', 'packed it with care', 'warehouse')`,
		picked).Error
	if err != nil {
		t.Fatalf("seed a note row: %v", err)
	}

	// A team of its own, so a report row another run committed is never read.
	const team = 8_800_057

	for _, metric := range []string{"moves_confirmed", "moves_picked"} {
		err = db.Exec(`INSERT INTO order_daily_reports (day, metric, team_id, shop_id, warehouse_id, user_id, order_count, total, mp_total)
			VALUES ('2026-11-30', ?, ?, ?, 0, 0, 1, 0, 0)`, metric, team, shop).Error
		if err != nil {
			t.Fatalf("seed the %s report row the old way: %v", metric, err)
		}
	}

	compact := "order-status-changed:" + strconv.FormatUint(picked, 10) + "-mig-a"
	spaced := "order-status-changed:" + strconv.FormatUint(picked, 10) + "-mig-b"
	seedEventLog(t, db, compact, string(statusChangedRaw(t, picked, "processed", "picked")))
	// protojson spaces its output at random: a claim may hold either spelling.
	seedEventLog(t, db, spaced, strings.Replace(string(statusChangedRaw(t, picked, "picked", "shipping")),
		`"fromStatus":`, `"fromStatus" :  `, 1))

	err = db.Exec(up).Error
	if err != nil {
		t.Fatalf("run the migration's Up: %v", err)
	}

	if got := statusOf(t, db, picked); got != "packed" {
		t.Errorf("the picked order reads %q after the Up, want packed", got)
	}

	if got := statusOf(t, db, processed); got != "processed" {
		t.Errorf("the processed order reads %q after the Up, want it untouched", got)
	}

	if got := timelineStatuses(t, db, picked); got != "processed,packed," {
		t.Errorf("the timeline reads %q after the Up, want processed,packed, and the note row still a note", got)
	}

	if got := reportMetrics(t, db, team); got != "moves_confirmed,moves_packed" {
		t.Errorf("the report rows read %q after the Up, want moves_confirmed,moves_packed", got)
	}

	refusesMetric(t, db, team, "moves_picked")

	if from, to := claimedMove(t, db, compact); from != "processed" || to != "packed" {
		t.Errorf("the claimed move reads %s → %s after the Up, want processed → packed", from, to)
	}

	if from, to := claimedMove(t, db, spaced); from != "packed" || to != "shipping" {
		t.Errorf("the spaced claim reads %s → %s after the Up, want packed → shipping", from, to)
	}

	if def := reprintIndexDef(t, db); !strings.Contains(def, "'packed'") || strings.Contains(def, "picked") {
		t.Errorf("orders_reprint_label_idx after the Up is %q — want its predicate to name packed, never picked", def)
	}

	// …and the Down turns every one of them back.
	err = db.Exec(down).Error
	if err != nil {
		t.Fatalf("run the migration's Down again: %v", err)
	}

	if got := statusOf(t, db, picked); got != "picked" {
		t.Errorf("the order reads %q after the Down, want picked", got)
	}

	if got := timelineStatuses(t, db, picked); got != "processed,picked," {
		t.Errorf("the timeline reads %q after the Down, want processed,picked,", got)
	}

	if got := reportMetrics(t, db, team); got != "moves_confirmed,moves_picked" {
		t.Errorf("the report rows read %q after the Down, want moves_confirmed,moves_picked", got)
	}

	if from, to := claimedMove(t, db, compact); from != "processed" || to != "picked" {
		t.Errorf("the claimed move reads %s → %s after the Down, want processed → picked", from, to)
	}

	if def := reprintIndexDef(t, db); !strings.Contains(def, "'picked'") || strings.Contains(def, "packed") {
		t.Errorf("orders_reprint_label_idx after the Down is %q — want picked back", def)
	}

	err = db.Exec(up).Error
	if err != nil {
		t.Fatalf("run the migration's Up again: %v", err)
	}
}

// packedMigration is selling 00057 split at its Down.
func packedMigration(t *testing.T) (string, string) {
	t.Helper()

	raw, err := os.ReadFile("../db_migrations/00057_order_status_picked_becomes_packed.sql")
	if err != nil {
		t.Fatalf("the migration: %v", err)
	}

	parts := strings.SplitN(string(raw), "-- +goose Down", 2)
	if len(parts) != 2 {
		t.Fatal("the migration has no Down")
	}

	return parts[0], parts[1]
}

// statusChangedRaw is an OrderStatusChanged as the fold claims it — the event through san_event's own codec.
func statusChangedRaw(t *testing.T, orderID uint64, from, to string) []byte {
	t.Helper()

	raw, err := san_event.Marshal(&eventsv1.Event{
		EventId:     "order-status-changed:" + strconv.FormatUint(orderID, 10),
		OccurredAt:  timestamppb.New(time.Date(2026, time.November, 30, 10, 0, 0, 0, time.UTC)),
		AggregateId: "order:" + strconv.FormatUint(orderID, 10),
		Message: &eventsv1.Event_OrderStatusChanged{
			OrderStatusChanged: &eventsv1.OrderStatusChanged{
				TeamId: 2, OrderId: orderID, FromStatus: from, ToStatus: to, TimelineLogId: 1,
			},
		},
	})
	if err != nil {
		t.Fatalf("marshal the event: %v", err)
	}

	return raw
}

func seedEventLog(t *testing.T, db *gorm.DB, id, raw string) {
	t.Helper()

	err := db.Exec(`INSERT INTO order_event_logs (id, raw, day) VALUES (?, ?, '2026-11-30')`, id, []byte(raw)).Error
	if err != nil {
		t.Fatalf("seed the claim %s: %v", id, err)
	}
}

// claimedMove reads a claim back through san_event's codec — what a person questioning a figure would read.
func claimedMove(t *testing.T, db *gorm.DB, id string) (string, string) {
	t.Helper()

	var row struct {
		Raw []byte
	}

	err := db.Raw(`SELECT raw FROM order_event_logs WHERE id = ?`, id).
		Scan(&row).
		Error
	if err != nil {
		t.Fatalf("read the claim %s: %v", id, err)
	}

	event, err := san_event.Unmarshal(row.Raw)
	if err != nil {
		t.Fatalf("decode the claim %s (%s): %v", id, row.Raw, err)
	}

	move := event.GetOrderStatusChanged()

	return move.GetFromStatus(), move.GetToStatus()
}

// timelineStatuses is the order's timeline rows' status, oldest first, comma-joined — empty for a note row.
func timelineStatuses(t *testing.T, db *gorm.DB, orderID uint64) string {
	t.Helper()

	var statuses []string

	err := db.Raw(`SELECT status FROM order_timeline_logs WHERE order_id = ? ORDER BY id`, orderID).
		Scan(&statuses).
		Error
	if err != nil {
		t.Fatalf("read the timeline of %d: %v", orderID, err)
	}

	return strings.Join(statuses, ",")
}

func reportMetrics(t *testing.T, db *gorm.DB, team uint64) string {
	t.Helper()

	var metrics []string

	err := db.Raw(`SELECT metric FROM order_daily_reports WHERE team_id = ? ORDER BY metric`, team).
		Scan(&metrics).
		Error
	if err != nil {
		t.Fatalf("read the report rows: %v", err)
	}

	return strings.Join(metrics, ",")
}

// refusesMetric proves the CHECK no longer takes `metric` — inside a savepoint, so the transaction lives on.
func refusesMetric(t *testing.T, db *gorm.DB, team uint64, metric string) {
	t.Helper()

	err := db.Exec(`SAVEPOINT old_metric`).Error
	if err != nil {
		t.Fatalf("savepoint: %v", err)
	}

	err = db.Exec(`INSERT INTO order_daily_reports (day, metric, team_id, shop_id, warehouse_id, user_id, order_count, total, mp_total)
		VALUES ('2026-11-29', ?, ?, 0, 0, 0, 1, 0, 0)`, metric, team).Error
	if err == nil {
		t.Errorf("a %s report row was stored after the Up — the CHECK still takes the old name", metric)
	}

	err = db.Exec(`ROLLBACK TO SAVEPOINT old_metric`).Error
	if err != nil {
		t.Fatalf("rollback to savepoint: %v", err)
	}
}

func reprintIndexDef(t *testing.T, db *gorm.DB) string {
	t.Helper()

	var def string

	err := db.Raw(`SELECT pg_get_indexdef('orders_reprint_label_idx'::regclass)`).
		Scan(&def).
		Error
	if err != nil {
		t.Fatalf("read orders_reprint_label_idx: %v", err)
	}

	return def
}
