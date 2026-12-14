//go:build perfaudit

// Performance audit for the order events' post path after #217 and #222 (the audit-rpc-performance skill) —
// an-orders-shop-is-fixed-and-counted-on-the-day: a late order event naming a shop the order was in before a recorded
// fix lands on the account's shop now (#217, its history read from selling's move on the claim since #222), and the
// order event that OPENS an account opens it under the latest fix's shop (#222).
//
// The check is entered ONLY on a mismatch (the event's shop ≠ the account's), so the common case — the event naming
// the shop the account is on — must issue exactly the statements it did before #217 and never read
// `order_settlement_shop_moves` nor take the opening lock. A late event costs one more statement: the order's history,
// by `order_settlement_shop_moves_order_idx (order_id, change_id)`. The opening post (TestPerf_FixBeforeAccount_*)
// costs two: the order's opening lock and the latest fix, by the same index.
//
// Seed: one team, 10 000 order accounts over 100 shops, each with its opening row; 2 000 of them moved by a fix (a
// claim row, the pair of moving rows, the account on its new shop). Each measured call is a cancel through the
// order's own door (CancelSale, as OrderSaleHandler posts it) on an order of its own — a cancel posts once per order.
//
// ⚠ BATCHED. Go's monotonic clock on Windows ticks in ~0.5 ms steps, below one call's cost, so every sample times
// latePerfBatch calls and divides.
//
//	go test -tags perfaudit -run TestPerf_LateOrderEvent -v ./backend/services/settlement_service/settlement_v1/
package settlement_v1_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_perf"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

const (
	latePerfTeam       uint64  = 903
	latePerfFirstOrder uint64  = 8_000_000
	latePerfOrders             = 10_000
	latePerfShops              = 100
	latePerfFirstShop  uint64  = 9_100
	latePerfFirstFix   uint64  = 9_000_000
	latePerfBatch              = 100
	latePerfSale       float64 = 100_000
)

// latePerfOrder is one seeded order: the shop it was placed in, and the shop its account is on now.
type latePerfOrder struct {
	id      uint64
	placed  uint64
	account uint64
}

// latePerfSeed seeds the ledger and returns the orders by kind: `common` (never moved — o%5 == 1..4) and `moved`
// (o%5 == 0, its account moved to the next shop).
func latePerfSeed(t *testing.T, db *gorm.DB) (common, moved []latePerfOrder) {
	t.Helper()

	day := time.Date(2026, 9, 1, 0, 0, 0, 0, time.UTC)
	logs := make([]settlement_service_models.SettlementLog, 0, latePerfOrders+latePerfOrders/5*2)
	accounts := make([]settlement_service_models.OrderSettlement, 0, latePerfOrders)
	claims := make([]settlement_service_models.OrderSettlementShopMove, 0, latePerfOrders/5)

	for o := 0; o < latePerfOrders; o++ {
		id := latePerfFirstOrder + uint64(o)
		placed := latePerfFirstShop + uint64(o%latePerfShops)
		ord := latePerfOrder{id: id, placed: placed, account: placed}
		orderID := id

		logs = append(logs, settlement_service_models.SettlementLog{
			OrderID: &orderID, ShopID: placed, TeamID: latePerfTeam, ActorID: 1, SourceType: "order",
			SettlementType: "initial_total", Change: -latePerfSale, OrderBalance: orderBalanceOf(-latePerfSale),
			UniqueID: fmt.Sprintf("perf217-open-%d", id), OccurredOn: day.AddDate(0, 0, o%28), PostedOn: day.AddDate(0, 0, o%28),
		})

		if o%5 == 0 {
			ord.account = latePerfFirstShop + uint64((o+1)%latePerfShops)
			fix := latePerfFirstFix + uint64(o)

			claims = append(claims, settlement_service_models.OrderSettlementShopMove{
				ChangeID: fix, OrderID: id, TeamID: latePerfTeam, FromShopID: placed, ToShopID: ord.account,
				// The order's own move, as #222 keeps it on every claim.
				OrderFromShopID: placed, OrderToShopID: ord.account,
			})

			for _, leg := range []struct {
				shop   uint64
				change float64
				bal    float64
			}{{placed, latePerfSale, 0}, {ord.account, -latePerfSale, -latePerfSale}} {
				logs = append(logs, settlement_service_models.SettlementLog{
					OrderID: &orderID, ShopID: leg.shop, TeamID: latePerfTeam, ActorID: 1, SourceType: "order",
					SettlementType: "initial_total", Change: leg.change, OrderBalance: orderBalanceOf(leg.bal),
					UniqueID:   fmt.Sprintf("order-shop-moved:%d:%d:initial_total", fix, leg.shop),
					OccurredOn: day.AddDate(0, 1, 0), PostedOn: day.AddDate(0, 1, 0),
				})
			}

			moved = append(moved, ord)
		} else {
			common = append(common, ord)
		}

		accounts = append(accounts, settlement_service_models.OrderSettlement{
			OrderID: id, TeamID: latePerfTeam, ShopID: ord.account, InitialTotal: latePerfSale, LastBalance: -latePerfSale,
		})
	}

	san_perf.SeedRows(t, db, &logs)
	san_perf.SeedRows(t, db, &accounts)
	san_perf.SeedRows(t, db, &claims)

	return common, moved
}

