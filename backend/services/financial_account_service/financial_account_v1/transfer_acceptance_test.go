package financial_account_v1_test

import (
	"slices"
	"strings"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// THE TRANSFER'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/financial_account/transfer.md, one test per id
// (TestTransferAcceptance_<id>_…), one subtest per role the given names, each from account.md's `## seed` (transfer.md's
// is the same) through account_acceptance_test.go's world: the WHEN called through the validator and the REAL access
// interceptor as that role's person, the thens read back through it too.

// transferAcceptanceRoles is `selling:owner` `selling:admin` `warehouse:owner`.
var transferAcceptanceRoles = joinRoles(sellingOwnerAdmin, []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER})

// transferAcceptanceCall is Transfer as the app serves it, called by the role's person.
func (w *seedWorld) transferAcceptanceCall(from, to uint64, amount float64, on, note string) (*financial_accountv1.FinancialAccountTransferResponse, error) {
	return call(w, w.client.FinancialAccountTransfer, &financial_accountv1.FinancialAccountTransferRequest{
		TeamId:        w.team,
		FromAccountId: from,
		ToAccountId:   to,
		Amount:        amount,
		OccurredOn:    on,
		Note:          note,
	})
}

// acceptanceTotalBalance is the team's total balance — the sum of FinancialAccountOverview's total per type, as the role.
func (w *seedWorld) acceptanceTotalBalance(t *testing.T) float64 {
	t.Helper()

	res := mustCall(t, w, w.client.FinancialAccountOverview, &financial_accountv1.FinancialAccountOverviewRequest{
		TeamId:        w.team,
		MetricRequest: []financial_accountv1.FinancialAccountMetricDataType{financial_accountv1.FinancialAccountMetricDataType_FINANCIAL_ACCOUNT_METRIC_DATA_TYPE_TYPE_TOTAL},
	})

	total := 0.0
	for _, item := range res.GetItems()[0].GetTypeTotal().GetItems() {
		total += item.GetBalance()
	}

	return total
}

const transferRow = financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_TRANSFER

// id 2 — `selling:owner` `selling:admin` `warehouse:owner` want to move money between accounts (Account 1 Rp 1.000.000,
// Account 3 Rp 0, Rp 200.000 from Account 1 to Account 3, today, note "ShopeePay top-up") → a transfer row in each
// account, with the note; total balance unchanged; recorded in finance analytic metric.
func TestTransferAcceptance_2_ARowInEachAccount(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountTransferRequest{}, transferAcceptanceRoles, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 1_000_000})
		account1, account3 := w.id("Account 1"), w.id("Account 3")

		before := w.acceptanceTotalBalance(t)

		_, err := w.transferAcceptanceCall(account1, account3, 200_000, day(0), "ShopeePay top-up")
		if err != nil {
			t.Fatalf("transfer: %v", err)
		}

		for account, change := range map[uint64]float64{account1: -200_000, account3: 200_000} {
			rows := w.acceptanceRowsOf(t, account, transferRow)
			if len(rows) != 1 {
				t.Fatalf("account %d: %d transfer rows, want 1", account, len(rows))
			}

			if rows[0].GetChange() != change {
				t.Errorf("account %d: transfer row %v, want %v", account, rows[0].GetChange(), change)
			}

			if !strings.Contains(rows[0].GetDescription(), "ShopeePay top-up") {
				t.Errorf("account %d: transfer row says %q, want the note", account, rows[0].GetDescription())
			}
		}

		if after := w.acceptanceTotalBalance(t); after != before || after != 1_000_000 {
			t.Errorf("total balance %v → %v, want 1.000.000 unchanged", before, after)
		}

		if got := w.acceptanceFinanceMetric(t, account1, 0, 0).GetTransfer(); got != -200_000 {
			t.Errorf("finance metric: Account 1 transfer today = %v, want −200.000", got)
		}

		if got := w.acceptanceFinanceMetric(t, account3, 0, 0).GetTransfer(); got != 200_000 {
			t.Errorf("finance metric: Account 3 transfer today = %v, want +200.000", got)
		}
	})
}

