package expense_v1

import (
	"errors"
	"fmt"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// costErr turns each rule's sentinel into its own case, with the code and the English sentence it always had — every
// sentinel it maps, one row each (each-service-declares-its-refusals-as-one-error-oneof).
func TestCostErr_EachSentinelIsItsOwnCase(t *testing.T) {
	cases := []struct {
		err     error
		code    connect.Code
		refusal string
		message string
	}{
		{errBadDate, connect.CodeInvalidArgument, "bad_date", "a date must be YYYY-MM-DD"},
		{errZeroCorrection, connect.CodeInvalidArgument, "zero_correction", "a correction of 0 corrects nothing"},
		{errZeroExpense, connect.CodeInvalidArgument, "zero_expense", "an expense must be more than Rp 0"},
		{errNoAccount, connect.CodeInvalidArgument, "no_account", "finance_account_id: an expense names the account that paid it"},
		{errShopIsForAdsOnly, connect.CodeInvalidArgument, "shop_is_for_ads_only", "only an ads expense names a shop"},
		{errNoType, connect.CodeInvalidArgument, "no_type", "type: an expense names its type"},
		{errTypeNotInGroup, connect.CodeInvalidArgument, "type_not_in_group", "kind: the type sits under another group"},
		{errWarehouseRecordsNoAds, connect.CodeInvalidArgument, "warehouse_records_no_ads",
			"a warehouse records no ads expense — it sells nothing and has no shops"},
		{errWarehouseCapitalOnTheAccountPage, connect.CodeInvalidArgument, "warehouse_capital_on_account_page",
			"a warehouse records Prive and Setoran modal on its account page, as Setor / Tarik Modal — not on Biaya"},
		{errOnlySellingRecordsAds, connect.CodeInvalidArgument, "only_selling_records_ads",
			"only a selling team records an ads expense — this team sells nothing and has no shops"},
		{errOnlySellingRecordsCapitalHere, connect.CodeInvalidArgument, "only_selling_records_capital",
			"only a selling team records Prive and Setoran modal on Biaya — this team's Setor / Tarik Modal stays on its account page"},
		{gorm.ErrRecordNotFound, connect.CodeNotFound, "expense_not_found", "cost not found"},
	}

	for _, tc := range cases {
		err := costErr(tc.err)

		var connectErr *connect.Error
		if !errors.As(err, &connectErr) || connectErr.Code() != tc.code || connectErr.Message() != tc.message {
			t.Fatalf("costErr(%v) = %v, want %v %q", tc.err, err, tc.code, tc.message)
		}

		got := caseOf(t, err)
		if got != tc.refusal {
			t.Fatalf("costErr(%v): case %s, want %s", tc.err, got, tc.refusal)
		}
	}
}

// A refusal built where its facts are known goes out as it is; an error from another service — even a refusal, even
// one carrying its own service's case — stays the fault it always was (Internal), never a refusal of this one.
func TestCostErr_OnlyItsOwnRefusalPassesThrough(t *testing.T) {
	own := accountArchived(7, PayingAccount{Name: "Mandiri Lama"})
	if got := costErr(own); got != own {
		t.Fatalf("costErr(an own refusal) = %v, want it as it is", got)
	}

	foreign := []error{
		fmt.Errorf("ask the account that paid: %w", connect.NewError(connect.CodeNotFound, errors.New("account not found"))),
		fmt.Errorf("ask the shop: %w", san_refusal.New(connect.CodeFailedPrecondition, errors.New("a category refusal"),
			&categoryv1.CategoryServiceError{
				Err: &categoryv1.CategoryServiceError_NameTaken{NameTaken: &categoryv1.CategoryNameTakenError{}},
			})),
		fmt.Errorf("ask the team's side: %w", errors.New("connection refused")),
	}

	for _, err := range foreign {
		got := costErr(err)
		if connect.CodeOf(got) != connect.CodeInternal || isOwnRefusal(got) {
			t.Fatalf("costErr(%v) = %v, want Internal and no case of this service", err, got)
		}
	}
}

// caseOf is the case an ExpenseServiceError refusal sets — refusals_test.go's refusalCase, inside the package.
func caseOf(t *testing.T, err error) string {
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

		reflected := msg.ProtoReflect()

		oneof := reflected.Descriptor().Oneofs().ByName("err")
		if oneof == nil || reflected.Descriptor().FullName() != "warehouse.expense.v1.ExpenseServiceError" {
			continue
		}

		set := reflected.WhichOneof(oneof)
		if set == nil {
			t.Fatalf("%v: its ExpenseServiceError sets no case", err)
		}

		return string(set.Name())
	}

	t.Fatalf("%v carries no ExpenseServiceError detail", err)

	return ""
}
