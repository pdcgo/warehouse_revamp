package settlement_v1_test

import (
	"context"
	"strings"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// A LATE ORDER EVENT LANDS ON THE MOVED ACCOUNT (an-orders-shop-is-fixed-and-counted-on-the-day, backlog #217). An
// order's shop can be fixed after its cancel, so settlement may apply the fix's move BEFORE the cancel's event — which
// still names the old shop. The order's own events (the placement, the cancel) then post under the account's shop now
// when recorded moves took the account off the shop they name; the statement import and a person's post still name the
// account's shop or are refused (a-file-with-another-shops-orders-is-refused), and so is a shop it was never on.

// The cancel's moment — two hours after the placement, the same Jakarta day.
var lateCancelAt = placedAt.Add(2 * time.Hour)

// The shops a fixed order passes through after `shop` (30): `newShop` (31), then this one.
const thirdShop uint64 = 32

// cancelNaming is the order's cancel event as selling emitted it, naming `shopID` — the shop the order was in then.
func cancelNaming(shopID uint64) *eventsv1.Event {
	event := cancelledEvent(lateCancelAt)
	event.GetOrderCancelled().ShopId = shopID

	return event
}

// orderSettled is how an order's money ends: its figures per shop and type (0s dropped — a shop the move emptied
// holds nothing), and the account.
type orderSettled struct {
	sums         map[uint64]map[string]float64
	shopID       uint64
	balance      float64
	initialTotal float64
}

func settledOf(t *testing.T, db *gorm.DB) orderSettled {
	t.Helper()

	sums := map[uint64]map[string]float64{}

	for shopID, byType := range sumsByShop(t, db) {
		for settlementType, total := range byType {
			if san_money.IsZero(total) {
				continue
			}

			if sums[shopID] == nil {
				sums[shopID] = map[string]float64{}
			}

			sums[shopID][settlementType] = total
		}
	}

	state := account(t, db)

	return orderSettled{sums: sums, shopID: state.ShopID, balance: state.LastBalance, initialTotal: state.InitialTotal}
}

func sameSettled(a, b orderSettled) bool {
	if a.shopID != b.shopID || !san_money.Equal(a.balance, b.balance) || !san_money.Equal(a.initialTotal, b.initialTotal) ||
		len(a.sums) != len(b.sums) {
		return false
	}

	for shopID, byType := range a.sums {
		if len(byType) != len(b.sums[shopID]) {
			return false
		}

		for settlementType, total := range byType {
			other, ok := b.sums[shopID][settlementType]
			if !ok || !san_money.Equal(total, other) {
				return false
			}
		}
	}

	return true
}

// cancelRows are the order's cancel rows — the cancel's own, not the moving rows of its type a move posts.
func cancelRows(t *testing.T, db *gorm.DB) []settlement_service_models.SettlementLog {
	t.Helper()

	var rows []settlement_service_models.SettlementLog

	err := db.Where("order_id = ? AND unique_id LIKE 'order-cancelled:%'", order).Find(&rows).Error
	if err != nil {
		t.Fatalf("read the cancel rows: %v", err)
	}

	return rows
}

// isWrongShop is SettlementPost's errWrongShop, read off the wire's code, text and case.
func isWrongShop(err error) bool {
	return connect.CodeOf(err) == connect.CodeInvalidArgument &&
		strings.Contains(err.Error(), "this order's settlement belongs to another shop") &&
		caseOf(err) == "wrong_shop"
}

// importedFund is a statement's fund line for the order, naming `shopID`.
func importedFund(uniqueID string, shopID uint64) settlement_v1.PostInput {
	return settlement_v1.PostInput{
		ShopID: shopID, UniqueID: uniqueID, SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
		SourceType: settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: arrived,
	}
}

// THE CANCEL-AFTER-FIX RACE, BOTH ARRIVAL ORDERS: the cancel landing first and the move carrying it, or the move first
// and the late cancel (still naming the old shop) landing on the account's new shop — the same figures per shop and
// type, the same balance, the sale closed, one cancel row under the same key; and in both, a redelivered cancel finds
// its row and writes nothing.
func TestLateOrderEvent_TheCancelAfterTheFixEndsTheSameEitherOrder(t *testing.T) {
	ends := map[string]orderSettled{}
	keys := map[string]string{}

	for _, arrival := range []string{"cancel then move", "move then cancel"} {
		t.Run(arrival, func(t *testing.T) {
			db := san_testdb.DB(t)
			svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

			deliver(t, svc, placedEvent(sale))

			_, err := post(t, svc, importedFund("imp-fund-30", shop))
			if err != nil {
				t.Fatalf("the old shop's statement line: %v", err)
			}

			if arrival == "cancel then move" {
				deliver(t, svc, cancelNaming(shop))
			}

			_, err = move(svc, 77, newShop)
			if err != nil {
				t.Fatalf("move: %v", err)
			}

			if arrival == "move then cancel" {
				// Today this was errWrongShop, redelivered until it dead-lettered.
				deliver(t, svc, cancelNaming(shop))
			}

			rows := logCount(t, db)

			// Pub/Sub delivers at least once — after the move too.
			deliver(t, svc, cancelNaming(shop))

			if logCount(t, db) != rows {
				t.Fatalf("the redelivered cancel wrote %d rows", logCount(t, db)-rows)
			}

			cancels := cancelRows(t, db)
			if len(cancels) != 1 || !san_money.Equal(cancels[0].Change, sale) || cancels[0].ActorID != 43 ||
				cancels[0].OccurredOn.Format(time.DateOnly) != "2026-08-29" {
				t.Fatalf("cancel rows %+v, want one of %v by 43 on the cancel's own day", cancels, sale)
			}

			// Moved first, the late cancel is written under the account's shop now.
			if arrival == "move then cancel" && cancels[0].ShopID != newShop {
				t.Fatalf("the late cancel is under shop %d, want the account's %d", cancels[0].ShopID, newShop)
			}

			end := settledOf(t, db)
			if end.shopID != newShop || !san_money.IsZero(end.initialTotal) || len(end.sums[shop]) != 0 {
				t.Fatalf("the order ends %+v, want the account on %d, the sale closed, the old shop at 0", end, newShop)
			}

			ends[arrival] = end
			keys[arrival] = cancels[0].UniqueID
		})
	}

	if len(ends) != 2 {
		t.Fatalf("only %d arrival orders ran", len(ends))
	}

	if !sameSettled(ends["cancel then move"], ends["move then cancel"]) {
		t.Fatalf("the arrival orders end differently:\n cancel then move %+v\n move then cancel %+v",
			ends["cancel then move"], ends["move then cancel"])
	}

	if keys["cancel then move"] != keys["move then cancel"] {
		t.Fatalf("the cancel's key changed with the arrival: %q vs %q", keys["cancel then move"], keys["move then cancel"])
	}
}

// THE PLACEMENT TOO — the other order event that names a shop (openSale → PostEntry, source order): the old shop's
// statement line opened the account before the placement's event arrived, a fix moved it, and the late placement still
// naming the old shop opens the sale on the account's shop now; its redelivery finds its row.
func TestLateOrderEvent_ALatePlacementLandsToo(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	_, err := post(t, svc, importedFund("imp-first-line", shop))
	if err != nil {
		t.Fatalf("the statement line opening the account: %v", err)
	}

	_, err = move(svc, 77, newShop)
	if err != nil {
		t.Fatalf("move: %v", err)
	}

	deliver(t, svc, placedEvent(sale))

	rows := logCount(t, db)

	deliver(t, svc, placedEvent(sale))

	if logCount(t, db) != rows {
		t.Fatalf("the redelivered placement wrote %d rows", logCount(t, db)-rows)
	}

	placed := orderRows(t, db, "initial_total")
	if len(placed) != 1 || placed[0].ShopID != newShop || placed[0].UniqueID != "order-placed:5001" {
		t.Fatalf("placement rows %+v, want one under the account's shop %d, keyed as ever", placed, newShop)
	}

	end := settledOf(t, db)
	if end.shopID != newShop || !san_money.Equal(end.initialTotal, sale) || len(end.sums) != 1 ||
		!san_money.Equal(end.sums[newShop]["initial_total"], -sale) || !san_money.Equal(end.sums[newShop]["fund"], arrived) {
		t.Fatalf("the order ends %+v, want the sale open and every figure under %d", end, newShop)
	}
}

// A FIX CAN BE FIXED AGAIN: after A → B → C the cancel naming A lands on C; after A → B → A → C one naming B does too —
// the chain of moves from the named shop reaches the account's shop now.
func TestLateOrderEvent_TwoFixesLandOnTheLastShop(t *testing.T) {
	type fix struct {
		change uint64
		to     uint64
	}

	cases := []struct {
		name   string
		fixes  []fix // in the order settlement receives them
		naming uint64
	}{
		{name: "A to B to C, the cancel names A", fixes: []fix{{77, newShop}, {78, thirdShop}}, naming: shop},
		{name: "A to B to C, the cancel names B", fixes: []fix{{77, newShop}, {78, thirdShop}}, naming: newShop},
		{name: "A to B back to A to C, the cancel names B", fixes: []fix{{77, newShop}, {78, shop}, {79, thirdShop}}, naming: newShop},
		// An older fix delivered after a newer one moved nothing — its claim is no step of the chain.
		{name: "A to B to C, an overtaken fix delivered last, the cancel names A",
			fixes: []fix{{77, newShop}, {80, thirdShop}, {78, 33}}, naming: shop},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			db := san_testdb.DB(t)
			svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

			deliver(t, svc, placedEvent(sale))

			for _, f := range c.fixes {
				_, err := move(svc, f.change, f.to)
				if err != nil {
					t.Fatalf("fix %d to %d: %v", f.change, f.to, err)
				}
			}

			deliver(t, svc, cancelNaming(c.naming))

			cancels := cancelRows(t, db)
			if len(cancels) != 1 || cancels[0].ShopID != thirdShop {
				t.Fatalf("cancel rows %+v, want one under the last shop %d", cancels, thirdShop)
			}

			end := settledOf(t, db)
			if end.shopID != thirdShop || !san_money.IsZero(end.initialTotal) || !san_money.IsZero(end.balance) ||
				len(end.sums) != 1 || !san_money.Equal(end.sums[thirdShop]["initial_total"], -sale) ||
				!san_money.Equal(end.sums[thirdShop]["initial_total_cancel"], sale) {
				t.Fatalf("the order ends %+v, want everything under %d and the sale closed", end, thirdShop)
			}
		})
	}
}

