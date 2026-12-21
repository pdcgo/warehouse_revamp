//go:build raceaudit

// Concurrency audit for the marketplace's income breakdown (the audit-sql skill) — an-order-carries-its-marketplace-
// deductions. Two writers carry it, and neither adds a lock:
//
//   - OrderDraftPush writes its three columns in the SAME UPDATE as the draft's other fields, under the FOR UPDATE it
//     already takes (and the duplicate-key retry when two pushes of a new ref insert at once) — so two pushes of one
//     draft must leave ONE push's whole set: its subtotal, its total and its lines, never two pushes' halves.
//
//   - OrderCreate from the draft copies it with the draft's DELETE … RETURNING, in the order's transaction — so a push of
//     that draft racing the create must leave the order with a whole set, one push's or the other's: the push holding
//     the row makes the delete wait and then return the pushed set; a delete first makes the push wait and find no row.
//
//     go test -tags raceaudit -count=1 -p 1 -run 'TestRace_OrderIncome|TestInterleave_OrderIncome' -v ./backend/services/selling_service/selling_v1/
package selling_v1_test

import (
	"fmt"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
)

// The race's selling team — its own, so cleaning it can never touch a row another test owns.
const raceIncomeTeam uint64 = 7_700_495

func incomeRaceHarness(t *testing.T) *san_race.Harness {
	t.Helper()

	h := san_race.New(t)

	// order_items, order_timeline_logs, order_addresses and the drafts' lines and address go by ON DELETE CASCADE;
	// shops do not, so the orders go first.
	clean := func() {
		for _, sql := range []string{
			`DELETE FROM orders WHERE team_id = ?`,
			`DELETE FROM order_drafts WHERE team_id = ?`,
			`DELETE FROM shops WHERE team_id = ?`,
			`DELETE FROM team_return_configurations WHERE team_id = ?`,
		} {
			err := h.DB().Exec(sql, raceIncomeTeam).Error
			if err != nil {
				t.Errorf("cleaning the race team: %v", err)
			}
		}
	}

	clean()
	t.Cleanup(clean)

	return h
}

// raceIncome is push n's own breakdown: a subtotal that names it, and 1 to 3 lines whose words, codes and fractional
// amounts are its own — so a stored set made of two pushes' halves cannot pass for either.
func raceIncome(n int) *sellingv1.OrderIncomeBreakdown {
	sub := float64(100_000 + n*1_000)
	sum := 0.0
	lines := []*sellingv1.OrderIncomeDeduction{}

	for k := 0; k <= n%3; k++ {
		amount := -float64(n*10+k) - 0.25
		sum += amount
		lines = append(lines, &sellingv1.OrderIncomeDeduction{
			Name: fmt.Sprintf("Biaya %d-%d", n, k), Code: fmt.Sprintf("C_%d_%d", n, k), Amount: amount,
		})
	}

	return &sellingv1.OrderIncomeBreakdown{SubTotal: sub, Deductions: lines, Total: sub + sum}
}

// wantWholeRaceIncome fails unless the row holds exactly ONE of the sent sets, whole; it answers which.
func wantWholeRaceIncome(t *testing.T, db *gorm.DB, table string, id uint64, sent []int) int {
	t.Helper()

	has, sub, total, lines := storedIncome(t, db, table, id)
	if !has {
		t.Fatalf("%s %d holds no breakdown, want one of pushes %v", table, id, sent)
	}

	for _, n := range sent {
		b := raceIncome(n)
		if san_money.Equal(sub, b.GetSubTotal()) && san_money.Equal(total, b.GetTotal()) && sameLines(lines, protoLines(b)) {
			return n
		}
	}

	t.Fatalf("%s %d holds %v / %v / %v — no push sent that whole set (pushes %v): a mix", table, id, sub, lines, total, sent)

	return -1
}

func raceIncomePush(svc *selling_v1.Service, ref string, n int) error {
	msg := incomeScrape(ref, raceIncome(n))
	msg.TeamId = raceIncomeTeam

	_, err := svc.OrderDraftPush(asUser(draftPusher), connect.NewRequest(msg))

	return err
}

func raceDraftID(t *testing.T, db *gorm.DB, ref string) uint64 {
	t.Helper()

	var ids []uint64

	err := db.
		Raw(`SELECT id FROM order_drafts WHERE team_id = ? AND external_id = ?`, raceIncomeTeam, ref).
		Scan(&ids).
		Error
	if err != nil {
		t.Fatalf("read draft %s: %v", ref, err)
	}

	if len(ids) != 1 {
		t.Fatalf("%s: %d drafts, want exactly 1", ref, len(ids))
	}

	return ids[0]
}

