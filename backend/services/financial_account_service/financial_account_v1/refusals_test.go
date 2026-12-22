package financial_account_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
)

// refusal is the FinancialAccountServiceError a refusal carries as its detail
// (each-service-declares-its-refusals-as-one-error-oneof) — what the screen says. It fails the test when the error
// carries none.
func refusal(t *testing.T, err error) *financial_accountv1.FinancialAccountServiceError {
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
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no FinancialAccountServiceError detail", err)

	return nil
}

// refusalCase is the case the refusal's FinancialAccountServiceError sets — its field name, `account_archived`.
func refusalCase(t *testing.T, err error) string {
	t.Helper()

	typed := refusal(t, err).ProtoReflect()

	set := typed.WhichOneof(typed.Descriptor().Oneofs().ByName("err"))
	if set == nil {
		t.Fatalf("%v: its FinancialAccountServiceError sets no case", err)
	}

	return string(set.Name())
}

// dateRange is a date range filter of two raw days — either may be no day at all.
func dateRange(from, to string) *analytic_basev1.FilterItem {
	return &analytic_basev1.FilterItem{F: &analytic_basev1.FilterItem_DateRangeFilter{
		DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: from, DateMax: to},
	}}
}

// wantRefusal fails unless err is a refusal with this case.
func wantRefusal(t *testing.T, err error, want string) {
	t.Helper()

	got := refusalCase(t, err)
	if got != want {
		t.Fatalf("%v: case %s, want %s", err, got, want)
	}
}
