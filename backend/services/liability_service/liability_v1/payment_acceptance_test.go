package liability_v1_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// THE PAYMENT'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/balance/payment.md, one test per id
// (TestPaymentAcceptance_<id>_…), one subtest per role the given names, from balance_acceptance_seed_test.go's seed
// through the real access interceptor. Its `integration` givens live at the composition root
// (backend/cmd/app_development/payment_acceptance_test.go): 13 follows the accepted payment's event into the accounts
// and the finance metric, 16, 28 and 30 the selling team's next order.
//
// "account balance unchanged" is read where it is decided: the accounts move ONLY on LiabilityPaymentAccepted
// (financial_account's TeamPaymentHandler, a-team-payment-posts-on-accept), so a when that publishes no event leaves
// every account as it was — 13's integration test drives that event into the accounts.

const (
	payReasonShort   = "only Rp 45.000 reached our account"
	payReasonBlurred = "proof cannot be read"
)

var payAccepted = liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CONFIRMED

// record is LiabilityPaymentRecord as the role calls it: its team pays `creditor` from its Account 1, with one proof.
func (w *balWorld) record(t *testing.T, role role_basev1.Role, creditor uint64, amount float64) (*liabilityv1.LiabilityPayment, error) {
	t.Helper()

	res, err := balCall(t, w, role, w.payments.LiabilityPaymentRecord, &liabilityv1.LiabilityPaymentRecordRequest{
		TeamId:         balTeamOf(role),
		CreditorTeamId: creditor,
		Amount:         amount,
		Note:           "BCA transfer",
		DocumentIds:    []string{"proof-1"},
		FromAccountId:  balAccount(balTeamOf(role), 1),
	})
	if err != nil {
		return nil, err
	}

	return res.GetPayment(), nil
}

func (w *balWorld) mustRecord(t *testing.T, role role_basev1.Role, creditor uint64, amount float64) *liabilityv1.LiabilityPayment {
	t.Helper()

	got, err := w.record(t, role, creditor, amount)
	if err != nil {
		if connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", role, err)
		}

		t.Fatalf("%s records %v: %v", role, amount, err)
	}

	return got
}

// confirm is LiabilityPaymentConfirm as the role calls it: into its team's Account 1.
func (w *balWorld) confirm(t *testing.T, role role_basev1.Role, paymentID uint64) (*liabilityv1.LiabilityPayment, error) {
	t.Helper()

	res, err := balCall(t, w, role, w.payments.LiabilityPaymentConfirm, &liabilityv1.LiabilityPaymentConfirmRequest{
		TeamId:      balTeamOf(role),
		PaymentId:   paymentID,
		ToAccountId: balAccount(balTeamOf(role), 1),
	})
	if err != nil {
		return nil, err
	}

	return res.GetPayment(), nil
}

func (w *balWorld) mustConfirm(t *testing.T, role role_basev1.Role, paymentID uint64) *liabilityv1.LiabilityPayment {
	t.Helper()

	got, err := w.confirm(t, role, paymentID)
	if err != nil {
		if connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", role, err)
		}

		t.Fatalf("%s confirms payment %d: %v", role, paymentID, err)
	}

	return got
}

// reject is LiabilityPaymentReject as the role calls it.
func (w *balWorld) reject(t *testing.T, role role_basev1.Role, paymentID uint64, reason string) *liabilityv1.LiabilityPayment {
	t.Helper()

	return balMust(t, w, role, w.payments.LiabilityPaymentReject, &liabilityv1.LiabilityPaymentRejectRequest{
		TeamId:    balTeamOf(role),
		PaymentId: paymentID,
		Reason:    reason,
	}).GetPayment()
}

// requestSend is LiabilityPaymentRequestSend as the role calls it: its team asks `debtor` to pay.
func (w *balWorld) requestSend(t *testing.T, role role_basev1.Role, debtor uint64) *liabilityv1.LiabilityPaymentRequest {
	t.Helper()

	return balMust(t, w, role, w.payments.LiabilityPaymentRequestSend, &liabilityv1.LiabilityPaymentRequestSendRequest{
		TeamId:       balTeamOf(role),
		DebtorTeamId: debtor,
	}).GetRequest()
}

