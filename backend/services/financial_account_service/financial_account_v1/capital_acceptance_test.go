package financial_account_v1_test

import (
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// THE CAPITAL'S `unittest` ACCEPTANCE GIVENS — docs/acceptances/financial_account/capital.md, one test per id
// (TestCapitalAcceptance_<id>_…), one subtest per role the given names. capital.md's `## seed` is account.md's, so each
// role starts from account_acceptance_test.go's world: the seed in a database of its own, the case set up in the role's
// team, and the WHEN called through the validator and the REAL access interceptor as that role's person — a role's run
// proves the request_policy lets it in as well as the handler's answer. The thens are read back through the same
// interceptor (FinancialAccountLogList, FinancialAccountOverview, the finance metric's MetricData).
//
// Its `integration` givens (4, 13 — the act read back on expense) need expense_service's listener:
// backend/cmd/app_development/capital_acceptance_test.go.

// capitalAcceptanceRoles is `selling:owner` `selling:admin` `warehouse:owner` — the givens 6 and 8.
var capitalAcceptanceRoles = joinRoles(sellingOwnerAdmin, []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER})

// capitalAcceptanceCall is Add / Withdraw Capital as the app serves it, called by the role's person.
func (w *seedWorld) capitalAcceptanceCall(
	direction financial_accountv1.CapitalDirection, account uint64, amount float64, on, note string,
) (*financial_accountv1.FinancialAccountCapitalResponse, error) {
	return call(w, w.client.FinancialAccountCapital, &financial_accountv1.FinancialAccountCapitalRequest{
		TeamId:     w.team,
		AccountId:  account,
		Direction:  direction,
		Amount:     amount,
		OccurredOn: on,
		Note:       note,
	})
}

// acceptanceRowsOf is one account's rows of one type, read through FinancialAccountLogList as the role.
func (w *seedWorld) acceptanceRowsOf(t *testing.T, account uint64, changeType financial_accountv1.FinancialAccountChangeType) []*financial_accountv1.FinancialAccountLog {
	t.Helper()

	return w.rows(t, &financial_accountv1.FinancialAccountLogListFilter{
		AccountId:   account,
		ChangeTypes: []financial_accountv1.FinancialAccountChangeType{changeType},
	})
}

// acceptanceBalanceOf is an account's balance and last check, read through FinancialAccountOverview as the role.
func (w *seedWorld) acceptanceBalanceOf(t *testing.T, account uint64) *financial_accountv1.FinancialAccountBalanceItem {
	t.Helper()

	res := mustCall(t, w, w.client.FinancialAccountOverview, &financial_accountv1.FinancialAccountOverviewRequest{
		TeamId:        w.team,
		Filter:        &financial_accountv1.FinancialAccountOverviewFilter{AccountIds: []uint64{account}},
		MetricRequest: []financial_accountv1.FinancialAccountMetricDataType{financial_accountv1.FinancialAccountMetricDataType_FINANCIAL_ACCOUNT_METRIC_DATA_TYPE_BALANCE},
	})

	item := res.GetItems()[0].GetBalance().GetMapData()[account]
	if item == nil {
		t.Fatalf("account %d has no balance in the overview", account)
	}

	return item
}

// acceptanceFinanceMetric is an account's row of the finance analytic metric (metrics/financial_accounts, grouped by
// account) over the days `from` to `to` days ago, read through MetricData as the role.
func (w *seedWorld) acceptanceFinanceMetric(t *testing.T, account uint64, from, to int) *financial_accountv1.AccountChangeMetric {
	t.Helper()

	res := mustCall(t, w, w.analytic.MetricData, &financial_accountv1.MetricDataRequest{
		TeamId:    w.team,
		GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_ACCOUNT,
		Filters:   []*analytic_basev1.FilterItem{window(from, to)},
		Keys:      idKeys(account),
		MetricIds: []string{metricChanges},
	})

	item := res.GetMetricDatas()[0].GetChangesById().GetItems()[account]
	if item == nil {
		t.Fatalf("account %d has no row in the finance metric", account)
	}

	return item
}

