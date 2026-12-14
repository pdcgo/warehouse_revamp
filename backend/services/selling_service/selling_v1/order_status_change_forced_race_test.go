//go:build raceaudit

// Concurrency audit for OrderStatusChange's forced mark (Paksa Dikemas, a-warehouse-may-force-an-order-to-picked-without-
// scanning — its 🔄 *Stored as a mark*), the audit-sql skill.
//
//	go test -tags raceaudit -run 'TestRace_OrderStatusChange_Forced' -v ./backend/services/selling_service/selling_v1/
package selling_v1_test

import (
	"context"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

func raceMoveForced(svc *selling_v1.Service, teamID, orderID uint64, forced bool) (*sellingv1.OrderStatusChangeResult, error) {
	res, err := svc.OrderStatusChange(context.Background(), connect.NewRequest(&sellingv1.OrderStatusChangeRequest{
		TeamId: teamID, OrderIds: []uint64{orderID}, To: sellingv1.OrderStatus_ORDER_STATUS_PACKED, Forced: forced,
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg.GetResults()[0], nil
}

// packedRows is the order's `packed` history rows, and how many of them carry the forced mark.
func packedRows(t *testing.T, db *gorm.DB, orderID uint64) (rows, forced int64) {
	t.Helper()

	err := db.Raw(`SELECT count(*), count(*) FILTER (WHERE forced) FROM order_timeline_logs WHERE order_id = ? AND status = 'packed'`,
		orderID).Row().Scan(&rows, &forced)
	if err != nil {
		t.Fatalf("packed rows of %d: %v", orderID, err)
	}

	return rows, forced
}

// THE STATION'S SCAN AND ANOTHER CREW'S PAKSA DIKEMAS ON ONE PARCEL AT ONCE: eight callers, half sending the plain move
// (every line scanned exact) and half sending it forced. Exactly one moves the order; the other seven are told it is
// already packed; the history has ONE packed row, and its mark is the WINNER's — forced only when a forced caller won.
// A mark read from the request rather than written with the move that happened would brand a scanned parcel forced (or
// lose a forced one) whenever the loser's flag differed.
func TestRace_OrderStatusChange_ForcedAgainstTheScan(t *testing.T) {
	h := orderRaceHarness(t)
	svc := newService(t, h.DB())
	shopID := insertShop(t, h.DB(), raceOrderTeam, "Race Forced", "RF-1", "shopee")

	const n = 8

	for round := range 10 {
		orderID := raceOrder(t, svc, shopID)
		moveOrder(t, svc, testWarehouse, orderID, sellingv1.OrderStatus_ORDER_STATUS_PROCESSED, "")

		results := make([]*sellingv1.OrderStatusChangeResult, n)

		res := h.Race(t, n, func(i int) error {
			got, err := raceMoveForced(svc, testWarehouse, orderID, i%2 == 0)
			results[i] = got

			return err
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() > 0 {
			t.Fatalf("round %d: %d calls FAILED — a batch move answers per order, it never errors", round, res.Failed())
		}

		moved := 0
		winnerForced := false

		for i, r := range results {
			switch {
			case r.GetMoved():
				moved++
				winnerForced = i%2 == 0
			case !strings.Contains(r.GetRefusedReason(), "already packed"):
				t.Fatalf("round %d: caller %d refused for %q — want \"already packed\"", round, i, r.GetRefusedReason())
			}
		}

		if moved != 1 {
			t.Fatalf("round %d: %d callers moved the order — want exactly one", round, moved)
		}

		rows, forced := packedRows(t, h.DB(), orderID)
		if rows != 1 {
			t.Fatalf("round %d: %d packed rows on the history — want one", round, rows)
		}

		if (forced == 1) != winnerForced {
			t.Fatalf("round %d: the packed row's forced = %v, the winning caller sent forced = %v", round, forced == 1, winnerForced)
		}
	}
}