// myPosition is the role's own pair row toward `counterparty`, as LiabilityPositionList answers the role.
func (w *balWorld) myPosition(t *testing.T, role role_basev1.Role, counterparty uint64) *liabilityv1.LiabilityPosition {
	t.Helper()

	res := balMust(t, w, role, w.reads.LiabilityPositionList, &liabilityv1.LiabilityPositionListRequest{
		TeamId: balTeamOf(role),
		Page:   balPage(),
	})

	for _, p := range positionRows(res) {
		if p.GetCounterpartyId() == counterparty {
			return p
		}
	}

	t.Fatalf("%s's list holds no pair with %d", role, counterparty)

	return nil
}

// noMoneyMoved is the accounts' side of a when that must move nothing: no LiabilityPaymentAccepted published, so no
// account posts a row.
func (w *balWorld) noMoneyMoved(t *testing.T) {
	t.Helper()

	for _, event := range w.sent.sent {
		if event.GetLiabilityPaymentAccepted() != nil {
			t.Errorf("an account event was published: %v — the accounts would move", event)
		}
	}
}

// findPayment is the payment with this id in a list, or nil.
func findPayment(list []*liabilityv1.LiabilityPayment, id uint64) *liabilityv1.LiabilityPayment {
	for _, p := range list {
		if p.GetId() == id {
			return p
		}
	}

	return nil
}

// pending says a payment is the claim the creditor has to decide: recorded, its amount, its proof.
func pending(t *testing.T, who string, p *liabilityv1.LiabilityPayment, amount float64) {
	t.Helper()

	if p == nil {
		t.Fatalf("%s: the payment is not listed", who)
	}

	if p.GetStatus() != liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_RECORDED || p.GetAmount() != amount ||
		len(p.GetDocumentIds()) == 0 {
		t.Errorf("%s: payment status %v, Rp %v, proof %v — want pending, Rp %v, with its proof", who, p.GetStatus(),
			p.GetAmount(), p.GetDocumentIds(), amount)
	}
}

// 3 — selling:owner and selling:admin want to pay a debt (owes Warehouse 1 Rp 50.000 · pays Rp 50.000 · 1 proof ·
// Account 1 operational), call LiabilityPaymentRecord → liability balance unchanged until confirmed · operational
// account balance unchanged until confirmed.
func TestPaymentAcceptance_3_NothingMovesUntilConfirmed(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balWarehouse1, 50_000, liability_v1.SourceTypeOrderFee)
		legs := w.ledgerRows(t, balSelling1, balWarehouse1)

		paid := w.mustRecord(t, role, balWarehouse1, 50_000)
		pending(t, "the payer's answer", paid, 50_000)

		if got := w.myPosition(t, role, balWarehouse1).GetBalance(); got != -50_000 {
			t.Errorf("Selling 1's balance with Warehouse 1 is %v after the record, want still -50.000", got)
		}

		if n := w.ledgerRows(t, balSelling1, balWarehouse1); n != legs {
			t.Errorf("the ledger holds %d legs after the record, want its %d — nothing posts until confirmed", n, legs)
		}

		w.noMoneyMoved(t)
	})
}

// 4 — selling:owner and selling:admin want to pay a debt (… · Warehouse 1 told us to make payment), call
// LiabilityPaymentRecord → tell to make payment cleared.
func TestPaymentAcceptance_4_RecordClearsTheTell(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balWarehouse1, 50_000, liability_v1.SourceTypeOrderFee)
		w.asked(t, balWarehouse1, balSelling1)

		if w.myPosition(t, role, balWarehouse1).GetPaymentRequest() == nil {
			t.Fatal("setup: Warehouse 1's tell is not on Selling 1's row")
		}

		w.mustRecord(t, role, balWarehouse1, 50_000)

		if got := w.myPosition(t, role, balWarehouse1).GetPaymentRequest(); got != nil {
			t.Errorf("the tell is still on Selling 1's row after the payment: %v", got)
		}

		if got := w.positionOf(t, balWarehouse1, balSelling1).GetPaymentRequest(); got != nil {
			t.Errorf("Warehouse 1's row still shows it asked: %v", got)
		}
	})
}

