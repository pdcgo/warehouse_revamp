package financial_report_v1

import (
	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	financial_reportv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW FinancialReportService REFUSES — one helper per FinancialReportServiceError case
// (each-service-declares-its-refusals-as-one-error-oneof; docs/faq/contract.md#how-does-a-service-refuse-a-request).
// Each keeps the Connect code and the English sentence the refusal had before, and adds its case as the error's detail;
// the frontend says it from `serviceError.financialReport.<case>`. A refusal sent any other way fails san_refusal's
// guard test. An error PASSED ON from a source is not one of these: sourceError keeps the origin's code and typed
// detail (san_refusal.PassOn).

func refuse(code connect.Code, sentence error, err *financial_reportv1.FinancialReportServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// ── the period ──

func periodGrain(group analytic_basev1.GroupType) error {
	return refuse(connect.CodeInvalidArgument, errGrain, &financial_reportv1.FinancialReportServiceError{
		Err: &financial_reportv1.FinancialReportServiceError_PeriodGrain{
			PeriodGrain: &financial_reportv1.PeriodGrainError{Group: group},
		},
	})
}

func fromNotADay() error {
	return refuse(connect.CodeInvalidArgument, errBadFrom, &financial_reportv1.FinancialReportServiceError{
		Err: &financial_reportv1.FinancialReportServiceError_FromNotADay{FromNotADay: &financial_reportv1.FromNotADayError{}},
	})
}

func monthNotFromFirst() error {
	return refuse(connect.CodeInvalidArgument, errNotFirstOfMonth, &financial_reportv1.FinancialReportServiceError{
		Err: &financial_reportv1.FinancialReportServiceError_MonthNotFromFirst{
			MonthNotFromFirst: &financial_reportv1.MonthNotFromFirstError{},
		},
	})
}

func yearNotFromFirst() error {
	return refuse(connect.CodeInvalidArgument, errNotFirstOfYear, &financial_reportv1.FinancialReportServiceError{
		Err: &financial_reportv1.FinancialReportServiceError_YearNotFromFirst{
			YearNotFromFirst: &financial_reportv1.YearNotFromFirstError{},
		},
	})
}

func dayAfterToday() error {
	return refuse(connect.CodeInvalidArgument, errAfterToday, &financial_reportv1.FinancialReportServiceError{
		Err: &financial_reportv1.FinancialReportServiceError_DayAfterToday{DayAfterToday: &financial_reportv1.DayAfterTodayError{}},
	})
}

func monthAfterThisMonth() error {
	return refuse(connect.CodeInvalidArgument, errAfterThisMonth, &financial_reportv1.FinancialReportServiceError{
		Err: &financial_reportv1.FinancialReportServiceError_MonthAfterThisMonth{
			MonthAfterThisMonth: &financial_reportv1.MonthAfterThisMonthError{},
		},
	})
}

func yearAfterThisYear() error {
	return refuse(connect.CodeInvalidArgument, errAfterThisYear, &financial_reportv1.FinancialReportServiceError{
		Err: &financial_reportv1.FinancialReportServiceError_YearAfterThisYear{
			YearAfterThisYear: &financial_reportv1.YearAfterThisYearError{},
		},
	})
}

// ── the team ──

func teamNotFound() error {
	return refuse(connect.CodeNotFound, errTeamNotFound, &financial_reportv1.FinancialReportServiceError{
		Err: &financial_reportv1.FinancialReportServiceError_TeamNotFound{TeamNotFound: &financial_reportv1.TeamNotFoundError{}},
	})
}
