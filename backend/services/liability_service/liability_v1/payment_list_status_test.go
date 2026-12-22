package liability_v1_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// ── the status tabs (each-payment-tab-splits-by-status) ─────────────────────────────────────────────────────────────

// statusPayment writes a payment row in one status, paid from `fromAccount` — the list reads rows; how a payment gets
// to a status is its act's tests' business.
func statusPayment(t *testing.T, db *gorm.DB, payer, creditor uint64, status string, fromAccount uint64) uint64 {
	t.Helper()

	row := liability_service_models.LiabilityPayment{
		PayerTeamID: payer, CreditorTeamID: creditor, Amount: 1000, Status: status, FromAccountID: fromAccount,
		CreatedAt: time.Now(),
	}

	err := db.Create(&row).Error
	if err != nil {
		t.Fatalf("seed a %s payment: %v", status, err)
	}

	return row.ID
}

var statusTexts = map[liabilityv1.LiabilityPaymentStatus]string{
	liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_RECORDED:  "recorded",
	liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CONFIRMED: "confirmed",
	liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_REJECTED:  "rejected",
	liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CANCELLED: "cancelled",
}

// EACH STATUS TAB IS THE SERVER'S OWN PAGE AND COUNT, under each side: Semua (UNSPECIFIED) every status, the waiting
// ones included; Diterima / Ditolak / Dibatalkan — and RECORDED — one status each. Every count differs, so a tab
// answering another tab's rows, or the side's whole count, is caught.
func TestPaymentList_EachStatusTabIsItsOwnPageUnderEachSide(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	// selling → warehouse (PAID): 1 recorded, 2 confirmed, 3 rejected, 4 cancelled.
	// warehouse → selling (RECEIVED): 5, 6, 7, 8. And another pair's payments, which never show.
	paid := map[string]int{"recorded": 1, "confirmed": 2, "rejected": 3, "cancelled": 4}
	received := map[string]int{"recorded": 5, "confirmed": 6, "rejected": 7, "cancelled": 8}

	for status, n := range paid {
		for range n {
			statusPayment(t, db, selling, warehouse, status, 0)
		}
	}

	for status, n := range received {
		for range n {
			statusPayment(t, db, warehouse, selling, status, 0)
		}
	}

	for status := range paid {
		statusPayment(t, db, productOwner, warehouse, status, 0)
	}

	sides := []struct {
		name string
		side liabilityv1.LiabilityPaymentSide
		want map[string]int
	}{
		{"paid", liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_PAID, paid},
		{"received", liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_RECEIVED, received},
		{"either side", liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_UNSPECIFIED, map[string]int{
			"recorded": 6, "confirmed": 8, "rejected": 10, "cancelled": 12,
		}},
	}

	for _, side := range sides {
		// Semua — every status.
		all := paymentList(t, svc, selling, &liabilityv1.LiabilityPaymentListFilter{Side: side.side})

		total := 0
		for _, n := range side.want {
			total += n
		}

		if got := all.GetPageInfo().GetTotalItems(); got != uint64(total) || len(all.GetIds()) != total {
			t.Fatalf("%s, Semua: %d rows of %d, want %d — every status, the waiting ones included",
				side.name, len(all.GetIds()), got, total)
		}

		for status, text := range statusTexts {
			res := paymentList(t, svc, selling, &liabilityv1.LiabilityPaymentListFilter{Side: side.side, Status: status})

			want := side.want[text]
			if got := res.GetPageInfo().GetTotalItems(); got != uint64(want) || len(res.GetIds()) != want {
				t.Fatalf("%s, %s: %d rows of %d, want %d — the tab is not its own page and count",
					side.name, text, len(res.GetIds()), got, want)
			}

			for _, p := range paymentRows(res) {
				if p.GetStatus() != status {
					t.Fatalf("%s, %s: payment %d reads %v", side.name, text, p.GetId(), p.GetStatus())
				}

				if p.GetPayerTeamId() != selling && p.GetCreditorTeamId() != selling {
					t.Fatalf("%s, %s: another pair's payment %d leaked in", side.name, text, p.GetId())
				}
			}
		}
	}
}

