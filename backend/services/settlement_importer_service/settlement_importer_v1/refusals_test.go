package settlement_importer_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"

	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
)

// refusalOf is the SettlementImporterServiceError a refusal carries as its detail
// (each-service-declares-its-refusals-as-one-error-oneof) — the case the screen says. It fails the test when the error
// carries none.
func refusalOf(t *testing.T, err error) *settlement_importerv1.SettlementImporterServiceError {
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

		typed, ok := msg.(*settlement_importerv1.SettlementImporterServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no SettlementImporterServiceError detail", err)

	return nil
}

// refusalCase is the case the refusal's SettlementImporterServiceError sets — its field name, `shop_not_in_team`.
func refusalCase(t *testing.T, err error) string {
	t.Helper()

	typed := refusalOf(t, err).ProtoReflect()

	set := typed.WhichOneof(typed.Descriptor().Oneofs().ByName("err"))
	if set == nil {
		t.Fatalf("%v: its SettlementImporterServiceError sets no case", err)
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
