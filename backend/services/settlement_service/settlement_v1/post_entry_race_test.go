//go:build raceaudit

// Concurrency audit for SettlementPost (the audit-sql skill).
//
// WHY THIS RPC. It is a read-modify-write on money with THREE writers who genuinely collide: the
// importer loading a statement, a person on the order page, and `order_service` on create or cancel.
// Every one of them retries, and the account is one row they all update.
//
// Two distinct bugs are possible here and this file proves both are absent:
//
//  1. A LOST UPDATE on the running balance. Two posters read `last_balance`, both add their own
//     change to the value they read, and the second write erases the first. The money simply
//     disappears, and nothing in an append-only ledger would ever reveal it.
//  2. A DOUBLE CREDIT through the idempotency key. Two retries of the SAME post race the existence
//     check — both find nothing, both insert — and the account is credited twice for one event.
//     This is the exact failure `the-cancel-key-is-order-plus-act-date` exists to prevent, so it
//     must be prevented by the DATABASE and not merely by the key recipe.
//
// Build-tagged so it never runs beside the rolling-back tests: san_race COMMITS, and a committing
// test sharing a database with transaction-per-test ones would leave rows the others can see.
//
//	go test -tags raceaudit -run TestRace_Settlement -v ./backend/services/settlement_service/settlement_v1/
package settlement_v1_test