// oneCapitalRowWithNote checks an account holds exactly one capital row, of `change`, carrying the note.
func oneCapitalRowWithNote(t *testing.T, rows []*financial_accountv1.FinancialAccountLog, change float64, note string) *financial_accountv1.FinancialAccountLog {
	t.Helper()

	if len(rows) != 1 {
		t.Fatalf("%d capital rows, want 1", len(rows))
	}

	if rows[0].GetChange() != change {
		t.Errorf("capital row %v, want %v", rows[0].GetChange(), change)
	}

	if !strings.Contains(rows[0].GetDescription(), note) {
		t.Errorf("capital row says %q, want the note %q", rows[0].GetDescription(), note)
	}

	return rows[0]
}

// ═════ add ════════════════════════════════════════════════════════════════════════════════════════════════════════

// id 3 — `selling:owner` `selling:admin` want to record the owner's capital (Account 1 Rp 1.000.000, add Rp 20.000.000,
// today, note "first capital") → a capital row in Account 1, with the note; recorded in finance analytic metric.
func TestCapitalAcceptance_3_AddIsACapitalRowInTheMetric(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountCapitalRequest{}, sellingOwnerAdmin, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 1_000_000})
		account1 := w.id("Account 1")

		_, err := w.capitalAcceptanceCall(financial_accountv1.CapitalDirection_CAPITAL_DIRECTION_IN, account1, 20_000_000, day(0), "first capital")
		if err != nil {
			t.Fatalf("add capital: %v", err)
		}

		oneCapitalRowWithNote(t, w.acceptanceRowsOf(t, account1, financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_CAPITAL), 20_000_000, "first capital")

		if got := w.acceptanceFinanceMetric(t, account1, 0, 0).GetCapital(); got != 20_000_000 {
			t.Errorf("finance metric: Account 1 capital today = %v, want 20.000.000", got)
		}
	})
}

// id 5 — `warehouse:owner` wants to record the owner's capital (Account 1 Rp 1.000.000, add Rp 20.000.000, today, note
// "first capital") → Account 1 Rp 21.000.000; a capital row in Account 1, with the note; recorded in finance analytic
// metric.
func TestCapitalAcceptance_5_WarehouseOwnerAdds(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountCapitalRequest{}, []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER}, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role, opening{"Account 1", 1_000_000})
		account1 := w.id("Account 1")

		_, err := w.capitalAcceptanceCall(financial_accountv1.CapitalDirection_CAPITAL_DIRECTION_IN, account1, 20_000_000, day(0), "first capital")
		if err != nil {
			t.Fatalf("add capital: %v", err)
		}

		if got := w.acceptanceBalanceOf(t, account1).GetBalance(); got != 21_000_000 {
			t.Errorf("Account 1 = %v, want 21.000.000", got)
		}

		oneCapitalRowWithNote(t, w.acceptanceRowsOf(t, account1, financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_CAPITAL), 20_000_000, "first capital")

		if got := w.acceptanceFinanceMetric(t, account1, 0, 0).GetCapital(); got != 20_000_000 {
			t.Errorf("finance metric: Account 1 capital today = %v, want 20.000.000", got)
		}
	})
}

// id 6 — `selling:owner` `selling:admin` `warehouse:owner` want to record the owner's capital (add Rp 20.000.000 into
// Account 1, added today, money moved yesterday) → the capital row on yesterday's date.
func TestCapitalAcceptance_6_RowOnTheDayTheMoneyMoved(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountCapitalRequest{}, capitalAcceptanceRoles, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)
		account1 := w.id("Account 1")

		_, err := w.capitalAcceptanceCall(financial_accountv1.CapitalDirection_CAPITAL_DIRECTION_IN, account1, 20_000_000, day(1), "")
		if err != nil {
			t.Fatalf("add capital: %v", err)
		}

		rows := w.acceptanceRowsOf(t, account1, financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_CAPITAL)
		if len(rows) != 1 {
			t.Fatalf("%d capital rows, want 1", len(rows))
		}

		if got := jakartaDay(rows[0].GetOccurredAt().AsTime()); got != day(1) {
			t.Errorf("the capital row is dated %s, want yesterday %s", got, day(1))
		}
	})
}

