package expense_v1

import (
	"errors"
	"fmt"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_period"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW expense_service REFUSES — one helper per ExpenseServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before, and adds its case as the error's detail; the frontend says it from `serviceError.expense.<case>`.
// A refusal sent any other way fails san_refusal's guard test.
//
// The rules that refuse without knowing the request's facts (kindOfType, shopRule, sellingTypesRule, parseDate) still
// return their sentinel, and costErr turns each into its helper; a refusal built where its facts are known (the paying
// account's name, the expense a correction would take below 0) goes out through costErr as it is.

func refuse(code connect.Code, sentence error, err *expensev1.ExpenseServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// isOwnRefusal reports whether err already carries an ExpenseServiceError — a helper's refusal, which costErr sends on as
// it is. A Connect error from another service never does, so it stays the fault it was.
func isOwnRefusal(err error) bool {
	var connectErr *connect.Error
	if !errors.As(err, &connectErr) {
		return false
	}

	for _, detail := range connectErr.Details() {
		msg, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		_, ok := msg.(*expensev1.ExpenseServiceError)
		if ok {
			return true
		}
	}

	return false
}

// ── recording an expense (ExpenseCreate) ──

func badDate() error {
	return refuse(connect.CodeInvalidArgument, errBadDate, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_BadDate{BadDate: &expensev1.BadDateError{}},
	})
}

func noType() error {
	return refuse(connect.CodeInvalidArgument, errNoType, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_NoType{NoType: &expensev1.NoTypeError{}},
	})
}

func typeNotInGroup() error {
	return refuse(connect.CodeInvalidArgument, errTypeNotInGroup, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_TypeNotInGroup{TypeNotInGroup: &expensev1.TypeNotInGroupError{}},
	})
}

func warehouseRecordsNoAds() error {
	return refuse(connect.CodeInvalidArgument, errWarehouseRecordsNoAds, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_WarehouseRecordsNoAds{
			WarehouseRecordsNoAds: &expensev1.WarehouseRecordsNoAdsError{},
		},
	})
}

func warehouseCapitalOnAccountPage() error {
	return refuse(connect.CodeInvalidArgument, errWarehouseCapitalOnTheAccountPage, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_WarehouseCapitalOnAccountPage{
			WarehouseCapitalOnAccountPage: &expensev1.WarehouseCapitalOnAccountPageError{},
		},
	})
}

func onlySellingRecordsAds() error {
	return refuse(connect.CodeInvalidArgument, errOnlySellingRecordsAds, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_OnlySellingRecordsAds{
			OnlySellingRecordsAds: &expensev1.OnlySellingRecordsAdsError{},
		},
	})
}

func onlySellingRecordsCapital() error {
	return refuse(connect.CodeInvalidArgument, errOnlySellingRecordsCapitalHere, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_OnlySellingRecordsCapital{
			OnlySellingRecordsCapital: &expensev1.OnlySellingRecordsCapitalError{},
		},
	})
}

func shopIsForAdsOnly() error {
	return refuse(connect.CodeInvalidArgument, errShopIsForAdsOnly, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_ShopIsForAdsOnly{ShopIsForAdsOnly: &expensev1.ShopIsForAdsOnlyError{}},
	})
}

// shopNotFound is NotFound, never PermissionDenied: another team's shop reads as one that never existed
// (settlement-and-expense-ask-the-shop-first).
func shopNotFound(shopID uint64) error {
	sentence := fmt.Errorf("shop #%d %w", shopID, errShopNotTheTeams)

	return refuse(connect.CodeNotFound, sentence, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_ShopNotFound{ShopNotFound: &expensev1.ExpenseShopNotFoundError{}},
	})
}

func noAccount() error {
	return refuse(connect.CodeInvalidArgument, errNoAccount, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_NoAccount{NoAccount: &expensev1.NoPayingAccountError{}},
	})
}

// accountNotFound is an account that is not the team's: another team's id reads as one that never existed.
func accountNotFound(accountID uint64) error {
	sentence := fmt.Errorf("account #%d is %w", accountID, errNotActive)

	return refuse(connect.CodeFailedPrecondition, sentence, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_AccountNotFound{AccountNotFound: &expensev1.PayingAccountNotFoundError{}},
	})
}

