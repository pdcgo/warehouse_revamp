package main

import (
	"context"
	"strings"
	"testing"

	"connectrpc.com/connect"

	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
)

// The seam expense asks before it records an expense (an-expense-must-name-the-account-that-paid,
// any-active-account-pays): the team's account, whether it is active, whether it is an `unknown` one — and another
// team's account reads as absent. Then the same seam wired into ExpenseCreate: an active account NOBODY MARKED pays a
// Biaya, and so does a marked one; an archived, an `unknown` and another team's are refused, nothing stored.
func TestExpensePayingAccounts_AnswersFromTheAccounts(t *testing.T) {
	db := san_testdb.DB(t)
	seam := NewExpensePayingAccounts(financial_account_v1.NewService(db, nil, nil, nil))
	ctx := context.Background()

	const team, otherTeam uint64 = 9_301, 9_302

	account := func(teamID uint64, name, kind, status string, marked bool) uint64 {
		t.Helper()

		provider := m.ProviderCash
		if kind == m.TypeUnknown {
			provider = m.ProviderUnknown
		}

		row := m.FinancialAccount{
			TeamID: teamID, Type: kind, Provider: provider, Status: status, Name: name,
		}

		err := db.Create(&row).Error
		if err != nil {
			t.Fatalf("seed %s: %v", name, err)
		}

		// The mark's table stays until #248; a marked account must pay exactly as an unmarked one.
		if marked {
			err = db.Create(&m.OperationalAccount{TeamID: teamID, AccountID: row.ID}).Error
			if err != nil {
				t.Fatalf("mark %s: %v", name, err)
			}
		}

		return row.ID
	}

	marked := account(team, "Kas Operasional", m.TypeCash, m.StatusActive, true)
	plain := account(team, "Kas Pemilik", m.TypeCash, m.StatusActive, false)
	archived := account(team, "Kas Lama", m.TypeCash, m.StatusArchived, false)
	unknown := account(team, "Lainnya Toko", m.TypeUnknown, m.StatusActive, false)
	theirs := account(otherTeam, "Kas Mereka", m.TypeCash, m.StatusActive, true)

	cases := []struct {
		id      uint64
		found   bool
		active  bool
		unknown bool
		name    string
	}{
		{marked, true, true, false, "Kas Operasional"},
		{plain, true, true, false, "Kas Pemilik"},
		{archived, true, false, false, "Kas Lama"},
		{unknown, true, true, true, "Lainnya Toko"},
		{theirs, false, false, false, ""},
	}

	for _, tc := range cases {
		got, found, err := seam.Account(ctx, team, tc.id)
		if err != nil {
			t.Fatalf("account %d: %v", tc.id, err)
		}

		// Errorf, not Fatalf: the WHEN below still runs, so a broken answer also shows what it lets through.
		if found != tc.found || got.Active != tc.active || got.Unknown != tc.unknown || got.Name != tc.name {
			t.Errorf("account %d = %+v found %v, want %q found %v active %v unknown %v",
				tc.id, got, found, tc.name, tc.found, tc.active, tc.unknown)
		}
	}

	expenses := expense_v1.NewService(db, nil, seam, nil, nil)

	electricity := func(accountID uint64) (*expensev1.ExpenseRecord, error) {
		res, err := expenses.ExpenseCreate(ctx, connect.NewRequest(&expensev1.ExpenseCreateRequest{
			TeamId: team, Kind: expensev1.ExpenseKind_EXPENSE_KIND_OPERATIONAL, Type: expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY,
			Amount: 250_000, OccurredAt: "2026-12-04", FinanceAccountId: accountID,
		}))
		if err != nil {
			return nil, err
		}

		return res.Msg.GetExpense(), nil
	}

	// any-active-account-pays: an ordinary cost (Listrik) paid from an active account nobody marked is recorded.
	got, err := electricity(plain)
	if err != nil {
		t.Fatalf("an active, unmarked account: %v — want the expense recorded", err)
	}

	if got.GetFinanceAccountId() != plain {
		t.Fatalf("stored account = %d, want %d", got.GetFinanceAccountId(), plain)
	}

	_, err = electricity(marked)
	if err != nil {
		t.Fatalf("an active, marked account: %v — want the expense recorded", err)
	}

	for _, refused := range []struct {
		id   uint64
		says string
	}{
		{archived, "Kas Lama is archived"},
		{unknown, "Lainnya Toko has no bank named yet"},
		{theirs, "is not one of the team's active accounts"},
	} {
		_, err = electricity(refused.id)
		if connect.CodeOf(err) != connect.CodeFailedPrecondition || !strings.Contains(err.Error(), refused.says) {
			t.Fatalf("account %d: %v, want FailedPrecondition saying %q", refused.id, err, refused.says)
		}

		if strings.Contains(err.Error(), "operational") {
			t.Fatalf("account %d: the refusal still names the dropped mark: %v", refused.id, err)
		}
	}
}
