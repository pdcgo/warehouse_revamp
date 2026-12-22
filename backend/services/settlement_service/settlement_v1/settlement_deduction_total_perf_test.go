//go:build perfaudit

// Performance audit for SettlementDeductionTotal (the audit-rpc-performance skill, #504): the order-create deductions
// over a window, one aggregate over the team's rows of `shop_settlement_daily_reports` — the financial report's Biaya
// marketplace, asked once per Laba Rugi window beside MetricData's SUMMARY, which sums the same rows.
//
// THE SEED: the busy team 200 shops × three years (2024-01-01 … 2026-12-30, ≈219 000 rows) with a deduction on every
// row, and another team 200 shops × the last year beside it — the rows a read that loses the team would scan. Windows:
// a month, a year, and Laba ditahan's long one from the books' start; the metric's SUMMARY on the same month and year,
// for scale (the report already pays it).
//
//	go test -tags perfaudit -p 1 -run TestPerf_SettlementDeductionTotal -v ./backend/services/settlement_service/settlement_v1/
package settlement_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

func TestPerf_SettlementDeductionTotal(t *testing.T) {
	base := san_testdb.DB(t)

	seed := []struct {
		teamID   uint64
		shopBase uint64
		first    string
		days     int
	}{
		{team, 50_000, "2024-01-01", 1_095},
		{team + 1, 60_000, "2026-01-01", 364},
	}

	for _, s := range seed {
		err := base.Exec(`
INSERT INTO shop_settlement_daily_reports (day, shop_id, team_id, initial_total, fund, deduction, change, open_balance,
                                           close_balance, last_updated)
SELECT CAST(? AS date) + d, ? + sh, ?, -100000, 88000, 12000 - (d % 3) * 1000, (d % 3) * -1000, 0, 0, NOW()
FROM generate_series(0, 199) sh, generate_series(0, ? - 1) d`, s.first, s.shopBase, s.teamID, s.days).Error
		if err != nil {
			t.Fatalf("seed team %d: %v", s.teamID, err)
		}
	}

	err := base.Exec(`ANALYZE shop_settlement_daily_reports`).Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	var rows int64

	err = base.Raw(`SELECT COUNT(*) FROM shop_settlement_daily_reports WHERE team_id = ?`, team).Scan(&rows).Error
	if err != nil {
		t.Fatal(err)
	}

	t.Logf("seed: %d shop-day rows for the team, 72 800 another team's", rows)

	db, probe := san_perf.Wrap(base)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	ctx := context.Background()

	windows := []struct{ name, from, to string }{
		{"a month", "2026-11-01", "2026-11-30"},
		{"a year", "2026-01-01", "2026-12-31"},
		{"Laba ditahan, the books' start", "2020-01-01", "2026-11-30"},
	}

	for _, w := range windows {
		var total float64

		measureRPC(t, probe, "SettlementDeductionTotal "+w.name, func() error {
			res, err := svc.SettlementDeductionTotal(ctx, connect.NewRequest(&settlementv1.SettlementDeductionTotalRequest{
				TeamId: team, From: w.from, To: w.to,
			}))
			if err != nil {
				return err
			}

			total = res.Msg.GetDeductionTotal()

			return nil
		})

		t.Logf("SettlementDeductionTotal %s total=%.0f", w.name, total)
		explainSelects(t, base, probe)
	}

	// For scale: the metric's SUMMARY the report already asks over the same windows (a year at most per call).
	for _, w := range windows[:2] {
		measureRPC(t, probe, "MetricData SUMMARY "+w.name, func() error {
			_, err := svc.MetricData(ctx, connect.NewRequest(&settlementv1.MetricDataRequest{
				TeamId:    team,
				GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
				Filters:   []*analytic_basev1.FilterItem{window(w.from, w.to)},
				MetricIds: []string{metricSettlement, metricTypes},
			}))

			return err
		})
	}
}
