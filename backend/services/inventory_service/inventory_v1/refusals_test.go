package inventory_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// refusalOf is the InventoryServiceError a refusal carries as its detail (each-service-declares-its-refusals-as-one-error-oneof)
// — the case the screen says. It fails the test when the error carries none.
func refusalOf(t *testing.T, err error) *inventoryv1.InventoryServiceError {
	t.Helper()

	var connectErr *connect.Error
	if !errors.As(err, &connectErr) {
		t.Fatalf("%v is not a Connect error", err)
	}

	for _, detail := range connectErr.Details() {
		msg, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		typed, ok := msg.(*inventoryv1.InventoryServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no InventoryServiceError detail", err)

	return nil
}

// wantCase fails the test unless err carries the InventoryServiceError case want — its proto name, e.g.
// "rack_not_found" (inventory_v1.WantRefusalCase): the assertion beside a refusal test's Connect code.
func wantCase(t *testing.T, err error, want string) {
	t.Helper()

	inventory_v1.WantRefusalCase(t, err, want)
}
