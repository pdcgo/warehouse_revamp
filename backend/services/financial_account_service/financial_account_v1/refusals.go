package financial_account_v1

import (
	"errors"
	"fmt"
	"time"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_metric"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW financial_account_service REFUSES — one helper per FinancialAccountServiceError case
// (each-service-declares-its-refusals-as-one-error-oneof; docs/faq/contract.md#how-does-a-service-refuse-a-request), for
// FinancialAccountService and FinancialAccountAnalyticService alike. Each keeps the Connect code and the English sentence
// the refusal had before, and adds its case as the error's detail; the frontend says it from
// `serviceError.financialAccount.<case>`. A refusal sent any other way fails san_refusal's guard test.

// The sentences no handler file names itself.
var (
	errNoTypeProvider = errors.New("pick a type and a provider")
	errNameTaken      = errors.New("the team already has an account named")
	errJustRecorded   = errors.New("that name or number was just recorded by someone else")
)

func refuse(code connect.Code, sentence error, err *financial_accountv1.FinancialAccountServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// ── any account ──

func accountNotFound() error {
	return refuse(connect.CodeNotFound, errAccountNotFound, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_AccountNotFound{
			AccountNotFound: &financial_accountv1.AccountNotFoundError{},
		},
	})
}

func accountArchived(accountID uint64, name string) error {
	sentence := fmt.Errorf("%s is archived — restore it first", name)

	return refuse(connect.CodeFailedPrecondition, sentence, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_AccountArchived{
			AccountArchived: &financial_accountv1.AccountArchivedError{AccountId: accountID, AccountName: name},
		},
	})
}

func badDay() error {
	return refuse(connect.CodeInvalidArgument, errBadDay, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_BadDay{BadDay: &financial_accountv1.BadDayError{}},
	})
}

func futureDay() error {
	return refuse(connect.CodeInvalidArgument, errFutureDay, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_FutureDay{FutureDay: &financial_accountv1.FutureDayError{}},
	})
}

func amountMissing() error {
	return refuse(connect.CodeInvalidArgument, errNoAmount, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_AmountMissing{
			AmountMissing: &financial_accountv1.AmountMissingError{},
		},
	})
}

// ── the account's identity ──

func typeAndProviderMissing() error {
	return refuse(connect.CodeInvalidArgument, errNoTypeProvider, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_TypeAndProviderMissing{
			TypeAndProviderMissing: &financial_accountv1.TypeAndProviderMissingError{},
		},
	})
}

func accountNumberMissing() error {
	return refuse(connect.CodeInvalidArgument, errNeedsNumber, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_AccountNumberMissing{
			AccountNumberMissing: &financial_accountv1.AccountNumberMissingError{},
		},
	})
}

func accountNameMissing() error {
	return refuse(connect.CodeInvalidArgument, errNoName, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_AccountNameMissing{
			AccountNameMissing: &financial_accountv1.AccountNameMissingError{},
		},
	})
}

func realAccountNeeded() error {
	return refuse(connect.CodeInvalidArgument, errNameARealAccount, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_RealAccountNeeded{
			RealAccountNeeded: &financial_accountv1.RealAccountNeededError{},
		},
	})
}

func otherTypeProviderPair() error {
	return refuse(connect.CodeInvalidArgument, errOtherIsAPair, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_OtherTypeProviderPair{
			OtherTypeProviderPair: &financial_accountv1.OtherTypeProviderPairError{},
		},
	})
}

func otherProviderType() error {
	return refuse(connect.CodeInvalidArgument, errOtherProviderPair, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_OtherProviderType{
			OtherProviderType: &financial_accountv1.OtherProviderTypeError{},
		},
	})
}

func accountNumberRecorded() error {
	return refuse(connect.CodeAlreadyExists, errNumberRecorded, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_AccountNumberRecorded{
			AccountNumberRecorded: &financial_accountv1.AccountNumberRecordedError{},
		},
	})
}

func accountNameTaken(name string) error {
	sentence := fmt.Errorf("%w %s", errNameTaken, name)

	return refuse(connect.CodeAlreadyExists, sentence, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_AccountNameTaken{
			AccountNameTaken: &financial_accountv1.AccountNameTakenError{Name: name},
		},
	})
}

func accountJustRecorded() error {
	return refuse(connect.CodeAlreadyExists, errJustRecorded, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_AccountJustRecorded{
			AccountJustRecorded: &financial_accountv1.AccountJustRecordedError{},
		},
	})
}

func openingBelowZero() error {
	return refuse(connect.CodeInvalidArgument, errOpeningBelowZero, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_OpeningBelowZero{
			OpeningBelowZero: &financial_accountv1.OpeningBelowZeroError{},
		},
	})
}

