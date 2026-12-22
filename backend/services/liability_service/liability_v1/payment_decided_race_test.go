//go:build raceaudit

// Concurrency audit for the decider's stamp (the audit-sql skill) — a-payment-opens-in-a-popup, liability_service 00016.
//
// WHY. The stamp is written by the act that wins the payment's row lock, in the same UPDATE as its status. A reject and
// a cancel racing on one claim — the creditor refusing while the payer takes it back — must leave ONE story: the
// winner's status with the winner's name, override flag and time. A stamp written outside that UPDATE (or before the
// lock) could put the loser's name under the winner's status, and the popup would say the wrong person decided.
//
//	go test -tags raceaudit -run TestRace_LiabilityPaymentDecidedStamp -v ./backend/services/liability_service/liability_v1/
package liability_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// ⛔ REJECT AGAINST CANCEL, each side its own person: the creditor's Root (an override) rejects while the payer's own
// owner cancels. Exactly one wins, and the row's stamp is the WINNER's — who, the flag, and a time — never the loser's.
func TestRace_LiabilityPaymentDecidedStampMatchesTheWinner(t *testing.T) {
	for _, order := range cancelRaceOrders {
		t.Run(order.name, func(t *testing.T) {
			h := san_race.New(t, paymentTables...)
			db := h.DB()
			svc := liability_v1.NewService(db, nil, nil, cancelTeams())

			paymentID := cancelRaceSeed(t, svc, 9452)

			rootInWarehouse := asCaller(rootUser, warehouse, role_basev1.Role_ROLE_UNSPECIFIED)
			sellerOwner := asCaller(stampSellerOwner, selling, role_basev1.Role_ROLE_SELLING_OWNER)

			res := h.Race(t, 8, func(i int) error {
				isCancel := i%2 == 1
				raceDelay(isCancel, order.cancelFirst)

				if !isCancel {
					_, rejectErr := svc.LiabilityPaymentReject(rootInWarehouse,
						connect.NewRequest(&liabilityv1.LiabilityPaymentRejectRequest{
							TeamId:    warehouse,
							PaymentId: paymentID,
							Reason:    "not in our account",
						}))

					return rejectErr
				}

				_, cancelErr := svc.LiabilityPaymentCancel(sellerOwner,
					connect.NewRequest(&liabilityv1.LiabilityPaymentCancelRequest{
						TeamId:    selling,
						PaymentId: paymentID,
					}))

				return cancelErr
			})

			res.Report(t)

			if won := 8 - res.Failed(); won != 1 {
				t.Fatalf("%d of 8 acts succeeded, want exactly 1", won)
			}

			row := storedPayment(t, db, paymentID)

			wantBy, wantOverride := map[string]uint64{"rejected": rootUser, "cancelled": stampSellerOwner}, map[string]bool{
				"rejected": true, "cancelled": false,
			}

			by, known := wantBy[row.Status]
			if !known {
				t.Fatalf("status = %q, want rejected or cancelled", row.Status)
			}

			if row.DecidedBy != by || row.DecidedIsOverride != wantOverride[row.Status] || row.DecidedAt == nil {
				t.Fatalf("status=%s stamped by %d, override %v, at %v — want the winner's (%d, %v) and a time",
					row.Status, row.DecidedBy, row.DecidedIsOverride, row.DecidedAt, by, wantOverride[row.Status])
			}

			if row.ConfirmedBy != 0 || row.ConfirmedAt != nil {
				t.Fatalf("status=%s with confirmed by %d at %v — a refusal stamped as an agreement",
					row.Status, row.ConfirmedBy, row.ConfirmedAt)
			}

			t.Logf("reject vs cancel, %s: %s won, stamped by %d", order.name, row.Status, row.DecidedBy)
		})
	}
}
