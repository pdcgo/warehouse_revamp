//go:build raceaudit

// Concurrency audit for notification_service's push handlers (the audit-sql skill): Pub/Sub delivers at least once, so a
// redelivery can arrive while the first delivery is still writing. Both run the whole handler — the lookups, then Notify,
// whose (event, team) key and head-row lock make the second write nothing.
//
//	go test -tags raceaudit -p 1 -count=1 -run 'TestRace_' -v ./backend/services/notification_service/
package notification_service_test

import (
	"fmt"
	"testing"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service"
)

// raceTables are the service's tables, children first — the harness empties them before and after.
var raceTables = []string{"notification_reads", "notification_read_marks", "notifications", "notification_heads"}

// THE SAME EVENT DELIVERED TWICE AT THE SAME INSTANT, through the route, many rounds: a transfer created (two receiving
// teams per event) pushed twice at once each round. Both deliveries are ACKed; each round writes one row per warehouse,
// the Sender is called once per row, and each warehouse's numbers run 1..N with no gap — the loser wrote nothing and
// moved nothing.
func TestRace_ARedeliveryBesideTheFirstDeliveryWritesOnce(t *testing.T) {
	h := san_race.New(t, raceTables...)
	w := newWorld(t, h.DB())

	base := caseOf(t, notification_service.WarehouseTransferCreatedSubscription)

	const rounds = 25

	for round := range rounds {
		event := base.event(false)
		event.EventId = fmt.Sprintf("warehouse-transfer-created:race-%d", round)
		event.AggregateId = event.GetEventId()

		res := h.Race(t, 2, func(int) error {
			code := w.push(t, notification_service.WarehouseTransferCreatedSubscription, event)
			if code/100 != 2 {
				return fmt.Errorf("push = %d", code)
			}

			return nil
		})
		if round == rounds-1 || res.Failed() != 0 {
			res.Report(t)
		}

		if res.Failed() != 0 {
			t.Fatalf("round %d: %d of 2 deliveries failed", round, res.Failed())
		}
	}

	rows := w.rows(t)
	if len(rows) != 2*rounds {
		t.Fatalf("%d rows for %d events of two warehouses each, want %d", len(rows), rounds, 2*rounds)
	}

	if w.sender.count() != 2*rounds {
		t.Fatalf("the Sender was called %d times, want once per row (%d)", w.sender.count(), 2*rounds)
	}

	for _, team := range []uint64{warehouseA, warehouseB} {
		var seqs []uint64

		err := h.DB().
			Table("notifications").
			Where("team_id = ?", team).
			Order("seq").
			Pluck("seq", &seqs).
			Error
		if err != nil {
			t.Fatalf("read seqs: %v", err)
		}

		for i, seq := range seqs {
			if seq != uint64(i+1) {
				t.Fatalf("team %d numbers %v, want 1..%d in a row", team, seqs, rounds)
			}
		}

		var head uint64

		err = h.DB().
			Table("notification_heads").
			Where("team_id = ?", team).
			Pluck("last_seq", &head).
			Error
		if err != nil {
			t.Fatalf("read head: %v", err)
		}

		if head != rounds {
			t.Fatalf("team %d head at %d, want %d", team, head, rounds)
		}
	}
}
