package settlement_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// THE SECOND GRAIN (#an-entry-names-an-order-or-a-shop). A row addressed to a SHOP names no order —
// a platform withdrawal, or a system adjustment repairing a report-level error that spans many of them.
//
// ⚠ These tests cannot use `post`: that helper fills in `order` when OrderID is 0, which is exactly the
// value that means "shop-addressed" here.
func postShop(
	t *testing.T,
	svc *settlement_v1.Service,
	in settlement_v1.PostInput,
) (settlement_v1.PostResult, error) {
	t.Helper()

	if in.TeamID == 0 {
		in.TeamID = team
	}

	if in.ShopID == 0 {
		in.ShopID = shop
	}

	if in.OccurredOn == "" {
		in.OccurredOn = "2026-08-28"
	}

	return svc.PostEntry(context.Background(), in)
}

// stubPrimary answers the shop's primary CS the way ShopAccessCheck would — a person, none, or an error —
// and counts how often it was asked (#settlement-asks-the-shop-for-its-primary-cs).
type stubPrimary struct {
	user  uint64
	err   error
	asked int
}

func (s *stubPrimary) PrimaryUser(context.Context, uint64, uint64, uint64) (uint64, error) {
	s.asked++

	return s.user, s.err
}

// shopPrimaryCS is the person an imported shop row counts for in these tests.
const shopPrimaryCS uint64 = 70

func primaryIs(user uint64) *stubPrimary {
	return &stubPrimary{user: user}
}

func shopOther(uniqueID string, change float64) settlement_v1.PostInput {
	return settlement_v1.PostInput{
		UniqueID:       uniqueID,
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
		Change:         change,
	}
}

// A shop-addressed row opens `shop_settlements` and runs its own balance, and returns NO order account
// — because there is none. An empty OrderSettlement would read as an account whose every figure is 0.
func TestSettlementPost_ShopAddressedOpensItsOwnAccount(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	result, err := postShop(t, svc, shopOther("shop-30-withdrawal", -20_000))
	if err != nil {
		t.Fatalf("PostEntry: %v", err)
	}

	if result.Entry.OrderID != nil {
		t.Errorf("log order_id = %d, want NULL — the column is the grain, and 0 is a wire convention only", *result.Entry.OrderID)
	}

	if result.State != nil {
		t.Error("an order account was returned for a shop-addressed row — there is none to return")
	}

	if result.ShopState == nil {
		t.Fatal("no shop account returned — the row has to have moved one")
	}

	if result.ShopState.LastBalance != -20_000 {
		t.Errorf("shop last_balance = %v, want -20.000", result.ShopState.LastBalance)
	}

	if result.Entry.ShopBalance != -20_000 {
		t.Errorf("entry balance = %v, want -20.000 — the shop's chain starts here", result.Entry.ShopBalance)
	}

	// The row it locks must actually be on disk, or the next writer has nothing to serialise on.
	var stored settlement_service_models.ShopSettlement

	err = db.Where("shop_id = ?", shop).Take(&stored).Error
	if err != nil {
		t.Fatalf("shop_settlements row: %v", err)
	}

	if stored.TeamID != team {
		t.Errorf("shop account team = %d, want %d", stored.TeamID, team)
	}
}

// ⚠ THE ESTIMATE STAYS OUT OF THE SHOP BALANCE (the-log-keeps-an-order-balance-and-a-shop-balance), and the
// order's own balance stays out of the shop row.
//
// Both grains carry the same `shop_id` and both fold into the same daily report — but
// `shop_settlements.last_balance` is the flow of money in the shop, which leaves the estimate out: the order's
// −120.000 sale is a frozen expectation, not money that moved. (An order's non-estimate rows DO move it —
// TestShopBalance_* in post_entry_balances_test.go.) Nor does a shop row move the order's account.
func TestSettlementPost_TheTwoChainsDoNotMix(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	_, err := post(t, svc, initialTotal("order-5001-initial"))
	if err != nil {
		t.Fatalf("initial_total: %v", err)
	}

	shopResult, err := postShop(t, svc, shopOther("shop-30-withdrawal", -20_000))
	if err != nil {
		t.Fatalf("shop row: %v", err)
	}

	// The shop balance opened at 0 and leaves out the order's −120.000 estimate.
	if shopResult.ShopState.LastBalance != -20_000 {
		t.Errorf("shop last_balance = %v, want -20.000 — the order's estimate must not leak in",
			shopResult.ShopState.LastBalance)
	}

	if shopResult.Entry.OrderBalance != nil {
		t.Errorf("the shop row's order_balance = %v, want NULL — a shop row moves no order", *shopResult.Entry.OrderBalance)
	}

	// And the order's account is untouched by the shop row.
	var account settlement_service_models.OrderSettlement

	err = db.Where("order_id = ?", order).Take(&account).Error
	if err != nil {
		t.Fatalf("order_settlements row: %v", err)
	}

	if account.LastBalance != -sale {
		t.Errorf("order last_balance = %v, want %v — the shop row must not move it", account.LastBalance, -sale)
	}
}

