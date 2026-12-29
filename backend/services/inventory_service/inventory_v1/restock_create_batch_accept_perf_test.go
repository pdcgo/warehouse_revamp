//go:build perfaudit

package inventory_v1_test

import (
	"fmt"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// A CREATED BATCH'S TERIMA at volume (backlog #560 phase B): the same box received three ways on ONE seed, so the figures
// differ only by the path — a plain restock (today's accept, and what a created batch's Terima ran before phase B), a
// created batch with no open loss (every unit minted), and a created batch whose products each hold 50 open losses here
// (8 units claimed oldest first per line, nothing minted). One line and twenty, 8 units each, on one rack.
//
// The background: the ledger volume (perfLedgerBackground — 50 000 batches over 2 500 products and 20 warehouses) and
// ~25 000 register rows (lost open and claimed, broken) across those batches; the claimed products: 5 batches × 10 open
// losses of 1 unit each in Gudang 5. Last, the open-loss read's plan — custom (values inlined, as the probe saw it) and
// GENERIC (the plan a cached prepared statement switches to after five runs).
//
//	go test -tags perfaudit -p 1 -run TestPerf_CreatedBatchAccept -v ./backend/services/inventory_service/inventory_v1/
func TestPerf_CreatedBatchAccept(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	perfLedgerBackground(t, db)

	svc := inventory_v1.NewService(db, nil, nil, nil, (&sentEvents{}).send, perfFacts(50), nil, nil, nil, nil)
	rack := newRack(t, svc, otWarehouse, "perf-door")

	// Products 1..21 hold the open losses: 1 for the one-line run, 2..21 for the twenty-line run.
	claimed := perfProducts(21)
	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	for _, product := range claimed {
		for b := range 5 {
			stockOnLedger(t, quiet, otWarehouse, otMelati, product, rack, 10, 1000+float64(b))
		}
	}

	statements := []string{
		// The background register: every other background batch has a row — a fifth broken, the rest lost, half of
		// those claimed back.
		`INSERT INTO warehouse_stock_problems (warehouse_id, team_id, product_id, transaction_id, batch_id, problem_type,
		     problem_stock_count, price_unit, claimable_stock_count, claimed_stock_count, created_at)
		 SELECT b.warehouse_id, b.team_id, b.product_id, b.transaction_id, b.id,
		        CASE WHEN b.id % 5 = 0 THEN 'broken' ELSE 'lost' END, 1, b.price_unit,
		        CASE WHEN b.id % 5 = 0 THEN 0 ELSE 1 END,
		        CASE WHEN b.id % 5 = 0 THEN 0 WHEN b.id % 3 = 0 THEN 1 ELSE 0 END,
		        NOW() - ((b.id % 5000) || ' minutes')::interval
		 FROM batches b JOIN inventory_transactions t ON t.id = b.transaction_id AND t.description = 'perf-bg'
		 WHERE b.id % 2 = 0`,
		// The claimed products' open losses: 10 per batch, oldest first by minute.
		fmt.Sprintf(`INSERT INTO warehouse_stock_problems (warehouse_id, team_id, product_id, transaction_id, batch_id,
		     problem_type, problem_stock_count, price_unit, claimable_stock_count, claimed_stock_count, created_at)
		 SELECT b.warehouse_id, b.team_id, b.product_id, b.transaction_id, b.id, 'lost', 1, b.price_unit, 1, 0,
		        NOW() - ((b.id %% 100) * 10 + g || ' minutes')::interval
		 FROM batches b CROSS JOIN generate_series(1, 10) g
		 WHERE b.warehouse_id = %d AND b.product_id BETWEEN %d AND %d`, otWarehouse, claimed[0], claimed[len(claimed)-1]),
	}

	for _, statement := range statements {
		err := quiet.Exec(statement).Error
		if err != nil {
			t.Fatalf("seed the register: %v", err)
		}
	}

	for _, table := range []string{"warehouse_stock_problems", "batches", "product_placements"} {
		err := quiet.Exec("ANALYZE " + table).Error
		if err != nil {
			t.Fatalf("analyze %s: %v", table, err)
		}
	}

	var open int64
	quiet.Raw(`SELECT COUNT(*) FROM warehouse_stock_problems WHERE problem_type = 'lost' AND claimed_stock_count < claimable_stock_count`).Scan(&open)
	t.Logf("register: %d open losses in all, 50 per claimed product here", open)

	// raise creates six of one kind over the products, 8 units a line.
	raise := func(kind inventoryv1.RestockKind, products []uint64) []*inventoryv1.RestockRequest {
		items := make([]*inventoryv1.RestockRequestItem, 0, len(products))
		for _, product := range products {
			items = append(items, &inventoryv1.RestockRequestItem{
				ProductId: product, ProductCode: "PERF", Name: "Perf", Count: 8, Total: 80000, PriceUnit: 10000,
			})
		}

		ctx, account := ctxUser(1), uint64(7)
		if kind == cbKind {
			ctx, account = cbOwnerCtx(), 0
		}

		out := make([]*inventoryv1.RestockRequest, 0, 6)

		for range 6 {
			created, err := svc.RestockRequestCreate(ctx, connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
				TeamId: otMelati, WarehouseId: otWarehouse, FinanceAccountId: account, Kind: kind, Items: items,
			}))
			if err != nil {
				t.Fatalf("raise: %v", err)
			}

			out = append(out, created.Msg.GetRequest())
		}

		return out
	}

	receive := func(r *inventoryv1.RestockRequest) error {
		lines := make([]*inventoryv1.RestockRequestReceivedLine, 0, len(r.GetItems()))
		for _, item := range r.GetItems() {
			lines = append(lines, &inventoryv1.RestockRequestReceivedLine{
				ItemId: item.GetId(), ReceivedCount: 8,
				Placements: []*inventoryv1.RestockPlacement{{PlacementId: rack, Quantity: 8}},
			})
		}

		_, err := svc.RestockRequestAccept(cbStaffCtx(), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
			TeamId: otWarehouse, RequestId: r.GetId(), Lines: lines,
		}))

		return err
	}

	unclaimed := perfProducts(50)[30:]
	counts := map[string]int{}

	for _, size := range []int{1, 20} {
		// The one-line run claims product 1's losses, the twenty-line run products 2..21's — never the same losses twice.
		claimedNow := claimed[:1]
		if size == 20 {
			claimedNow = claimed[1:]
		}

		paths := []struct {
			name     string
			kind     inventoryv1.RestockKind
			products []uint64
		}{
			{"restock", cbRestock, perfProducts(size)},
			{"created-mint", cbKind, unclaimed[:size]},
			{"created-claim", cbKind, claimedNow},
		}

		for _, p := range paths {
			raised := raise(p.kind, p.products)
			name := fmt.Sprintf("RestockRequestAccept[%s]", p.name)

			counts[fmt.Sprintf("%s/%d", p.name, size)] = perfRun(t, db, probe, name, size, func(run int) error {
				return receive(raised[run])
			})
		}
	}

	t.Logf("queries — restock 1=%d 20=%d · created, minted 1=%d 20=%d · created, claimed 1=%d 20=%d",
		counts["restock/1"], counts["restock/20"], counts["created-mint/1"], counts["created-mint/20"],
		counts["created-claim/1"], counts["created-claim/20"])

	// THE OPEN-LOSS READ of the last twenty-line claim run, as the probe captured it (values inlined: a custom plan).
	var openLossRead string

	for _, q := range probe.Queries() {
		if strings.Contains(q.SQL, "warehouse_stock_problems") && strings.HasPrefix(strings.TrimSpace(strings.ToUpper(q.SQL)), "SELECT") {
			openLossRead = q.SQL
		}
	}

	if openLossRead == "" {
		t.Fatalf("the claim run read no open losses")
	}

	san_perf.Explain(t, db, openLossRead)

	// The claim run's costliest write: one batch_logs row per claim (AddAtPrice — 8 one-unit losses × 20 lines = 160
	// rows). EXPLAIN ANALYZE runs it once more, last, so nothing measured after it moves; its trigger lines name the
	// foreign-key checks it pays per row.
	for _, q := range probe.Queries() {
		if strings.HasPrefix(q.SQL, `INSERT INTO "batch_logs"`) {
			san_perf.Explain(t, db, q.SQL)
		}
	}

	// The same read as a GENERIC plan — the parameters unknown at planning, as a cached prepared statement runs it from its
	// sixth execution: problem_type arrives as a parameter, so the partial open-loss index's predicate cannot be proved.
	err := quiet.Exec(`PREPARE cba_open_losses(bigint, bigint, bigint, text) AS
		SELECT * FROM warehouse_stock_problems
		WHERE warehouse_id = $1 AND (team_id, product_id) IN (($2, $3)) AND problem_type = $4
		  AND claimed_stock_count < claimable_stock_count
		ORDER BY created_at, id FOR UPDATE`).Error
	if err != nil {
		t.Fatalf("prepare: %v", err)
	}

	for _, mode := range []string{"force_custom_plan", "force_generic_plan", "auto"} {
		err = quiet.Exec("SET LOCAL plan_cache_mode = " + mode).Error
		if err != nil {
			t.Fatalf("plan mode: %v", err)
		}

		// auto: five executions first, so the server has weighed the generic plan against the custom ones it made.
		if mode == "auto" {
			for range 6 {
				var rows []map[string]any

				err = quiet.
					Raw(fmt.Sprintf(`EXECUTE cba_open_losses(%d, %d, %d, 'lost')`, otWarehouse, otMelati, claimed[0])).
					Scan(&rows).
					Error
				if err != nil {
					t.Fatalf("execute: %v", err)
				}
			}
		}

		var lines []string

		err = quiet.
			Raw(fmt.Sprintf(`EXPLAIN (ANALYZE, BUFFERS) EXECUTE cba_open_losses(%d, %d, %d, 'lost')`, otWarehouse, otMelati, claimed[0])).
			Scan(&lines).
			Error
		if err != nil {
			t.Fatalf("explain %s: %v", mode, err)
		}

		t.Logf("\nopen-loss read, %s:\n%s", mode, strings.Join(lines, "\n"))
	}

	err = quiet.Exec(`DEALLOCATE cba_open_losses`).Error
	if err != nil {
		t.Fatalf("deallocate: %v", err)
	}
}