// latePerfCancel is the order's cancel as OrderSaleHandler posts it, naming `shopID`.
func latePerfCancel(o latePerfOrder, shopID uint64) settlement_v1.CancelInput {
	return settlement_v1.CancelInput{
		TeamID: latePerfTeam, ShopID: shopID, OrderID: o.id, UniqueID: fmt.Sprintf("perf217-cancel-%d", o.id),
		OccurredOn: "2026-11-20", ActorID: 2,
	}
}

// latePerfRun times one batch of cancels and returns the wall time and the statements per call.
func latePerfRun(
	t *testing.T,
	probe *san_perf.Probe,
	orders []latePerfOrder,
	call func(o latePerfOrder) error,
) (time.Duration, float64) {
	t.Helper()

	probe.Reset()

	start := time.Now()

	for _, o := range orders {
		err := call(o)
		if err != nil {
			t.Fatalf("order %d: %v", o.id, err)
		}
	}

	wall := time.Since(start) / time.Duration(len(orders))

	return wall, float64(probe.Count()) / float64(len(orders))
}

// latePerfReadsMoves is whether any recorded statement read the moves' claim table.
func latePerfReadsMoves(probe *san_perf.Probe) (string, bool) {
	for _, q := range probe.Queries() {
		if strings.Contains(q.SQL, "order_settlement_shop_moves") {
			return q.SQL, true
		}
	}

	return "", false
}

// latePerfTakesTheOpeningLock is whether any recorded statement took the order's opening lock (lockAccountOpening).
func latePerfTakesTheOpeningLock(probe *san_perf.Probe) (string, bool) {
	for _, q := range probe.Queries() {
		if strings.Contains(q.SQL, "pg_advisory_xact_lock") {
			return q.SQL, true
		}
	}

	return "", false
}