// 6 — selling:owner and selling:admin want to pay a debt (owes nothing to Warehouse 1), call LiabilityPaymentRecord →
// message says team owes nothing.
func TestPaymentAcceptance_6_OwesNothingIsRefusedInWords(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		_, err := w.record(t, role, balWarehouse1, 50_000)
		if connect.CodeOf(err) == connect.CodePermissionDenied {
			t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", role, err)
		}

		if connect.CodeOf(err) != connect.CodeFailedPrecondition || !strings.Contains(err.Error(), "owes this team nothing") {
			t.Fatalf("the record answered %v, want failed_precondition saying the team owes nothing", err)
		}

		wantRefusal(t, err, "nothing_to_pay")

		if got := w.paymentsOf(t, balWarehouse1, nil); len(got) != 0 {
			t.Errorf("Warehouse 1 lists %d payments after the refusal, want none", len(got))
		}
	})
}

// 8 — selling:owner and selling:admin want to pay a debt (owes Warehouse 1 Rp 50.000 · pays Rp 80.000, more than the
// debt · 1 proof · Account 1 operational), call LiabilityPaymentRecord → payment recorded as pending.
func TestPaymentAcceptance_8_MoreThanTheDebtIsRecordedAsPending(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balWarehouse1, 50_000, liability_v1.SourceTypeOrderFee)

		paid := w.mustRecord(t, role, balWarehouse1, 80_000)
		pending(t, "the payer's answer", paid, 80_000)
		pending(t, "Warehouse 1's list", findPayment(w.paymentsOf(t, balWarehouse1, nil), paid.GetId()), 80_000)
	})
}

// 10 — warehouse:owner and warehouse:admin want to pay a debt (owes Selling 1 Rp 30.000 after an overpayment · pays
// Rp 30.000 · 1 proof · Account 1 operational), call LiabilityPaymentRecord → selling team sees pending payment with
// proof. Selling 1's view is read as its owner, through the interceptor.
func TestPaymentAcceptance_10_TheSellingTeamSeesTheWarehousesPayment(t *testing.T) {
	balEachRole(t, balWarehouseOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.overpaid(t, balSelling1, balWarehouse1, 30_000)

		paid := w.mustRecord(t, role, balSelling1, 30_000)

		res := balMust(t, w, role_basev1.Role_ROLE_SELLING_OWNER, w.payments.LiabilityPaymentList,
			&liabilityv1.LiabilityPaymentListRequest{
				TeamId: balSelling1,
				Filter: &liabilityv1.LiabilityPaymentListFilter{AwaitingMyConfirmation: true},
				Page:   balPage(),
			})

		seen := findPayment(paymentRows(res), paid.GetId())
		pending(t, "Selling 1's payments awaiting its confirmation", seen, 30_000)

		if seen.GetPayerTeamId() != balWarehouse1 {
			t.Errorf("the payment names payer %d, want Warehouse 1", seen.GetPayerTeamId())
		}
	})
}

// 11 — selling:owner and selling:admin want to pay a debt (owes cross team Selling 2 product fee Rp 24.000 · pays
// Rp 24.000 · 1 proof · Account 1 operational), call LiabilityPaymentRecord → payment recorded as pending · cross team
// sees pending payment with proof. Selling 2 holds no role in the seed, so its view is read straight on the service.
func TestPaymentAcceptance_11_ACrossTeamPaymentIsPendingForIt(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balSelling2, 24_000, liability_v1.SourceTypeProductFee)

		paid := w.mustRecord(t, role, balSelling2, 24_000)
		pending(t, "the payer's answer", paid, 24_000)

		seen := findPayment(w.paymentsOf(t, balSelling2, &liabilityv1.LiabilityPaymentListFilter{AwaitingMyConfirmation: true}),
			paid.GetId())
		pending(t, "Selling 2's payments awaiting its confirmation", seen, 24_000)

		if seen.GetPayerTeamId() != balSelling1 {
			t.Errorf("the payment names payer %d, want Selling 1", seen.GetPayerTeamId())
		}
	})
}

// 14 — warehouse:owner and warehouse:admin want to accept a payment (Selling 1 owes us Rp 50.000 · pending payment
// Rp 20.000, less than the debt · into Account 1 operational), call LiabilityPaymentConfirm → liability balance
// decreases by payment · selling team still owes the rest.
func TestPaymentAcceptance_14_APartPaymentLeavesTheRest(t *testing.T) {
	balEachRole(t, balWarehouseOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balWarehouse1, 50_000, liability_v1.SourceTypeOrderFee)
		paid := w.recorded(t, balSelling1, balWarehouse1, 20_000)

		w.mustConfirm(t, role, paid.GetId())

		if got := w.myPosition(t, role, balSelling1).GetBalance(); got != 30_000 {
			t.Errorf("Warehouse 1's receivable from Selling 1 is %v, want 50.000 − 20.000 = 30.000", got)
		}

		if got := w.balance(t, balSelling1, balWarehouse1); got != -30_000 {
			t.Errorf("Selling 1's balance with Warehouse 1 is %v, want it still owing 30.000", got)
		}
	})
}