// A STATUS NARROWS INSIDE THE OTHER FILTERS, never beside them: with the inbox (awaiting my confirmation) it can only
// take away — the inbox is RECORDED, so Ditolak inside it is empty — and with a counterparty it stays on that pair.
func TestPaymentList_AStatusNarrowsInsideTheInboxAndTheCounterparty(t *testing.T) {
	db := san_testdb.DB(t)
	svc := liability_v1.NewService(db, nil, nil, nil)

	waiting := statusPayment(t, db, warehouse, selling, "recorded", 0)
	statusPayment(t, db, warehouse, selling, "rejected", 0)
	statusPayment(t, db, selling, warehouse, "recorded", 0) // selling's own claim — never its inbox
	fromOwner := statusPayment(t, db, productOwner, selling, "rejected", 0)
	statusPayment(t, db, productOwner, selling, "confirmed", 0)

	inbox := paymentList(t, svc, selling, &liabilityv1.LiabilityPaymentListFilter{
		AwaitingMyConfirmation: true,
		Status:                 liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_RECORDED,
	})
	if ids := inbox.GetIds(); len(ids) != 1 || ids[0] != waiting || inbox.GetPageInfo().GetTotalItems() != 1 {
		t.Fatalf("inbox, recorded = %v (total %d), want [%d]", ids, inbox.GetPageInfo().GetTotalItems(), waiting)
	}

	refused := paymentList(t, svc, selling, &liabilityv1.LiabilityPaymentListFilter{
		AwaitingMyConfirmation: true,
		Status:                 liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_REJECTED,
	})
	if n := refused.GetPageInfo().GetTotalItems(); n != 0 || len(refused.GetIds()) != 0 {
		t.Fatalf("inbox, rejected: %d payments, want 0 — the status widened the inbox", n)
	}

	pair := paymentList(t, svc, selling, &liabilityv1.LiabilityPaymentListFilter{
		CounterpartyId: productOwner,
		Status:         liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_REJECTED,
	})
	if ids := pair.GetIds(); len(ids) != 1 || ids[0] != fromOwner || pair.GetPageInfo().GetTotalItems() != 1 {
		t.Fatalf("one counterparty, rejected = %v (total %d), want [%d]", ids, pair.GetPageInfo().GetTotalItems(), fromOwner)
	}
}

// ── the paying account by name and number (a-payment-opens-in-a-popup: Dibayar dari) ───────────────────────────────

// countingAccounts is financial_account_service as the list's account read sees it — accountsOf's books, counting
// every question and keeping what it was asked.
type countingAccounts struct {
	accountsOf
	calls int
	asked []liability_v1.AccountRef
}

func (c *countingAccounts) PaymentAccountLabels(
	ctx context.Context,
	refs []liability_v1.AccountRef,
) (map[liability_v1.AccountRef]liability_v1.AccountLabel, error) {
	c.calls++
	c.asked = append(c.asked, refs...)

	return c.accountsOf.PaymentAccountLabels(ctx, refs)
}

const unknownAccount uint64 = 999