// id 4 — the same roles want to move money between accounts (from Account 1 to Account 3, money moved yesterday) →
// both rows on yesterday's date.
func TestTransferAcceptance_4_BothRowsOnTheDayTheMoneyMoved(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountTransferRequest{}, transferAcceptanceRoles, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 1_000_000})
		account1, account3 := w.id("Account 1"), w.id("Account 3")

		_, err := w.transferAcceptanceCall(account1, account3, 100_000, day(1), "")
		if err != nil {
			t.Fatalf("transfer: %v", err)
		}

		for _, account := range []uint64{account1, account3} {
			rows := w.acceptanceRowsOf(t, account, transferRow)
			if len(rows) != 1 {
				t.Fatalf("account %d: %d transfer rows, want 1", account, len(rows))
			}

			if got := jakartaDay(rows[0].GetOccurredAt().AsTime()); got != day(1) {
				t.Errorf("account %d: transfer row dated %s, want yesterday %s", account, got, day(1))
			}
		}
	})
}

// id 6 — the same roles want to move money between accounts (from Account 1 to Account 3, amount Rp 0) → cannot
// transfer.
func TestTransferAcceptance_6_ZeroIsRefused(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountTransferRequest{}, transferAcceptanceRoles, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 1_000_000})
		account1, account3 := w.id("Account 1"), w.id("Account 3")

		_, err := w.transferAcceptanceCall(account1, account3, 0, day(0), "")
		if connectCode(t, err) != connect.CodeInvalidArgument {
			t.Fatalf("refused %v, want invalid argument", err)
		}

		// The reason is the amount — the validator's `amount gt 0` through the real chain, the handler's own check behind it.
		if !strings.Contains(err.Error(), "amount") {
			t.Errorf("refused with %q, want the amount named as the reason", err)
		}

		for _, account := range []uint64{account1, account3} {
			if rows := w.acceptanceRowsOf(t, account, transferRow); len(rows) != 0 {
				t.Errorf("account %d: %d transfer rows posted, want none", account, len(rows))
			}
		}
	})
}

// id 7 — the same roles want to move money between accounts (transfer from Account 1, Account 3 already archived) →
// call API FinancialAccountList → Account 3 cannot be picked as the account to transfer to. The list is asked exactly as
// the To picker asks it (FinancialAccountSelect → useFinancialAccountOptions: no operational filter, accounts, 200 a
// page), so what it leaves out the picker cannot offer.
func TestTransferAcceptance_7_AnArchivedAccountIsNotOffered(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountListRequest{}, transferAcceptanceRoles, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)

		w.archive(t, w.id("Account 3"))

		res := mustCall(t, w, w.client.FinancialAccountList, &financial_accountv1.FinancialAccountListRequest{
			TeamId:      w.team,
			Filter:      &financial_accountv1.FinancialAccountListFilter{OperationalOnly: false},
			DataRequest: []financial_accountv1.FinancialAccountListDataType{financial_accountv1.FinancialAccountListDataType_FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT},
			Page:        &commonv1.CommonPagination{Page: 1, Limit: 200},
		})

		offered := res.GetIds()
		if slices.Contains(offered, w.id("Account 3")) {
			t.Fatalf("the archived Account 3 (%d) is offered: %v", w.id("Account 3"), offered)
		}

		// The rest of the team's active accounts still are — the list answered, Account 3 alone is left out.
		for _, name := range []string{"Account 2", "Account 4"} {
			if !slices.Contains(offered, w.id(name)) {
				t.Errorf("%s (%d) not offered: %v", name, w.id(name), offered)
			}
		}
	})
}

// id 10 — `selling:owner` `selling:admin` want to move a withdrawal into its real account (unknown account Rp 300.000
// from Shop 1, from the unknown account to Account 2) → Account 2 +Rp 300.000.
func TestTransferAcceptance_10_TransferOutOfTheUnknownAccount(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountTransferRequest{}, sellingOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)
		account2 := w.id("Account 2")

		withdraw(t, w.svc, "evt-tra10-w", w.team, shop1, -300_000, day(1))
		unknown := unknownOf(t, w.db, shop1)

		_, err := w.transferAcceptanceCall(unknown, account2, 300_000, day(0), "")
		if err != nil {
			t.Fatalf("transfer out: %v", err)
		}

		rows := w.acceptanceRowsOf(t, account2, transferRow)
		if len(rows) != 1 || rows[0].GetChange() != 300_000 {
			t.Fatalf("Account 2's transfer rows = %v, want one of +300.000", rows)
		}

		if got := w.acceptanceBalanceOf(t, account2).GetBalance(); got != 300_000 {
			t.Errorf("Account 2 = %v, want +300.000 from Rp 0", got)
		}
	})
}
