//go:build perfaudit

// Performance audit for LiabilityPaymentList's paying-account read (a-payment-opens-in-a-popup: *Dibayar dari*),
// measured through the REAL wiring: liability_v1 → the composition root's liabilityAccounts.PaymentAccountLabels →
// financial_account_v1.FinancialAccountByIds in-process, all on one probed database. The read is ONE ByIds call per
// distinct PAYER team on the page (the read is scoped to one team), so the creditor's RECEIVED page is its worst case:
// 50 rows from 50 payers, against 50 rows from 5 payers and from 1. 20 000 accounts of other teams sit beside them.
//
//	go test -tags perfaudit -p 1 -run TestPerf_LiabilityPaymentListAccounts -v ./backend/cmd/app_development/
package main

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
)

// perfPaymentAccounts seeds `payers` payer teams with one account each, 50 payments from them (round-robin) to
// `creditor`, and 20 000 accounts of unrelated teams.
func perfPaymentAccounts(t *testing.T, db *gorm.DB, creditor, firstPayer uint64, payers int) {
	t.Helper()

	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	statements := []string{
		fmt.Sprintf(`INSERT INTO financial_accounts (team_id, type, provider, status, name, account_number, created_at, updated_at)
		 SELECT %d + g, 'bank_account', 'bca', 'active', 'BCA ' || g, '%d' || g, now(), now() FROM generate_series(0, %d) g`,
			firstPayer, firstPayer, payers-1),
		fmt.Sprintf(`INSERT INTO liability_payments (payer_team_id, creditor_team_id, amount, status, from_account_id)
		 SELECT %d + g %% %d, %d, 1000, 'recorded',
		        (SELECT id FROM financial_accounts WHERE team_id = %d + g %% %d LIMIT 1)
		 FROM generate_series(0, 49) g`, firstPayer, payers, creditor, firstPayer, payers),
	}

	for _, statement := range statements {
		err := quiet.Exec(statement).Error
		if err != nil {
			t.Fatalf("seed: %v\n%s", err, statement)
		}
	}
}

func TestPerf_LiabilityPaymentListAccounts(t *testing.T) {
	raw := san_testdb.DB(t)

	err := raw.Session(&gorm.Session{Logger: logger.Discard}).Exec(`
INSERT INTO financial_accounts (team_id, type, provider, status, name, created_at, updated_at)
SELECT 9600000 + g % 1000, 'cash', 'cash', 'active', 'Kas ' || g, now(), now() FROM generate_series(1, 20000) g`).Error
	if err != nil {
		t.Fatalf("seed the other teams' accounts: %v", err)
	}

	for _, c := range []struct {
		creditor, firstPayer uint64
		payers               int
	}{
		{9_452_100, 9_452_200, 1},
		{9_452_101, 9_452_300, 5},
		{9_452_102, 9_452_400, 50},
	} {
		perfPaymentAccounts(t, raw, c.creditor, c.firstPayer, c.payers)
	}

	err = raw.Exec(`ANALYZE financial_accounts; ANALYZE liability_payments`).Error
	if err != nil {
		t.Fatal(err)
	}

	db, probe := san_perf.Wrap(raw)
	svc := liability_v1.NewService(db, nil, NewLiabilityAccountChecker(nil, financial_account_v1.NewService(db, nil, nil, nil)), nil)
	ctx := context.Background()

	for _, c := range []struct {
		creditor uint64
		payers   int
	}{
		{9_452_100, 1},
		{9_452_101, 5},
		{9_452_102, 50},
	} {
		call := func() {
			res, listErr := svc.LiabilityPaymentList(ctx, connect.NewRequest(&liabilityv1.LiabilityPaymentListRequest{
				TeamId: c.creditor,
				Filter: &liabilityv1.LiabilityPaymentListFilter{Side: liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_RECEIVED},
				Page:   &commonv1.CommonPagination{Page: 1, Limit: 50},
			}))
			if listErr != nil {
				t.Fatalf("LiabilityPaymentList: %v", listErr)
			}

			for _, item := range res.Msg.GetItems() {
				for id, p := range item.GetPayment().GetMapData() {
					if p.GetFromAccountName() == "" {
						t.Fatalf("payment %d reads no paying account", id)
					}
				}
			}
		}

		call() // warm-up

		walls := make([]time.Duration, 0, 5)
		accountStatements := 0

		for range 5 {
			probe.Reset()

			wall, _ := probe.Measure(call)
			walls = append(walls, wall)

			accountStatements = 0

			for _, q := range probe.Queries() {
				if strings.Contains(q.SQL, "financial_accounts") || strings.Contains(q.SQL, "shop_accounts") {
					accountStatements++
				}
			}
		}

		t.Logf("PERF LiabilityPaymentList RECEIVED · 50 rows from %d payer team(s) median=%v statements=%d (account read %d)",
			c.payers, san_perf.Median(walls), probe.Count(), accountStatements)

		for _, q := range probe.Queries() {
			if strings.Contains(q.SQL, "financial_accounts") {
				san_perf.Explain(t, raw, q.SQL)

				break
			}
		}
	}
}