// THE PAYER'S ACCOUNT, BY NAME AND NUMBER, REACHES BOTH SIDES — the creditor reading a payment it RECEIVED too (it
// cannot read the payer's accounts itself). Asked ONCE for the page, each non-zero account with its PAYER team; a
// payment with no account, an unknown one, or one the payer does not hold (another team's) reads empty.
func TestPaymentList_CarriesThePayersAccountToBothSides(t *testing.T) {
	db := san_testdb.DB(t)
	accounts := &countingAccounts{accountsOf: bothBanks}
	svc := liability_v1.NewService(db, nil, accounts, nil)

	fromSelling := statusPayment(t, db, selling, warehouse, "confirmed", sellingBCA)
	fromSellingAgain := statusPayment(t, db, selling, warehouse, "recorded", sellingBCA)
	fromWarehouse := statusPayment(t, db, warehouse, selling, "rejected", warehouseBCA)
	noAccount := statusPayment(t, db, selling, warehouse, "recorded", 0)
	unknown := statusPayment(t, db, selling, warehouse, "cancelled", unknownAccount)
	notThePayers := statusPayment(t, db, selling, warehouse, "recorded", warehouseBCA)

	want := map[uint64][2]string{
		fromSelling:      {"Akun 71", "71"},
		fromSellingAgain: {"Akun 71", "71"},
		fromWarehouse:    {"Akun 81", "81"},
		noAccount:        {"", ""},
		unknown:          {"", ""},
		notThePayers:     {"", ""},
	}

	for _, team := range []uint64{selling, warehouse} {
		for _, side := range []liabilityv1.LiabilityPaymentSide{
			liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_UNSPECIFIED,
			liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_RECEIVED,
		} {
			accounts.calls = 0
			accounts.asked = nil

			rows := paymentRows(paymentList(t, svc, team, &liabilityv1.LiabilityPaymentListFilter{Side: side}))
			if len(rows) == 0 {
				t.Fatalf("team %d, side %v: no rows", team, side)
			}

			for _, p := range rows {
				w := want[p.GetId()]
				if p.GetFromAccountName() != w[0] || p.GetFromAccountNumber() != w[1] {
					t.Fatalf("team %d, side %v, payment %d: paid from %q · %q, want %q · %q", team, side, p.GetId(),
						p.GetFromAccountName(), p.GetFromAccountNumber(), w[0], w[1])
				}
			}

			if accounts.calls != 1 {
				t.Fatalf("team %d, side %v: %d account questions for one page, want 1", team, side, accounts.calls)
			}

			seen := map[liability_v1.AccountRef]bool{}

			for _, ref := range accounts.asked {
				if ref.AccountID == 0 || seen[ref] {
					t.Fatalf("team %d, side %v: asked %v — a zero or repeated account", team, side, accounts.asked)
				}

				seen[ref] = true
			}

			// Each account is asked as its PAYER's — warehouseBCA under selling is selling's claim, asked as selling's.
			if side == liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_UNSPECIFIED && team == selling &&
				(!seen[liability_v1.AccountRef{TeamID: warehouse, AccountID: warehouseBCA}] ||
					!seen[liability_v1.AccountRef{TeamID: selling, AccountID: warehouseBCA}]) {
				t.Fatalf("asked %v — want each account under the team that paid from it", accounts.asked)
			}
		}
	}
}

// ONLY THE PAYMENT SLICE IS NAMED: a GENERAL-only page carries ids alone, so the list asks nothing of the accounts;
// and a page with no paying account asks nothing either.
func TestPaymentList_AsksTheAccountsOnlyForThePaymentSlice(t *testing.T) {
	db := san_testdb.DB(t)
	accounts := &countingAccounts{accountsOf: bothBanks}
	svc := liability_v1.NewService(db, nil, accounts, nil)

	statusPayment(t, db, selling, warehouse, "recorded", sellingBCA)

	_, err := svc.LiabilityPaymentList(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPaymentListRequest{
		TeamId: selling,
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
		DataRequest: []liabilityv1.LiabilityPaymentListDataType{
			liabilityv1.LiabilityPaymentListDataType_LIABILITY_PAYMENT_LIST_DATA_TYPE_GENERAL,
		},
	}))
	if err != nil {
		t.Fatalf("a GENERAL page: %v", err)
	}

	if accounts.calls != 0 {
		t.Fatalf("a GENERAL-only page asked the accounts %d time(s), want 0", accounts.calls)
	}

	_ = paymentList(t, svc, warehouse, &liabilityv1.LiabilityPaymentListFilter{
		Status: liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CANCELLED,
	})

	if accounts.calls != 0 {
		t.Fatalf("a page with no paying account asked the accounts %d time(s), want 0", accounts.calls)
	}
}

// AN ACCOUNT READ THAT CANNOT BE ASKED FAILS THE LIST with its own code (a connect refusal passes through, anything
// else is Unavailable) — never a page silently missing its *Dibayar dari*.
func TestPaymentList_AnAccountReadThatFailsFailsTheList(t *testing.T) {
	db := san_testdb.DB(t)

	statusPayment(t, db, selling, warehouse, "recorded", sellingBCA)

	for _, c := range []struct {
		err  error
		want connect.Code
	}{
		{errors.New("connection refused"), connect.CodeUnavailable},
		{connect.NewError(connect.CodePermissionDenied, errors.New("no")), connect.CodePermissionDenied},
	} {
		svc := liability_v1.NewService(db, nil, failingAccounts{err: c.err}, nil)

		_, err := svc.LiabilityPaymentList(context.Background(), connect.NewRequest(&liabilityv1.LiabilityPaymentListRequest{
			TeamId: selling,
			Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
		}))
		if connect.CodeOf(err) != c.want {
			t.Fatalf("accounts failing with %v: list err = %v, want %v", c.err, err, c.want)
		}
	}
}
