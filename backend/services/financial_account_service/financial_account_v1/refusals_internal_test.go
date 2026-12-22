package financial_account_v1

import (
	"errors"
	"testing"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// innerRefusalCase is the FinancialAccountServiceError case err carries — refusals_test.go's refusalCase, for the two
// refusals no request reaches through the generated metric reads or the export (they guard a group a caller cannot
// send), so they are read here, inside the package.
func innerRefusalCase(t *testing.T, err error) string {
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

		typed, ok := msg.(*financial_accountv1.FinancialAccountServiceError)
		if !ok {
			continue
		}

		reflected := typed.ProtoReflect()

		set := reflected.WhichOneof(reflected.Descriptor().Oneofs().ByName("err"))
		if set == nil {
			t.Fatalf("%v: its FinancialAccountServiceError sets no case", err)
		}

		return string(set.Name())
	}

	t.Fatalf("%v carries no FinancialAccountServiceError detail", err)

	return ""
}

// A group the metric's query does not read, and one the export's Per Penyedia does not, are each refused with their
// own case — the generated reads and the export check the group first, so no request meets them.
func TestRefusals_AGroupNoReadAnswers(t *testing.T) {
	query := &financeQuery{db: san_testdb.DB(t), group: analytic_basev1.GroupType_GROUP_TYPE_SHOP}

	got := innerRefusalCase(t, query.read(nil).Error)
	if got != "metric_group_unread" {
		t.Fatalf("a shop group's query: case %s, want metric_group_unread", got)
	}

	_, err := idKeys(analytic_basev1.GroupType_GROUP_TYPE_DAILY, nil)

	got = innerRefusalCase(t, err)
	if got != "export_group_unread" {
		t.Fatalf("Per Penyedia by day: case %s, want export_group_unread", got)
	}
}