// 15 — warehouse:owner and warehouse:admin want to accept a payment (Selling 1 owes us Rp 50.000 · pending payment
// Rp 80.000, more than the debt · into Account 1 operational), call LiabilityPaymentConfirm → liability balance flips ·
// warehouse owes selling team.
func TestPaymentAcceptance_15_AnOverpaymentFlipsThePair(t *testing.T) {
	balEachRole(t, balWarehouseOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balWarehouse1, 50_000, liability_v1.SourceTypeOrderFee)
		paid := w.recorded(t, balSelling1, balWarehouse1, 80_000)

		w.mustConfirm(t, role, paid.GetId())

		if got := w.myPosition(t, role, balSelling1).GetBalance(); got != -30_000 {
			t.Errorf("Warehouse 1's balance with Selling 1 is %v, want it flipped to owing 30.000", got)
		}

		if got := w.balance(t, balSelling1, balWarehouse1); got != 30_000 {
			t.Errorf("Selling 1's balance with Warehouse 1 is %v, want Warehouse 1 owing it 30.000", got)
		}
	})
}

// 17 — warehouse:owner and warehouse:admin want to accept a payment (Selling 1 owes us Rp 50.000 · pending payment
// Rp 50.000 · accepted by 2 people at once), call LiabilityPaymentConfirm → payment accepted once. Both people accept
// the one payment, each order once; the second is refused and nothing moves twice. Their true same-second race is
// TestRace_LiabilityPaymentConfirm (payment_confirm_race_test.go, build tag raceaudit — a rolled-back test transaction
// cannot hold two callers apart).
func TestPaymentAcceptance_17_TwoAcceptsAcceptOnce(t *testing.T) {
	for _, first := range balWarehouseOwnerAdmin {
		second := role_basev1.Role_ROLE_WAREHOUSE_ADMIN
		if first == second {
			second = role_basev1.Role_ROLE_WAREHOUSE_OWNER
		}

		t.Run(first.String()+"_first", func(t *testing.T) {
			w := balSeed(t)
			w.owe(t, balSelling1, balWarehouse1, 50_000, liability_v1.SourceTypeOrderFee)
			paid := w.recorded(t, balSelling1, balWarehouse1, 50_000)
			legs := w.ledgerRows(t, balWarehouse1, balSelling1)

			got := w.mustConfirm(t, first, paid.GetId())
			if got.GetStatus() != payAccepted || got.GetConfirmedBy() != balPerson(first) {
				t.Fatalf("the first accept: status %v by %d, want accepted by %d", got.GetStatus(), got.GetConfirmedBy(),
					balPerson(first))
			}

			_, err := w.confirm(t, second, paid.GetId())
			if connect.CodeOf(err) != connect.CodeFailedPrecondition {
				t.Fatalf("the second accept answered %v, want failed_precondition", err)
			}

			wantRefusal(t, err, "payment_not_confirmable")

			if n := w.ledgerRows(t, balWarehouse1, balSelling1); n != legs+1 {
				t.Errorf("the ledger gained %d legs on Warehouse 1's side, want the one payment", n-legs)
			}

			if got := w.balance(t, balWarehouse1, balSelling1); got != 0 {
				t.Errorf("the pair stands at %v, want square — the payment counted once", got)
			}

			accepted := 0
			for _, event := range w.sent.sent {
				if event.GetLiabilityPaymentAccepted() != nil {
					accepted++
				}
			}

			if accepted != 1 {
				t.Errorf("%d accepted events published, want 1 — the accounts move once", accepted)
			}
		})
	}
}

