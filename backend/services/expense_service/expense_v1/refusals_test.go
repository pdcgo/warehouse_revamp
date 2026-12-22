package expense_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"

	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
)

// refusal is the ExpenseServiceError a refusal carries as its detail (each-service-declares-its-refusals-as-one-error-oneof)
// — what the screen says. It fails the test when the error carries none.
func refusal(t *testing.T, err error) *expensev1.ExpenseServiceError {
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

		typed, ok := msg.(*expensev1.ExpenseServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no ExpenseServiceError detail", err)

	return nil
}

// refusalCase is the case the refusal's ExpenseServiceError sets — its field name, `below_zero`.
func refusalCase(t *testing.T, err error) string {
	t.Helper()

	typed := refusal(t, err).ProtoReflect()

	set := typed.WhichOneof(typed.Descriptor().Oneofs().ByName("err"))
	if set == nil {
		t.Fatalf("%v: its ExpenseServiceError sets no case", err)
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