// ── archive ──

func accountHoldsMoney(accountID uint64, name string, balance float64) error {
	sentence := fmt.Errorf("%s still holds %s — move it out first; an account is archived only at zero",
		name, san_money.Text(balance))

	return refuse(connect.CodeFailedPrecondition, sentence, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_AccountHoldsMoney{
			AccountHoldsMoney: &financial_accountv1.AccountHoldsMoneyError{
				AccountId:   accountID,
				AccountName: name,
				Balance:     balance,
			},
		},
	})
}

// ── Setor / Tarik Modal ──

func capitalDirectionMissing() error {
	return refuse(connect.CodeInvalidArgument, errNoDirection, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_CapitalDirectionMissing{
			CapitalDirectionMissing: &financial_accountv1.CapitalDirectionMissingError{},
		},
	})
}

func unknownAccountHandRow() error {
	return refuse(connect.CodeFailedPrecondition, errUnknownHandRow, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_UnknownAccountHandRow{
			UnknownAccountHandRow: &financial_accountv1.UnknownAccountHandRowError{},
		},
	})
}

// ── Tentukan Rekening ──

func notAnUnknownAccount() error {
	return refuse(connect.CodeFailedPrecondition, errNotUnknown, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_NotAnUnknownAccount{
			NotAnUnknownAccount: &financial_accountv1.NotAnUnknownAccountError{},
		},
	})
}

func accountRecordedMoveIn() error {
	return refuse(connect.CodeAlreadyExists, errRecordedMoveIn, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_AccountRecordedMoveIn{
			AccountRecordedMoveIn: &financial_accountv1.AccountRecordedMoveInError{},
		},
	})
}

func moveIntoRealAccount() error {
	return refuse(connect.CodeInvalidArgument, errMoveIntoReal, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_MoveIntoRealAccount{
			MoveIntoRealAccount: &financial_accountv1.MoveIntoRealAccountError{},
		},
	})
}

func identifyTargetMissing() error {
	return refuse(connect.CodeInvalidArgument, errNoTarget, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_IdentifyTargetMissing{
			IdentifyTargetMissing: &financial_accountv1.IdentifyTargetMissingError{},
		},
	})
}

// ── Cocokkan Saldo ──

func unknownAccountNoStatement() error {
	return refuse(connect.CodeFailedPrecondition, errNoStatement, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_UnknownAccountNoStatement{
			UnknownAccountNoStatement: &financial_accountv1.UnknownAccountNoStatementError{},
		},
	})
}

func reconcileReasonMissing() error {
	return refuse(connect.CodeInvalidArgument, errNeedsWhy, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_ReconcileReasonMissing{
			ReconcileReasonMissing: &financial_accountv1.ReconcileReasonMissingError{},
		},
	})
}

func bankFigureMissing() error {
	return refuse(connect.CodeInvalidArgument, errBadFigure, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_BankFigureMissing{
			BankFigureMissing: &financial_accountv1.BankFigureMissingError{},
		},
	})
}

// ── a shop's withdrawal account ──

func shopNotTeams() error {
	return refuse(connect.CodeNotFound, errShopNotTeams, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_ShopNotTeams{ShopNotTeams: &financial_accountv1.ShopNotTeamsError{}},
	})
}

func shopIntoUnknownAccount() error {
	return refuse(connect.CodeInvalidArgument, errShopIntoUnknown, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_ShopIntoUnknownAccount{
			ShopIntoUnknownAccount: &financial_accountv1.ShopIntoUnknownAccountError{},
		},
	})
}

// ── Transfer ──

func transferSameAccount() error {
	return refuse(connect.CodeInvalidArgument, errSameAccount, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_TransferSameAccount{
			TransferSameAccount: &financial_accountv1.TransferSameAccountError{},
		},
	})
}

func transferIntoUnknownAccount() error {
	return refuse(connect.CodeInvalidArgument, errIntoUnknown, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_TransferIntoUnknownAccount{
			TransferIntoUnknownAccount: &financial_accountv1.TransferIntoUnknownAccountError{},
		},
	})
}

// ── the shipping total ──

func shippingWindowBackwards() error {
	return refuse(connect.CodeInvalidArgument, errShippingWindowBackwards, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_ShippingWindowBackwards{
			ShippingWindowBackwards: &financial_accountv1.ShippingWindowBackwardsError{},
		},
	})
}

// ── the metric filters (the report's export) and a metric's group ──