// 18 — selling:owner and selling:admin want to accept a payment (Warehouse 1 owes us Rp 30.000 · pending payment
// Rp 30.000 from Warehouse 1 · into Account 1 operational), call LiabilityPaymentConfirm → payment accepted · liability
// balance decreases by payment. Warehouse 1's debt is stock it broke (it owes the owning team).
func TestPaymentAcceptance_18_ASellingCreditorAcceptsTheWarehousesPayment(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balWarehouse1, balSelling1, 30_000, liability_v1.SourceTypeBrokenGood)
		paid := w.recorded(t, balWarehouse1, balSelling1, 30_000)

		got := w.mustConfirm(t, role, paid.GetId())
		if got.GetStatus() != payAccepted {
			t.Errorf("the payment reads %v, want accepted", got.GetStatus())
		}

		if got := w.myPosition(t, role, balWarehouse1).GetBalance(); got != 0 {
			t.Errorf("Selling 1's receivable from Warehouse 1 is %v, want 30.000 − 30.000 = 0", got)
		}
	})
}

// 19 — selling:owner and selling:admin want to accept a payment (Selling 2 owes us product fee Rp 24.000 · pending
// payment Rp 24.000 from another selling team Selling 2 · into Account 1 operational), call LiabilityPaymentConfirm →
// payment accepted · liability balance decreases by payment.
func TestPaymentAcceptance_19_ASellingCreditorAcceptsACrossTeamPayment(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling2, balSelling1, 24_000, liability_v1.SourceTypeProductFee)
		paid := w.recorded(t, balSelling2, balSelling1, 24_000)

		got := w.mustConfirm(t, role, paid.GetId())
		if got.GetStatus() != payAccepted {
			t.Errorf("the payment reads %v, want accepted", got.GetStatus())
		}

		if got := w.myPosition(t, role, balSelling2).GetBalance(); got != 0 {
			t.Errorf("Selling 1's receivable from Selling 2 is %v, want 24.000 − 24.000 = 0", got)
		}
	})
}

// 22 — warehouse:owner and warehouse:admin want to refuse a wrong payment (Selling 1 owes us Rp 50.000 · pending
// payment Rp 50.000, only Rp 45.000 transferred · reason "only Rp 45.000 reached our account"), call
// LiabilityPaymentReject → liability balance unchanged · selling team's account unchanged.
func TestPaymentAcceptance_22_ARejectMovesNothing(t *testing.T) {
	balEachRole(t, balWarehouseOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balWarehouse1, 50_000, liability_v1.SourceTypeOrderFee)
		paid := w.recorded(t, balSelling1, balWarehouse1, 50_000)
		legs := w.ledgerRows(t, balWarehouse1, balSelling1)

		w.reject(t, role, paid.GetId(), payReasonShort)

		if got := w.myPosition(t, role, balSelling1).GetBalance(); got != 50_000 {
			t.Errorf("Warehouse 1's receivable from Selling 1 is %v after the reject, want still 50.000", got)
		}

		if n := w.ledgerRows(t, balWarehouse1, balSelling1); n != legs {
			t.Errorf("the ledger holds %d legs after the reject, want its %d", n, legs)
		}

		w.noMoneyMoved(t)
	})
}

// 23 — selling:owner and selling:admin want to refuse a wrong payment (Selling 2 owes us product fee Rp 24.000 ·
// pending payment Rp 24.000 from Selling 2 · proof unreadable · reason "proof cannot be read"), call
// LiabilityPaymentReject → payment rejected · reason shown to the other selling team. Selling 2 holds no role in the
// seed, so its view is read straight on the service.
func TestPaymentAcceptance_23_ASellingCreditorRejectsWithAReason(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling2, balSelling1, 24_000, liability_v1.SourceTypeProductFee)
		paid := w.recorded(t, balSelling2, balSelling1, 24_000)

		got := w.reject(t, role, paid.GetId(), payReasonBlurred)
		if got.GetStatus() != liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_REJECTED {
			t.Errorf("the payment reads %v, want rejected", got.GetStatus())
		}

		seen := findPayment(w.paymentsOf(t, balSelling2, nil), paid.GetId())
		if seen.GetStatus() != liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_REJECTED ||
			seen.GetReason() != payReasonBlurred {
			t.Errorf("Selling 2 reads its payment as %v with reason %q, want rejected, %q", seen.GetStatus(),
				seen.GetReason(), payReasonBlurred)
		}
	})
}

