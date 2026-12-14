package main

import (
	"context"
	"fmt"
	"strings"
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	fam "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
)

// THE WAREHOUSE TRANSFER'S `integration` ACCEPTANCE GIVENS — docs/acceptances/inventory/warehouse_transfer.md (backlog
// #196): the shipping cost on the paying account (financial_account's listener on WarehouseTransferCreated / Updated /
// Cancelled — a-transfers-shipping-posts-as-an-expense) and the courier's charge at the receiving door on Team Balance
// (liability's listener on WarehouseTransferAccepted). Their `unittest` givens are inventory's own:
// backend/services/inventory_service/inventory_v1/warehouse_transfer_acceptance_test.go.
//
// On restock_acceptance_test.go's world (raiSeed: inventory, financial_account, liability and supplier on one server
// behind the validator and the REAL access interceptor; every event pushed to its real subscription route), one test per
// id, one subtest per role the given names, each from a fresh seed. The seed: Product 1 5 on Rack 1 of Warehouse 1 at
// Rp 10.000 (Selling 1's restock, accepted); Rack 3 in Warehouse 2; Account 1 Rp 1.000.000 and Account 3 Rp 500.000.

var wtiOpenings = map[string]float64{"Account 1": 1_000_000, "Account 3": 500_000}

// wtiStocked is the given's stock: Product 1 5 on Rack 1 of Warehouse 1 at Rp 10.000, delivered — paid from Account 2,
// so Account 1 stays at the given's Rp 1.000.000.
func (w *raiWorld) wtiStocked(t *testing.T) {
	t.Helper()

	req := w.raiCreateReq(0, raiLine{raiProduct1, 5, raiSupplier1})
	req.FinanceAccountId = w.account["Account 2"]

	created, err := w.inventory.RestockRequestCreate(raiOwnerCtx(raiSelling1), connect.NewRequest(req))
	if err == nil {
		_, err = w.inventory.RestockRequestAccept(raiOwnerCtx(raiWarehouse1), connect.NewRequest(w.acceptReq(created.Msg.GetRequest(), -1, 0)))
	}

	if err != nil {
		t.Fatalf("stock Product 1: %v", err)
	}

	w.deliver(t)
}

// wtiCreateReq is Selling 1's transfer of 2 of Product 1 from Warehouse 1 to Warehouse 2, shipping `cost` from `account`.
func (w *raiWorld) wtiCreateReq(cost float64, account string) *inventoryv1.WarehouseTransferCreateRequest {
	return &inventoryv1.WarehouseTransferCreateRequest{
		TeamId: raiSelling1, FromWarehouseId: raiWarehouse1, ToWarehouseId: raiWarehouse2,
		Lines:        []*inventoryv1.WarehouseTransferLine{{ProductId: raiProduct1, Count: 2}},
		ShipmentCost: cost, FinanceAccountId: w.account[account],
	}
}

// wtiCreated is the given's transfer, created by Selling 1's owner and delivered — processed by Warehouse 1 when
// `processed`.
func (w *raiWorld) wtiCreated(t *testing.T, cost float64, processed bool) *inventoryv1.WarehouseTransfer {
	t.Helper()

	account := "Account 1"
	if cost == 0 {
		account = ""
	}

	res, err := w.inventory.WarehouseTransferCreate(raiOwnerCtx(raiSelling1), connect.NewRequest(w.wtiCreateReq(cost, account)))
	if err != nil {
		t.Fatalf("create the transfer: %v", err)
	}

	tr := res.Msg.GetTransfer()

	if processed {
		_, err = w.inventory.WarehouseTransferProcess(raiOwnerCtx(raiWarehouse1), connect.NewRequest(&inventoryv1.WarehouseTransferProcessRequest{
			TeamId: raiWarehouse1, TransferId: tr.GetId(),
		}))
		if err != nil {
			t.Fatalf("process: %v", err)
		}
	}

	w.deliver(t)

	return tr
}

// wtiShippingRows is an account's rows of the transfer's shipping — `expense` rows naming it.
func (w *raiWorld) wtiShippingRows(t *testing.T, account string, transfer uint64) []fam.FinancialAccountLog {
	t.Helper()

	var out []fam.FinancialAccountLog
	for _, row := range w.history(t, account, fam.ChangeExpense) {
		if strings.Contains(row.Description, fmt.Sprintf("Warehouse transfer #%d", transfer)) {
			out = append(out, row)
		}
	}

	return out
}