func metricFilterEmpty() error {
	sentence := errors.New("a filter item carries no filter")

	return refuse(connect.CodeInvalidArgument, sentence, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_MetricFilterEmpty{
			MetricFilterEmpty: &financial_accountv1.MetricFilterEmptyError{},
		},
	})
}

func metricFilterUnsupported(metricID string, kind analytic_basev1.FilterType) error {
	sentence := fmt.Errorf("%s does not support %s", metricID, kind)

	return refuse(connect.CodeInvalidArgument, sentence, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_MetricFilterUnsupported{
			MetricFilterUnsupported: &financial_accountv1.MetricFilterUnsupportedError{},
		},
	})
}

func metricFilterTwice(kind analytic_basev1.FilterType) error {
	sentence := fmt.Errorf("%s is sent twice", kind)

	return refuse(connect.CodeInvalidArgument, sentence, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_MetricFilterTwice{
			MetricFilterTwice: &financial_accountv1.MetricFilterTwiceError{},
		},
	})
}

func metricFilterRequired(metricID string, required analytic_basev1.FilterType) error {
	sentence := fmt.Errorf("%s requires %s", metricID, required)

	return refuse(connect.CodeInvalidArgument, sentence, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_MetricFilterRequired{
			MetricFilterRequired: &financial_accountv1.MetricFilterRequiredError{},
		},
	})
}

func rangeStartNotADay(raw string) error {
	sentence := fmt.Errorf("date_min is not a day: %q", raw)

	return refuse(connect.CodeInvalidArgument, sentence, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_RangeStartNotADay{
			RangeStartNotADay: &financial_accountv1.RangeStartNotADayError{},
		},
	})
}

func rangeEndNotADay(raw string) error {
	sentence := fmt.Errorf("date_max is not a day: %q", raw)

	return refuse(connect.CodeInvalidArgument, sentence, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_RangeEndNotADay{
			RangeEndNotADay: &financial_accountv1.RangeEndNotADayError{},
		},
	})
}

func rangeBackwards() error {
	return refuse(connect.CodeInvalidArgument, errMetricRangeBackwards, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_RangeBackwards{
			RangeBackwards: &financial_accountv1.RangeBackwardsError{},
		},
	})
}

// rangeTooLong is san_metric.CheckRange's refusal, sent on as this service's own case (the decision's ⚠ (2)): its
// error stays the sentence, so errors.Is(err, san_metric.ErrRangeTooLong) still answers. The days are counted as
// CheckRange counts them — the calendar days of the two dates, both ends.
func rangeTooLong(start, end time.Time, checked error) error {
	first := time.Date(start.Year(), start.Month(), start.Day(), 0, 0, 0, 0, time.UTC)
	last := time.Date(end.Year(), end.Month(), end.Day(), 0, 0, 0, 0, time.UTC)
	days := int(last.Sub(first).Hours()/24) + 1

	return refuse(connect.CodeInvalidArgument, checked, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_RangeTooLong{
			RangeTooLong: &financial_accountv1.RangeTooLongError{Days: uint32(days), MaxDays: san_metric.MaxRangeDays},
		},
	})
}

func metricGroupUnread(group analytic_basev1.GroupType) error {
	sentence := fmt.Errorf("%s is not a group this service reads", group)

	return refuse(connect.CodeInvalidArgument, sentence, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_MetricGroupUnread{
			MetricGroupUnread: &financial_accountv1.MetricGroupUnreadError{},
		},
	})
}

// ── the report's export ──

func exportViewUnknown(view financial_accountv1.FinancialAccountReportView) error {
	sentence := fmt.Errorf("the report's view is Periode or Rincian, not %s", view)

	return refuse(connect.CodeInvalidArgument, sentence, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_ExportViewUnknown{
			ExportViewUnknown: &financial_accountv1.ExportViewUnknownError{},
		},
	})
}

func exportPeriodGroup(group analytic_basev1.GroupType) error {
	sentence := fmt.Errorf("Periode is read at a day, a month or a year, not %s", group)

	return refuse(connect.CodeInvalidArgument, sentence, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_ExportPeriodGroup{
			ExportPeriodGroup: &financial_accountv1.ExportPeriodGroupError{},
		},
	})
}

func exportGroupUnread(group analytic_basev1.GroupType) error {
	sentence := fmt.Errorf("%s is not a group the export reads", group)

	return refuse(connect.CodeInvalidArgument, sentence, &financial_accountv1.FinancialAccountServiceError{
		Err: &financial_accountv1.FinancialAccountServiceError_ExportGroupUnread{
			ExportGroupUnread: &financial_accountv1.ExportGroupUnreadError{},
		},
	})
}
