//go:build perfaudit

// Performance audit for ShopSettlementEntryList's search (shop-entries-search-the-reference).
//
//	go test -tags perfaudit -run TestPerf_ShopSettlementEntryListSearch -v ./backend/services/settlement_service/settlement_v1/
package settlement_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// THE SEARCH'S SETTLEMENT HALF, on TestPerf_ShopSettlementEntryList's ledger (200,000 rows a team, 5,000 of them shop
// rows, two teams) with every shop row given a statement's words for its note. The importer's half is its own audit
// (TestPerf_SettlementLogIdsByOrderRef); here its answer is fixed per case — 20 rows, every shop row of the team, and
// 100,000 ids (the size of a year's answer to a two-character part every ref shares) — so this measures what each costs
// the list. The unsearched read is the BEFORE: a search only ever adds a filter to it.
func TestPerf_ShopSettlementEntryListSearch(t *testing.T) {
	base := san_testdb.DB(t)

	seedLedger(t, base, team, 200_000)
	seedLedger(t, base, team+1, 200_000)

	quiet := base.Session(&gorm.Session{Logger: logger.Discard})

	err := quiet.Exec(`UPDATE settlement_logs SET note = CASE
		WHEN settlement_type = 'withdrawal' THEN 'Penarikan Dana ke rekening BCA'
		ELSE 'Penghasilan dari Pesanan #26' || lpad(id::text, 9, '0') || 'AB' END
		WHERE order_id IS NULL AND reverses_id IS NULL`).Error
	if err != nil {
		t.Fatalf("describe the shop rows: %v", err)
	}

	err = quiet.Exec(`ANALYZE settlement_logs`).Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}

	var shopIDs []uint64

	err = quiet.Raw(`SELECT id FROM settlement_logs WHERE team_id = ? AND order_id IS NULL ORDER BY id`, team).
		Scan(&shopIDs).
		Error
	if err != nil {
		t.Fatalf("the team's shop rows: %v", err)
	}

	broad := make([]uint64, 0, 100_000)
	broad = append(broad, shopIDs...)

	for id := uint64(1); len(broad) < 100_000; id += 3 {
		broad = append(broad, id)
	}

	// Twenty of the team's shop rows inside the last-month window — a ref part a handful of lines carry.
	var some []uint64

	err = quiet.Raw(`SELECT id FROM settlement_logs WHERE team_id = ? AND order_id IS NULL
		AND posted_on BETWEEN '2026-09-28' AND '2026-10-27' ORDER BY id LIMIT 20`, team).
		Scan(&some).
		Error
	if err != nil || len(some) != 20 {
		t.Fatalf("twenty rows in the window: %d %v", len(some), err)
	}

	statements := &fakeStatements{
		lines: map[uint64]settlement_v1.StatementLine{},
		refs: map[string][]uint64{
			"REFQ20":   some,
			"EVERYREF": shopIDs,
			"BROADREF": broad,
		},
	}

	db, probe := san_perf.Wrap(base)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, statements, fakeNames{62: "Budi", 61: "Dewi"})
	ctx := context.Background()

	lastMonth := func(q string) *settlementv1.ShopSettlementEntryListFilter {
		return &settlementv1.ShopSettlementEntryListFilter{PostedFrom: "2026-09-28", PostedTo: "2026-10-27", Q: q}
	}

	t.Logf("PERF| the team has %d shop rows; the broad answer names %d ids", len(shopIDs), len(broad))

	for _, c := range []struct {
		name    string
		teamID  uint64
		filter  *settlementv1.ShopSettlementEntryListFilter
		explain bool
	}{
		{"team last-month no-q (BEFORE)", team, lastMonth(""), true},
		{"team last-month q-note", team, lastMonth("rekening bca"), true},
		{"team last-month q-ref20", team, lastMonth("REFQ20"), true},
		{"team last-month q-every-shop-row", team, lastMonth("EVERYREF"), false},
		{"team last-month q-broad-100k", team, lastMonth("BROADREF"), false},
		{"team all-time no-q (BEFORE)", team, &settlementv1.ShopSettlementEntryListFilter{}, true},
		{"team all-time q-note", team, &settlementv1.ShopSettlementEntryListFilter{Q: "rekening bca"}, true},
		{"team all-time q-broad-100k", team, &settlementv1.ShopSettlementEntryListFilter{Q: "BROADREF"}, false},
		{"root last-month q-note", san_auth.RootTeamID, lastMonth("rekening bca"), true},
	} {
		name := "ShopSettlementEntryList " + c.name
		c := c

		measureRPC(t, probe, name, func() error {
			res, err := svc.ShopSettlementEntryList(ctx, connect.NewRequest(&settlementv1.ShopSettlementEntryListRequest{
				TeamId: c.teamID,
				Filter: c.filter,
				Page:   &commonv1.CommonPagination{Page: 1, Limit: 20},
			}))
			if err == nil && len(res.Msg.GetIds()) == 0 {
				t.Fatalf("%s: an empty page", name)
			}

			return err
		})

		// The 5,000- and 100,000-id cases are timed only: their plan prints the whole array literal.
		if c.explain {
			explain(t, base, probe)
		}
	}
}