// wtiUpdate is the role's WarehouseTransferUpdate, delivered.
func (w *raiWorld) wtiUpdate(t *testing.T, transfer uint64, cost float64, account string) {
	t.Helper()

	_, err := w.transferC.WarehouseTransferUpdate(context.Background(), raiAs(t, w, w.person, &inventoryv1.WarehouseTransferUpdateRequest{
		TeamId: raiSelling1, TransferId: transfer, ShipmentCost: cost, FinanceAccountId: w.account[account],
	}))
	raiOK(t, w, "WarehouseTransferUpdate", err)

	w.deliver(t)
}

// 4 — selling:owner selling:admin selling:cs move 2 of Product 1 (5 on Rack 1 at Rp 10.000) from Warehouse 1 to
// Warehouse 2, shipping cost Rp 20.000 paid from Account 1 (Rp 1.000.000), call WarehouseTransferCreate → Account 1
// decreases by shipping cost · recorded in Account 1's history as expense, naming the transfer · recorded in finance
// analytic metric.
func TestWarehouseTransferAcceptance_4_TheShippingCostLeavesTheAccount(t *testing.T) {
	raiEach(t, raiSelling1, raiSellingAll, wtiOpenings, func(t *testing.T, w *raiWorld) {
		w.wtiStocked(t)
		expenseBefore := w.metric(t, "Account 1").GetExpense()

		res, err := w.transferC.WarehouseTransferCreate(context.Background(), raiAs(t, w, w.person, w.wtiCreateReq(20_000, "Account 1")))
		raiOK(t, w, "WarehouseTransferCreate", err)

		w.deliver(t)

		raiWant(t, "Account 1 decreases by shipping cost", w.balance(t, "Account 1"), 980_000)

		rows := w.wtiShippingRows(t, "Account 1", res.Msg.GetTransfer().GetId())
		if len(rows) != 1 || rows[0].Change != -20_000 {
			t.Errorf("Account 1's expense rows naming the transfer %+v — want one of −20000", rows)
		}

		raiWant(t, "recorded in finance analytic metric (today's expense on Account 1)", w.metric(t, "Account 1").GetExpense()-expenseBefore, -20_000)
	})
}

// 8 — selling:owner selling:admin selling:cs record the shipping cost, status process, no shipping cost yet, Rp 20.000
// typed, paid from Account 1 (Rp 1.000.000), call WarehouseTransferUpdate → Account 1 decreases by shipping cost ·
// recorded in Account 1's history · recorded in finance analytic metric.
func TestWarehouseTransferAcceptance_8_TheCostTypedLaterLeavesTheAccount(t *testing.T) {
	raiEach(t, raiSelling1, raiSellingAll, wtiOpenings, func(t *testing.T, w *raiWorld) {
		w.wtiStocked(t)
		tr := w.wtiCreated(t, 0, true)
		expenseBefore := w.metric(t, "Account 1").GetExpense()

		w.wtiUpdate(t, tr.GetId(), 20_000, "Account 1")

		raiWant(t, "Account 1 decreases by shipping cost", w.balance(t, "Account 1"), 980_000)

		rows := w.wtiShippingRows(t, "Account 1", tr.GetId())
		if len(rows) != 1 || rows[0].Change != -20_000 {
			t.Errorf("Account 1's rows naming the transfer %+v — want one of −20000", rows)
		}

		raiWant(t, "recorded in finance analytic metric (today's expense on Account 1)", w.metric(t, "Account 1").GetExpense()-expenseBefore, -20_000)
	})
}

// 9 — status process, shipping cost changed from Rp 20.000 to Rp 25.000, same account Account 1, call
// WarehouseTransferUpdate → Account 1 decreases by the difference.
func TestWarehouseTransferAcceptance_9_ARaisedCostTakesTheDifference(t *testing.T) {
	raiEach(t, raiSelling1, raiSellingAll, wtiOpenings, func(t *testing.T, w *raiWorld) {
		w.wtiStocked(t)
		tr := w.wtiCreated(t, 20_000, true)
		raiWant(t, "Account 1 after the create", w.balance(t, "Account 1"), 980_000)

		w.wtiUpdate(t, tr.GetId(), 25_000, "Account 1")

		raiWant(t, "Account 1 decreases by the difference", w.balance(t, "Account 1"), 975_000)
	})
}

