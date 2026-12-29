//go:build perfaudit

package inventory_v1_test

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// PERF — a CREATED BATCH's create (backlog #560 phase A) on a realistic team: perfSellingStatSeed's 50 000 restocks
// over five teams (10 000 of team 2's, 200 000 lines), one in ten of team 2's turned into a created batch, and every
// product linked to the warehouse. BEFORE is the restock path on the same seed — the create a created batch replaces —
// and AFTER the created batch, ten lines each: wall (median of 5) and statements. The created batch adds no SELECT;
// its statements are the restock's INSERTs and link upsert less the facts, so nothing new is EXPLAINed.
//
// Run: go test -tags perfaudit -run TestPerf_CreateBatch -v ./backend/services/inventory_service/inventory_v1/
func TestPerf_CreateBatchCreate(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	perfSellingStatSeed(t, quiet)
	perfCreatedBatchesInSeed(t, quiet)

	err := quiet.Exec(`
		INSERT INTO warehouse_products (warehouse_id, product_id, owner_team_id, created_at)
		SELECT 900 + w, 2000 + p, 2, NOW()
		FROM generate_series(0, 2) w CROSS JOIN generate_series(0, 199) p
		ON CONFLICT DO NOTHING`).Error
	if err != nil {
		t.Fatalf("seed links: %v", err)
	}

	svc := newService(t, db)

	lines := func(run int) []*inventoryv1.RestockRequestItem {
		out := make([]*inventoryv1.RestockRequestItem, 0, 10)
		for l := range 10 {
			id := uint64(2000 + (run*10+l)%200)
			out = append(out, &inventoryv1.RestockRequestItem{
				ProductId: id, ProductCode: fmt.Sprintf("SKU-%04d", id-2000), Name: "Produk", Count: 12,
				Total: 120000, PriceUnit: 10000,
			})
		}

		return out
	}

	owner := ctxAs(41, 2, role_basev1.Role_ROLE_SELLING_OWNER)
	admin := ctxAs(42, 2, role_basev1.Role_ROLE_SELLING_ADMIN)

	for _, c := range []struct {
		name string
		req  func(run int) *inventoryv1.RestockRequestCreateRequest
	}{
		{"BEFORE restock", func(run int) *inventoryv1.RestockRequestCreateRequest {
			return &inventoryv1.RestockRequestCreateRequest{
				TeamId: 2, WarehouseId: 901, FinanceAccountId: 1300, Receipt: fmt.Sprintf("PERF-CB-%d", run),
				ShipmentCost: 10000, Items: lines(run),
			}
		}},
		{"AFTER created batch", func(run int) *inventoryv1.RestockRequestCreateRequest {
			return &inventoryv1.RestockRequestCreateRequest{
				TeamId: 2, WarehouseId: 901, Kind: inventoryv1.RestockKind_RESTOCK_KIND_CREATE_BATCH, Items: lines(run),
			}
		}},
	} {
		ctx := admin
		if strings.HasPrefix(c.name, "AFTER") {
			ctx = owner
		}

		// Warm-up.
		_, err = svc.RestockRequestCreate(ctx, connect.NewRequest(c.req(100)))
		if err != nil {
			t.Fatalf("%s warm-up: %v", c.name, err)
		}

		walls := make([]time.Duration, 0, 5)
		counts := 0

		for run := range 5 {
			probe.Reset()

			wall, dbTime := probe.Measure(func() {
				_, err = svc.RestockRequestCreate(ctx, connect.NewRequest(c.req(run+1)))
			})
			if err != nil {
				t.Fatalf("%s: %v", c.name, err)
			}

			walls = append(walls, wall)
			counts = probe.Count()
			t.Logf("%s: wall=%v db=%v statements=%d", c.name, wall, dbTime, probe.Count())
		}

		t.Logf("%s: MEDIAN wall %v, %d statements", c.name, san_perf.Median(walls), counts)

		for _, q := range probe.Queries() {
			sql := strings.Join(strings.Fields(q.SQL), " ")
			t.Logf("%s — %v %s", c.name, q.Duration, sql[:min(140, len(sql))])
		}
	}
}

// PERF — the selling list's statistics with created batches IN the seed (one in ten of team 2's): the restocks' money
// branch now filters on `kind`, and the created batches have a count-only branch over the same MATERIALIZED scope. The
// BEFORE of the restock path is TestPerf_RestockSellingStat run on the code before this change (same seed); this run
// EXPLAINs the new statement.
func TestPerf_CreateBatchSellingStat(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	perfSellingStatSeed(t, quiet)
	perfCreatedBatchesInSeed(t, quiet)

	perfSellingStatRuns(t, db, probe, newService(t, db), "with created batches")
}