import (
	"context"
	"fmt"
	"testing"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

var settlementTables = []string{
	"settlement_logs",
	"order_settlements",
	"shop_settlements",
}

// ⚠ THE BUG THIS PROVES IS ABSENT: N DIFFERENT postings against one account must all land, and the
// balance must equal their sum. A lost update here is money that vanishes with no trace anywhere —
// the log would show every row and the projection would disagree with it.
func TestRace_SettlementPost_DoesNotLoseAnUpdate(t *testing.T) {
	h := san_race.New(t, settlementTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	ctx := context.Background()

	const posters = 8
	const each float64 = 1_000

	// Each caller posts its own DISTINCT row, so nothing is de-duplicated and all 8 must apply.
	res := h.Race(t, posters, func(i int) error {
		_, err := svc.PostEntry(ctx, settlement_v1.PostInput{
			TeamID:         team,
			ShopID:         shop,
			OrderID:        order,
			UniqueID:       fmt.Sprintf("racer-%d", i),
			SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
			SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
			Change:         each,
			OccurredOn:     "2026-08-28",
		})

		return err
	})

	res.Report(t)

	if res.Failed() != 0 {
		t.Fatalf("%d of %d distinct posts failed — every one of them was a legitimate entry", res.Failed(), posters)
	}

	var balance float64

	err := db.Raw(`SELECT last_balance FROM order_settlements WHERE order_id = ?`, order).
		Scan(&balance).
		Error
	if err != nil {
		t.Fatalf("read the account: %v", err)
	}

	want := each * posters
	if balance != want {
		t.Fatalf("last_balance = %v after %v concurrent posts of %v, want %v — %v was lost to a "+
			"read-modify-write race", balance, posters, each, want, want-balance)
	}

	// THE PROJECTION MUST STILL EQUAL THE LOG. A balance that is right by luck is not the claim;
	// recomputing from the entries is.
	var summed float64

	err = db.Raw(`SELECT COALESCE(SUM(change), 0) FROM settlement_logs WHERE order_id = ?`, order).
		Scan(&summed).
		Error
	if err != nil {
		t.Fatalf("sum the log: %v", err)
	}

	if summed != balance {
		t.Fatalf("the log sums to %v but the account says %v — the projection has drifted from its "+
			"own source, which is the one thing that makes this ledger auditable", summed, balance)
	}
}

// ⚠ THE BUG THIS PROVES IS ABSENT: N retries of the SAME post must credit the account ONCE.
//
// This is the cancel-retry scenario in its worst form — not two calls a second apart, but eight in
// the same instant, all racing the existence check. Only the unique index can settle it; an
// application-level "does it already exist" read cannot.
func TestRace_SettlementPost_AbsorbsConcurrentRetries(t *testing.T) {
	h := san_race.New(t, settlementTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	ctx := context.Background()

	const retries = 8

	// The sale the cancel undoes. A cancel can never exceed the LIVE sale, so without one every retry
	// would be refused and the race would prove nothing about the key.
	_, err := svc.PostEntry(ctx, settlement_v1.PostInput{
		TeamID:         team,
		ShopID:         shop,
		OrderID:        order,
		UniqueID:       "order-5001-initial",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER,
		Change:         -sale,
		OccurredOn:     "2026-08-28",
	})
	if err != nil {
		t.Fatalf("open the sale: %v", err)
	}

	res := h.Race(t, retries, func(int) error {
		_, err := svc.PostEntry(ctx, settlement_v1.PostInput{
			TeamID:         team,
			ShopID:         shop,
			OrderID:        order,
			UniqueID:       "order-5001-cancel",
			SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL_CANCEL,
			SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER,
			Change:         sale,
			OccurredOn:     "2026-08-28",
		})

		return err
	})

	res.Report(t)

	// ⚠ EXACTLY ONE ROW. Not "one succeeded" — retries are meant to SUCCEED idempotently, so the
	// count that matters is rows written, not callers refused.
	var rows int64

	err = db.Raw(`SELECT COUNT(*) FROM settlement_logs WHERE order_id = ? AND unique_id = ?`,
		order, "order-5001-cancel").
		Scan(&rows).
		Error
	if err != nil {
		t.Fatalf("count the cancel rows: %v", err)
	}

	if rows != 1 {
		t.Fatalf("%d cancel rows for one unique_id after %d concurrent retries, want 1 — the account "+
			"has been credited %d times for one cancellation", rows, retries, rows)
	}

	var balance float64

	err = db.Raw(`SELECT last_balance FROM order_settlements WHERE order_id = ?`, order).
		Scan(&balance).
		Error
	if err != nil {
		t.Fatalf("read the account: %v", err)
	}

	// The sale (−120.000) and ONE cancel (+120.000). A second credit would read +120.000.
	if balance != 0 {
		t.Fatalf("last_balance = %v after %v retries of one cancel, want 0 — the retries were not "+
			"absorbed", balance, retries)
	}
}

// ⚠ THE SAME BUG, ON THE SECOND GRAIN (#an-entry-names-an-order-or-a-shop).
//
// A shop-addressed row computes its balance from the previous one exactly as an order-addressed row
// does, so it needs its own serialisation point. `shop_settlements` exists for that and nothing else —
// before it, two concurrent posts on one shop both read the same `last_balance` and the second silently
// erased the first. This is the test that says the row is doing its job.
//
// It matters more here than it looks: shop-addressed rows are written by the IMPORTER parsing a
// statement, which posts many rows for one shop in a burst — the worst possible arrival pattern for a
// read-modify-write.
func TestRace_SettlementPost_ShopGrainDoesNotLoseAnUpdate(t *testing.T) {
	h := san_race.New(t, settlementTables...)
	db := h.DB()

	// An imported shop row asks the shop for its primary CS first, and a settlement with no shop to ask
	// refuses every one — which left this test proving nothing from 9f20652 until the audit caught it.
	svc := settlement_v1.NewService(db, nil, nil, &raceShopPrimary{user: shopPrimaryCS}, nil, nil, nil)
	ctx := context.Background()

	const posters = 8
	const each float64 = -1_000

	res := h.Race(t, posters, func(i int) error {
		_, err := svc.PostEntry(ctx, settlement_v1.PostInput{
			TeamID: team,
			ShopID: shop,
			// No OrderID — this is the shop grain.
			UniqueID:       fmt.Sprintf("shop-racer-%d", i),
			SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER,
			SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
			Change:         each,
			OccurredOn:     "2026-08-28",
		})

		return err
	})

	res.Report(t)

	if res.Failed() != 0 {
		t.Fatalf("%d of %d distinct shop posts failed — every one was a legitimate entry", res.Failed(), posters)
	}

	var balance float64

	err := db.Raw(`SELECT last_balance FROM shop_settlements WHERE shop_id = ?`, shop).
		Scan(&balance).
		Error
	if err != nil {
		t.Fatalf("read the shop account: %v", err)
	}

	want := each * posters
	if balance != want {
		t.Fatalf("shop last_balance = %v after %v concurrent posts of %v, want %v — %v was lost to a "+
			"read-modify-write race, which is exactly what shop_settlements exists to prevent",
			balance, posters, each, want, want-balance)
	}

	// And the projection must equal the log it projects — the shop's rows but the estimate
	// (the-log-keeps-an-order-balance-and-a-shop-balance); only shop entries here.
	var summed float64

	err = db.Raw(`SELECT COALESCE(SUM(change), 0) FROM settlement_logs
WHERE shop_id = ? AND settlement_type NOT IN ('initial_total', 'initial_total_cancel')`, shop).
		Scan(&summed).
		Error
	if err != nil {
		t.Fatalf("sum the shop's log rows: %v", err)
	}

	if summed != balance {
		t.Fatalf("the shop's log rows sum to %v but the account says %v — the projection has drifted "+
			"from its own source", summed, balance)
	}
}

// ⚠ THE BUG THIS PROVES IS ABSENT (a-shop-entry-reverses-inline): two people pressing Reverse on ONE shop entry at the
// same instant must post ONE opposite row. Half the racers use the screen's key (`reverse-<id>`) and half another key, so
// both defences are hit at once — the unique key for the same-key pair and the reversed-once check, read under the shop
// account's lock, for the rest. Exactly one row may land; every other caller is answered by it (same key) or refused
// with FailedPrecondition (another key), and the shop's position returns to zero.
func TestRace_SettlementPost_AShopEntryIsReversedOnce(t *testing.T) {
	h := san_race.New(t, settlementTables...)
	db := h.DB()
	// Shop rows ask the shop whether it is the team's (settlement-and-expense-ask-the-shop-first) — the stub says yes.
	svc := settlement_v1.NewService(db, nil, nil, &raceShopPrimary{user: shopPrimaryCS}, nil, nil, nil)
	ctx := context.Background()

	wrong, err := svc.PostEntry(ctx, settlement_v1.PostInput{
		TeamID:         team,
		ShopID:         shop,
		UniqueID:       "shop-wrong",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_MANUAL,
		Change:         -45_000,
		OccurredOn:     "2026-08-28",
	})
	if err != nil {
		t.Fatalf("the wrong shop row: %v", err)
	}

	const racers = 8

	created := make([]bool, racers)

	res := h.Race(t, racers, func(i int) error {
		key := fmt.Sprintf("reverse-%d", wrong.Entry.ID)
		if i%2 == 1 {
			key = fmt.Sprintf("reverse-%d-again-%d", wrong.Entry.ID, i)
		}

		out, err := svc.PostEntry(ctx, settlement_v1.PostInput{
			TeamID:         team,
			ShopID:         shop,
			UniqueID:       key,
			SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER,
			SourceType:     settlementv1.SourceType_SOURCE_TYPE_MANUAL,
			Change:         45_000,
			OccurredOn:     "2026-08-28",
			ReversesID:     wrong.Entry.ID,
		})
		created[i] = err == nil && out.Created

		return err
	})

	res.Report(t)

	var reversals int64

	err = db.Raw(`SELECT COUNT(*) FROM settlement_logs WHERE reverses_id = ?`, wrong.Entry.ID).
		Scan(&reversals).
		Error
	if err != nil {
		t.Fatalf("count the reversals: %v", err)
	}

	if reversals != 1 {
		t.Fatalf("%d reversals of one shop entry, want exactly 1", reversals)
	}

	wrote := 0

	for _, c := range created {
		if c {
			wrote++
		}
	}

	if wrote != 1 {
		t.Fatalf("%d callers report writing the reversal, want 1", wrote)
	}

	// Every failure is the reversed-once refusal — never a fault, never a deadlock.
	if res.Failed() > racers-1 {
		t.Fatalf("%d of %d failed — the winner too", res.Failed(), racers)
	}

	var balance float64

	err = db.Raw(`SELECT last_balance FROM shop_settlements WHERE shop_id = ?`, shop).
		Scan(&balance).
		Error
	if err != nil {
		t.Fatalf("read the shop account: %v", err)
	}

	if balance != 0 {
		t.Fatalf("shop last_balance = %v after one reversal of -45000, want 0", balance)
	}
}

// ⚠ THE SHOP BALANCE ON A BUSY SHOP (the-log-keeps-an-order-balance-and-a-shop-balance): order rows and shop entries
// on ONE shop at the same instant — every order racer on an order of its own, so only the shop's account serialises
// them — must never lose a shop_balance step. A third post an order's sale (the estimate, which carries the balance
// unchanged), a third a payout, a third a shop fee. Every row's shop_balance must equal the running Σ of the shop's
// rows but the estimate, in the order they were written, and the account must equal the last — × 10 rounds.
func TestRace_SettlementPost_OrderRowsAndShopEntriesShareTheShopBalance(t *testing.T) {
	h := san_race.New(t, settlementTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, &raceShopPrimary{user: shopPrimaryCS}, nil, nil, nil)
	ctx := context.Background()

	const racers = 12

	var want float64

	for round := range 10 {
		res := h.Race(t, racers, func(i int) error {
			in := settlement_v1.PostInput{
				TeamID:     team,
				ShopID:     shop,
				UniqueID:   fmt.Sprintf("busy-%d-%d", round, i),
				OccurredOn: "2026-08-28",
			}

			switch i % 3 {
			case 0:
				in.OrderID = order + uint64(round*racers+i)
				in.SettlementType = settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL
				in.SourceType = settlementv1.SourceType_SOURCE_TYPE_ORDER
				in.Change = -sale
			case 1:
				in.OrderID = order + uint64(round*racers+i)
				in.SettlementType = settlementv1.SettlementType_SETTLEMENT_TYPE_FUND
				in.SourceType = settlementv1.SourceType_SOURCE_TYPE_IMPORTER
				in.Change = float64(1_000 + i)
			default:
				in.SettlementType = settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER
				in.SourceType = settlementv1.SourceType_SOURCE_TYPE_IMPORTER
				in.Change = -float64(500 + i)
			}

			_, err := svc.PostEntry(ctx, in)

			return err
		})

		res.Report(t)

		if res.Failed() != 0 {
			t.Fatalf("round %d: %d of %d posts failed — every one was a legitimate entry, none may deadlock", round, res.Failed(), racers)
		}

		for i := range racers {
			switch i % 3 {
			case 1:
				want += float64(1_000 + i)
			case 2:
				want -= float64(500 + i)
			}
		}
	}

	rows := shopLogRows(t, db, shop)
	if len(rows) != 10*racers {
		t.Fatalf("%d rows on the shop, want %d", len(rows), 10*racers)
	}

	running := assertShopChain(t, rows)

	account, _ := shopAccount(t, db, shop)
	if !san_money.Equal(running, want) || !san_money.Equal(account.LastBalance, want) {
		t.Fatalf("the shop's rows chain to %v and its account says %v, want %v — a shop_balance step was lost",
			running, account.LastBalance, want)
	}
}

// ⚠ NO DEADLOCK BESIDE AN ORDER'S SHOP MOVE (the-log-keeps-an-order-balance-and-a-shop-balance): two orders moving in
// OPPOSITE directions between two shops (X: shop → newShop, Y: newShop → shop) while shop entries and other orders' rows
// post on both shops. Every writer takes the order's row first and the shops' accounts after it, a move both of them in
// shop-id order — so they queue and never cycle. × 10 rounds: no caller fails (a deadlock is 40P01), and each shop's
// rows chain to its account.
func TestRace_SettlementPost_ShopMovesBesidePostsNeverDeadlock(t *testing.T) {
	h := san_race.New(t, shopMoveTables...)
	db := h.DB()
	svc := settlement_v1.NewService(db, nil, nil, &raceShopPrimary{user: shopPrimaryCS}, nil, nil, nil)
	ctx := context.Background()

	open := func(orderID, shopID uint64, paid float64) {
		t.Helper()

		for _, in := range []settlement_v1.PostInput{
			{OrderID: orderID, ShopID: shopID, UniqueID: fmt.Sprintf("open-%d", orderID),
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
				SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER, Change: -sale},
			{OrderID: orderID, ShopID: shopID, UniqueID: fmt.Sprintf("paid-%d", orderID),
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
				SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: paid},
		} {
			in.TeamID = team
			in.OccurredOn = "2026-08-28"

			_, err := svc.PostEntry(ctx, in)
			if err != nil {
				t.Fatalf("open order %d: %v", orderID, err)
			}
		}
	}

	for round := range 10 {
		x := order + uint64(round)*10
		y := x + 1

		open(x, shop, 1_000)
		open(y, newShop, 2_000)

		res := h.Race(t, 6, func(i int) error {
			switch i {
			case 0:
				_, err := svc.MoveOrderShop(ctx, settlement_v1.ShopMoveInput{
					TeamID: team, OrderID: x, FromShopID: shop, ToShopID: newShop, ChangeID: uint64(round*2 + 1), OccurredOn: "2026-11-18",
				})

				return err
			case 1:
				_, err := svc.MoveOrderShop(ctx, settlement_v1.ShopMoveInput{
					TeamID: team, OrderID: y, FromShopID: newShop, ToShopID: shop, ChangeID: uint64(round*2 + 2), OccurredOn: "2026-11-18",
				})

				return err
			case 2, 3:
				target := shop
				if i == 3 {
					target = newShop
				}

				_, err := svc.PostEntry(ctx, settlement_v1.PostInput{
					TeamID: team, ShopID: target, UniqueID: fmt.Sprintf("fee-%d-%d", round, i),
					SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER,
					SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: -100, OccurredOn: "2026-11-18",
				})

				return err
			default:
				target := shop
				if i == 5 {
					target = newShop
				}

				other := x + uint64(i)

				_, err := svc.PostEntry(ctx, settlement_v1.PostInput{
					TeamID: team, ShopID: target, OrderID: other, UniqueID: fmt.Sprintf("line-%d-%d", round, i),
					SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
					SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: 300, OccurredOn: "2026-11-18",
				})

				return err
			}
		})

		res.Report(t)

		if res.Failed() != 0 {
			t.Fatalf("round %d: %d of 6 writers failed — two moves crossing and the posts beside them must queue, never deadlock",
				round, res.Failed())
		}
	}

	for _, shopID := range []uint64{shop, newShop} {
		running := assertShopChain(t, shopLogRows(t, db, shopID))

		account, _ := shopAccount(t, db, shopID)
		if !san_money.Equal(account.LastBalance, running) {
			t.Fatalf("shop %d's account %v, its rows chain to %v — a move or a post lost a step", shopID, account.LastBalance, running)
		}
	}

	// The two moves each round traded 1.000 and 2.000 of payout between the shops; the fees and lines stayed. Ten
	// rounds: the old shop ends with Y's payouts, the new one with X's.
	oldShop, _ := shopAccount(t, db, shop)
	if want := 10 * (2_000 - 100 + 300); !san_money.Equal(oldShop.LastBalance, float64(want)) {
		t.Fatalf("shop %d's balance %v, want %v", shop, oldShop.LastBalance, want)
	}
}
