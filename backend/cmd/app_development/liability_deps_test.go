package main

import (
	"context"
	"strings"
	"testing"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	fam "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	team_v1 "github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
)

// liability's team seam reads team_service's TeamByIds in-process: a known team answers its name — and, for the pair
// list's search and kind filter (backlog #34), its code and type — while an unknown or deleted one is absent, which a
// search then never matches. More ids than one TeamByIds call takes are asked in batches, none dropped.
func TestLiabilityTeamNamer_ReadsNamesAndFactsFromTeamService(t *testing.T) {
	db := san_testdb.DB(t)

	live := team_service_models.Team{Type: "warehouse", Name: "Gudang Kenanga", TeamCode: "GKN"}
	gone := team_service_models.Team{Type: "selling", Name: "Toko Hilang", TeamCode: "THX", Deleted: true}

	for _, team := range []*team_service_models.Team{&live, &gone} {
		err := db.Create(team).Error
		if err != nil {
			t.Fatalf("seed team: %v", err)
		}
	}

	namer := NewLiabilityTeamNamer(team_v1.NewService(db, nil, nil))
	ctx := context.Background()

	// 250 ids — past TeamByIds' 200 — with the live team LAST, so it is answered from the second batch.
	ids := make([]uint64, 0, 250)
	for i := uint64(0); i < 249; i++ {
		ids = append(ids, 9_000_000+i)
	}

	ids = append(ids, gone.ID, live.ID)

	names, err := namer.TeamNames(ctx, ids)
	if err != nil {
		t.Fatalf("TeamNames: %v", err)
	}

	if len(names) != 1 || names[live.ID] != "Gudang Kenanga" {
		t.Fatalf("names = %v, want only the live team", names)
	}

	facts, err := namer.TeamFacts(ctx, ids)
	if err != nil {
		t.Fatalf("TeamFacts: %v", err)
	}

	got, ok := facts[live.ID]
	if len(facts) != 1 || !ok {
		t.Fatalf("facts = %v, want only the live team", facts)
	}

	if got.Name != "Gudang Kenanga" || got.Code != "GKN" || got.Type != teamv1.TeamType_TEAM_TYPE_WAREHOUSE {
		t.Fatalf("fact = %+v, want Gudang Kenanga / GKN / warehouse", got)
	}

	// No ids, no question.
	empty, err := namer.TeamFacts(ctx, nil)
	if err != nil || len(empty) != 0 {
		t.Fatalf("TeamFacts(nil) = %v, %v", empty, err)
	}
}

// accountReads counts the FinancialAccountByIds calls a probe saw — one SELECT on financial_accounts each (the shop
// links it reads beside them are another table).
func accountReads(probe *san_perf.Probe) int {
	n := 0

	for _, q := range probe.Queries() {
		if strings.HasPrefix(q.SQL, "SELECT") && strings.Contains(q.SQL, `FROM "financial_accounts"`) {
			n++
		}
	}

	return n
}

