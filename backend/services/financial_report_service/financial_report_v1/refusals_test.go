package financial_report_v1_test

import (
	"context"
	"errors"
	"testing"

	"connectrpc.com/connect"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	frv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// refusal is the FinancialReportServiceError a refusal carries as its detail
// (each-service-declares-its-refusals-as-one-error-oneof) — what the screen says. It fails the test when the error
// carries none.
func refusal(t *testing.T, err error) *frv1.FinancialReportServiceError {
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

		typed, ok := msg.(*frv1.FinancialReportServiceError)
		if ok {
			return typed
		}
	}

	t.Fatalf("%v carries no FinancialReportServiceError detail", err)

	return nil
}

// refusalCase is the case the refusal's FinancialReportServiceError sets — its field name, `day_after_today`.
func refusalCase(t *testing.T, err error) string {
	t.Helper()

	typed := refusal(t, err).ProtoReflect()

	set := typed.WhichOneof(typed.Descriptor().Oneofs().ByName("err"))
	if set == nil {
		t.Fatalf("%v: its FinancialReportServiceError sets no case", err)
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

// A SOURCE'S TYPED REFUSAL RIDES ON (san_refusal.PassOn): the report declares no case for an error it passes on — the
// origin's code and its `<Service>Error` reach the screen as the origin sent them, so the screen says the origin's
// case; the message names the source in front of the origin's sentence, as before.
func TestSourceError_ASourcesTypedRefusalKeepsItsDetail(t *testing.T) {
	origin := san_refusal.New(connect.CodeFailedPrecondition, errors.New("the category still holds products"),
		&categoryv1.CategoryServiceError{
			Err: &categoryv1.CategoryServiceError_HasProducts{
				HasProducts: &categoryv1.CategoryHasProductsError{CategoryId: 7, Products: 3},
			},
		})

	for name, read := range map[string]func(*fakeBook) error{
		"Laba Rugi": func(b *fakeBook) error {
			_, err := newService(b).FinancialReportIncomeStatement(context.Background(), connect.NewRequest(
				&frv1.FinancialReportIncomeStatementRequest{TeamId: sellingTeam, GroupBy: monthly, From: "2026-03-01"}))

			return err
		},
		"Neraca": func(b *fakeBook) error {
			_, err := newService(b).FinancialReportBalanceSheet(context.Background(), connect.NewRequest(
				&frv1.FinancialReportBalanceSheetRequest{TeamId: sellingTeam, GroupBy: monthly, From: "2026-03-01"}))

			return err
		},
	} {
		t.Run(name, func(t *testing.T) {
			b := newBook()
			b.failing = "expense"
			b.failErr = origin

			err := read(b)

			var connectErr *connect.Error
			if !errors.As(err, &connectErr) {
				t.Fatalf("answered %v, want a Connect error", err)
			}

			if connectErr.Code() != connect.CodeFailedPrecondition {
				t.Errorf("code %s, want the source's failed_precondition", connectErr.Code())
			}

			want := "financial report: expense: " + origin.Error()
			if connectErr.Message() != want {
				t.Errorf("message %q, want %q", connectErr.Message(), want)
			}

			var kept *categoryv1.CategoryServiceError

			for _, detail := range connectErr.Details() {
				msg, valueErr := detail.Value()
				if valueErr != nil {
					continue
				}

				typed, ok := msg.(*categoryv1.CategoryServiceError)
				if ok {
					kept = typed
				}
			}

			if kept.GetHasProducts().GetProducts() != 3 || kept.GetHasProducts().GetCategoryId() != 7 {
				t.Fatalf("the origin's CategoryServiceError did not ride on: %v", kept)
			}

			for _, detail := range connectErr.Details() {
				msg, valueErr := detail.Value()
				if valueErr == nil {
					_, own := msg.(*frv1.FinancialReportServiceError)
					if own {
						t.Fatalf("a passed-on refusal carries a FinancialReportServiceError too: %v", msg)
					}
				}
			}
		})
	}
}