// 25 — selling:owner and selling:admin want to take back a wrong payment (owes Warehouse 1 Rp 50.000 · pending payment
// Rp 5.000, wrong amount · paid from Account 1 operational), call LiabilityPaymentCancel → liability balance unchanged ·
// operational account balance unchanged · selling team can make a new payment.
func TestPaymentAcceptance_25_ACancelMovesNothingAndTheTeamPaysAgain(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balWarehouse1, 50_000, liability_v1.SourceTypeOrderFee)
		wrong := w.recorded(t, balSelling1, balWarehouse1, 5_000)
		legs := w.ledgerRows(t, balSelling1, balWarehouse1)

		got := balMust(t, w, role, w.payments.LiabilityPaymentCancel, &liabilityv1.LiabilityPaymentCancelRequest{
			TeamId:    balSelling1,
			PaymentId: wrong.GetId(),
		}).GetPayment()
		if got.GetStatus() != liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CANCELLED {
			t.Fatalf("the payment reads %v, want cancelled", got.GetStatus())
		}

		if got := w.myPosition(t, role, balWarehouse1).GetBalance(); got != -50_000 {
			t.Errorf("Selling 1's balance with Warehouse 1 is %v after the cancel, want still -50.000", got)
		}

		if n := w.ledgerRows(t, balSelling1, balWarehouse1); n != legs {
			t.Errorf("the ledger holds %d legs after the cancel, want its %d", n, legs)
		}

		w.noMoneyMoved(t)

		again := w.mustRecord(t, role, balWarehouse1, 50_000)
		pending(t, "the new payment", again, 50_000)
	})
}

// 27 — warehouse:owner and warehouse:admin want a team to pay its debt (Selling 1 owes us Rp 50.000 · below credit
// limit Rp 100.000), call LiabilityPaymentRequestSend → liability balance unchanged.
func TestPaymentAcceptance_27_ATellMovesNoBalance(t *testing.T) {
	balEachRole(t, balWarehouseOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balWarehouse1, 50_000, liability_v1.SourceTypeOrderFee)
		w.limit(t, balWarehouse1, balSelling1, balRupiah(100_000))
		legs := w.ledgerRows(t, balWarehouse1, balSelling1)

		w.requestSend(t, role, balSelling1)

		if got := w.myPosition(t, role, balSelling1).GetBalance(); got != 50_000 {
			t.Errorf("Warehouse 1's receivable from Selling 1 is %v after the tell, want still 50.000", got)
		}

		if n := w.ledgerRows(t, balWarehouse1, balSelling1); n != legs {
			t.Errorf("the ledger holds %d legs after the tell, want its %d", n, legs)
		}
	})
}

// 29 — warehouse:owner and warehouse:admin want a team to pay its debt (Selling 1 owes us Rp 100.000 · at credit limit
// Rp 100.000), call LiabilityPaymentRequestSend → selling team sees tell to make payment with amount owed. Selling 1's
// view is read as its owner, through the interceptor.
func TestPaymentAcceptance_29_TheSellingTeamSeesTheTellWithTheAmount(t *testing.T) {
	balEachRole(t, balWarehouseOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balWarehouse1, 100_000, liability_v1.SourceTypeOrderFee)
		w.limit(t, balWarehouse1, balSelling1, balRupiah(100_000))

		w.requestSend(t, role, balSelling1)

		got := w.myPosition(t, role_basev1.Role_ROLE_SELLING_OWNER, balWarehouse1).GetPaymentRequest()
		if got == nil || got.GetCreditorTeamId() != balWarehouse1 || got.GetAmount() != 100_000 {
			t.Errorf("Selling 1's row toward Warehouse 1 carries the tell %v, want Warehouse 1 asking Rp 100.000", got)
		}
	})
}

