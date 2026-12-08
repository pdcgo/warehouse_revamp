package settlement_v1_test

import (
	"context"
	"os"
	"strings"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// THE LOG KEEPS AN ORDER BALANCE AND A SHOP BALANCE (the-log-keeps-an-order-balance-and-a-shop-balance). Every row
// carries `order_balance` — the order's running position, NULL on a shop entry — and `shop_balance` — the shop's
// running total over EVERY row of the shop but the estimate (`initial_total`, `initial_total_cancel`), which carries it
// unchanged. `shop_settlements.last_balance` is that shop balance now. One test per rule of the decision's spec table.

// balOtherShop is a second shop of the team, apart from `shop` and `newShop`.
const balOtherShop uint64 = 33

// orderBalanceOf is an order row's `order_balance`, as a seed writes it — the column is NULL on a shop row, so the
// model holds a pointer.
func orderBalanceOf(v float64) *float64 {
	return &v
}

// shopAccount is the shop's `shop_settlements` row, and whether it has one.
func shopAccount(t *testing.T, db *gorm.DB, shopID uint64) (settlement_service_models.ShopSettlement, bool) {
	t.Helper()

	var accounts []settlement_service_models.ShopSettlement

	err := db.
		Where("shop_id = ?", shopID).
		Limit(1).
		Find(&accounts).
		Error
	if err != nil {
		t.Fatalf("read shop %d's account: %v", shopID, err)
	}

	if len(accounts) == 0 {
		return settlement_service_models.ShopSettlement{}, false
	}

	return accounts[0], true
}

// shopRows is every row of the shop — order rows and shop entries alike — in the order they were written.
func shopLogRows(t *testing.T, db *gorm.DB, shopID uint64) []settlement_service_models.SettlementLog {
	t.Helper()

	rows := []settlement_service_models.SettlementLog{}

	err := db.
		Where("shop_id = ?", shopID).
		Order("id ASC").
		Find(&rows).
		Error
	if err != nil {
		t.Fatalf("read shop %d's rows: %v", shopID, err)
	}

	return rows
}

// assertShopChain recomputes the shop balance from the log, row by row — Σ change over the shop's rows but the
// estimate — and checks every row's stored `shop_balance` against it. Returns the shop balance after the last row.
func assertShopChain(t *testing.T, rows []settlement_service_models.SettlementLog) float64 {
	t.Helper()

	var running float64

	for _, row := range rows {
		if row.SettlementType != "initial_total" && row.SettlementType != "initial_total_cancel" {
			running += row.Change
		}

		if !san_money.Equal(row.ShopBalance, running) {
			t.Fatalf("row %d (%s, %s) has shop_balance %v, want %v — recomputed from the shop's rows but the estimate",
				row.ID, row.UniqueID, row.SettlementType, row.ShopBalance, running)
		}
	}

	return running
}

func fundOf(uniqueID string, change float64) settlement_v1.PostInput {
	return settlement_v1.PostInput{
		UniqueID:       uniqueID,
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
		Change:         change,
	}
}

func withdrawalOf(uniqueID string, change float64) settlement_v1.PostInput {
	return settlement_v1.PostInput{
		UniqueID:       uniqueID,
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
		Change:         change,
	}
}

// AN ORDER ROW CARRIES BOTH: its order's running position and its shop's. The sale (an estimate) leaves the shop
// balance at 0 while the order's falls to −120.000; the payout moves both; a fee moves both. The order row opens the
// shop's account — an order row locks its shop too. Both reach the wire (SettlementEntry) and the event
// (SettlementLogPosted); a shop row's order balance is UNSET on both.
func TestShopBalance_AnOrderRowCarriesBothBalances(t *testing.T) {
	db := san_testdb.DB(t)
	capture := &captureEvents{}
	svc := settlement_v1.NewService(db, capture.send, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	opened, err := post(t, svc, initialTotal("bal-open"))
	if err != nil {
		t.Fatalf("initial_total: %v", err)
	}

	if opened.Entry.OrderBalance == nil || !san_money.Equal(*opened.Entry.OrderBalance, -sale) || opened.Entry.ShopBalance != 0 {
		t.Fatalf("the sale's row: order_balance %v, shop_balance %v — want −%v and 0 (the estimate is not shop money)",
			opened.Entry.OrderBalance, opened.Entry.ShopBalance, sale)
	}

	account, ok := shopAccount(t, db, shop)
	if !ok || account.LastBalance != 0 || account.TeamID != team {
		t.Fatalf("the shop's account after an order's first row: %+v (exists %v) — want opened at 0 under team %d", account, ok, team)
	}

	paid, err := post(t, svc, fundOf("bal-fund", arrived))
	if err != nil {
		t.Fatalf("fund: %v", err)
	}

	if !san_money.Equal(*paid.Entry.OrderBalance, -sale+arrived) || !san_money.Equal(paid.Entry.ShopBalance, arrived) {
		t.Fatalf("the payout's row: order_balance %v, shop_balance %v — want %v and %v",
			*paid.Entry.OrderBalance, paid.Entry.ShopBalance, -sale+arrived, arrived)
	}

	fee, err := post(t, svc, settlement_v1.PostInput{
		UniqueID:       "bal-ads",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
		Change:         adsFee,
	})
	if err != nil {
		t.Fatalf("ads fee: %v", err)
	}

	if !san_money.Equal(*fee.Entry.OrderBalance, -sale+arrived+adsFee) || !san_money.Equal(fee.Entry.ShopBalance, arrived+adsFee) {
		t.Fatalf("the fee's row: order_balance %v, shop_balance %v — want %v and %v",
			*fee.Entry.OrderBalance, fee.Entry.ShopBalance, -sale+arrived+adsFee, arrived+adsFee)
	}

	account, _ = shopAccount(t, db, shop)
	if !san_money.Equal(account.LastBalance, arrived+adsFee) {
		t.Fatalf("shop last_balance %v, want %v — the payout and the fee moved the shop", account.LastBalance, arrived+adsFee)
	}

	if fee.State == nil || !san_money.Equal(fee.State.LastBalance, -sale+arrived+adsFee) {
		t.Fatalf("the order's account %+v, want last_balance %v — unchanged by the shop balance", fee.State, -sale+arrived+adsFee)
	}

	assertShopChain(t, shopLogRows(t, db, shop))

	// THE WIRE AND THE EVENT carry both, a shop row's order balance unset.
	shopRow, err := postShop(t, svc, shopOther("bal-wire-shop", -1_000))
	if err != nil {
		t.Fatalf("shop row: %v", err)
	}

	posted := map[string]*eventsv1.SettlementLogPosted{}
	for _, event := range capture.sent {
		if p := event.GetSettlementLogPosted(); p != nil {
			posted[p.GetUniqueId()] = p
		}
	}

	if p := posted["bal-ads"]; p == nil || p.OrderBalance == nil || !san_money.Equal(p.GetOrderBalance(), -sale+arrived+adsFee) ||
		!san_money.Equal(p.GetShopBalance(), arrived+adsFee) {
		t.Fatalf("the fee's event %v — want order_balance %v and shop_balance %v", p, -sale+arrived+adsFee, arrived+adsFee)
	}

	if p := posted["bal-wire-shop"]; p == nil || p.OrderBalance != nil || !san_money.Equal(p.GetShopBalance(), arrived+adsFee-1_000) {
		t.Fatalf("the shop row's event %v — want order_balance unset and shop_balance %v", p, arrived+adsFee-1_000)
	}

	wire, err := svc.SettlementPost(
		asScoped(9, team, role_basev1.Role_ROLE_SELLING_CS),
		connect.NewRequest(&settlementv1.SettlementPostRequest{
			TeamId: team, ShopId: shop, OrderId: order, UniqueId: "bal-wire-order",
			SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER,
			SourceType:     settlementv1.SourceType_SOURCE_TYPE_MANUAL, Change: 500, OccurredOn: "2026-08-28",
		}),
	)
	if err != nil {
		t.Fatalf("SettlementPost: %v", err)
	}

	entry := wire.Msg.GetEntry()
	if entry.OrderBalance == nil || !san_money.Equal(entry.GetOrderBalance(), -sale+arrived+adsFee+500) ||
		!san_money.Equal(entry.GetShopBalance(), shopRow.Entry.ShopBalance+500) {
		t.Fatalf("SettlementPost's entry: order_balance %v (set %v), shop_balance %v — want %v and %v",
			entry.GetOrderBalance(), entry.OrderBalance != nil, entry.GetShopBalance(), -sale+arrived+adsFee+500, shopRow.Entry.ShopBalance+500)
	}
}

// THE ESTIMATE CARRIES THE SHOP BALANCE UNCHANGED — the sale and its cancel alike: the frozen expectation is not money
// that moved in the shop. Both rows carry the shop's −20.000 and the account stays there.
func TestShopBalance_TheEstimateCarriesItUnchanged(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	_, err := postShop(t, svc, shopOther("bal-shop-fee", -20_000))
	if err != nil {
		t.Fatalf("shop row: %v", err)
	}

	opened, err := post(t, svc, initialTotal("bal-est-open"))
	if err != nil {
		t.Fatalf("initial_total: %v", err)
	}

	cancelled, err := svc.CancelSale(context.Background(), settlement_v1.CancelInput{
		TeamID: team, ShopID: shop, OrderID: order, UniqueID: "bal-est-cancel", OccurredOn: "2026-08-29",
	})
	if err != nil {
		t.Fatalf("cancel: %v", err)
	}

	for _, row := range []settlement_service_models.SettlementLog{opened.Entry, cancelled.Entry} {
		if row.ShopBalance != -20_000 {
			t.Fatalf("the %s row's shop_balance %v, want −20.000 carried — the estimate is left out", row.SettlementType, row.ShopBalance)
		}
	}

	if !san_money.IsZero(*cancelled.Entry.OrderBalance) {
		t.Fatalf("the cancel's order_balance %v, want 0 — the order's position still moves", *cancelled.Entry.OrderBalance)
	}

	account, _ := shopAccount(t, db, shop)
	if account.LastBalance != -20_000 {
		t.Fatalf("shop last_balance %v, want −20.000 — the estimate moved it", account.LastBalance)
	}

	assertShopChain(t, shopLogRows(t, db, shop))
}

// A SHOP ENTRY HAS NO ORDER BALANCE — NULL in the column, nil on the row — and runs the shop balance from the shop's
// previous value, an order's payout included.
func TestShopBalance_AShopEntryHasNoOrderBalance(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	_, err := post(t, svc, fundOf("bal-entry-fund", 50_000))
	if err != nil {
		t.Fatalf("fund: %v", err)
	}

	entry, err := postShop(t, svc, shopOther("bal-entry-fee", -20_000))
	if err != nil {
		t.Fatalf("shop row: %v", err)
	}

	if entry.Entry.OrderBalance != nil {
		t.Fatalf("the shop row's order_balance %v, want nil — a shop entry moves no order", *entry.Entry.OrderBalance)
	}

	var isNull bool

	err = db.Raw(`SELECT order_balance IS NULL FROM settlement_logs WHERE id = ?`, entry.Entry.ID).
		Scan(&isNull).
		Error
	if err != nil {
		t.Fatalf("read the row: %v", err)
	}

	if !isNull {
		t.Fatal("the shop row's order_balance column is not NULL")
	}

	if entry.Entry.ShopBalance != 30_000 || entry.ShopState == nil || entry.ShopState.LastBalance != 30_000 {
		t.Fatalf("shop_balance %v, account %+v — want 30.000 both: the order's 50.000 payout, then −20.000",
			entry.Entry.ShopBalance, entry.ShopState)
	}
}

// A WITHDRAWAL COUNTS — money out of the shop is the flow the shop balance tracks.
func TestShopBalance_AWithdrawalCounts(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	_, err := post(t, svc, fundOf("bal-wd-fund", arrived))
	if err != nil {
		t.Fatalf("fund: %v", err)
	}

	out, err := postShop(t, svc, withdrawalOf("bal-wd-out", -100_000))
	if err != nil {
		t.Fatalf("withdrawal: %v", err)
	}

	if !san_money.Equal(out.Entry.ShopBalance, arrived-100_000) || !san_money.Equal(out.ShopState.LastBalance, arrived-100_000) {
		t.Fatalf("after the withdrawal: shop_balance %v, account %v — want %v both",
			out.Entry.ShopBalance, out.ShopState.LastBalance, arrived-100_000)
	}
}

// A REVERSE TAKES ITS MONEY BACK OUT — an order row's reversal and a shop entry's alike; each reversal's row carries
// the shop balance back to where it was before the reversed row.
func TestShopBalance_AReverseTakesItBack(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	_, err := post(t, svc, initialTotal("bal-rev-open"))
	if err != nil {
		t.Fatalf("initial_total: %v", err)
	}

	paid, err := post(t, svc, fundOf("bal-rev-fund", arrived))
	if err != nil {
		t.Fatalf("fund: %v", err)
	}

	undo := fundOf("bal-rev-fund-undo", -arrived)
	undo.ReversesID = paid.Entry.ID

	undone, err := post(t, svc, undo)
	if err != nil {
		t.Fatalf("reverse the payout: %v", err)
	}

	if !san_money.IsZero(undone.Entry.ShopBalance) || !san_money.Equal(*undone.Entry.OrderBalance, -sale) {
		t.Fatalf("the payout's reversal: shop_balance %v, order_balance %v — want 0 and −%v",
			undone.Entry.ShopBalance, *undone.Entry.OrderBalance, sale)
	}

	fee, err := postShop(t, svc, shopOther("bal-rev-shop", -20_000))
	if err != nil {
		t.Fatalf("shop row: %v", err)
	}

	back := shopOther("bal-rev-shop-undo", 20_000)
	back.ReversesID = fee.Entry.ID

	reversed, err := postShop(t, svc, back)
	if err != nil {
		t.Fatalf("reverse the shop row: %v", err)
	}

	if !san_money.IsZero(reversed.Entry.ShopBalance) || !san_money.IsZero(reversed.ShopState.LastBalance) {
		t.Fatalf("the shop row's reversal: shop_balance %v, account %v — want 0 both",
			reversed.Entry.ShopBalance, reversed.ShopState.LastBalance)
	}

	assertShopChain(t, shopLogRows(t, db, shop))
}

// AN ORDER SHOP MOVE MOVES THE MONEY BETWEEN THE SHOPS by its own rows: the payout leaves the old shop's balance and
// joins the new one's, the sale's rows carry each shop's balance unchanged, and the order's position ends where it was.
func TestShopBalance_AnOrderShopMoveMovesTheMoneyBetweenShops(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	_, err := post(t, svc, initialTotal("bal-move-open"))
	if err != nil {
		t.Fatalf("initial_total: %v", err)
	}

	_, err = post(t, svc, fundOf("bal-move-fund", arrived))
	if err != nil {
		t.Fatalf("fund: %v", err)
	}

	// The new shop already holds money of its own.
	_, err = postShop(t, svc, settlement_v1.PostInput{
		ShopID:         newShop,
		UniqueID:       "bal-move-new-shop",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
		Change:         -5_000,
	})
	if err != nil {
		t.Fatalf("the new shop's row: %v", err)
	}

	moved, err := svc.MoveOrderShop(context.Background(), settlement_v1.ShopMoveInput{
		TeamID: team, OrderID: order, FromShopID: shop, ToShopID: newShop, ChangeID: 1, OccurredOn: "2026-11-18",
	})
	if err != nil || !moved.Moved {
		t.Fatalf("move: moved=%v err=%v", moved.Moved, err)
	}

	old, _ := shopAccount(t, db, shop)
	if !san_money.IsZero(old.LastBalance) {
		t.Fatalf("the old shop's balance %v, want 0 — the payout left it", old.LastBalance)
	}

	fresh, _ := shopAccount(t, db, newShop)
	if !san_money.Equal(fresh.LastBalance, -5_000+arrived) {
		t.Fatalf("the new shop's balance %v, want %v — its own −5.000 plus the payout", fresh.LastBalance, -5_000+arrived)
	}

	if !san_money.Equal(assertShopChain(t, shopLogRows(t, db, shop)), old.LastBalance) {
		t.Fatal("the old shop's account disagrees with its rows")
	}

	if !san_money.Equal(assertShopChain(t, shopLogRows(t, db, newShop)), fresh.LastBalance) {
		t.Fatal("the new shop's account disagrees with its rows")
	}

	last := moved.Entries[len(moved.Entries)-1]
	if !san_money.Equal(*last.OrderBalance, -sale+arrived) || !san_money.Equal(moved.State.LastBalance, -sale+arrived) {
		t.Fatalf("the order's position after the move: row %v, account %v — want %v, where it was",
			*last.OrderBalance, moved.State.LastBalance, -sale+arrived)
	}
}

// migrationBackfill is the 00014 migration's backfill, read from the file itself — the statements that NULL a shop
// row's order balance, recompute every row's shop balance and set every shop's account — so the test runs the SQL that
// shipped, not a copy of it.
func migrationBackfill(t *testing.T) []string {
	t.Helper()

	raw, err := os.ReadFile("../db_migrations/00014_the_log_keeps_an_order_and_a_shop_balance.sql")
	if err != nil {
		t.Fatalf("read the migration: %v", err)
	}

	text := strings.ReplaceAll(string(raw), "\r\n", "\n")
	up := text[strings.Index(text, "-- +goose Up"):strings.Index(text, "-- +goose Down")]

	lines := []string{}

	for _, line := range strings.Split(up, "\n") {
		if strings.HasPrefix(strings.TrimSpace(line), "--") {
			continue
		}

		lines = append(lines, line)
	}

	statements := []string{}

	for _, statement := range strings.Split(strings.Join(lines, "\n"), ";") {
		statement = strings.TrimSpace(statement)
		if strings.HasPrefix(statement, "UPDATE settlement_logs") || strings.HasPrefix(statement, "INSERT INTO shop_settlements") {
			statements = append(statements, statement)
		}
	}

	if len(statements) != 3 {
		t.Fatalf("found %d backfill statements in 00014, want 3 (order_balance NULL, shop_balance, the accounts)", len(statements))
	}

	return statements
}

// THE BACKFILL EQUALS A RECOMPUTE FROM THE LOG — and what the write path stored. A history over two shops (estimates,
// payouts, a fee, a withdrawal, a reversal, an order moving shop) is written by the real writers; then its balances are
// wiped and its accounts deleted, and the migration's own backfill rebuilds them: every row's shop_balance equals the
// running Σ of its shop's rows but the estimate, every shop row's order_balance is NULL again, and every shop — the one
// with only order rows too — has its account back at its last row's balance.
func TestShopBalance_TheBackfillEqualsARecomputeFromTheLog(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	const secondOrder uint64 = 5_002

	steps := []settlement_v1.PostInput{
		initialTotal("bf-open"),
		fundOf("bf-fund", arrived),
		{UniqueID: "bf-ads", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: adsFee},
		{OrderID: secondOrder, ShopID: balOtherShop, UniqueID: "bf-2-open", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_ORDER, Change: -50_000},
		{OrderID: secondOrder, ShopID: balOtherShop, UniqueID: "bf-2-fund", SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: 45_500.5},
	}

	for _, step := range steps {
		_, err := post(t, svc, step)
		if err != nil {
			t.Fatalf("post %s: %v", step.UniqueID, err)
		}
	}

	out, err := postShop(t, svc, withdrawalOf("bf-wd", -60_000))
	if err != nil {
		t.Fatalf("withdrawal: %v", err)
	}

	back := withdrawalOf("bf-wd-undo", 60_000)
	back.ReversesID = out.Entry.ID

	_, err = postShop(t, svc, back)
	if err != nil {
		t.Fatalf("reverse the withdrawal: %v", err)
	}

	_, err = postShop(t, svc, shopOther("bf-fee", -1_234.25))
	if err != nil {
		t.Fatalf("shop fee: %v", err)
	}

	_, err = svc.MoveOrderShop(context.Background(), settlement_v1.ShopMoveInput{
		TeamID: team, OrderID: order, FromShopID: shop, ToShopID: balOtherShop, ChangeID: 7, OccurredOn: "2026-11-18",
	})
	if err != nil {
		t.Fatalf("move: %v", err)
	}

	shops := []uint64{shop, balOtherShop}

	stored := map[uint64]float64{}
	accounts := map[uint64]float64{}

	for _, shopID := range shops {
		rows := shopLogRows(t, db, shopID)
		accounts[shopID] = assertShopChain(t, rows)

		for _, row := range rows {
			stored[row.ID] = row.ShopBalance
		}

		account, ok := shopAccount(t, db, shopID)
		if !ok || !san_money.Equal(account.LastBalance, accounts[shopID]) {
			t.Fatalf("shop %d's account %+v (exists %v) after the writes, want %v", shopID, account, ok, accounts[shopID])
		}
	}

	// Wipe what the backfill must rebuild: one shop's account deleted (the INSERT path), the other's left stale (the
	// ON CONFLICT path).
	err = db.Exec(`UPDATE settlement_logs SET shop_balance = -1 WHERE shop_id IN ?`, shops).Error
	if err != nil {
		t.Fatalf("wipe the shop balances: %v", err)
	}

	err = db.Exec(`UPDATE settlement_logs SET order_balance = 7 WHERE shop_id IN ? AND order_id IS NULL`, shops).Error
	if err != nil {
		t.Fatalf("wipe the shop rows' order balances: %v", err)
	}

	err = db.Exec(`DELETE FROM shop_settlements WHERE shop_id = ?`, shop).Error
	if err != nil {
		t.Fatalf("delete an account: %v", err)
	}

	err = db.Exec(`UPDATE shop_settlements SET last_balance = -999 WHERE shop_id = ?`, balOtherShop).Error
	if err != nil {
		t.Fatalf("stale an account: %v", err)
	}

	for _, statement := range migrationBackfill(t) {
		err = db.Exec(statement).Error
		if err != nil {
			t.Fatalf("backfill %q: %v", statement[:40], err)
		}
	}

	for _, shopID := range shops {
		rows := shopLogRows(t, db, shopID)

		if got := assertShopChain(t, rows); !san_money.Equal(got, accounts[shopID]) {
			t.Fatalf("shop %d recomputes to %v after the backfill, want %v", shopID, got, accounts[shopID])
		}

		for _, row := range rows {
			if row.ShopBalance != stored[row.ID] {
				t.Fatalf("row %d (%s): the backfill gives %v, the write path stored %v", row.ID, row.UniqueID, row.ShopBalance, stored[row.ID])
			}

			if row.OrderID == nil && row.OrderBalance != nil {
				t.Fatalf("shop row %d keeps order_balance %v after the backfill, want NULL", row.ID, *row.OrderBalance)
			}

			if row.OrderID != nil && row.OrderBalance == nil {
				t.Fatalf("order row %d lost its order_balance", row.ID)
			}
		}

		account, ok := shopAccount(t, db, shopID)
		if !ok || account.LastBalance != rows[len(rows)-1].ShopBalance || account.TeamID != team {
			t.Fatalf("shop %d's account after the backfill %+v (exists %v), want %v under team %d",
				shopID, account, ok, rows[len(rows)-1].ShopBalance, team)
		}
	}
}
