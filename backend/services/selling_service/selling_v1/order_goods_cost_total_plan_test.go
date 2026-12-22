package selling_v1_test

import (
	"context"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// OrderGoodsCostTotal PINS ITS PLAN (#450 B2c): its goods statement runs under `plan_cache_mode = force_custom_plan` and
// `jit = off` — never the generic plan that reads every team's timeline rows in the window, never a JIT compile that
// costs more than it saves — and both settings end with the read's own transaction: the connection goes back to the
// pool as it came, so no other statement on it (the day re-fold's teamMovesSQL among them) is planned differently.
//
// It runs on ONE connection taken from the pool — not san_testdb.DB: inside the test's transaction a SET LOCAL would
// outlive the read, and the leak this pins could not show. The read writes nothing (a team with no orders), so nothing
// is committed.
func TestOrderGoodsCostTotal_PinsItsPlanInItsOwnTransaction(t *testing.T) {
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

	settings := func(db *gorm.DB) string {
		var got string

		err := db.Raw(`SELECT current_setting('plan_cache_mode') || ' · jit ' || current_setting('jit')`).Scan(&got).Error
		if err != nil {
			t.Fatal(err)
		}

		return got
	}

	// What the goods statement runs under: read on its own transaction, just before it is sent.
	var during []string

	err = one.Callback().Row().Before("gorm:row").Register("goods_plan_probe", func(tx *gorm.DB) {
		if !strings.Contains(tx.Statement.SQL.String(), "goods_cost") {
			return
		}

		var got string

		probeErr := tx.Statement.ConnPool.
			QueryRowContext(tx.Statement.Context, `SELECT current_setting('plan_cache_mode') || ' · jit ' || current_setting('jit')`).
			Scan(&got)
		if probeErr != nil {
			t.Errorf("the settings in the read: %v", probeErr)
		}

		during = append(during, got)
	})
	if err != nil {
		t.Fatal(err)
	}

	before := settings(one)

	_, err = selling_v1.NewAnalytic(one, fakeTeamTypes{}).OrderGoodsCostTotal(ctx, connect.NewRequest(&sellingv1.OrderGoodsCostTotalRequest{
		TeamId: 2_450_031, From: "2026-01-01", To: "2026-12-31",
	}))
	if err != nil {
		t.Fatalf("OrderGoodsCostTotal: %v", err)
	}

	if len(during) != 1 || during[0] != "force_custom_plan · jit off" {
		t.Errorf("the goods statement ran under %q, want one statement under \"force_custom_plan · jit off\"", during)
	}

	after := settings(one)
	if after != before {
		t.Errorf("the connection came back as %q, want %q as it was — the pin outlived the read's transaction", after, before)
	}
}
