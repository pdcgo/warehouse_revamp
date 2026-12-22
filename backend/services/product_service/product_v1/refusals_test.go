package product_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"

	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
)

// refusal is the ProductServiceError a refusal carries as its detail (each-service-declares-its-refusals-as-one-error-oneof)
// — what the screen says. It fails the test when the error carries none.
func refusal(t *testing.T, err error) *productv1.ProductServiceError {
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

		typed, ok := msg.(*productv1.ProductServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no ProductServiceError detail", err)

	return nil
}

// refusalCase is the case the refusal's ProductServiceError sets — its field name, `bundle_product_twice`.
func refusalCase(t *testing.T, err error) string {
	t.Helper()

	typed := refusal(t, err).ProtoReflect()

	set := typed.WhichOneof(typed.Descriptor().Oneofs().ByName("err"))
	if set == nil {
		t.Fatalf("%v: its ProductServiceError sets no case", err)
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

// isRefusalCode is a code that goes out with a ProductServiceError (san_refusal's guard).
func isRefusalCode(code connect.Code) bool {
	switch code {
	case connect.CodeInvalidArgument, connect.CodeFailedPrecondition, connect.CodeNotFound, connect.CodeAlreadyExists,
		connect.CodeAborted, connect.CodeOutOfRange, connect.CodeResourceExhausted:
		return true
	default:
		return false
	}
}
