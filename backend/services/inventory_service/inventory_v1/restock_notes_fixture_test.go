package inventory_v1_test

import (
	"strconv"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// THE RESTOCK FIXTURES the notes, tags and problem-list tests share: a restock raised by the buyer, moved into any
// status the way the teams move it. They were the old note set's tests' own (restock_request_note_set_test.go, deleted
// with RestockRequestNoteSet in backlog #218) and keep their `ns` names, since the tag and list tests call them too.

const (
	nsRoot      uint64 = 900
	nsOtherTeam uint64 = 99
)

// nsService is the restock service recording what it publishes — a note moves no money, so it publishes nothing.
func nsService(t *testing.T, db *gorm.DB, sent *sentEvents) *inventory_v1.Service {
	t.Helper()

	return inventory_v1.NewService(db, nil, nil, fakeSuppliers{arrMelati: true, arrSinar: true}, sent.send, nil, nil, nil, nil, nil)
}

// nsRaise raises a restock as the buyer with `note` on it — the paying account, a resi of its own, two lines.
func nsRaise(t *testing.T, svc *inventory_v1.Service, note string) *inventoryv1.RestockRequest {
	t.Helper()

	created, err := svc.RestockRequestCreate(ctxUser(arrBuyer), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: arrSellingTeam, WarehouseId: arrWarehouse, FinanceAccountId: arrAccount,
		Receipt: "NS-" + strconv.FormatUint(arrReceipts.Add(1), 10), ShipmentCost: 20000,
		Note: note, Items: arrLines(),
	}))
	if err != nil {
		t.Fatalf("create: %v", err)
	}

	return created.Msg.GetRequest()
}

// nsMoveTo puts the raised restock `r` into `status` the way the teams do: the warehouse signs or counts it in, the
// selling team gives it up or calls it off.
func nsMoveTo(t *testing.T, db *gorm.DB, svc *inventory_v1.Service, r *inventoryv1.RestockRequest, status inventoryv1.RestockRequestStatus) {
	t.Helper()

	var err error

	switch status {
	case ongoing:
		return
	case statusArrived:
		_, err = arrSign(svc, arrWarehouse, r.GetId())
	case accepted:
		_, err = svc.RestockRequestAccept(ctxUser(arrCounter), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
			TeamId: arrWarehouse, RequestId: r.GetId(), Lines: allArrived(t, db, r),
		}))
	case statusLost:
		_, err = svc.RestockRequestMarkLost(ctxUser(arrBuyer), connect.NewRequest(&inventoryv1.RestockRequestMarkLostRequest{
			TeamId: arrSellingTeam, RequestId: r.GetId(),
		}))
	case cancelled:
		_, err = svc.RestockRequestCancel(ctxUser(arrBuyer), connect.NewRequest(&inventoryv1.RestockRequestCancelRequest{
			TeamId: arrSellingTeam, RequestId: r.GetId(),
		}))
	default:
		t.Fatalf("no way to %v", status)
	}

	if err != nil {
		t.Fatalf("move to %v: %v", status, err)
	}
}