// 31 — warehouse:owner and warehouse:admin want a team to pay its debt (Selling 1 owes us Rp 50.000 · told before),
// call LiabilityPaymentRequestSend → new tell replaces the old one.
func TestPaymentAcceptance_31_ANewTellReplacesTheOld(t *testing.T) {
	balEachRole(t, balWarehouseOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balWarehouse1, 50_000, liability_v1.SourceTypeOrderFee)
		w.asked(t, balWarehouse1, balSelling1)

		before := time.Now().Add(-72 * time.Hour)

		err := w.db.Exec(`UPDATE liability_payment_requests SET created_at = ? WHERE creditor_team_id = ? AND debtor_team_id = ?`,
			before, balWarehouse1, balSelling1).Error
		if err != nil {
			t.Fatalf("date the old tell: %v", err)
		}

		w.requestSend(t, role, balSelling1)

		var n int64

		err = w.db.Raw(`SELECT COUNT(*) FROM liability_payment_requests WHERE creditor_team_id = ? AND debtor_team_id = ?`,
			balWarehouse1, balSelling1).Scan(&n).Error
		if err != nil {
			t.Fatalf("count the tells: %v", err)
		}

		if n != 1 {
			t.Errorf("%d tells on the pair, want the one", n)
		}

		got := w.positionOf(t, balSelling1, balWarehouse1).GetPaymentRequest()
		if got.GetRequestedByUserId() != balPerson(role) || got.GetRequestedAtUnix() <= before.Unix() {
			t.Errorf("Selling 1 reads the tell by %d at %d, want the new one by %d after %d", got.GetRequestedByUserId(),
				got.GetRequestedAtUnix(), balPerson(role), before.Unix())
		}
	})
}

// 32 — selling:owner and selling:admin want a team to pay its debt (cross team Selling 2 owes us product fee
// Rp 24.000), call LiabilityPaymentRequestSend → the other selling team sees tell to make payment. Selling 2 holds no
// role in the seed, so its view is read straight on the service.
func TestPaymentAcceptance_32_TheOtherSellingTeamSeesTheTell(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling2, balSelling1, 24_000, liability_v1.SourceTypeProductFee)

		w.requestSend(t, role, balSelling2)

		got := w.positionOf(t, balSelling2, balSelling1).GetPaymentRequest()
		if got == nil || got.GetCreditorTeamId() != balSelling1 || got.GetAmount() != 24_000 {
			t.Errorf("Selling 2's row toward Selling 1 carries the tell %v, want Selling 1 asking Rp 24.000", got)
		}
	})
}

// 0 (the tester's go_only, draft id 0) — who may act on payments: the owner and admin of either team type record,
// accept, reject, list and ask to pay; `selling:cs` and `warehouse:staff` are refused; Cancel is the selling owner's
// and admin's alone (a-pending-payment-is-cancelled-by-its-selling-team); a team acts on its own payments only.
func TestPaymentAcceptance_0_WhoMayActOnAPayment(t *testing.T) {
	managers := []balPolicyCase{
		{role_basev1.Role_ROLE_SELLING_OWNER, true},
		{role_basev1.Role_ROLE_SELLING_ADMIN, true},
		{role_basev1.Role_ROLE_WAREHOUSE_OWNER, true},
		{role_basev1.Role_ROLE_WAREHOUSE_ADMIN, true},
		{role_basev1.Role_ROLE_SELLING_CS, false},
		{role_basev1.Role_ROLE_WAREHOUSE_STAFF, false},
	}

	balAdmits(t, "LiabilityPaymentRecord", managers,
		func(w *balWorld) func(context.Context, *connect.Request[liabilityv1.LiabilityPaymentRecordRequest]) (*connect.Response[liabilityv1.LiabilityPaymentRecordResponse], error) {
			return w.payments.LiabilityPaymentRecord
		},
		func(team uint64) *liabilityv1.LiabilityPaymentRecordRequest {
			return &liabilityv1.LiabilityPaymentRecordRequest{TeamId: team, CreditorTeamId: balSelling2, Amount: 1_000,
				DocumentIds: []string{"proof-0"}, FromAccountId: balAccount(team, 1)}
		})

	balAdmits(t, "LiabilityPaymentConfirm", managers,
		func(w *balWorld) func(context.Context, *connect.Request[liabilityv1.LiabilityPaymentConfirmRequest]) (*connect.Response[liabilityv1.LiabilityPaymentConfirmResponse], error) {
			return w.payments.LiabilityPaymentConfirm
		},
		func(team uint64) *liabilityv1.LiabilityPaymentConfirmRequest {
			return &liabilityv1.LiabilityPaymentConfirmRequest{TeamId: team, PaymentId: 9_196_999, ToAccountId: balAccount(team, 1)}
		})

	balAdmits(t, "LiabilityPaymentReject", managers,
		func(w *balWorld) func(context.Context, *connect.Request[liabilityv1.LiabilityPaymentRejectRequest]) (*connect.Response[liabilityv1.LiabilityPaymentRejectResponse], error) {
			return w.payments.LiabilityPaymentReject
		},
		func(team uint64) *liabilityv1.LiabilityPaymentRejectRequest {
			return &liabilityv1.LiabilityPaymentRejectRequest{TeamId: team, PaymentId: 9_196_999, Reason: payReasonShort}
		})

	balAdmits(t, "LiabilityPaymentList", managers,
		func(w *balWorld) func(context.Context, *connect.Request[liabilityv1.LiabilityPaymentListRequest]) (*connect.Response[liabilityv1.LiabilityPaymentListResponse], error) {
			return w.payments.LiabilityPaymentList
		},
		func(team uint64) *liabilityv1.LiabilityPaymentListRequest {
			return &liabilityv1.LiabilityPaymentListRequest{TeamId: team, Page: balPage()}
		})

	balAdmits(t, "LiabilityPaymentRequestSend", managers,
		func(w *balWorld) func(context.Context, *connect.Request[liabilityv1.LiabilityPaymentRequestSendRequest]) (*connect.Response[liabilityv1.LiabilityPaymentRequestSendResponse], error) {
			return w.payments.LiabilityPaymentRequestSend
		},
		func(team uint64) *liabilityv1.LiabilityPaymentRequestSendRequest {
			return &liabilityv1.LiabilityPaymentRequestSendRequest{TeamId: team, DebtorTeamId: balSelling2}
		})

	sellingManagers := []balPolicyCase{
		{role_basev1.Role_ROLE_SELLING_OWNER, true},
		{role_basev1.Role_ROLE_SELLING_ADMIN, true},
		{role_basev1.Role_ROLE_WAREHOUSE_OWNER, false},
		{role_basev1.Role_ROLE_WAREHOUSE_ADMIN, false},
		{role_basev1.Role_ROLE_SELLING_CS, false},
		{role_basev1.Role_ROLE_WAREHOUSE_STAFF, false},
	}

	balAdmits(t, "LiabilityPaymentCancel", sellingManagers,
		func(w *balWorld) func(context.Context, *connect.Request[liabilityv1.LiabilityPaymentCancelRequest]) (*connect.Response[liabilityv1.LiabilityPaymentCancelResponse], error) {
			return w.payments.LiabilityPaymentCancel
		},
		func(team uint64) *liabilityv1.LiabilityPaymentCancelRequest {
			return &liabilityv1.LiabilityPaymentCancelRequest{TeamId: team, PaymentId: 9_196_999}
		})
}