// A SHOP THE ACCOUNT WAS NEVER ON is refused as ever (errWrongShop) — moved or not — and writes nothing; so is a shop
// it was on only AFTER a fix that a later fix overtook (never applied, so never left).
func TestLateOrderEvent_AShopNeverOnIsRefused(t *testing.T) {
	const neverOn uint64 = 99

	t.Run("after a move", func(t *testing.T) {
		db := san_testdb.DB(t)
		svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

		deliver(t, svc, placedEvent(sale))

		_, err := move(svc, 77, newShop)
		if err != nil {
			t.Fatalf("move: %v", err)
		}

		rows := logCount(t, db)

		err = svc.OrderSaleHandler()(context.Background(), cancelNaming(neverOn))
		if !isWrongShop(err) || logCount(t, db) != rows {
			t.Fatalf("a cancel naming a shop never held: err %v, %d new rows — want errWrongShop, none", err, logCount(t, db)-rows)
		}
	})

	t.Run("with no move", func(t *testing.T) {
		db := san_testdb.DB(t)
		svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

		deliver(t, svc, placedEvent(sale))

		err := svc.OrderSaleHandler()(context.Background(), cancelNaming(neverOn))
		if !isWrongShop(err) || len(cancelRows(t, db)) != 0 {
			t.Fatalf("a cancel naming another shop, nothing moved: err %v — want errWrongShop", err)
		}
	})

	t.Run("an overtaken fix's shop", func(t *testing.T) {
		db := san_testdb.DB(t)
		svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

		deliver(t, svc, placedEvent(sale))

		// The later fix (to 31) applied first; the older one (to 32) is a claim that moved nothing.
		_, err := move(svc, 78, newShop)
		if err != nil {
			t.Fatalf("move: %v", err)
		}

		stale, err := move(svc, 77, thirdShop)
		if err != nil || stale.Moved {
			t.Fatalf("the overtaken fix moved %v (err %v)", stale.Moved, err)
		}

		err = svc.OrderSaleHandler()(context.Background(), cancelNaming(thirdShop))
		if !isWrongShop(err) || len(cancelRows(t, db)) != 0 {
			t.Fatalf("a cancel naming a shop the account never reached: err %v — want errWrongShop", err)
		}
	})
}

