package selling_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
)

// refusalOf is the SellingServiceError a refusal carries as its detail (each-service-declares-its-refusals-as-one-error-oneof)
// — the case the screen says. It fails the test when the error carries none.
func refusalOf(t *testing.T, err error) *sellingv1.SellingServiceError {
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

		typed, ok := msg.(*sellingv1.SellingServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no SellingServiceError detail", err)

	return nil
}

// refusalCase is the case the refusal's SellingServiceError sets — its field name, `order_not_found`.
func refusalCase(t *testing.T, err error) string {
	t.Helper()

	typed := refusalOf(t, err).ProtoReflect()

	set := typed.WhichOneof(typed.Descriptor().Oneofs().ByName("err"))
	if set == nil {
		t.Fatalf("%v: its SellingServiceError sets no case", err)
	}

	return string(set.Name())
}

// wantRefusal fails unless err is a refusal with this case.
func wantRefusal(t *testing.T, err error, want string) {
	t.Helper()

	got := refusalCase(t, err)
	if got != want {
		t.Fatalf("%v: case %s, want %s", err, got, want)
	}
}

// wantTypedRefusal fails unless err carries a SellingServiceError with some case set — for a refusal two paths may
// answer (the order or the shop missing) where the test pins only the code.
func wantTypedRefusal(t *testing.T, err error) {
	t.Helper()

	refusalCase(t, err)
}