// A shop-addressed row is idempotent on the same key, exactly as an order-addressed one is.
func TestSettlementPost_ShopAddressedIsIdempotent(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	first, err := postShop(t, svc, shopOther("shop-30-withdrawal", -20_000))
	if err != nil {
		t.Fatalf("first post: %v", err)
	}

	second, err := postShop(t, svc, shopOther("shop-30-withdrawal", -20_000))
	if err != nil {
		t.Fatalf("retry: %v", err)
	}

	if second.Created {
		t.Error("created = true on the retry — the duplicate was written a second time")
	}

	if second.Entry.ID != first.Entry.ID {
		t.Errorf("retry returned entry %d, want the original %d", second.Entry.ID, first.Entry.ID)
	}

	if second.ShopState.LastBalance != -20_000 {
		t.Errorf("shop last_balance = %v, want -20.000 — a retry must not move the account twice",
			second.ShopState.LastBalance)
	}
}

// ⚠ A KEY HELD BY ANOTHER SHOP IS A COLLISION, NOT A RETRY (#a-key-held-by-another-account-is-refused).
//
// Two shop rows both read as order 0, so comparing the order alone once let this through: the second
// post came back `created: false` carrying the FIRST shop's row, and nothing was written for its own.
// A statement imported into the right shop, after it had gone into the wrong one, read "already there"
// on every line while the money sat in the other shop.
func TestSettlementPost_RefusesAKeyHeldByAnotherShop(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	_, err := postShop(t, svc, shopOther("shop-30-withdrawal", -20_000))
	if err != nil {
		t.Fatalf("first post: %v", err)
	}

	in := shopOther("shop-30-withdrawal", -20_000)
	in.ShopID = shop + 1

	_, err = postShop(t, svc, in)
	if err == nil {
		t.Fatal("another shop's key was returned as this shop's own write")
	}

	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Errorf("code = %v, want invalid_argument", connect.CodeOf(err))
	}

	wantRefusal(t, err, "unique_id_taken")

	// Refused means NOTHING of the second shop is written — not a row, and not the account the post
	// opened on its way to the check.
	var rows int64

	err = db.
		Model(&settlement_service_models.SettlementLog{}).
		Where("shop_id = ?", shop+1).
		Count(&rows).
		Error
	if err != nil {
		t.Fatalf("count rows: %v", err)
	}

	if rows != 0 {
		t.Errorf("%d rows written for the refused shop, want 0", rows)
	}

	var accounts int64

	err = db.
		Model(&settlement_service_models.ShopSettlement{}).
		Where("shop_id = ?", shop+1).
		Count(&accounts).
		Error
	if err != nil {
		t.Fatalf("count accounts: %v", err)
	}

	if accounts != 0 {
		t.Errorf("the refused post left an account for its shop behind")
	}
}

// And across teams: the same key posted to a shop of ANOTHER team must not hand that team this team's
// row — its amount, its note, its dates.
func TestSettlementPost_RefusesAKeyHeldByAnotherTeamsShop(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	_, err := postShop(t, svc, shopOther("shop-30-withdrawal", -20_000))
	if err != nil {
		t.Fatalf("first post: %v", err)
	}

	in := shopOther("shop-30-withdrawal", -20_000)
	in.TeamID = team + 1
	in.ShopID = 40

	result, err := postShop(t, svc, in)
	if err == nil {
		t.Fatalf("another team was handed this team's row %d", result.Entry.ID)
	}

	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Errorf("code = %v, want invalid_argument", connect.CodeOf(err))
	}

	wantRefusal(t, err, "unique_id_taken")
}

// ⚠ THE GRAIN IS DECIDED BY THE TYPE, not by the caller. A sale belongs to an order: with no order
// there is no account to open, and the row would never reach the detail panel that explains it.
func TestSettlementPost_RefusesAnInitialTotalWithNoOrder(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	_, err := postShop(t, svc, settlement_v1.PostInput{
		UniqueID:       "shop-30-sale",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER,
		Change:         -sale,
	})
	if err == nil {
		t.Fatal("a sale with no order was accepted — it has no account to open")
	}

	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Errorf("code = %v, want invalid_argument", connect.CodeOf(err))
	}

	wantRefusal(t, err, "initial_needs_order")
}

// And the other direction: a repair that spans many orders must not be filed against one of them,
// where it would move that order's balance for something the marketplace never did.
func TestSettlementPost_RefusesASystemAdjustmentOnAnOrder(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	_, err := post(t, svc, settlement_v1.PostInput{
		UniqueID:       "repair-aug",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_SYSTEM_ADJUSTMENT,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
		Change:         -5_000,
	})
	if err == nil {
		t.Fatal("a system_adjustment naming an order was accepted — the repair is shop-wide")
	}

	if connect.CodeOf(err) != connect.CodeInvalidArgument {
		t.Errorf("code = %v, want invalid_argument", connect.CodeOf(err))
	}

	wantRefusal(t, err, "adjustment_is_shop_wide")
}

// A shop-addressed row belonging to another team is refused for the same reason an order-addressed one
// is: the scope proves the caller's team, never the account's.
func TestSettlementPost_RefusesAnotherTeamsShopAccount(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, primaryIs(shopPrimaryCS), nil, nil, nil)

	_, err := postShop(t, svc, shopOther("shop-30-withdrawal", -20_000))
	if err != nil {
		t.Fatalf("open: %v", err)
	}

	_, err = postShop(t, svc, settlement_v1.PostInput{
		TeamID:         team + 1,
		UniqueID:       "shop-30-intruder",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
		Change:         -1_000,
	})
	if err == nil {
		t.Fatal("another team appended to this shop's ledger")
	}

	if connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Errorf("code = %v, want permission_denied", connect.CodeOf(err))
	}
}