// liability's paying-account read calls financial_account_service's FinancialAccountByIds HANDLER in-process — the
// creditor cannot read the payer's accounts under its own token. Two payer teams on one page of the creditor's
// RECEIVED list: each account is named as its PAYER's (archived too), with ONE ByIds call per payer team; an account
// the payer does not hold — the creditor's own here — and an unknown one read empty, as does a payment with none.
func TestLiabilityAccountChecker_NamesEachPayersAccountsOneCallPerTeam(t *testing.T) {
	db := san_testdb.DB(t)
	probed, probe := san_perf.Wrap(db)
	checker := NewLiabilityAccountChecker(nil, financial_account_v1.NewService(probed, nil, nil, nil))
	ctx := context.Background()

	const payerA, payerB, creditor uint64 = 9_452_001, 9_452_002, 9_452_003

	account := func(teamID uint64, name, number, provider, status string) uint64 {
		t.Helper()

		row := fam.FinancialAccount{
			TeamID: teamID, Type: fam.TypeBankAccount, Provider: provider, Status: status, Name: name, AccountNumber: number,
		}

		err := db.Create(&row).Error
		if err != nil {
			t.Fatalf("seed %s: %v", name, err)
		}

		return row.ID
	}

	bcaA := account(payerA, "BCA Operasional", "4520000001", fam.ProviderBCA, fam.StatusActive)
	oldA := account(payerA, "BNI Lama", "4520000002", fam.ProviderBNI, fam.StatusArchived)
	bniB := account(payerB, "BNI Toko", "4520000003", fam.ProviderBNI, fam.StatusActive)
	creditors := account(creditor, "BCA Gudang", "4520000004", fam.ProviderBCA, fam.StatusActive)

	pay := func(payer, from uint64) uint64 {
		t.Helper()

		row := liability_service_models.LiabilityPayment{
			PayerTeamID: payer, CreditorTeamID: creditor, Amount: 1000, Status: "recorded", FromAccountID: from,
		}

		err := db.Create(&row).Error
		if err != nil {
			t.Fatalf("seed a payment: %v", err)
		}

		return row.ID
	}

	want := map[uint64][2]string{
		pay(payerA, bcaA):        {"BCA Operasional", "4520000001"},
		pay(payerA, oldA):        {"BNI Lama", "4520000002"},
		pay(payerA, bcaA):        {"BCA Operasional", "4520000001"},
		pay(payerB, bniB):        {"BNI Toko", "4520000003"},
		pay(payerB, creditors):   {"", ""},
		pay(payerB, 987_654_321): {"", ""},
		pay(payerA, 0):           {"", ""},
	}

	svc := liability_v1.NewService(db, nil, checker, nil)

	probe.Reset()

	res, err := svc.LiabilityPaymentList(ctx, connect.NewRequest(&liabilityv1.LiabilityPaymentListRequest{
		TeamId: creditor,
		Filter: &liabilityv1.LiabilityPaymentListFilter{Side: liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_RECEIVED},
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("LiabilityPaymentList: %v", err)
	}

	got := 0

	for _, item := range res.Msg.GetItems() {
		for id, p := range item.GetPayment().GetMapData() {
			got++

			w := want[id]
			if p.GetFromAccountName() != w[0] || p.GetFromAccountNumber() != w[1] {
				t.Fatalf("payment %d: paid from %q · %q, want %q · %q", id, p.GetFromAccountName(), p.GetFromAccountNumber(),
					w[0], w[1])
			}
		}
	}

	if got != len(want) {
		t.Fatalf("%d payments on the creditor's page, want %d", got, len(want))
	}

	if n := accountReads(probe); n != 2 {
		t.Fatalf("%d FinancialAccountByIds calls for two payer teams, want 2 — one per team", n)
	}

	// More of one team's accounts than one ByIds call takes: asked in batches of its cap, none dropped.
	err = db.Exec(`
INSERT INTO financial_accounts (team_id, type, provider, status, name, account_number, created_at, updated_at)
SELECT ?, 'bank_account', 'bca', 'active', 'Rekening ' || g, '45210' || g, now(), now() FROM generate_series(1, 201) g`,
		payerB).Error
	if err != nil {
		t.Fatalf("seed 201 accounts: %v", err)
	}

	var ids []uint64

	err = db.Raw(`SELECT id FROM financial_accounts WHERE team_id = ? AND name LIKE 'Rekening %' ORDER BY id`, payerB).
		Scan(&ids).
		Error
	if err != nil || len(ids) != 201 {
		t.Fatalf("read the 201 accounts: %d, %v", len(ids), err)
	}

	refs := make([]liability_v1.AccountRef, 0, len(ids))
	for _, id := range ids {
		refs = append(refs, liability_v1.AccountRef{TeamID: payerB, AccountID: id})
	}

	probe.Reset()

	labels, err := checker.PaymentAccountLabels(ctx, refs)
	if err != nil {
		t.Fatalf("PaymentAccountLabels(201): %v", err)
	}

	if len(labels) != 201 || accountReads(probe) != 2 {
		t.Fatalf("201 accounts: %d named in %d calls, want 201 in 2 (the cap is 200)", len(labels), accountReads(probe))
	}
}
