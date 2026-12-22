package inventory_v1

import (
	"errors"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_mutations"
)

// countedRefusal maps a write refused by a stock count's lock (a-lock-stops-sales-and-cancels-too,
// a-rack-a-count-holds-cannot-be-deleted) to Connect: FailedPrecondition, with the message naming the count, who started
// it and when (an-abandoned-count-waits-for-the-admin), and its typed case — lines_on_opname, rack_on_opname or
// stock_on_opname (refusals.go). nil when the error is something else. Every handler that moves units checks it first.
func countedRefusal(err error) error {
	var lines *inventory_mutations.CountedLinesError
	if errors.As(err, &lines) {
		return linesOnOpname(lines)
	}

	var rack *inventory_ledgers.RackCountedError
	if errors.As(err, &rack) {
		return rackOnOpname(rack)
	}

	var counted *inventory_ledgers.CountedError
	if !errors.As(err, &counted) {
		return nil
	}

	return stockOnOpname(counted)
}

// renamedCountRefusal is a count-lock refusal made again once CountRefusalNames has named its starters: the typed case
// was encoded when the refusal was made, before the names were in, so it is encoded again — the message itself reads the
// name in place. Only a refusal whose case is one of the count lock's is made again (an order take refused BEING_COUNTED
// wraps a count error too, and keeps its own case); every other error comes back as it was.
func renamedCountRefusal(err error) error {
	var connectErr *connect.Error
	if !errors.As(err, &connectErr) {
		return err
	}

	for _, detail := range connectErr.Details() {
		msg, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		typed, ok := msg.(*inventoryv1.InventoryServiceError)
		if !ok {
			continue
		}

		if typed.GetStockOnOpname() == nil && typed.GetRackOnOpname() == nil && typed.GetLinesOnOpname() == nil {
			return err
		}

		renamed := countedRefusal(err)
		if renamed == nil {
			return err
		}

		return renamed
	}

	return err
}

// isCounting is whether a stock count holds the product on the rack, from a CountLocks read.
func isCounting(locks map[inventory_ledgers.RackKey]inventory_ledgers.CountLock, productID, placementID uint64) bool {
	_, held := locks[inventory_ledgers.RackKey{ProductID: productID, PlacementID: placementID}]

	return held
}
