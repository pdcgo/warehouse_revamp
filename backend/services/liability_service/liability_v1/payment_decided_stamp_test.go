package liability_v1_test

import (
	"context"
	"os"
	"regexp"
	"testing"
	"time"

	"connectrpc.com/connect"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// WHO DECIDED A PAYMENT, AND WHEN (a-payment-opens-in-a-popup, liability_service 00016): every act that ends a claim —
// the creditor's accept and reject, the payer's cancel — stamps the caller, their override flag and the time, in the
// same UPDATE as the status. The acceptance's own `confirmed_*` stay the acceptance's alone.

const (
	stampSellerOwner    uint64 = 42 // the payer's own owner
	stampWarehouseOwner uint64 = 43 // the creditor's own owner
)

// decideAs runs one act on a payment as `ctx`'s caller: "accept" and "reject" as the creditor, "cancel" as the payer.
func decideAs(ctx context.Context, svc *liability_v1.Service, act string, paymentID uint64) (*liabilityv1.LiabilityPayment, error) {
	switch act {
	case "accept":
		res, err := svc.LiabilityPaymentConfirm(ctx, connect.NewRequest(&liabilityv1.LiabilityPaymentConfirmRequest{
			TeamId: warehouse, PaymentId: paymentID,
		}))
		if err != nil {
			return nil, err
		}

		return res.Msg.GetPayment(), nil
	case "reject":
		res, err := svc.LiabilityPaymentReject(ctx, connect.NewRequest(&liabilityv1.LiabilityPaymentRejectRequest{
			TeamId: warehouse, PaymentId: paymentID, Reason: "not in our account",
		}))
		if err != nil {
			return nil, err
		}

		return res.Msg.GetPayment(), nil
	default:
		res, err := svc.LiabilityPaymentCancel(ctx, connect.NewRequest(&liabilityv1.LiabilityPaymentCancelRequest{
			TeamId: selling, PaymentId: paymentID,
		}))
		if err != nil {
			return nil, err
		}

		return res.Msg.GetPayment(), nil
	}
}

// actorFor is the caller an act is made by: the side's own owner, or Root inside that side's team (an override).
func actorFor(act string, root bool) (context.Context, uint64) {
	team, owner, role := warehouse, stampWarehouseOwner, role_basev1.Role_ROLE_WAREHOUSE_OWNER
	if act == "cancel" {
		team, owner, role = selling, stampSellerOwner, role_basev1.Role_ROLE_SELLING_OWNER
	}

	if root {
		return asCaller(rootUser, team, role_basev1.Role_ROLE_UNSPECIFIED), rootUser
	}

	return asCaller(owner, team, role), owner
}

// EVERY DECISION IS STAMPED — accept, reject and cancel, each by the side's own owner and by Root from outside: the
// stored row, the act's own answer and the list both teams read all name who decided, with the override flag, and
// when. Only an accept fills `confirmed_*`; a reject or a cancel leaves them empty (a refusal is not an agreement).
func TestPaymentDecision_EveryActStampsWhoWhenAndOverride(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, cancelTeams())

	oweThem(t, svc, db, 60_000, 452_001)

	for _, act := range []string{"accept", "reject", "cancel"} {
		for _, root := range []bool{false, true} {
			payment := recordPayment(t, svc, selling, warehouse, 10_000)
			ctx, who := actorFor(act, root)

			before := time.Now().Add(-time.Second)

			answer, err := decideAs(ctx, svc, act, payment.GetId())
			if err != nil {
				t.Fatalf("%s (root %v): %v", act, root, err)
			}

			after := time.Now().Add(time.Second)

			row := storedPayment(t, db, payment.GetId())
			if row.DecidedBy != who || row.DecidedIsOverride != root || row.DecidedAt == nil ||
				row.DecidedAt.Before(before) || row.DecidedAt.After(after) {
				t.Fatalf("%s (root %v): stored stamp = by %d, override %v, at %v — want by %d, override %v, now",
					act, root, row.DecidedBy, row.DecidedIsOverride, row.DecidedAt, who, root)
			}

			if answer.GetDecidedBy() != who || answer.GetDecidedIsOverride() != root ||
				answer.GetDecidedAtUnix() != row.DecidedAt.Unix() {
				t.Fatalf("%s (root %v): the answer's stamp = by %d, override %v, at %d — want the row's %d, %v, %d",
					act, root, answer.GetDecidedBy(), answer.GetDecidedIsOverride(), answer.GetDecidedAtUnix(),
					who, root, row.DecidedAt.Unix())
			}

			// The acceptance's columns stay the acceptance's alone.
			if act == "accept" {
				if row.ConfirmedBy != who || row.ConfirmedIsOverride != root || row.ConfirmedAt == nil ||
					!row.ConfirmedAt.Equal(*row.DecidedAt) {
					t.Fatalf("accept (root %v): confirmed = by %d, override %v, at %v — want the decider's stamp",
						root, row.ConfirmedBy, row.ConfirmedIsOverride, row.ConfirmedAt)
				}
			} else if row.ConfirmedBy != 0 || row.ConfirmedIsOverride || row.ConfirmedAt != nil {
				t.Fatalf("%s (root %v): confirmed = by %d, override %v, at %v — a refusal stamped as an agreement",
					act, root, row.ConfirmedBy, row.ConfirmedIsOverride, row.ConfirmedAt)
			}

			// Both teams' lists carry the stamp — the popup's history on either side.
			for _, team := range []uint64{selling, warehouse} {
				var listed *liabilityv1.LiabilityPayment

				for _, p := range paymentRows(paymentList(t, svc, team, nil)) {
					if p.GetId() == payment.GetId() {
						listed = p
					}
				}

				if listed.GetDecidedBy() != who || listed.GetDecidedIsOverride() != root ||
					listed.GetDecidedAtUnix() != row.DecidedAt.Unix() {
					t.Fatalf("%s (root %v), team %d's list: by %d, override %v, at %d — want %d, %v, %d", act, root, team,
						listed.GetDecidedBy(), listed.GetDecidedIsOverride(), listed.GetDecidedAtUnix(),
						who, root, row.DecidedAt.Unix())
				}
			}
		}
	}
}

