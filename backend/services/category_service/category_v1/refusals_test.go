package category_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
)

// refusalOf is the CategoryServiceError a refusal carries as its detail (each-service-declares-its-refusals-as-one-error-oneof)
// — the case the screen says. It fails the test when the error carries none.
func refusalOf(t *testing.T, err error) *categoryv1.CategoryServiceError {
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

		typed, ok := msg.(*categoryv1.CategoryServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no CategoryServiceError detail", err)

	return nil
}
