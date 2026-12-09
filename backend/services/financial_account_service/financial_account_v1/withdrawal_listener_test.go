package financial_account_v1_test

import (
	"context"
	"fmt"
	"slices"
	"testing"

	"google.golang.org/protobuf/types/known/timestamppb"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	m "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
)

func settlementEvent(eventID string, team, shop uint64, settlementType settlementv1.SettlementType, change float64, on string) *eventsv1.Event {
	return &eventsv1.Event{
		EventId:    eventID,
		OccurredAt: timestamppb.Now(),
		Message: &eventsv1.Event_SettlementLogPosted{SettlementLogPosted: &eventsv1.SettlementLogPosted{
			TeamId:         team,
			ShopId:         shop,
			ActorId:        ani,
			SettlementType: settlementType,
			Change:         change,
			PostedOn:       on,
			OccurredOn:     on,
		}},
	}
}

// withdraw delivers settlement's withdrawal row — NEGATIVE there, money leaving the marketplace wallet.
func withdraw(t *testing.T, svc *financial_account_v1.Service, eventID string, team, shop uint64, change float64, on string) {
	t.Helper()

	err := svc.WithdrawalHandler()(context.Background(), settlementEvent(eventID, team, shop, settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL, change, on))
	if err != nil {
		t.Fatalf("withdrawal %s: %v", eventID, err)
	}
}

// revenue-stays-in-settlement: the sign turned — money leaving the wallet is money arriving here — into the
// account the shop names, on the day the money moved.
func TestWithdrawal_PostsIntoTheShopsAccountSignTurned(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	ops := mustCreate(t, svc, bca(teamA, "BCA Ops", "9500000001", 1_000))
	if _, err := shopSet(svc, teamA, 501, ops.GetId()); err != nil {
		t.Fatalf("shop set: %v", err)
	}

	withdraw(t, svc, "evt-w-1", teamA, 501, -3_500_000, day(3))

	rows := logs(t, db, ops.GetId())
	last := rows[len(rows)-1]

	if last.ChangeType != m.ChangeWithdrawal || last.Change != 3_500_000 || last.ActorID != ani || last.Description != "Withdrawal from shop #501" {
		t.Fatalf("withdrawal row = %+v", last)
	}

	if last.OccurredAt.In(jakarta).Format("2006-01-02") != day(3) {
		t.Fatalf("occurred = %v, want %s", last.OccurredAt, day(3))
	}

	if balance(t, db, ops.GetId()) != 3_501_000 {
		t.Fatalf("balance = %v", balance(t, db, ops.GetId()))
	}
}

// one-contract-for-both-handler-types: a redelivered withdrawal posts ONCE.
func TestWithdrawal_ARedeliveryPostsOnce(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	withdraw(t, svc, "evt-w-dup", teamA, 501, -1_000, day(1))
	withdraw(t, svc, "evt-w-dup", teamA, 501, -1_000, day(1))

	var link m.ShopAccount
	if err := db.Where("shop_id = ?", 501).Take(&link).Error; err != nil {
		t.Fatalf("link: %v", err)
	}

	if n := len(logs(t, db, link.AccountID)); n != 1 {
		t.Fatalf("posted %d times", n)
	}
}

// a-shop-with-no-account-gets-an-unknown-one: nothing is held — an unknown account is made, linked, and the
// money waits there.
func TestWithdrawal_AShopWithNoAccountGetsAnUnknownOne(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	withdraw(t, svc, "evt-w-new", teamA, 502, -1_700_000, day(12))
	withdraw(t, svc, "evt-w-new-2", teamA, 502, -2_500_000, day(4))

	var link m.ShopAccount
	if err := db.Where("shop_id = ?", 502).Take(&link).Error; err != nil {
		t.Fatalf("no link: %v", err)
	}

	var unknown m.FinancialAccount
	if err := db.Where("id = ?", link.AccountID).Take(&unknown).Error; err != nil {
		t.Fatalf("no account: %v", err)
	}

	if unknown.Type != m.TypeUnknown || unknown.Provider != m.ProviderUnknown || unknown.TeamID != teamA || unknown.Balance != 4_200_000 {
		t.Fatalf("unknown = %+v", unknown)
	}

	// No opening row — its first row is the withdrawal itself.
	if rows := logs(t, db, unknown.ID); len(rows) != 2 || rows[0].ChangeType != m.ChangeWithdrawal {
		t.Fatalf("rows = %+v", rows)
	}
}

// Every other settlement type is ignored — revenue stays in settlement, and its ads never reach an account.
func TestWithdrawal_IgnoresEveryOtherSettlementType(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	err := svc.WithdrawalHandler()(context.Background(), settlementEvent("evt-fund", teamA, 501, settlementv1.SettlementType_SETTLEMENT_TYPE_FUND, 250_000, day(1)))
	if err != nil {
		t.Fatalf("fund: %v", err)
	}

	var count int64
	db.Model(&m.ShopAccount{}).Where("shop_id = ?", 501).Count(&count)

	if count != 0 {
		t.Fatal("a fund row reached the accounts")
	}
}

// A reversal of a withdrawal — positive in settlement — takes the money back out.
func TestWithdrawal_AReversalComesBackOut(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	withdraw(t, svc, "evt-w-orig", teamA, 501, -900, day(2))
	withdraw(t, svc, "evt-w-rev", teamA, 501, 900, day(1))

	var link m.ShopAccount
	if err := db.Where("shop_id = ?", 501).Take(&link).Error; err != nil {
		t.Fatalf("link: %v", err)
	}

	if balance(t, db, link.AccountID) != 0 {
		t.Fatalf("balance = %v", balance(t, db, link.AccountID))
	}
}