// THE COMMON CASE ISSUES NO NEW STATEMENT; A LATE EVENT ISSUES ONE, BY THE INDEX.
func TestPerf_LateOrderEvent_ThePostPath(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	ctx := context.Background()

	common, moved := latePerfSeed(t, db)

	// Pay for schema reflection and the pool before anything is measured.
	_, err := svc.CancelSale(ctx, latePerfCancel(common[0], common[0].account))
	if err != nil {
		t.Fatalf("warm-up: %v", err)
	}

	common = common[1:]

	var commonWalls []time.Duration

	commonQueries := 0.0

	for b := 0; b < 3; b++ {
		batch := common[b*latePerfBatch : (b+1)*latePerfBatch]

		wall, queries := latePerfRun(t, probe, batch, func(o latePerfOrder) error {
			_, err := svc.CancelSale(ctx, latePerfCancel(o, o.account))

			return err
		})

		sql, readsMoves := latePerfReadsMoves(probe)
		if readsMoves {
			t.Fatalf("the common case read the moves: %s", sql)
		}

		sql, locks := latePerfTakesTheOpeningLock(probe)
		if locks {
			t.Fatalf("the common case took the opening lock: %s", sql)
		}

		commonWalls = append(commonWalls, wall)
		commonQueries = queries
	}

	var lateWalls []time.Duration

	lateQueries := 0.0
	movesSQL := ""

	for b := 0; b < 3; b++ {
		batch := moved[b*latePerfBatch : (b+1)*latePerfBatch]

		wall, queries := latePerfRun(t, probe, batch, func(o latePerfOrder) error {
			// The late cancel, still naming the shop the order was placed in.
			result, err := svc.CancelSale(ctx, latePerfCancel(o, o.placed))
			if err == nil && result.Entry.ShopID != o.account {
				return fmt.Errorf("landed under %d, want the account's %d", result.Entry.ShopID, o.account)
			}

			return err
		})

		sql, ok := latePerfReadsMoves(probe)
		if !ok {
			t.Fatal("the late cancel never read the moves")
		}

		movesSQL = sql
		lateWalls = append(lateWalls, wall)
		lateQueries = queries
	}

	if lateQueries != commonQueries+1 {
		t.Fatalf("a late cancel issues %.1f statements, the common case %.1f — want exactly one more", lateQueries, commonQueries)
	}

	plan := san_perf.Explain(t, db, movesSQL)
	if !strings.Contains(plan, "order_settlement_shop_moves_order_idx") {
		t.Fatalf("the moves lookup does not use order_settlement_shop_moves_order_idx:\n%s", plan)
	}

	t.Logf("\n| path | statements / call | wall / call (median of 3 × %d) |\n| --- | --- | --- |\n"+
		"| common — the event names the account's shop | %.1f | %v |\n"+
		"| late — the event names a shop the account was moved off | %.1f | %v |",
		latePerfBatch, commonQueries, san_perf.Median(commonWalls), lateQueries, san_perf.Median(lateWalls))
}