// A WAITING PAYMENT IS UNSTAMPED: 0 / false / 0 on the wire — "not decided", never a date at the epoch.
func TestPaymentDecision_AWaitingPaymentReadsUndecided(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	oweThem(t, svc, db, 10_000, 452_002)
	payment := recordPayment(t, svc, selling, warehouse, 10_000)

	if payment.GetDecidedBy() != 0 || payment.GetDecidedIsOverride() || payment.GetDecidedAtUnix() != 0 {
		t.Fatalf("a recorded payment reads decided by %d, override %v, at %d — want 0, false, 0",
			payment.GetDecidedBy(), payment.GetDecidedIsOverride(), payment.GetDecidedAtUnix())
	}

	listed := paymentRows(paymentList(t, svc, warehouse, nil))
	if len(listed) != 1 || listed[0].GetDecidedAtUnix() != 0 || listed[0].GetDecidedBy() != 0 {
		t.Fatalf("the list reads the waiting payment as %v — want it undecided", listed)
	}
}

// A REFUSED ACT STAMPS NOTHING. An act on a payment already decided — or on another team's — fails, and the stamp
// still names the first decider (or nobody, on a payment still waiting): the loser never writes its name over it.
func TestPaymentDecision_ARefusedActStampsNothing(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, cancelTeams())

	oweThem(t, svc, db, 40_000, 452_003)

	for _, c := range []struct {
		first, then string
	}{
		{"accept", "reject"},
		{"accept", "cancel"},
		{"reject", "accept"},
		{"reject", "cancel"},
		{"cancel", "accept"},
		{"cancel", "reject"},
	} {
		payment := recordPayment(t, svc, selling, warehouse, 1_000)

		firstCtx, firstBy := actorFor(c.first, false)

		_, err := decideAs(firstCtx, svc, c.first, payment.GetId())
		if err != nil {
			t.Fatalf("%s: %v", c.first, err)
		}

		decided := storedPayment(t, db, payment.GetId())

		// Root, so a stamp it wrote would be told apart by both the person and the flag.
		thenCtx, _ := actorFor(c.then, true)

		_, err = decideAs(thenCtx, svc, c.then, payment.GetId())
		if connect.CodeOf(err) != connect.CodeFailedPrecondition {
			t.Fatalf("%s after %s: err = %v, want FailedPrecondition", c.then, c.first, err)
		}

		wantRefusal(t, err, map[string]string{
			"accept": "payment_not_confirmable", "reject": "payment_not_rejectable", "cancel": "payment_not_cancellable",
		}[c.then])

		row := storedPayment(t, db, payment.GetId())
		if row.DecidedBy != firstBy || row.DecidedIsOverride || row.DecidedAt == nil ||
			!row.DecidedAt.Equal(*decided.DecidedAt) {
			t.Fatalf("%s after %s: stamp = by %d, override %v, at %v — want the %s's (by %d, at %v) untouched",
				c.then, c.first, row.DecidedBy, row.DecidedIsOverride, row.DecidedAt, c.first, firstBy, decided.DecidedAt)
		}
	}

	// Another pair's creditor cannot reach the payment at all — NotFound, and the waiting payment stays unstamped.
	waiting := recordPayment(t, svc, selling, warehouse, 1_000)

	_, err := svc.LiabilityPaymentReject(asCaller(rootUser, productOwner, role_basev1.Role_ROLE_UNSPECIFIED),
		connect.NewRequest(&liabilityv1.LiabilityPaymentRejectRequest{
			TeamId: productOwner, PaymentId: waiting.GetId(), Reason: "not ours",
		}))
	if connect.CodeOf(err) != connect.CodeNotFound {
		t.Fatalf("a stranger's reject: err = %v, want NotFound", err)
	}

	wantRefusal(t, err, "payment_not_found")

	row := storedPayment(t, db, waiting.GetId())
	if row.DecidedBy != 0 || row.DecidedIsOverride || row.DecidedAt != nil {
		t.Fatalf("a refused reject stamped the waiting payment: by %d, override %v, at %v",
			row.DecidedBy, row.DecidedIsOverride, row.DecidedAt)
	}
}

