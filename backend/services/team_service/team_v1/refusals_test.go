package team_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"

	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
)

// refusal is the TeamServiceError a refusal carries as its detail (each-service-declares-its-refusals-as-one-error-oneof)
// — what the screen says. It fails the test when the error carries none.
func refusal(t *testing.T, err error) *teamv1.TeamServiceError {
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

		typed, ok := msg.(*teamv1.TeamServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no TeamServiceError detail", err)

	return nil
}

// refusalCase is the case the refusal's TeamServiceError sets — its field name, `code_blank`.
func refusalCase(t *testing.T, err error) string {
	t.Helper()

	typed := refusal(t, err).ProtoReflect()

	set := typed.WhichOneof(typed.Descriptor().Oneofs().ByName("err"))
	if set == nil {
		t.Fatalf("%v: its TeamServiceError sets no case", err)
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

// isRefusalCode is a code that goes out with a TeamServiceError (san_refusal's guard).
func isRefusalCode(code connect.Code) bool {
	switch code {
	case connect.CodeInvalidArgument, connect.CodeFailedPrecondition, connect.CodeNotFound, connect.CodeAlreadyExists,
		connect.CodeAborted, connect.CodeOutOfRange, connect.CodeResourceExhausted:
		return true
	default:
		return false
	}
}