// THE OPENING POST (#222), on the same seed: an order's placement opening a fresh account, three ways, each on orders
// of its own (a placement opens once per order), the batches interleaved so the three share the cache's drift:
//   - before — the same row through the wire (SettlementPost, source order, the sale), which never runs the opening
//     rule: exactly the statements the placement issued before #222;
//   - after, no fix kept — the common placement: + the order's opening lock + one read of the latest fix, by
//     order_settlement_shop_moves_order_idx;
//   - after, a fix kept before it (its claim seeded as a fix delivered first writes it) — the rare case: + the
//     account's shop set to the fix's + the history read that lets the event's old shop land.
func TestPerf_FixBeforeAccount_TheOpeningPost(t *testing.T) {
	db, probe := san_perf.Wrap(san_testdb.DB(t))
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	ctx := context.Background()

	latePerfSeed(t, db)

	const perKind = 3*latePerfBatch + 1

	// fresh is order i of a kind — no account yet, beyond the seeded ones.
	fresh := func(kind, i int) latePerfOrder {
		placed := latePerfFirstShop + uint64(i%latePerfShops)

		return latePerfOrder{id: latePerfFirstOrder + latePerfOrders + uint64(kind*perKind+i), placed: placed, account: placed}
	}

	const keptKind = 2

	kept := make([]settlement_service_models.OrderSettlementShopMove, 0, perKind)
	fixedTo := map[uint64]uint64{}

	for i := 0; i < perKind; i++ {
		o := fresh(keptKind, i)
		to := latePerfFirstShop + uint64((i+1)%latePerfShops)
		fixedTo[o.id] = to

		kept = append(kept, settlement_service_models.OrderSettlementShopMove{
			ChangeID: latePerfFirstFix + latePerfOrders + uint64(i), OrderID: o.id, TeamID: latePerfTeam,
			OrderFromShopID: o.placed, OrderToShopID: to,
		})
	}

	san_perf.SeedRows(t, db, &kept)

	placement := func(o latePerfOrder) settlement_v1.PostInput {
		return settlement_v1.PostInput{
			TeamID: latePerfTeam, ShopID: o.placed, OrderID: o.id, UniqueID: fmt.Sprintf("order-placed:%d", o.id),
			SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
			SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER, Change: -latePerfSale, OccurredOn: "2026-11-20",
			ActorID: 2, CreatedByUserID: 2,
		}
	}

	calls := []func(o latePerfOrder) error{
		func(o latePerfOrder) error {
			in := placement(o)

			_, err := svc.SettlementPost(ctx, connect.NewRequest(&settlementv1.SettlementPostRequest{
				TeamId: in.TeamID, OrderId: in.OrderID, ShopId: in.ShopID, UniqueId: in.UniqueID,
				SettlementType: in.SettlementType, SourceType: in.SourceType, Change: in.Change, OccurredOn: in.OccurredOn,
				CreatedByUserId: in.CreatedByUserID,
			}))

			return err
		},
		func(o latePerfOrder) error {
			result, err := svc.PostEntry(ctx, placement(o))
			if err == nil && result.Entry.ShopID != o.placed {
				return fmt.Errorf("opened under %d, want the placement's %d", result.Entry.ShopID, o.placed)
			}

			return err
		},
		func(o latePerfOrder) error {
			result, err := svc.PostEntry(ctx, placement(o))
			if err == nil && result.Entry.ShopID != fixedTo[o.id] {
				return fmt.Errorf("opened under %d, want the kept fix's %d", result.Entry.ShopID, fixedTo[o.id])
			}

			return err
		},
	}

	names := []string{
		"before — the same opening with no rule (the wire)",
		"after — a placement opening, no fix kept",
		"after — a placement opening under a fix kept before it",
	}

	// Pay for schema reflection and the pool before anything is measured.
	for kind, call := range calls {
		err := call(fresh(kind, 0))
		if err != nil {
			t.Fatalf("warm-up %s: %v", names[kind], err)
		}
	}

	walls := make([][]time.Duration, len(calls))
	queries := make([]float64, len(calls))
	latestSQL := ""

	for b := 0; b < 3; b++ {
		for kind, call := range calls {
			batch := make([]latePerfOrder, 0, latePerfBatch)
			for i := 1 + b*latePerfBatch; i <= (b+1)*latePerfBatch; i++ {
				batch = append(batch, fresh(kind, i))
			}

			wall, perCall := latePerfRun(t, probe, batch, call)

			walls[kind] = append(walls[kind], wall)
			queries[kind] = perCall

			sql, readsMoves := latePerfReadsMoves(probe)
			_, locks := latePerfTakesTheOpeningLock(probe)

			if kind == 0 && (readsMoves || locks) {
				t.Fatalf("the opening with no rule read the fixes (%v) or took the opening lock (%v): %s", readsMoves, locks,
					sql)
			}

			if kind > 0 && (!readsMoves || !locks) {
				t.Fatalf("%s: read the fixes %v, took the opening lock %v — want both", names[kind], readsMoves, locks)
			}

			if kind == 1 {
				latestSQL = sql
			}
		}
	}

	t.Logf("\n| opening post | statements / call | wall / call (median of 3 × %d) |\n| --- | --- | --- |\n"+
		"| %s | %.1f | %v |\n| %s | %.1f | %v |\n| %s | %.1f | %v |", latePerfBatch,
		names[0], queries[0], san_perf.Median(walls[0]),
		names[1], queries[1], san_perf.Median(walls[1]),
		names[2], queries[2], san_perf.Median(walls[2]))

	if queries[1] != queries[0]+2 {
		t.Fatalf("a placement opening issues %.1f statements, the same opening with no rule %.1f — want exactly two more "+
			"(the opening lock, the latest fix)", queries[1], queries[0])
	}

	if queries[2] != queries[1]+2 {
		t.Fatalf("an opening under a kept fix issues %.1f statements, one with none %.1f — want exactly two more (the "+
			"account's shop, the history read)", queries[2], queries[1])
	}

	plan := san_perf.Explain(t, db, latestSQL)
	if !strings.Contains(plan, "order_settlement_shop_moves_order_idx") {
		t.Fatalf("the latest-fix read does not use order_settlement_shop_moves_order_idx:\n%s", plan)
	}

	t.Logf("the latest-fix read:\n%s\n%s", latestSQL, plan)
}
