//go:build perfaudit

// Performance audit for FinancialAccountShippingTotal (the audit-rpc-performance skill, #450): the account-only shipping
// over a window — one SUM over the team's accounts' rows, scoped through the team's accounts.
//
// The seed is the service's busiest (perfSetup): 10 018 accounts (50 a team over 200 teams, + the audited team's 18
// per-run fixtures), 50 000 log rows a year deep — 20 000 on the audited team's busy account — of six change types, so
// one in six is an `expense` row with `expense_id` 0: every one of them carries THE MARK, the worst case for this read.
//
//	go test -tags perfaudit -p 1 -run TestPerf_FinancialAccountShippingTotal -v ./backend/services/financial_account_service/financial_account_v1/
package financial_account_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	fa "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
)

func TestPerf_FinancialAccountShippingTotal(t *testing.T) {
	b := perfSetup(t)

	var teamRows, marked int64

	err := b.db.Raw(`SELECT COUNT(*), COUNT(*) FILTER (WHERE change_type = 'expense' AND expense_id = 0)
		FROM financial_account_logs WHERE team_id = ?`, b.team).Row().Scan(&teamRows, &marked)
	if err != nil {
		t.Fatal(err)
	}

	t.Logf("seed: the audited team holds %d log rows, %d of them account-only expense rows", teamRows, marked)

	windows := []struct {
		name     string
		from, to string
	}{
		{"a year", day(364), day(0)},
		{"a month", day(30), day(0)},
		{"a day", day(0), day(0)},
	}

	for _, w := range windows {
		var amount float64

		perfRun(t, b, "FinancialAccountShippingTotal/"+w.name, func(int) error {
			res, err := b.svc.FinancialAccountShippingTotal(context.Background(), connect.NewRequest(&fa.FinancialAccountShippingTotalRequest{
				TeamId: b.team,
				From:   w.from,
				To:     w.to,
			}))
			if err != nil {
				return err
			}

			amount = res.Msg.GetAmount()

			return nil
		})

		t.Logf("FinancialAccountShippingTotal/%s amount=%.0f", w.name, amount)
	}
}