func accountArchived(accountID uint64, account PayingAccount) error {
	sentence := fmt.Errorf("%s is archived — it is %w", accountName(account, accountID), errNotActive)

	return refuse(connect.CodeFailedPrecondition, sentence, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_AccountArchived{
			AccountArchived: &expensev1.PayingAccountArchivedError{AccountId: accountID, AccountName: account.Name},
		},
	})
}

func accountHasNoBank(accountID uint64, account PayingAccount) error {
	sentence := fmt.Errorf("%s has no bank named yet — it is %w", accountName(account, accountID), errNotActive)

	return refuse(connect.CodeFailedPrecondition, sentence, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_AccountHasNoBank{
			AccountHasNoBank: &expensev1.PayingAccountHasNoBankError{AccountId: accountID, AccountName: account.Name},
		},
	})
}

func zeroExpense() error {
	return refuse(connect.CodeInvalidArgument, errZeroExpense, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_ZeroExpense{ZeroExpense: &expensev1.ZeroExpenseError{}},
	})
}

// ── corrections (ExpenseAdjust) ──

func zeroCorrection() error {
	return refuse(connect.CodeInvalidArgument, errZeroCorrection, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_ZeroCorrection{ZeroCorrection: &expensev1.ZeroCorrectionError{}},
	})
}

// expenseNotFound is NotFound, never PermissionDenied: another team's cost must be indistinguishable from one that does
// not exist, or the error itself confirms the id.
func expenseNotFound() error {
	return refuse(connect.CodeNotFound, errCostMissing, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_ExpenseNotFound{ExpenseNotFound: &expensev1.ExpenseNotFoundError{}},
	})
}

func adjustsAnAdjustment(expenseID uint64) error {
	return refuse(connect.CodeFailedPrecondition, errAdjustsAnAdjustment, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_AdjustsAnAdjustment{
			AdjustsAnAdjustment: &expensev1.AdjustsAnAdjustmentError{ExpenseId: expenseID},
		},
	})
}

// belowZero carries what the expense counts for now — `counted`, exact (the-backend-never-rounds-money).
func belowZero(expenseID uint64, counted float64) error {
	return refuse(connect.CodeFailedPrecondition, errBelowZero, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_BelowZero{
			BelowZero: &expensev1.BelowZeroError{ExpenseId: expenseID, Counted: counted},
		},
	})
}

// ── the series by day, month or year (ExpenseDaily) ──

func periodRequired() error {
	return refuse(connect.CodeInvalidArgument, errPeriodRequired, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_PeriodRequired{PeriodRequired: &expensev1.PeriodRequiredError{}},
	})
}

func periodInverted() error {
	return refuse(connect.CodeInvalidArgument, errPeriodInverted, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_PeriodInverted{PeriodInverted: &expensev1.PeriodInvertedError{}},
	})
}

// periodGrain is san_period.Of's refusal (`sentence`, wrapping san_period.ErrGrain) as this service's own case.
func periodGrain(group analytic_basev1.GroupType, sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_PeriodGrain{PeriodGrain: &expensev1.PeriodGrainError{Group: group}},
	})
}

// periodTooLong is san_period.CheckSpan's refusal (`sentence`, wrapping san_period.ErrSpanTooLong) as this service's own
// case, carrying the grain and the most buckets it covers.
func periodTooLong(grain san_period.Grain, sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_PeriodTooLong{
			PeriodTooLong: &expensev1.PeriodTooLongError{Group: groupOf(grain), MaxBuckets: uint32(grain.MaxBuckets())},
		},
	})
}

// groupOf is a grain as the wire names it — the request's own group_by, UNSET read as DAILY.
func groupOf(grain san_period.Grain) analytic_basev1.GroupType {
	switch grain {
	case san_period.Month:
		return analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
	case san_period.Year:
		return analytic_basev1.GroupType_GROUP_TYPE_YEARLY
	}

	return analytic_basev1.GroupType_GROUP_TYPE_DAILY
}

// ── Analytic (ExpensePersonList) ──

func metricNotServed(metricID string) error {
	sentence := fmt.Errorf("this service does not serve %q", metricID)

	return refuse(connect.CodeInvalidArgument, sentence, &expensev1.ExpenseServiceError{
		Err: &expensev1.ExpenseServiceError_MetricNotServed{
			MetricNotServed: &expensev1.MetricNotServedError{MetricId: metricID},
		},
	})
}
