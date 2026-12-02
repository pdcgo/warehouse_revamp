//go:build raceaudit

// Concurrency audit for ShipmentTrackingGet (the audit-sql skill): two opens of one NEW resi at the same second.
// No lock is held across the lookup (an-orders-tracking-is-read-through-biteship, *what is kept*): both may pay, both
// answer, and the upsert on (courier_code, resi) leaves ONE row.
//
// ⚠ san_race.New is given NO tables: `shipment_trackings` may hold other tests' rows; every row here uses a `RACE_`
// resi and is deleted by that prefix instead. The jne channel is the migration's seed, read only.
//
//	go test -tags raceaudit -run TestRace_ShipmentTrackingGet -v ./backend/services/shipment_service/shipment_v1/
package shipment_v1_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"

	shipmentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/shipment/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_biteship"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/services/shipment_service/shipment_service_models"
	shipment_v1 "github.com/pdcgo/warehouse_revamp/backend/services/shipment_service/shipment_v1"
)

// slowTracker holds every lookup open a moment, so each racer has read "no kept copy" before any of them keeps one.
type slowTracker struct {
	fake  *fakeTracker
	delay time.Duration
}

func (s slowTracker) PublicTracking(ctx context.Context, waybillID, courierCode string) (*san_biteship.Tracking, error) {
	time.Sleep(s.delay)

	return s.fake.PublicTracking(ctx, waybillID, courierCode)
}

func TestRace_ShipmentTrackingGet_TwoReadsOfANewResi(t *testing.T) {
	h := san_race.New(t)

	clean := func() {
		err := h.DB().Exec(`DELETE FROM shipment_trackings WHERE resi LIKE 'RACE\_%'`).Error
		if err != nil {
			t.Errorf("clean race rows: %v", err)
		}
	}

	clean()
	t.Cleanup(clean)

	var jne shipment_service_models.ShipmentChannel

	err := h.DB().Where("code = ?", "jne").First(&jne).Error
	if err != nil {
		t.Fatalf("the seeded jne: %v", err)
	}

	fake := &fakeTracker{answer: inTransit()}
	svc := shipment_v1.NewService(h.DB(), slowTracker{fake: fake, delay: 30 * time.Millisecond})

	const rounds, racers = 10, 2

	for round := range rounds {
		resi := fmt.Sprintf("RACE_%d", round)
		states := make([]shipmentv1.ShipmentTrackingState, racers)

		res := h.Race(t, racers, func(i int) error {
			resp, err := svc.ShipmentTrackingGet(context.Background(), connect.NewRequest(&shipmentv1.ShipmentTrackingGetRequest{
				ShipmentChannelId: jne.ID,
				Resi:              resi,
			}))
			if err != nil {
				return err
			}

			states[i] = resp.Msg.GetState()

			return nil
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() != 0 {
			res.Report(t)
			t.Fatalf("round %d: %d of %d reads failed", round, res.Failed(), racers)
		}

		for i, s := range states {
			if s != shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_TRACKED {
				t.Fatalf("round %d: read %d answered %v", round, i, s)
			}
		}

		var n int64

		err = h.DB().
			Model(&shipment_service_models.ShipmentTracking{}).
			Where("courier_code = ? AND resi = ?", "jne", resi).
			Count(&n).
			Error
		if err != nil {
			t.Fatalf("count rows: %v", err)
		}

		if n != 1 {
			t.Fatalf("round %d: %d rows for one resi, want 1", round, n)
		}
	}

	// Both racers paid each round: no lock across the lookup, as decided.
	t.Logf("%d lookups for %d rounds of %d racers", fake.count(), rounds, racers)
}
