package financial_account_v1_test

import (
	"strings"
	"testing"

	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// THE MATCH BALANCE'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/financial_account/reconcile.md, one test per id
// (TestReconcileAcceptance_<id>_…), one subtest per role the given names — `selling:owner` `selling:admin`
// `warehouse:owner` `warehouse:admin`, a warehouse admin matches too — each from account.md's `## seed` (reconcile.md's is
// the same) through account_acceptance_test.go's world: the WHEN called through the validator and the REAL access
// interceptor as that role's person, the thens read back through it too.

const adjustmentRow = financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_ADJUSTMENT

// reconcileAcceptanceCall is Match Balance as the app serves it, called by the role's person.
func (w *seedWorld) reconcileAcceptanceCall(t *testing.T, account uint64, actual float64, asOf, note string) *financial_accountv1.FinancialAccountReconcileResponse {
	t.Helper()

	return mustCall(t, w, w.client.FinancialAccountReconcile, &financial_accountv1.FinancialAccountReconcileRequest{
		TeamId:        w.team,
		AccountId:     account,
		ActualBalance: actual,
		AsOf:          asOf,
		Note:          note,
	})
}

// oneAdjustment checks an account holds exactly one adjustment row, of `change`, and returns it.
func (w *seedWorld) oneAdjustment(t *testing.T, account uint64, change float64) *financial_accountv1.FinancialAccountLog {
	t.Helper()

	rows := w.acceptanceRowsOf(t, account, adjustmentRow)
	if len(rows) != 1 {
		t.Fatalf("%d adjustment rows, want 1", len(rows))
	}

	if rows[0].GetChange() != change {
		t.Errorf("adjustment %v, want %v", rows[0].GetChange(), change)
	}

	return rows[0]
}

// id 2 — the four roles want the books to match the bank (Account 1 books Rp 1.000.000, bank app shows Rp 1.000.000)
// → nothing posted.
func TestReconcileAcceptance_2_AgreeingBooksPostNothing(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountReconcileRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 1_000_000})
		account1 := w.id("Account 1")

		res := w.reconcileAcceptanceCall(t, account1, 1_000_000, day(0), "")

		if res.GetDifference() != 0 || res.GetLog() != nil {
			t.Errorf("answered difference %v, row %v — want nothing posted", res.GetDifference(), res.GetLog())
		}

		// The account's rows: still its one opening balance.
		rows := w.rows(t, &financial_accountv1.FinancialAccountLogListFilter{AccountId: account1})
		if len(rows) != 1 || rows[0].GetChangeType() != financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_OPENING_BALANCE {
			t.Fatalf("Account 1's rows = %v, want its opening balance alone", rows)
		}
	})
}

// id 4 — the four roles want the books to match the bank (Account 1 books Rp 1.000.000, bank app shows Rp 990.000,
// reason "bank fee") → adjustment −Rp 10.000 posted with the reason; Account 1 Rp 990.000, last checked today; recorded
// in finance analytic metric.
func TestReconcileAcceptance_4_ADifferenceIsAnAdjustment(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountReconcileRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 1_000_000})
		account1 := w.id("Account 1")

		w.reconcileAcceptanceCall(t, account1, 990_000, day(0), "bank fee")

		if row := w.oneAdjustment(t, account1, -10_000); !strings.Contains(row.GetDescription(), "bank fee") {
			t.Errorf("the adjustment says %q, want the reason", row.GetDescription())
		}

		item := w.acceptanceBalanceOf(t, account1)
		if item.GetBalance() != 990_000 {
			t.Errorf("Account 1 = %v, want 990.000", item.GetBalance())
		}

		if item.GetReconciledAt() == nil || jakartaDay(item.GetReconciledAt().AsTime()) != day(0) {
			t.Errorf("Account 1 last checked %v, want today %s", item.GetReconciledAt(), day(0))
		}

		if got := w.acceptanceFinanceMetric(t, account1, 0, 0).GetAdjustment(); got != -10_000 {
			t.Errorf("finance metric: Account 1 adjustment today = %v, want −10.000", got)
		}
	})
}

// id 5 — the four roles want the books to match the bank (Account 1 books Rp 1.000.000, bank app shows Rp 1.050.000,
// reason "transfer in not recorded") → adjustment +Rp 50.000, Account 1 Rp 1.050.000.
func TestReconcileAcceptance_5_MoreInTheBankIsAPlusAdjustment(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountReconcileRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 1_000_000})
		account1 := w.id("Account 1")

		w.reconcileAcceptanceCall(t, account1, 1_050_000, day(0), "transfer in not recorded")

		w.oneAdjustment(t, account1, 50_000)

		if got := w.acceptanceBalanceOf(t, account1).GetBalance(); got != 1_050_000 {
			t.Errorf("Account 1 = %v, want 1.050.000", got)
		}
	})
}

// id 8 — the four roles want the books to match the bank (Account 4 books Rp 500.000, box counts Rp 480.000, reason
// "change given out") → adjustment −Rp 20.000.
func TestReconcileAcceptance_8_ACashBoxCountedShort(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountReconcileRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 4", 500_000})
		account4 := w.id("Account 4")

		w.reconcileAcceptanceCall(t, account4, 480_000, day(0), "change given out")

		w.oneAdjustment(t, account4, -20_000)
	})
}

// id 10 — the four roles want the books to match the bank (Account 1 books −Rp 50.000, bank app shows Rp 0, reason
// "top-up recorded late") → adjustment +Rp 50.000.
func TestReconcileAcceptance_10_BelowZeroBooksBackToZero(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountReconcileRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)
		account1 := w.id("Account 1")

		// below-zero-is-warned-never-refused: Account 1 pays the wallet 50.000 it does not hold.
		mustTransfer(t, w.svc, w.team, account1, w.id("Account 3"), 50_000, day(1))

		w.reconcileAcceptanceCall(t, account1, 0, day(0), "top-up recorded late")

		w.oneAdjustment(t, account1, 50_000)
	})
}

// id 11 — the four roles want the books to match the bank (Account 1 books Rp 1.000.000, bank app read on 3 Nov shows
// Rp 990.000, reason "bank fee") → the adjustment row on 3 Nov.
func TestReconcileAcceptance_11_TheRowOnTheDayTheBankWasRead(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountReconcileRequest{}, ownersAndAdmins, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 1_000_000})
		account1 := w.id("Account 1")
		nov3 := lastNovemberDay(3)

		w.reconcileAcceptanceCall(t, account1, 990_000, nov3, "bank fee")

		if got := jakartaDay(w.oneAdjustment(t, account1, -10_000).GetOccurredAt().AsTime()); got != nov3 {
			t.Errorf("the adjustment row is dated %s, want %s", got, nov3)
		}
	})
}
