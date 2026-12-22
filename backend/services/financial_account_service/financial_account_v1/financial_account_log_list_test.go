package financial_account_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	m "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
)

func statement(t *testing.T, svc *financial_account_v1.Service, team uint64, filter *financial_accountv1.FinancialAccountLogListFilter) ([]*financial_accountv1.FinancialAccountLog, error) {
	t.Helper()

	resp, err := svc.FinancialAccountLogList(asAni(), connect.NewRequest(&financial_accountv1.FinancialAccountLogListRequest{
		TeamId: team,
		Filter: filter,
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		return nil, err
	}

	byID := resp.Msg.GetItems()[0].GetLog().GetMapData()
	out := []*financial_accountv1.FinancialAccountLog{}

	for _, id := range resp.Msg.GetIds() {
		out = append(out, byID[id])
	}

	return out, nil
}

// the-log-says-balance-after: newest first, each row's balance after in ENTRY order.
func TestFinancialAccountLogList_NewestFirstWithBalanceAfter(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	ops := mustCreate(t, svc, bca(teamA, "BCA Ops", "8888000001", 1_000))
	gaji := mustCreate(t, svc, bca(teamA, "BCA Gaji", "8888000002", 0))

	mustTransfer(t, svc, teamA, ops.GetId(), gaji.GetId(), 400, day(3))
	mustTransfer(t, svc, teamA, ops.GetId(), gaji.GetId(), 100, day(5)) // typed later, dated earlier

	rows, err := statement(t, svc, teamA, &financial_accountv1.FinancialAccountLogListFilter{AccountId: ops.GetId()})
	if err != nil {
		t.Fatalf("statement: %v", err)
	}

	if len(rows) != 3 {
		t.Fatalf("rows = %d", len(rows))
	}

	// Entry order, not date order: the last typed is on top, and its balance after follows the one before it.
	if rows[0].GetChange() != -100 || rows[0].GetBalanceAfter() != 500 || rows[1].GetBalanceAfter() != 600 || rows[2].GetBalanceAfter() != 1_000 {
		t.Fatalf("statement = %+v", rows)
	}

	if rows[0].GetCounterAccountId() != gaji.GetId() || rows[0].GetGroupId() == 0 || rows[0].GetDescription() != "To BCA Gaji — test" {
		t.Fatalf("transfer leg = %+v", rows[0])
	}
}

func TestFinancialAccountLogList_FiltersByTypeAndDay(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	ops := mustCreate(t, svc, bca(teamA, "BCA Ops", "8888000003", 1_000))
	gaji := mustCreate(t, svc, bca(teamA, "BCA Gaji", "8888000004", 0))
	mustTransfer(t, svc, teamA, ops.GetId(), gaji.GetId(), 400, day(3))

	rows, err := statement(t, svc, teamA, &financial_accountv1.FinancialAccountLogListFilter{
		AccountId:   ops.GetId(),
		ChangeTypes: []financial_accountv1.FinancialAccountChangeType{financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_TRANSFER},
	})
	if err != nil || len(rows) != 1 {
		t.Fatalf("by type = %v, %v", rows, err)
	}

	// The opening row is dated 10 days ago; a window over the last 5 days leaves only the transfer.
	rows, err = statement(t, svc, teamA, &financial_accountv1.FinancialAccountLogListFilter{
		AccountId:    ops.GetId(),
		OccurredFrom: day(5),
		OccurredTo:   day(0),
	})
	if err != nil || len(rows) != 1 {
		t.Fatalf("by day = %v, %v", rows, err)
	}
}

func TestFinancialAccountLogList_AnotherTeamsAccountIsNotFound(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	theirs := mustCreate(t, svc, cash(teamB, "Kas B", 10))

	_, err := statement(t, svc, teamA, &financial_accountv1.FinancialAccountLogListFilter{AccountId: theirs.GetId()})
	if code := connectCode(t, err); code != connect.CodeNotFound {
		t.Fatalf("code = %v, want NotFound", code)
	}

	wantRefusal(t, err, "account_not_found")
}

// THE STATEMENT READS THE OVERRIDE STAMP (an-override-shows-a-platform-badge): the capital Root put in from outside the
// team reads is_override beside its actor — the "by Root team" badge in the account's log — and the owner's does not.
func TestFinancialAccountLogList_ReadsTheOverrideStamp(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	kas := mustCreate(t, svc, cash(teamA, "Kas", 1_000))

	for _, ctx := range []context.Context{rootOutside(teamA), ownerIn(teamA)} {
		_, err := svc.FinancialAccountCapital(ctx, connect.NewRequest(&financial_accountv1.FinancialAccountCapitalRequest{
			TeamId: teamA, AccountId: kas.GetId(), Direction: financial_accountv1.CapitalDirection_CAPITAL_DIRECTION_IN,
			Amount: 500, OccurredOn: day(1),
		}))
		if err != nil {
			t.Fatalf("capital: %v", err)
		}
	}

	rows, err := statement(t, svc, teamA, &financial_accountv1.FinancialAccountLogListFilter{AccountId: kas.GetId()})
	if err != nil {
		t.Fatalf("FinancialAccountLogList: %v", err)
	}

	overrides := 0

	for _, row := range rows {
		want := row.GetActorId() == 1
		if row.GetIsOverride() != want {
			t.Errorf("row %d by %d: is_override = %v, want %v", row.GetId(), row.GetActorId(), row.GetIsOverride(), want)
		}

		if row.GetIsOverride() {
			overrides++
		}
	}

	if len(rows) != 3 || overrides != 1 {
		t.Fatalf("%d rows with %d overrides, want 3 (opening, Root's capital, the owner's) with 1", len(rows), overrides)
	}
}

// a-statement-row-says-how-it-came-where-from-and-who: the statement says how a WITHDRAWAL came — here one synced from
// the Chrome extension, beside the person who synced it — and every other row (a transfer, the opening) carries no
// source: those read by their type. A word settlement's enum no longer has reads as no source, never an error.
func TestFinancialAccountLogList_AWithdrawalSaysHowItCame(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	ops := mustCreate(t, svc, bca(teamA, "BCA Ops", "8888000041", 1_000))
	gaji := mustCreate(t, svc, bca(teamA, "BCA Gaji", "8888000042", 0))
	mustTransfer(t, svc, teamA, ops.GetId(), gaji.GetId(), 400, day(3))

	if _, err := shopSet(svc, teamA, 501, ops.GetId()); err != nil {
		t.Fatalf("shop set: %v", err)
	}

	synced := settlementEvent("evt-ll-synced", teamA, 501, settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL, -2_000, day(2))
	synced.GetSettlementLogPosted().SourceType = settlementv1.SourceType_SOURCE_TYPE_EXTENSION

	err := svc.WithdrawalHandler()(context.Background(), synced)
	if err != nil {
		t.Fatalf("synced withdrawal: %v", err)
	}

	rows, err := statement(t, svc, teamA, &financial_accountv1.FinancialAccountLogListFilter{AccountId: ops.GetId()})
	if err != nil {
		t.Fatalf("statement: %v", err)
	}

	if len(rows) != 3 {
		t.Fatalf("%d rows, want the opening, the transfer and the withdrawal", len(rows))
	}

	for _, row := range rows {
		want := settlementv1.SourceType_SOURCE_TYPE_UNSPECIFIED
		if row.GetChangeType() == financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_WITHDRAWAL {
			want = settlementv1.SourceType_SOURCE_TYPE_EXTENSION
			if row.GetActorId() != ani {
				t.Errorf("the synced withdrawal names %d, want the person who synced it %d", row.GetActorId(), ani)
			}
		}

		if row.GetSettlementSource() != want {
			t.Errorf("%v row reads source %v, want %v", row.GetChangeType(), row.GetSettlementSource(), want)
		}
	}

	// A word the enum no longer has — read as no source.
	err = db.Model(&m.FinancialAccountLog{}).
		Where("account_id = ? AND change_type = ?", ops.GetId(), m.ChangeWithdrawal).
		Update("settlement_source", "an_app_since_removed").
		Error
	if err != nil {
		t.Fatalf("rewrite the source: %v", err)
	}

	rows, err = statement(t, svc, teamA, &financial_accountv1.FinancialAccountLogListFilter{AccountId: ops.GetId()})
	if err != nil {
		t.Fatalf("statement again: %v", err)
	}

	if got := rows[0].GetSettlementSource(); got != settlementv1.SourceType_SOURCE_TYPE_UNSPECIFIED {
		t.Errorf("an unknown word reads %v, want UNSPECIFIED", got)
	}
}