// Eight pushes of one draft at once, each with its own breakdown, × 10 rounds — even rounds a NEW ref (one creates, the
// others lose the insert and retry into the merge), odd rounds a draft that already exists (eight merges queue on its
// lock). Every push lands, there is one draft, and its breakdown is ONE push's whole set.
func TestRace_OrderIncome_TwoPushesStoreOneWholeSet(t *testing.T) {
	h := incomeRaceHarness(t)
	svc := newService(t, h.DB())

	const pushes = 8

	for round := range 10 {
		ref := fmt.Sprintf("SHP-INC-%d", round)

		if round%2 == 1 {
			err := raceIncomePush(svc, ref, 99)
			if err != nil {
				t.Fatalf("round %d seed push: %v", round, err)
			}
		}

		sent := make([]int, 0, pushes)
		for i := range pushes {
			sent = append(sent, round*pushes+i)
		}

		res := h.Race(t, pushes, func(i int) error {
			return raceIncomePush(svc, ref, sent[i])
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() > 0 {
			t.Fatalf("round %d: %d pushes failed — deadlocks %d", round, res.Failed(), res.Count(san_race.Deadlock))
		}

		wantWholeRaceIncome(t, h.DB(), "order_drafts", raceDraftID(t, h.DB(), ref), sent)
	}
}

// raceReadyDraft is a draft of the race team pushed with breakdown n and finished by its person, ready for Create.
func raceReadyDraft(t *testing.T, svc *selling_v1.Service, db *gorm.DB, shopID uint64, ref string, n int) uint64 {
	t.Helper()

	err := raceIncomePush(svc, ref, n)
	if err != nil {
		t.Fatalf("seed push %s: %v", ref, err)
	}

	draftID := raceDraftID(t, db, ref)

	updateDraft(t, svc, draftPusher, &sellingv1.OrderDraftUpdateRequest{
		TeamId: raceIncomeTeam, DraftId: draftID, ShopId: u64(shopID), WarehouseId: u64(testWarehouse),
		CustomerName: str("Budi"), PlatformCreatedAtUnix: i64(testPlatformDate), PlatformTotal: f64(testPlatformTotal),
	})

	return draftID
}

// raceCreate is the draft page's Create over a draft — the request built from its page read beforehand.
func raceCreate(svc *selling_v1.Service, page *sellingv1.OrderDraft, shopID uint64) (*sellingv1.Order, error) {
	res, err := svc.OrderCreate(asUser(draftPusher), connect.NewRequest(&sellingv1.OrderCreateRequest{
		ShipmentChannelId: testShipmentChannel, IdempotencyKey: newOrderKey(),
		TeamId: raceIncomeTeam, ShopId: shopID, WarehouseId: testWarehouse, CustomerName: "Budi",
		PlatformCreatedAtUnix: testPlatformDate, PlatformTotal: testPlatformTotal,
		OrderExternalRefId: page.GetExternalId(), Items: mappedItems(page), OrderDraftId: page.GetId(),
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg.GetOrder(), nil
}

// Create from a draft racing a push of that draft, × 20 rounds: the order lands, and its breakdown is WHOLE — the
// draft's first set or the racing push's, never a mix — in its row and in the create's answer.
func TestRace_OrderIncome_CreateRacingAPushKeepsAWholeSet(t *testing.T) {
	h := incomeRaceHarness(t)
	svc := newService(t, h.DB())
	shop := insertShop(t, h.DB(), raceIncomeTeam, "Race Income", "RI-1", "shopee")

	kept := map[int]int{}

	for round := range 20 {
		ref := fmt.Sprintf("SHP-INC-C-%d", round)
		first, racing := round*2, round*2+1

		draftID := raceReadyDraft(t, svc, h.DB(), shop, ref, first)

		page, err := draftDetail(t, svc, draftPusher, raceIncomeTeam, draftID)
		if err != nil {
			t.Fatalf("round %d page read: %v", round, err)
		}

		var order *sellingv1.Order

		res := h.Race(t, 2, func(i int) error {
			if i == 1 {
				return raceIncomePush(svc, ref, racing)
			}

			placed, createErr := raceCreate(svc, page, shop)
			order = placed

			return createErr
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() > 0 {
			t.Fatalf("round %d: %d calls failed — deadlocks %d", round, res.Failed(), res.Count(san_race.Deadlock))
		}

		n := wantWholeRaceIncome(t, h.DB(), "orders", order.GetId(), []int{first, racing})
		kept[n-round*2]++

		b := raceIncome(n)
		if !san_money.Equal(order.GetIncomeBreakdown().GetSubTotal(), b.GetSubTotal()) ||
			!sameLines(protoLines(order.GetIncomeBreakdown()), protoLines(b)) {
			t.Fatalf("round %d: the create answered %v, the row holds push %d's set", round, order.GetIncomeBreakdown(), n)
		}
	}

	t.Logf("the order kept the draft's first set %d times, the racing push's %d times", kept[0], kept[1])
}

// THE PROOF THE ORDER TAKES THE ROW AS IT STANDS WHEN DELETED, both ways round. A's push holds the draft FOR UPDATE with
// a new set and has not committed: B's Create must wait at its DELETE, then RETURN A's set — the newest. Reversed: B's
// Create deletes first and holds the row; A's push waits, finds no draft and makes a new one; the order keeps the set
// the deleted row held.
func TestInterleave_OrderIncome_TheCreateTakesTheRowAsItStandsWhenDeleted(t *testing.T) {
	h := incomeRaceHarness(t)
	svc := newService(t, h.DB())
	shop := insertShop(t, h.DB(), raceIncomeTeam, "Race Income", "RI-2", "shopee")

	// The push first, the create waiting on it.
	draftID := raceReadyDraft(t, svc, h.DB(), shop, "SHP-INC-I-1", 1)

	page, err := draftDetail(t, svc, draftPusher, raceIncomeTeam, draftID)
	if err != nil {
		t.Fatalf("page read: %v", err)
	}

	var order *sellingv1.Order

	const create = "B creates the order from the draft"

	sched := h.Interleave(t,
		san_race.Do("A", "A re-pushes the draft with a new set — FOR UPDATE holds it", func(tx *gorm.DB) error {
			return raceIncomePush(newService(t, tx), "SHP-INC-I-1", 2)
		}),
		san_race.Block("B", create, func(tx *gorm.DB) error {
			placed, createErr := raceCreate(newService(t, tx), page, shop)
			order = placed

			return createErr
		}),
		san_race.Commit("A"),
		san_race.Commit("B"),
	)
	sched.Report(t)

	step := sched.Get(create)
	if !step.Blocked || !step.Released || step.Err != nil {
		t.Fatalf("B's create: blocked=%v released=%v err=%v — want it to wait on the push, then land",
			step.Blocked, step.Released, step.Err)
	}

	if n := wantWholeRaceIncome(t, h.DB(), "orders", order.GetId(), []int{1, 2}); n != 2 {
		t.Fatalf("the order kept push %d's set — want the newest, 2, pushed while the create waited", n)
	}

	// The create first, the push waiting on it.
	draftID = raceReadyDraft(t, svc, h.DB(), shop, "SHP-INC-I-3", 3)

	page, err = draftDetail(t, svc, draftPusher, raceIncomeTeam, draftID)
	if err != nil {
		t.Fatalf("page read: %v", err)
	}

	const repush = "A re-pushes the draft while the create holds it"

	sched = h.Interleave(t,
		san_race.Do("B", "B creates the order — its DELETE holds the draft", func(tx *gorm.DB) error {
			placed, createErr := raceCreate(newService(t, tx), page, shop)
			order = placed

			return createErr
		}),
		san_race.Block("A", repush, func(tx *gorm.DB) error {
			return raceIncomePush(newService(t, tx), "SHP-INC-I-3", 4)
		}),
		san_race.Commit("B"),
		san_race.Commit("A"),
	)
	sched.Report(t)

	step = sched.Get(repush)
	if !step.Blocked || !step.Released || step.Err != nil {
		t.Fatalf("A's push: blocked=%v released=%v err=%v — want it to wait on the create, then land",
			step.Blocked, step.Released, step.Err)
	}

	if n := wantWholeRaceIncome(t, h.DB(), "orders", order.GetId(), []int{3, 4}); n != 3 {
		t.Fatalf("the order kept push %d's set — want the deleted row's, 3", n)
	}

	wantWholeRaceIncome(t, h.DB(), "order_drafts", raceDraftID(t, h.DB(), "SHP-INC-I-3"), []int{4})
}