// id 8 — `selling:owner` `selling:admin` `warehouse:owner` want to record the owner's capital (add into Account 1,
// amount Rp 0) → cannot add capital.
func TestCapitalAcceptance_8_ZeroIsRefused(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountCapitalRequest{}, capitalAcceptanceRoles, func(t *testing.T, role role_basev1.Role) {
		w := seed(t, role)
		account1 := w.id("Account 1")

		_, err := w.capitalAcceptanceCall(financial_accountv1.CapitalDirection_CAPITAL_DIRECTION_IN, account1, 0, day(0), "")
		if connectCode(t, err) != connect.CodeInvalidArgument {
			t.Fatalf("refused %v, want invalid argument", err)
		}

		// The reason is the amount — the validator's `amount gt 0` through the real chain, the handler's own check behind it.
		if !strings.Contains(err.Error(), "amount") {
			t.Errorf("refused with %q, want the amount named as the reason", err)
		}

		if rows := w.acceptanceRowsOf(t, account1, financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_CAPITAL); len(rows) != 0 {
			t.Errorf("%d capital rows posted, want none", len(rows))
		}
	})
}

// ═════ withdraw ═══════════════════════════════════════════════════════════════════════════════════════════════════

// withdrawCapitalAcceptance is the withdraw givens' case and act: Account 1 Rp 5.000.000, withdraw Rp 2.000.000 today,
// note "prive November" — and their three thens: Account 1 Rp 3.000.000; a capital row out of Account 1, with the note;
// recorded in finance analytic metric.
func withdrawCapitalAcceptance(t *testing.T, role role_basev1.Role) {
	t.Helper()

	w := seed(t, role, opening{"Account 1", 5_000_000})
	account1 := w.id("Account 1")

	_, err := w.capitalAcceptanceCall(financial_accountv1.CapitalDirection_CAPITAL_DIRECTION_OUT, account1, 2_000_000, day(0), "prive November")
	if err != nil {
		t.Fatalf("withdraw capital: %v", err)
	}

	if got := w.acceptanceBalanceOf(t, account1).GetBalance(); got != 3_000_000 {
		t.Errorf("Account 1 = %v, want 3.000.000", got)
	}

	oneCapitalRowWithNote(t, w.acceptanceRowsOf(t, account1, financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_CAPITAL), -2_000_000, "prive November")

	if got := w.acceptanceFinanceMetric(t, account1, 0, 0).GetCapital(); got != -2_000_000 {
		t.Errorf("finance metric: Account 1 capital today = %v, want −2.000.000", got)
	}
}

// id 12 — `selling:owner` `selling:admin` want to record the owner's capital (Account 1 Rp 5.000.000, withdraw
// Rp 2.000.000, today, note "prive November") → Account 1 Rp 3.000.000; a capital row out of Account 1, with the note;
// recorded in finance analytic metric.
func TestCapitalAcceptance_12_WithdrawIsACapitalRowOut(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountCapitalRequest{}, sellingOwnerAdmin, withdrawCapitalAcceptance)
}

// id 14 — `warehouse:owner`, the same case → the same three thens.
func TestCapitalAcceptance_14_WarehouseOwnerWithdraws(t *testing.T) {
	eachRole(t, &financial_accountv1.FinancialAccountCapitalRequest{}, []role_basev1.Role{role_basev1.Role_ROLE_WAREHOUSE_OWNER}, withdrawCapitalAcceptance)
}

// lastNovemberDay is "<d> Nov" as a person picks it — the latest one not after today, on Jakarta's calendar.
func lastNovemberDay(d int) string {
	now := time.Now().In(jakarta)

	picked := time.Date(now.Year(), time.November, d, 0, 0, 0, 0, jakarta)
	if picked.After(now) {
		picked = picked.AddDate(-1, 0, 0)
	}

	return picked.Format("2006-01-02")
}