// 10 — status process, shipping cost Rp 20.000 paid from Account 1, account changed to Account 3 (Rp 500.000), call
// WarehouseTransferUpdate → shipping cost back into Account 1 · shipping cost out of Account 3.
func TestWarehouseTransferAcceptance_10_AnotherAccountPaysTheCost(t *testing.T) {
	raiEach(t, raiSelling1, raiSellingAll, wtiOpenings, func(t *testing.T, w *raiWorld) {
		w.wtiStocked(t)
		tr := w.wtiCreated(t, 20_000, true)
		raiWant(t, "Account 1 after the create", w.balance(t, "Account 1"), 980_000)

		w.wtiUpdate(t, tr.GetId(), 20_000, "Account 3")

		raiWant(t, "shipping cost back into Account 1", w.balance(t, "Account 1"), 1_000_000)
		raiWant(t, "shipping cost out of Account 3", w.balance(t, "Account 3"), 480_000)
	})
}

// 14 — selling:owner selling:admin selling:cs call a transfer off, status created, 2 of Product 1 from Warehouse 1 to
// Warehouse 2, shipping cost Rp 20.000 paid from Account 1, a reason, call WarehouseTransferCancel → shipping cost back
// into Account 1.
func TestWarehouseTransferAcceptance_14_TheCancelGivesTheCostBack(t *testing.T) {
	raiEach(t, raiSelling1, raiSellingAll, wtiOpenings, func(t *testing.T, w *raiWorld) {
		w.wtiStocked(t)
		tr := w.wtiCreated(t, 20_000, false)
		raiWant(t, "Account 1 after the create", w.balance(t, "Account 1"), 980_000)

		_, err := w.transferC.WarehouseTransferCancel(context.Background(), raiAs(t, w, w.person, &inventoryv1.WarehouseTransferCancelRequest{
			TeamId: raiSelling1, TransferId: tr.GetId(), Description: "salah gudang tujuan",
		}))
		raiOK(t, w, "WarehouseTransferCancel", err)

		w.deliver(t)

		raiWant(t, "shipping cost back into Account 1", w.balance(t, "Account 1"), 1_000_000)
	})
}

// 32 — warehouse:owner warehouse:admin warehouse:staff of Warehouse 2 count a transfer in, status arrived, courier
// charge Rp 15.000 at the door, call WarehouseTransferAccept → selling team's debt to Warehouse 2 increases.
func TestWarehouseTransferAcceptance_32_TheDoorChargeIsTheSellingTeamsDebt(t *testing.T) {
	raiEach(t, raiWarehouse2, raiWarehouseAll, wtiOpenings, func(t *testing.T, w *raiWorld) {
		w.wtiStocked(t)
		tr := w.wtiCreated(t, 0, true)

		_, err := w.inventory.WarehouseTransferShip(raiOwnerCtx(raiWarehouse1), connect.NewRequest(&inventoryv1.WarehouseTransferShipRequest{
			TeamId: raiWarehouse1, TransferId: tr.GetId(),
		}))
		if err == nil {
			_, err = w.inventory.WarehouseTransferArrive(raiOwnerCtx(raiWarehouse2), connect.NewRequest(&inventoryv1.WarehouseTransferArriveRequest{
				TeamId: raiWarehouse2, TransferId: tr.GetId(),
			}))
		}

		if err != nil {
			t.Fatalf("ship and sign for the transfer: %v", err)
		}

		w.deliver(t)
		raiWant(t, "Selling 1's debt to Warehouse 2 before the count", w.owes(t, raiSelling1, raiWarehouse2), 0)

		_, err = w.transferC.WarehouseTransferAccept(context.Background(), raiAs(t, w, w.person, &inventoryv1.WarehouseTransferAcceptRequest{
			TeamId: raiWarehouse2, TransferId: tr.GetId(), WarehouseAdditionalCost: 15_000, WarehouseAdditionalCostNote: "ongkir kurir",
			Lines: []*inventoryv1.WarehouseTransferCountedLine{{
				ItemId: tr.GetItems()[0].GetId(), ArrivedCount: 2,
				Placements: []*inventoryv1.WarehouseTransferPlacement{{PlacementId: w.rack3, Quantity: 2}},
			}},
		}))
		raiOK(t, w, "WarehouseTransferAccept", err)

		w.deliver(t)

		raiWant(t, "selling team's debt to Warehouse 2 increases", w.owes(t, raiSelling1, raiWarehouse2), 15_000)
	})
}
