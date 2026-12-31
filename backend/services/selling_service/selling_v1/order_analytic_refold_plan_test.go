package selling_v1_test

import (
	"context"
	"strings"
	"testing"

	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// THE RE-FOLD's DAY READS PLAN FRESH ON EVERY CALL (#580, the owner's A): the day's moves and the day's shop fixes run
// under `plan_cache_mode = force_custom_plan` — never a generic plan the connection built while `order_event_logs` was
// nearly empty, which checks each claim with a Seq Scan of the grown table — and `jit = off`, as OrderGoodsCostTotal's
// pin; both go back right after each read: the report's own rows are read as the connection had them, and the
// connection goes back to the pool as it came.
//
// It runs on ONE connection taken from the pool, as OrderGoodsCostTotal's plan test — not san_testdb.DB: inside the
// test's transaction a SET LOCAL would outlive the re-fold, and the leak this pins could not show. A dry run of a team
// with no orders writes nothing.
func TestOrderDayRefold_PlansItsDayReadsFreshAndPutsTheSettingBack(t *testing.T) {
	ctx := context.Background()

	pool, err := san_testdb.Pool(t).DB()
	if err != nil {
		t.Fatal(err)
	}

	conn, err := pool.Conn(ctx)
	if err != nil {
		t.Fatal(err)
	}

	defer func() { _ = conn.Close() }()

	one, err := gorm.Open(postgres.New(postgres.Config{Conn: conn}), &gorm.Config{Logger: logger.Discard})
	if err != nil {
		t.Fatal(err)
	}

	const setting = `SELECT current_setting('plan_cache_mode') || ' · jit ' || current_setting('jit')`

	// What a statement runs under: read on its own transaction, right beside it.
	during := func(tx *gorm.DB) string {
		var got string

		probeErr := tx.Statement.ConnPool.
			QueryRowContext(tx.Statement.Context, setting).
			Scan(&got)
		if probeErr != nil {
			t.Errorf("the setting in the re-fold: %v", probeErr)
		}

		return got
	}

	var moves, fixes, rows []string

	err = one.Callback().Row().Before("gorm:row").Register("refold_plan_probe", func(tx *gorm.DB) {
		sql := tx.Statement.SQL.String()

		if strings.Contains(sql, "AS event_id, 'created' AS metric") {
			moves = append(moves, during(tx))
		}

		if strings.Contains(sql, "'order-shop-changed:' || c.id AS event_id") {
			fixes = append(fixes, during(tx))
		}
	})
	if err != nil {
		t.Fatal(err)
	}

	// The report's stored rows (a Find — its SQL is built inside the query, so read just after it).
	err = one.Callback().Query().After("gorm:query").Register("refold_plan_probe_rows", func(tx *gorm.DB) {
		if strings.Contains(tx.Statement.SQL.String(), "order_daily_reports") {
			rows = append(rows, during(tx))
		}
	})
	if err != nil {
		t.Fatal(err)
	}

	var before string

	err = one.Raw(setting).Scan(&before).Error
	if err != nil {
		t.Fatal(err)
	}

	if strings.HasPrefix(before, "force_custom_plan") {
		t.Fatalf("the connection already runs under %q — the test proves nothing", before)
	}

	_, err = selling_v1.NewAnalytic(one, fakeTeamTypes{}).
		DayRefold(ctx, selling_v1.OrderDayRefoldInput{TeamID: 2_580_001, Day: "2026-10-20", DryRun: true})
	if err != nil {
		t.Fatalf("DayRefold: %v", err)
	}

	// Each read twice — before the report's lock and under it — each on a fresh plan.
	fresh := []string{"force_custom_plan · jit off", "force_custom_plan · jit off"}

	if strings.Join(moves, ",") != strings.Join(fresh, ",") {
		t.Errorf("the day's moves ran under %q, want %q", moves, fresh)
	}

	if strings.Join(fixes, ",") != strings.Join(fresh, ",") {
		t.Errorf("the day's shop fixes ran under %q, want %q", fixes, fresh)
	}

	if len(rows) != 1 || rows[0] != before {
		t.Errorf("the report's rows were read under %q, want one read under %q — the setting outlived the day reads", rows, before)
	}

	var after string

	err = one.Raw(setting).Scan(&after).Error
	if err != nil {
		t.Fatal(err)
	}

	if after != before {
		t.Errorf("the connection came back as %q, want %q as it was", after, before)
	}
}
