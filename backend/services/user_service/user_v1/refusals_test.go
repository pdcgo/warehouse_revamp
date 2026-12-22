package user_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"

	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
)

// refusal is the UserServiceError a refusal carries as its detail (each-service-declares-its-refusals-as-one-error-oneof)
// — what the screen says. It fails the test when the error carries none.
func refusal(t *testing.T, err error) *userv1.UserServiceError {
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

		typed, ok := msg.(*userv1.UserServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no UserServiceError detail", err)

	return nil
}

// refusalCase is the case the refusal's UserServiceError sets — its field name, `phone_taken`. It fails the test when the
// error sets none.
func refusalCase(t *testing.T, err error) string {
	t.Helper()

	typed := refusal(t, err).ProtoReflect()

	set := typed.WhichOneof(typed.Descriptor().Oneofs().ByName("err"))
	if set == nil {
		t.Fatalf("%v: its UserServiceError sets no case", err)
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

// wantTyped fails unless err is a refusal with some case — for a loop over several refusals.
func wantTyped(t *testing.T, err error) {
	t.Helper()

	_ = refusalCase(t, err)
}
