//go:build perfaudit

// go test -tags perfaudit -run TestPerf_ShipmentTrackingGet -v ./backend/services/shipment_service/shipment_v1/
package shipment_v1_test

import (
	"context"
	"testing"
	"time"

	"connectrpc.com/connect"

	shipmentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/shipment/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// perfTrackings is the skill's transaction/log volume: one kept copy per resi an order ever shipped with.
const perfTrackings = 50000

// The kept-copy path — what every repeat view of an order costs: the channel by id, then ONE select on
// shipment_trackings' unique (courier_code, resi) key, and no lookup. Seeded with 50 000 kept copies over the seeded
// couriers' codes, ANALYZEd.
func TestPerf_ShipmentTrackingGet(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	ctx := context.Background()

	err := db.Exec(`
		INSERT INTO shipment_trackings (courier_code, resi, status, link, history, read_at)
		SELECT (ARRAY['jne','jnt','sicepat','anteraja','idexpress','pos','jntcargo','gojek','grab'])[1 + g % 9],
		       'PERF' || lpad(g::text, 8, '0'),
		       CASE WHEN g % 3 = 0 THEN 'delivered' ELSE 'in_transit' END,
		       'https://track.example/' || g,
		       jsonb_build_array(
		           jsonb_build_object('at', '2026-12-01T08:00:00Z', 'status', 'picked', 'note', 'picked up'),
		           jsonb_build_object('at', '2026-12-01T12:00:00Z', 'status', 'in_transit', 'note', 'at the hub')),
		       ?
		FROM generate_series(1, ?) AS g`, t0, perfTrackings).Error
	if err != nil {
		t.Fatalf("seed shipment_trackings: %v", err)
	}

	err = db.Exec("ANALYZE shipment_trackings").Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	fake := &fakeTracker{answer: inTransit()}
	svc := trackingService(db, fake, &clock{at: t0.Add(5 * time.Minute)})

	var jneID uint64

	err = db.Raw("SELECT id FROM shipment_channels WHERE code = 'jne'").Scan(&jneID).Error
	if err != nil {
		t.Fatalf("jne: %v", err)
	}

	// g = 9 → courier jne (1 + 9 % 9 = 1), resi PERF00000009; a mid-table one too.
	for _, resi := range []string{"PERF00000009", "PERF00025002"} {
		var courier string

		err = db.Raw("SELECT courier_code FROM shipment_trackings WHERE resi = ?", resi).Scan(&courier).Error
		if err != nil || courier != "jne" {
			t.Fatalf("seeded %s is %q (%v), want jne", resi, courier, err)
		}

		req := &shipmentv1.ShipmentTrackingGetRequest{ShipmentChannelId: jneID, Resi: resi}

		perfRun(t, probe, "ShipmentTrackingGet/kept/"+resi, func(int) error {
			resp, err := svc.ShipmentTrackingGet(ctx, connect.NewRequest(req))
			if err != nil {
				return err
			}

			if resp.Msg.GetState() != shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_TRACKED {
				t.Fatalf("state %v", resp.Msg.GetState())
			}

			return nil
		})

		if n := probe.Count(); n != 2 {
			t.Fatalf("the kept-copy path ran %d queries, want 2 (the channel, the kept copy)", n)
		}

		explainAll(t, db, probe)
	}

	if fake.count() != 0 {
		t.Fatalf("the kept-copy path made %d lookups", fake.count())
	}
}