// 0 (the tester's go_only, old 4) — selling:owner and selling:admin record a payment with no proof → refused as an
// invalid argument (document_ids min_items 1), nothing recorded.
func TestPaymentAcceptance_0_APaymentWithNoProofIsRefused(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balWarehouse1, 50_000, liability_v1.SourceTypeOrderFee)

		_, err := balCall(t, w, role, w.payments.LiabilityPaymentRecord, &liabilityv1.LiabilityPaymentRecordRequest{
			TeamId:         balSelling1,
			CreditorTeamId: balWarehouse1,
			Amount:         50_000,
			FromAccountId:  balAccount(balSelling1, 1),
		})
		if connect.CodeOf(err) != connect.CodeInvalidArgument {
			t.Fatalf("a payment with no proof answered %v, want invalid_argument", err)
		}

		if got := w.paymentsOf(t, balWarehouse1, nil); len(got) != 0 {
			t.Errorf("Warehouse 1 lists %d payments after the refusal, want none", len(got))
		}
	})
}

// 0 (the tester's go_only, old 15) — after Warehouse 1 rejected a payment, selling:owner and selling:admin record a new
// one → it is recorded, pending.
func TestPaymentAcceptance_0_ATeamPaysAgainAfterAReject(t *testing.T) {
	balEachRole(t, balSellingOwnerAdmin, func(t *testing.T, w *balWorld, role role_basev1.Role) {
		w.owe(t, balSelling1, balWarehouse1, 50_000, liability_v1.SourceTypeOrderFee)
		first := w.recorded(t, balSelling1, balWarehouse1, 50_000)

		_, err := w.svc.LiabilityPaymentReject(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPaymentRejectRequest{
			TeamId: balWarehouse1, PaymentId: first.GetId(), Reason: payReasonShort,
		}))
		if err != nil {
			t.Fatalf("Warehouse 1 rejects: %v", err)
		}

		again := w.mustRecord(t, role, balWarehouse1, 50_000)
		pending(t, "the payment made again", again, 50_000)
	})
}
