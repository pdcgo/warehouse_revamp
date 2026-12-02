package settlement_v1_test

import (
	"context"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// A FIX THAT COMES BEFORE THE ACCOUNT IS KEPT (an-orders-shop-is-fixed-and-counted-on-the-day, backlog #222). Every fix
// settlement receives is kept with the order's own move as selling made it (from → to); the order event that OPENS the
// account opens it under the shop the latest fix filed the order in; and an order event (placement, cancel) naming any
// shop the order was in before a fix lands on the account's shop — whichever order the fixes and the events arrive in.
// The statement import and a person's post are unchanged (a-file-with-another-shops-orders-is-refused).

// fixShop is one fix of the order's shop as selling made it and publishes it — the shop it left and the one it filed
// the order under.
func fixShop(svc *settlement_v1.Service, changeID, from, to uint64) (settlement_v1.ShopMoveResult, error) {
	return svc.MoveOrderShop(context.Background(), settlement_v1.ShopMoveInput{
		TeamID: team, OrderID: order, FromShopID: from, ToShopID: to, ChangeID: changeID, OccurredOn: "2026-11-18",
		ActorID: 9,
	})
}

// shopFix is a fix in the order settlement receives it.
type shopFix struct {
	change   uint64
	from, to uint64
}

func applyFixes(t *testing.T, svc *settlement_v1.Service, fixes []shopFix) {
	t.Helper()

	for _, f := range fixes {
		_, err := fixShop(svc, f.change, f.from, f.to)
		if err != nil {
			t.Fatalf("fix %d (%d → %d): %v", f.change, f.from, f.to, err)
		}
	}
}

// claimsOf are the order's claims, in fix order.
func claimsOf(t *testing.T, db *gorm.DB) []settlement_service_models.OrderSettlementShopMove {
	t.Helper()

	var claims []settlement_service_models.OrderSettlementShopMove

	err := db.Where("order_id = ?", order).Order("change_id").Find(&claims).Error
	if err != nil {
		t.Fatalf("read the claims: %v", err)
	}

	return claims
}

// movingRows counts the rows a move posted for the order.
func movingRows(t *testing.T, db *gorm.DB) int64 {
	t.Helper()

	var n int64

	err := db.Model(&settlement_service_models.SettlementLog{}).
		Where("order_id = ? AND unique_id LIKE 'order-shop-moved:%'", order).
		Count(&n).
		Error
	if err != nil {
		t.Fatalf("count the moving rows: %v", err)
	}

	return n
}

// hasAccount is whether the order's account exists.
func hasAccount(t *testing.T, db *gorm.DB) bool {
	t.Helper()

	var n int64

	err := db.Model(&settlement_service_models.OrderSettlement{}).Where("order_id = ?", order).Count(&n).Error
	if err != nil {
		t.Fatalf("count the account: %v", err)
	}

	return n == 1
}

// THE TESTER'S CASE (a): the fix A → B reaches settlement before the placement. It is kept — the order's move on its
// claim, nothing moved — and the placement, still naming A, opens the account under B: the sale under B on the
// placement's own day, by the person who placed it, no moving rows; its redelivery writes nothing. B's statement then
// imports, A's is refused, and the cancel (emitted before the fix, naming A) lands on B.
func TestFixBeforeAccount_ThePlacementOpensUnderTheFixedShop(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	kept, err := fixShop(svc, 77, shop, newShop)
	if err != nil || kept.Moved || logCount(t, db) != 0 {
		t.Fatalf("the fix with no account: moved %v, err %v, %d rows — want kept, nothing moved", kept.Moved, err,
			logCount(t, db))
	}

	claims := claimsOf(t, db)
	if len(claims) != 1 || claims[0].OrderFromShopID != shop || claims[0].OrderToShopID != newShop ||
		claims[0].FromShopID != 0 || claims[0].ToShopID != 0 {
		t.Fatalf("claims %+v, want the order's move %d → %d kept and the account's 0 → 0", claims, shop, newShop)
	}

	// Today this opened the account under A for good.
	deliver(t, svc, placedEvent(sale))

	rows := logCount(t, db)

	deliver(t, svc, placedEvent(sale))

	if logCount(t, db) != rows {
		t.Fatalf("the redelivered placement wrote %d rows", logCount(t, db)-rows)
	}

	placed := orderRows(t, db, "initial_total")
	if len(placed) != 1 || placed[0].ShopID != newShop || placed[0].UniqueID != "order-placed:5001" ||
		placed[0].ActorID != 42 || placed[0].OccurredOn.Format(time.DateOnly) != "2026-08-29" {
		t.Fatalf("placement rows %+v, want one under %d, keyed as ever, by 42 on the placement's day", placed, newShop)
	}

	state := account(t, db)
	if state.ShopID != newShop || state.CreatedByUserID != 42 || !san_money.Equal(state.InitialTotal, sale) ||
		!san_money.Equal(state.LastBalance, -sale) {
		t.Fatalf("the account %+v, want it opened under %d by 42 with the sale open", state, newShop)
	}

	if movingRows(t, db) != 0 {
		t.Fatalf("%d moving rows — the account opened where the order is, nothing should move", movingRows(t, db))
	}

	_, err = post(t, svc, importedFund("imp-new-shop", newShop))
	if err != nil {
		t.Fatalf("the fixed shop's statement line: %v", err)
	}

	_, err = post(t, svc, importedFund("imp-old-shop", shop))
	if !isWrongShop(err) {
		t.Fatalf("the old shop's statement line: err %v, want errWrongShop", err)
	}

	deliver(t, svc, cancelNaming(shop))

	cancels := cancelRows(t, db)
	if len(cancels) != 1 || cancels[0].ShopID != newShop || !san_money.Equal(cancels[0].Change, sale) {
		t.Fatalf("cancel rows %+v, want one of %v under %d", cancels, sale, newShop)
	}

	end := settledOf(t, db)
	if end.shopID != newShop || !san_money.IsZero(end.initialTotal) || len(end.sums) != 1 ||
		!san_money.Equal(end.sums[newShop]["initial_total"], -sale) ||
		!san_money.Equal(end.sums[newShop]["initial_total_cancel"], sale) ||
		!san_money.Equal(end.sums[newShop]["fund"], arrived) ||
		!san_money.Equal(end.balance, arrived) {
		t.Fatalf("the order ends %+v, want every figure under %d and the sale closed", end, newShop)
	}
}

// TWO FIXES BEFORE THE PLACEMENT, IN EITHER DELIVERY ORDER: the account opens under the LATEST fix's shop (the larger
// change id), and a cancel emitted between the fixes (naming B) lands there too. Both orders end the same.
func TestFixBeforeAccount_TwoFixesOpenUnderTheLast(t *testing.T) {
	inOrder := []shopFix{{77, shop, newShop}, {78, newShop, thirdShop}}
	reversed := []shopFix{{78, newShop, thirdShop}, {77, shop, newShop}}

	ends := map[string]orderSettled{}

	for name, fixes := range map[string][]shopFix{"in order": inOrder, "the later fix first": reversed} {
		t.Run(name, func(t *testing.T) {
			db := san_testdb.DB(t)
			svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

			applyFixes(t, svc, fixes)

			deliver(t, svc, placedEvent(sale))

			placed := orderRows(t, db, "initial_total")
			if len(placed) != 1 || placed[0].ShopID != thirdShop || account(t, db).ShopID != thirdShop {
				t.Fatalf("placement rows %+v, account on %d — want the sale opened under the last fix's %d", placed,
					account(t, db).ShopID, thirdShop)
			}

			deliver(t, svc, cancelNaming(newShop))

			cancels := cancelRows(t, db)
			if len(cancels) != 1 || cancels[0].ShopID != thirdShop {
				t.Fatalf("cancel rows %+v, want one under %d", cancels, thirdShop)
			}

			end := settledOf(t, db)
			if end.shopID != thirdShop || len(end.sums) != 1 || !san_money.IsZero(end.balance) ||
				!san_money.Equal(end.sums[thirdShop]["initial_total"], -sale) {
				t.Fatalf("the order ends %+v, want everything under %d and the sale closed", end, thirdShop)
			}

			ends[name] = end
		})
	}

	if len(ends) != 2 || !sameSettled(ends["in order"], ends["the later fix first"]) {
		t.Fatalf("the delivery orders end differently: %+v", ends)
	}
}

// THE CODE-READING CASE (b): the account is on A; fix 2 (B → C) is delivered before fix 1 (A → B), so the account moves
// A → C on fix 2 and fix 1 is overtaken. A cancel emitted between the fixes names B — a shop the account was never on,
// but the order was, before fix 2 — and lands on C; one naming A lands too. Each ends exactly as when the fixes come in
// order.
func TestLateOrderEvent_OutOfOrderFixesAndACancelBetweenThem(t *testing.T) {
	inOrder := []shopFix{{10, shop, newShop}, {11, newShop, thirdShop}}
	reversed := []shopFix{{11, newShop, thirdShop}, {10, shop, newShop}}

	for _, naming := range []uint64{newShop, shop} {
		ends := map[string]orderSettled{}

		for name, fixes := range map[string][]shopFix{"in order": inOrder, "the later fix first": reversed} {
			t.Run(fmt.Sprintf("%s, the cancel names %d", name, naming), func(t *testing.T) {
				db := san_testdb.DB(t)
				svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

				deliver(t, svc, placedEvent(sale))
				applyFixes(t, svc, fixes)

				// Today, with the later fix first and the cancel naming B: errWrongShop, redelivered until it
				// dead-lettered.
				err := svc.OrderSaleHandler()(context.Background(), cancelNaming(naming))
				if err != nil {
					t.Fatalf("the cancel naming %d: %v", naming, err)
				}

				cancels := cancelRows(t, db)
				if len(cancels) != 1 || cancels[0].ShopID != thirdShop {
					t.Fatalf("cancel rows %+v, want one under the account's %d", cancels, thirdShop)
				}

				end := settledOf(t, db)
				if end.shopID != thirdShop || !san_money.IsZero(end.initialTotal) || !san_money.IsZero(end.balance) ||
					len(end.sums) != 1 || !san_money.Equal(end.sums[thirdShop]["initial_total_cancel"], sale) {
					t.Fatalf("the order ends %+v, want everything under %d and the sale closed", end, thirdShop)
				}

				ends[name] = end
			})
		}

		if len(ends) != 2 || !sameSettled(ends["in order"], ends["the later fix first"]) {
			t.Fatalf("the cancel naming %d: the delivery orders end differently: %+v", naming, ends)
		}
	}
}

// A SHOP THE ORDER WAS NEVER IN is refused as ever (errWrongShop) and writes nothing — after an account opened under a
// fix, and after out-of-order fixes. A PLACEMENT naming a shop no recorded fix left (fix 1 not yet delivered) is
// refused too, and the account it would have opened rolls back with it: redelivered once fix 1 is in, it opens under
// the last fix's shop.
func TestFixBeforeAccount_AShopTheOrderWasNeverInIsRefused(t *testing.T) {
	const neverIn uint64 = 99

	t.Run("after the account opened under the fix", func(t *testing.T) {
		db := san_testdb.DB(t)
		svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

		applyFixes(t, svc, []shopFix{{77, shop, newShop}})
		deliver(t, svc, placedEvent(sale))

		rows := logCount(t, db)

		err := svc.OrderSaleHandler()(context.Background(), cancelNaming(neverIn))
		if !isWrongShop(err) || logCount(t, db) != rows {
			t.Fatalf("a cancel naming a shop never held: err %v, %d new rows — want errWrongShop, none", err,
				logCount(t, db)-rows)
		}
	})

	t.Run("after out-of-order fixes", func(t *testing.T) {
		db := san_testdb.DB(t)
		svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

		deliver(t, svc, placedEvent(sale))
		applyFixes(t, svc, []shopFix{{11, newShop, thirdShop}, {10, shop, newShop}})

		err := svc.OrderSaleHandler()(context.Background(), cancelNaming(neverIn))
		if !isWrongShop(err) || len(cancelRows(t, db)) != 0 {
			t.Fatalf("a cancel naming a shop never held: err %v — want errWrongShop", err)
		}
	})

	t.Run("a placement before the fix that left its shop", func(t *testing.T) {
		db := san_testdb.DB(t)
		svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

		applyFixes(t, svc, []shopFix{{11, newShop, thirdShop}})

		err := svc.OrderSaleHandler()(context.Background(), placedEvent(sale))
		if !isWrongShop(err) || hasAccount(t, db) || logCount(t, db) != 0 {
			t.Fatalf("the placement naming %d, no fix leaving it yet: err %v, account %v, %d rows — want errWrongShop "+
				"and nothing opened", shop, err, hasAccount(t, db), logCount(t, db))
		}

		applyFixes(t, svc, []shopFix{{10, shop, newShop}})
		deliver(t, svc, placedEvent(sale))

		placed := orderRows(t, db, "initial_total")
		if len(placed) != 1 || placed[0].ShopID != thirdShop || account(t, db).ShopID != thirdShop {
			t.Fatalf("placement rows %+v — want the redelivery opened under %d", placed, thirdShop)
		}
	})
}

// NEVER FOR THE STATEMENT IMPORT NOR A PERSON'S POST. A line or a person's post that OPENS the account opens it under the
// shop it names, a recorded fix notwithstanding; and once an order event opened it under the fixed shop, the old shop's
// line — through the importer's door and in-process — and a person's post naming it, whatever source the request
// names, are refused, writing nothing.
func TestFixBeforeAccount_TheStatementAndAPersonAreUnchanged(t *testing.T) {
	t.Run("an import line opens the account under the shop it names", func(t *testing.T) {
		db := san_testdb.DB(t)
		svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

		applyFixes(t, svc, []shopFix{{77, shop, newShop}})

		_, err := post(t, svc, importedFund("imp-first-line", shop))
		if err != nil || account(t, db).ShopID != shop {
			t.Fatalf("the statement line opening the account: err %v — want it opened under the shop it names, %d", err,
				shop)
		}

		// Only the order event whose insert CREATED the account files it under the latest fix: the placement after
		// the line finds the account open and posts on it as ever.
		deliver(t, svc, placedEvent(sale))

		placed := orderRows(t, db, "initial_total")
		if len(placed) != 1 || placed[0].ShopID != shop || account(t, db).ShopID != shop {
			t.Fatalf("placement rows %+v, account on %d — want the open account left on %d", placed,
				account(t, db).ShopID, shop)
		}
	})

	t.Run("a person's post opens the account under the shop it names", func(t *testing.T) {
		db := san_testdb.DB(t)
		svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

		applyFixes(t, svc, []shopFix{{77, shop, newShop}})

		_, err := svc.SettlementPost(context.Background(), connect.NewRequest(&settlementv1.SettlementPostRequest{
			TeamId: team, OrderId: order, ShopId: shop, UniqueId: "person-first",
			SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER,
			SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER, Change: 1_000, OccurredOn: "2026-11-19",
		}))
		if err != nil || account(t, db).ShopID != shop {
			t.Fatalf("a person's post opening the account: err %v — want it opened under the shop it names, %d", err,
				shop)
		}
	})

	t.Run("the old shop is refused once the account opened under the fix", func(t *testing.T) {
		db := san_testdb.DB(t)
		svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

		applyFixes(t, svc, []shopFix{{77, shop, newShop}})
		deliver(t, svc, placedEvent(sale))

		rows := logCount(t, db)

		_, err := post(t, svc, importedFund("imp-old-shop-line", shop))
		if !isWrongShop(err) {
			t.Fatalf("the old shop's statement line, in-process: err %v, want errWrongShop", err)
		}

		wire := []struct {
			name           string
			settlementType settlementv1.SettlementType
			source         settlementv1.SourceType
		}{
			{"the import", settlementv1.SettlementType_SETTLEMENT_TYPE_FUND, settlementv1.SourceType_SOURCE_TYPE_IMPORTER},
			{"a person", settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER, settlementv1.SourceType_SOURCE_TYPE_MANUAL},
			{"a person sending source order", settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER, settlementv1.SourceType_SOURCE_TYPE_ORDER},
			{"a person sending the cancel", settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL_CANCEL, settlementv1.SourceType_SOURCE_TYPE_ORDER},
		}

		for _, c := range wire {
			_, err = svc.SettlementPost(context.Background(), connect.NewRequest(&settlementv1.SettlementPostRequest{
				TeamId: team, OrderId: order, ShopId: shop, UniqueId: "wire-old-shop-" + c.name,
				SettlementType: c.settlementType, SourceType: c.source, Change: 1_000, OccurredOn: "2026-11-19",
			}))
			if !isWrongShop(err) {
				t.Fatalf("%s naming the old shop: err %v, want errWrongShop", c.name, err)
			}
		}

		if logCount(t, db) != rows {
			t.Fatalf("%d rows written by refused posts", logCount(t, db)-rows)
		}
	})
}

// THE PUSH HANDLER KEEPS SELLING'S MOVE: OrderShopChanged's from and to land on the claim with no account yet, and the
// placement delivered after it opens the account under the fix's shop — the two subscriptions, in the order the tester
// met them. A fix sent with no from (0) on an opened account keeps the account's shop as the shop the order left.
func TestOrderShopHandler_KeepsTheOrdersMove(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	err := svc.OrderShopHandler()(context.Background(), &eventsv1.Event{
		EventId:    "order-shop-changed:77",
		OccurredAt: timestamppb.New(time.Date(2026, 11, 18, 9, 0, 0, 0, time.UTC)),
		Message: &eventsv1.Event_OrderShopChanged{OrderShopChanged: &eventsv1.OrderShopChanged{
			TeamId: team, OrderId: order, FromShopId: shop, ToShopId: newShop, ChangeId: 77, ActorId: 9,
		}},
	})
	if err != nil {
		t.Fatalf("the fix's event: %v", err)
	}

	claims := claimsOf(t, db)
	if len(claims) != 1 || claims[0].OrderFromShopID != shop || claims[0].OrderToShopID != newShop {
		t.Fatalf("claims %+v, want selling's move %d → %d kept", claims, shop, newShop)
	}

	deliver(t, svc, placedEvent(sale))

	if account(t, db).ShopID != newShop {
		t.Fatalf("the account opened under %d, want the fix's %d", account(t, db).ShopID, newShop)
	}

	_, err = move(svc, 78, thirdShop)
	if err != nil {
		t.Fatalf("the fix with no from: %v", err)
	}

	claims = claimsOf(t, db)
	if len(claims) != 2 || claims[1].OrderFromShopID != newShop || claims[1].OrderToShopID != thirdShop ||
		claims[1].FromShopID != newShop || claims[1].ToShopID != thirdShop {
		t.Fatalf("claims %+v, want the from-less fix kept as the account's %d → %d", claims, newShop, thirdShop)
	}
}