// THE CHAIN MUST LEAD TO THE ACCOUNT'S SHOP: a recorded move off the named shop proves the late event only when the
// moves from it reach the shop the account is on now, each leaving where the last one arrived. Claims written by hand
// here, where no real fix could put them — a hop that ends nowhere near the account, and one followed by a move from
// another shop — are refused (errWrongShop).
func TestLateOrderEvent_AChainThatDoesNotLeadHereIsRefused(t *testing.T) {
	const strayFrom, strayTo uint64 = 98, 97

	cases := []struct {
		name     string
		strayFix uint64 // the hand-written claim's change id — before or after the real move (77)
	}{
		{name: "a stray hop after the real move, ending elsewhere", strayFix: 90},
		{name: "a stray hop before the real move, which leaves another shop", strayFix: 60},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			db := san_testdb.DB(t)
			svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

			deliver(t, svc, placedEvent(sale))

			_, err := move(svc, 77, newShop)
			if err != nil {
				t.Fatalf("move: %v", err)
			}

			err = db.Create(&settlement_service_models.OrderSettlementShopMove{
				ChangeID: c.strayFix, OrderID: order, TeamID: team, FromShopID: strayFrom, ToShopID: strayTo,
			}).Error
			if err != nil {
				t.Fatalf("the stray claim: %v", err)
			}

			err = svc.OrderSaleHandler()(context.Background(), cancelNaming(strayFrom))
			if !isWrongShop(err) || len(cancelRows(t, db)) != 0 {
				t.Fatalf("a cancel naming %d, whose moves do not lead to the account's shop: err %v — want errWrongShop",
					strayFrom, err)
			}
		})
	}
}

// NEVER FOR THE STATEMENT IMPORT NOR A PERSON'S POST: after the move, a statement line of the OLD shop's file on the
// order is refused — through the importer's own door (SettlementPost, source importer) and in-process — and so is a
// person's post naming the old shop, whatever source the request names (the wire may say `order`; only the order's own
// events land). Nothing is written.
func TestLateOrderEvent_TheStatementAndAPersonStillNameTheAccountsShop(t *testing.T) {
	db := san_testdb.DB(t)
	svc := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)

	deliver(t, svc, placedEvent(sale))

	_, err := move(svc, 77, newShop)
	if err != nil {
		t.Fatalf("move: %v", err)
	}

	rows := logCount(t, db)

	_, err = post(t, svc, importedFund("imp-old-shop-line", shop))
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
			t.Fatalf("%s naming the old shop after the move: err %v, want errWrongShop", c.name, err)
		}
	}

	if logCount(t, db) != rows {
		t.Fatalf("%d rows written by refused posts", logCount(t, db)-rows)
	}

	// The account's own shop still takes them, as ever.
	_, err = post(t, svc, importedFund("imp-new-shop-line", newShop))
	if err != nil {
		t.Fatalf("the new shop's statement line: %v", err)
	}
}