// MIGRATION 00016'S BACKFILL, run as written: an ACCEPTED payment takes its acceptance's stamp as its decision's; a
// payment rejected or cancelled before the columns existed keeps 0 / false / NULL — who and when were never recorded,
// so they are not guessed; a waiting one stays unstamped.
func TestPaymentDecision_TheMigrationBackfillsOnlyAcceptedPayments(t *testing.T) {
	db := san_testdb.DB(t)

	sql, err := os.ReadFile("../db_migrations/00016_payment_decided_stamp.sql")
	if err != nil {
		t.Fatalf("read the migration: %v", err)
	}

	backfill := regexp.MustCompile(`(?s)\nUPDATE liability_payments.*?;`).Find(sql)
	if backfill == nil {
		t.Fatal("no UPDATE liability_payments … ; in 00016's Up")
	}

	agreed := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)

	seed := func(status string, by uint64, override bool, at *time.Time) uint64 {
		row := liability_service_models.LiabilityPayment{
			PayerTeamID: selling, CreditorTeamID: warehouse, Amount: 1000, Status: status,
			ConfirmedBy: by, ConfirmedIsOverride: override, ConfirmedAt: at,
		}

		createErr := db.Create(&row).Error
		if createErr != nil {
			t.Fatalf("seed %s: %v", status, createErr)
		}

		return row.ID
	}

	accepted := seed("confirmed", 43, true, &agreed)
	rejected := seed("rejected", 0, false, nil)
	cancelled := seed("cancelled", 0, false, nil)
	waiting := seed("recorded", 0, false, nil)

	err = db.Exec(string(backfill)).Error
	if err != nil {
		t.Fatalf("run the backfill: %v", err)
	}

	row := storedPayment(t, db, accepted)
	if row.DecidedBy != 43 || !row.DecidedIsOverride || row.DecidedAt == nil || !row.DecidedAt.Equal(agreed) {
		t.Fatalf("the accepted payment backfilled as by %d, override %v, at %v — want its acceptance's 43, true, %v",
			row.DecidedBy, row.DecidedIsOverride, row.DecidedAt, agreed)
	}

	for _, id := range []uint64{rejected, cancelled, waiting} {
		other := storedPayment(t, db, id)
		if other.DecidedBy != 0 || other.DecidedIsOverride || other.DecidedAt != nil {
			t.Fatalf("a %s payment backfilled as by %d, override %v, at %v — want nothing guessed",
				other.Status, other.DecidedBy, other.DecidedIsOverride, other.DecidedAt)
		}
	}
}
