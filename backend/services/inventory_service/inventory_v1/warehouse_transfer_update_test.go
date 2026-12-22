package inventory_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

func updateTransfer(f *wtFixture, team, id uint64, cost float64, account uint64, note string) (*inventoryv1.WarehouseTransfer, error) {
	res, err := f.svc.WarehouseTransferUpdate(ctxUser(wtSeller), connect.NewRequest(&inventoryv1.WarehouseTransferUpdateRequest{
		TeamId: team, TransferId: id, ShipmentCost: cost, FinanceAccountId: account, Note: note,
	}))
	if err != nil {
		return nil, err
	}

	return res.Msg.GetTransfer(), nil
}

// The cost is typed after A packed, then corrected: each edit that moved money is announced with both sides and its own
// id; an edit of the note alone is not (the-shipping-expense-reaches-the-account-by-event).
func TestWarehouseTransferUpdate_AnnouncesOnlyAnEditThatMovedMoney(t *testing.T) {
	f := wtStocked(t)
	tr := f.create(t, wtLine(wtKaosHitam, 2))
	f.process(t, tr.GetId())

	got, err := updateTransfer(f, otMelati, tr.GetId(), 18000, wtAccount, "packed")
	if err != nil {
		t.Fatalf("update: %v", err)
	}

	if got.GetShipmentCost() != 18000 || got.GetFinanceAccountId() != wtAccount || got.GetNote() != "packed" {
		t.Fatalf("transfer = cost %v, account %d, note %q", got.GetShipmentCost(), got.GetFinanceAccountId(), got.GetNote())
	}

	_, err = updateTransfer(f, otMelati, tr.GetId(), 18000, wtAccount, "packed, 2 boxes")
	if err != nil {
		t.Fatalf("note-only update: %v", err)
	}

	_, err = updateTransfer(f, otMelati, tr.GetId(), 20000, wtAccount, "packed, 2 boxes")
	if err != nil {
		t.Fatalf("correction: %v", err)
	}

	events := f.transferEvents()
	if len(events) != 3 {
		t.Fatalf("%d transfer events, want created and two money edits", len(events))
	}

	first, second := events[1].GetWarehouseTransferUpdated(), events[2].GetWarehouseTransferUpdated()

	if first.GetOldAmount() != 0 || first.GetNewAmount() != 18000 || first.GetOldFinanceAccountId() != 0 ||
		first.GetNewFinanceAccountId() != wtAccount || events[1].GetEventId() != "warehouse-transfer-updated:"+itoa(tr.GetId())+":1" {
		t.Fatalf("first edit %s = %+v, want 0 → 18000 on account 77, revision 1", events[1].GetEventId(), first)
	}

	if second.GetOldAmount() != 18000 || second.GetNewAmount() != 20000 ||
		events[2].GetEventId() != "warehouse-transfer-updated:"+itoa(tr.GetId())+":2" {
		t.Fatalf("second edit %s = %+v, want 18000 → 20000, revision 2", events[2].GetEventId(), second)
	}
}

// A cost needs its account; only the owning team edits; nothing changes once accepted.
func TestWarehouseTransferUpdate_RefusesNoAccountAnotherSideAndAnAcceptedTransfer(t *testing.T) {
	f := wtStocked(t)
	tr := f.create(t, wtLine(wtKaosPolos, 1))

	_, err := updateTransfer(f, otMelati, tr.GetId(), 5000, 0, "")
	wantCode(t, err, connect.CodeInvalidArgument, "a cost with no account")
	wantCase(t, err, "transfer_account_required")

	_, err = updateTransfer(f, wtB, tr.GetId(), 5000, wtAccount, "")
	wantCode(t, err, connect.CodeNotFound, "edited by B")
	wantCase(t, err, "transfer_not_found")

	f.ship(t, tr.GetId())

	_, err = f.accept(tr.GetId(), 0, "", counted(itemOf(t, tr, wtKaosPolos), 1, 0, f.rakB1))
	if err != nil {
		t.Fatalf("accept: %v", err)
	}

	_, err = updateTransfer(f, otMelati, tr.GetId(), 5000, wtAccount, "")
	wantCode(t, err, connect.CodeFailedPrecondition, "edited once accepted")
	wantCase(t, err, "transfer_wrong_status")
}

// On edit a CHANGED account must be one of Melati's active accounts, never an `unknown` one
// (a-transfers-shipping-is-paid-from-any-active-account, any-active-account-pays); an unchanged one is the transfer keeping what it already holds — so archiving an account never
// freezes the cost of the transfers that already named it (a-transfer-names-its-paying-account).
func TestWarehouseTransferUpdate_RefusesAChangedAccountThatIsNotActive(t *testing.T) {
	f := wtStocked(t)
	accounts := restockAccounts()
	f.svc = inventory_v1.NewService(f.db, nil, nil, nil, f.sent.send, wtFacts(), nil, accounts, nil, nil)

	tr := f.create(t, wtLine(wtKaosPolos, 1))

	_, err := updateTransfer(f, otMelati, tr.GetId(), 18000, accountOperational, "packed")
	if err != nil {
		t.Fatalf("naming an active account: %v", err)
	}

	f.sent.events = nil

	for _, account := range []uint64{accountArchived, accountUnknown, accountOtherTeams} {
		_, err = updateTransfer(f, otMelati, tr.GetId(), 18000, account, "moved")
		wantCode(t, err, connect.CodeFailedPrecondition, "moving the shipping to account "+itoa(account))
		wantCase(t, err, "account_not_active")
	}

	var row models.WarehouseTransfer

	err = f.db.Where("id = ?", tr.GetId()).First(&row).Error
	if err != nil {
		t.Fatal(err)
	}

	if row.FinanceAccountID != accountOperational || row.Note != "packed" || len(f.sent.events) != 0 {
		t.Fatalf("a refused edit wrote account %d, note %q and published %d events", row.FinanceAccountID, row.Note,
			len(f.sent.events))
	}

	// The account it already holds is archived since: an edit that keeps it still goes through, and so does dropping
	// the cost, which names no account at all.
	accounts[accountOperational] = inventory_v1.PayingAccount{Name: "BCA Operasional"}

	_, err = updateTransfer(f, otMelati, tr.GetId(), 20000, accountOperational, "repriced")
	if err != nil {
		t.Fatalf("an edit keeping the account the transfer already holds must pass: %v", err)
	}

	_, err = updateTransfer(f, otMelati, tr.GetId(), 0, 0, "no courier")
	if err != nil {
		t.Fatalf("dropping the cost must pass: %v", err)
	}

	// Moving it to an active account nobody marked passes: a transfer may be paid from any active one.
	_, err = updateTransfer(f, otMelati, tr.GetId(), 18000, accountPlain, "plain")
	if err != nil {
		t.Fatalf("an active, unmarked account must be accepted: %v", err)
	}
}