// a-statement-row-says-how-it-came-where-from-and-who: a withdrawal keeps HOW its settlement row came — typed on Entri
// Toko, an uploaded statement file, the Chrome extension's wallet sync — in settlement's own words, and the statement
// returns it beside the person settlement names. An event with no source (one published before sources were kept)
// keeps nothing and reads UNSPECIFIED; a synced row with no person keeps its source and names no one.
func TestWithdrawal_KeepsHowItCame(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	ops := mustCreate(t, svc, bca(teamA, "BCA Ops", "9500000031", 1_000))
	if _, err := shopSet(svc, teamA, 501, ops.GetId()); err != nil {
		t.Fatalf("shop set: %v", err)
	}

	cases := []struct {
		name   string
		source settlementv1.SourceType
		actor  uint64
		stored string
	}{
		{"typed on Entri Toko", settlementv1.SourceType_SOURCE_TYPE_MANUAL, ani, "manual"},
		{"an uploaded statement file", settlementv1.SourceType_SOURCE_TYPE_IMPORTER, ani, "importer"},
		{"the Chrome extension's sync", settlementv1.SourceType_SOURCE_TYPE_EXTENSION, ani, "extension"},
		{"no source — an older event", settlementv1.SourceType_SOURCE_TYPE_UNSPECIFIED, ani, ""},
		{"synced, no person", settlementv1.SourceType_SOURCE_TYPE_EXTENSION, 0, "extension"},
	}

	for i, c := range cases {
		event := settlementEvent(fmt.Sprintf("evt-w-src-%d", i), teamA, 501, settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL, -1_000, day(2))
		event.GetSettlementLogPosted().SourceType = c.source
		event.GetSettlementLogPosted().ActorId = c.actor

		err := svc.WithdrawalHandler()(context.Background(), event)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}
	}

	// Stored in settlement's own words — the opening row first, then the five withdrawals in entry order.
	rows := logs(t, db, ops.GetId())
	if len(rows) != 1+len(cases) {
		t.Fatalf("%d rows, want the opening and %d withdrawals", len(rows), len(cases))
	}

	if rows[0].SettlementSource != "" {
		t.Errorf("the opening row keeps source %q, want none", rows[0].SettlementSource)
	}

	for i, c := range cases {
		if got := rows[i+1].SettlementSource; got != c.stored {
			t.Errorf("%s: stored %q, want %q", c.name, got, c.stored)
		}
	}

	// …and the statement returns it, newest first, beside the person.
	statementRows, err := statement(t, svc, teamA, &financial_accountv1.FinancialAccountLogListFilter{AccountId: ops.GetId()})
	if err != nil {
		t.Fatalf("statement: %v", err)
	}

	for i, c := range cases {
		row := statementRows[len(cases)-1-i]
		if row.GetSettlementSource() != c.source || row.GetActorId() != c.actor {
			t.Errorf("%s: the statement reads source %v by %d, want %v by %d", c.name, row.GetSettlementSource(), row.GetActorId(), c.source, c.actor)
		}
	}

	if opening := statementRows[len(statementRows)-1]; opening.GetSettlementSource() != settlementv1.SourceType_SOURCE_TYPE_UNSPECIFIED {
		t.Errorf("the opening row reads source %v, want UNSPECIFIED", opening.GetSettlementSource())
	}
}

// A LATER APP IS ONE VALUE (a-statement-row-says-how-it-came-where-from-and-who): every source settlement's enum names
// is kept and returned as it came — the account side has no list of its own to extend.
func TestWithdrawal_EverySettlementSourceComesBackAsItWent(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(t, db)

	ops := mustCreate(t, svc, bca(teamA, "BCA Ops", "9500000032", 1_000))
	if _, err := shopSet(svc, teamA, 501, ops.GetId()); err != nil {
		t.Fatalf("shop set: %v", err)
	}

	sources := []settlementv1.SourceType{}
	for number := range settlementv1.SourceType_name {
		sources = append(sources, settlementv1.SourceType(number))
	}

	slices.Sort(sources)

	for _, source := range sources {
		event := settlementEvent(fmt.Sprintf("evt-w-every-%d", source), teamA, 501, settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL, -1_000, day(1))
		event.GetSettlementLogPosted().SourceType = source

		err := svc.WithdrawalHandler()(context.Background(), event)
		if err != nil {
			t.Fatalf("%v: %v", source, err)
		}
	}

	rows, err := statement(t, svc, teamA, &financial_accountv1.FinancialAccountLogListFilter{
		AccountId:   ops.GetId(),
		ChangeTypes: []financial_accountv1.FinancialAccountChangeType{financial_accountv1.FinancialAccountChangeType_FINANCIAL_ACCOUNT_CHANGE_TYPE_WITHDRAWAL},
	})
	if err != nil {
		t.Fatalf("statement: %v", err)
	}

	if len(rows) != len(sources) {
		t.Fatalf("%d withdrawals, want %d", len(rows), len(sources))
	}

	for i, source := range sources {
		if got := rows[len(rows)-1-i].GetSettlementSource(); got != source {
			t.Errorf("sent %v, the statement reads %v", source, got)
		}
	}
}