// PERF — CreatedBatchValueAsOf's correction branch over a REAL restocks table (#560, the parent's reading that a
// Koreksi Jumlah Terima moves Modal): team 2 holds the selling seed's restocks with one in fifty a created batch; the
// branch reads the team's created batches, their corrections (none here — the usual case) and those transactions' rows.
// Timed through the handler, and the statement EXPLAINed with the team bound as a literal.
func TestPerf_CreatedBatchValueAsOfOverRestocks(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	quiet := db.Session(&gorm.Session{Logger: logger.Discard})

	perfSellingStatSeed(t, quiet)
	perfCreatedBatchesInSeed(t, quiet)

	var restocks, created int64

	err := quiet.Raw(`SELECT COUNT(*), COUNT(*) FILTER (WHERE kind = 'create_batch') FROM restocks WHERE team_id = 2`).
		Row().
		Scan(&restocks, &created)
	if err != nil {
		t.Fatalf("count: %v", err)
	}

	t.Logf("team 2: %d restocks, %d created batches", restocks, created)

	svc := newService(t, db)
	owner := ctxAs(41, 2, role_basev1.Role_ROLE_SELLING_OWNER)
	today := time.Now().In(metricWIB).Format("2006-01-02")

	walls := make([]time.Duration, 0, 5)

	for range 5 {
		probe.Reset()

		wall, dbTime := probe.Measure(func() {
			_, err = svc.CreatedBatchValueAsOf(owner, connect.NewRequest(&inventoryv1.CreatedBatchValueAsOfRequest{
				TeamId: 2, Day: today,
			}))
		})
		if err != nil {
			t.Fatalf("read: %v", err)
		}

		walls = append(walls, wall)
		t.Logf("created batch value: wall=%v db=%v statements=%d", wall, dbTime, probe.Count())
	}

	t.Logf("created batch value: MEDIAN wall %v", san_perf.Median(walls))

	var plan []string

	err = quiet.Raw(`EXPLAIN (ANALYZE, BUFFERS)
SELECT COALESCE(SUM(units), 0)::bigint AS units, COALESCE(SUM(value), 0)::float8 AS value
FROM (
  SELECT l.change_count AS units, l.change_valuation AS value
  FROM inventory_transactions x
  JOIN batches b ON b.transaction_id = x.id AND b.team_id = 2
  JOIN batch_logs l ON l.batch_id = b.id AND l.transaction_id = x.id
  WHERE x.team_id = 2 AND x.tx_type = 'create_batch'
    AND l.created_at < (DATE '` + today + `' + 1)::timestamp AT TIME ZONE 'Asia/Jakarta'
  UNION ALL
  SELECT l.change_count, l.change_valuation
  FROM (
    SELECT DISTINCT c.transaction_id
    FROM restocks r
    JOIN restock_count_corrections c ON c.restock_id = r.id
    WHERE r.team_id = 2 AND r.kind = 'create_batch'
    OFFSET 0) AS k
  JOIN batch_logs l ON l.transaction_id = k.transaction_id
  WHERE l.team_id = 2 AND l.change_type = 'create_batch_correction'
    AND l.created_at < (DATE '` + today + `' + 1)::timestamp AT TIME ZONE 'Asia/Jakarta'
) AS created`).Scan(&plan).Error
	if err != nil {
		t.Fatalf("explain: %v", err)
	}

	t.Logf("\n%s", strings.Join(plan, "\n"))
}

// perfCreatedBatchesInSeed turns one in ten of team 2's seeded restocks into a created batch — its money and parcel
// columns emptied, as 00076's CHECK requires — and re-analyzes.
func perfCreatedBatchesInSeed(t *testing.T, quiet *gorm.DB) {
	t.Helper()

	err := quiet.Exec(`
		UPDATE restocks SET kind = 'create_batch', finance_account_id = 0, payment_type = '', receipt = '',
		       receipt_file = '', shipment_id = 0, shipment_cost = 0, invoice_ref_id = '', warehouse_additional_cost = 0,
		       warehouse_additional_cost_file = '', total = subtotal
		WHERE team_id = 2 AND (id - 9000000) % 50 = 5`).Error
	if err != nil {
		t.Fatalf("seed created batches: %v", err)
	}

	err = quiet.Exec("ANALYZE restocks").Error
	if err != nil {
		t.Fatalf("analyze: %v", err)
	}
}
