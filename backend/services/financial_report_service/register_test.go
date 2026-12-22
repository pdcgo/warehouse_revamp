package financial_report_service_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	frv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1/financial_reportv1connect"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service"
	fr "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
)

// THE TWO READS ARE MOUNTED — a handler unit test calls the handler directly, so an unmounted service would pass every
// one while the page read 404. Through the REAL mux: both routes answer, and reflection names the service.
func TestRegister_BothStatementsAnswer(t *testing.T) {
	var quiet quietBook
	mux := http.NewServeMux()

	names := financial_report_service.NewRegister(mux, fr.NewService(quiet, quiet, quiet, quiet, quiet, quiet, quiet), connect.WithInterceptors())()
	if !slices.Contains(names, financial_reportv1connect.FinancialReportServiceName) {
		t.Fatalf("reflection names %v, want %s", names, financial_reportv1connect.FinancialReportServiceName)
	}

	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)

	client := financial_reportv1connect.NewFinancialReportServiceClient(srv.Client(), srv.URL)

	income, err := client.FinancialReportIncomeStatement(context.Background(), connect.NewRequest(
		&frv1.FinancialReportIncomeStatementRequest{TeamId: 12, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_MONTHLY, From: "2026-01-01"}))
	if err != nil {
		t.Fatalf("FinancialReportIncomeStatement through the mux: %v", err)
	}

	sheet, err := client.FinancialReportBalanceSheet(context.Background(), connect.NewRequest(
		&frv1.FinancialReportBalanceSheetRequest{TeamId: 12, GroupBy: analytic_basev1.GroupType_GROUP_TYPE_MONTHLY, From: "2026-01-01"}))
	if err != nil {
		t.Fatalf("FinancialReportBalanceSheet through the mux: %v", err)
	}

	if len(income.Msg.GetCurrent().GetFigures()) == 0 || len(sheet.Msg.GetCurrent().GetFigures()) == 0 {
		t.Errorf("a statement with no rows: %d / %d", len(income.Msg.GetCurrent().GetFigures()), len(sheet.Msg.GetCurrent().GetFigures()))
	}
}

// quietBook is a selling team with nothing recorded — every port answers zero.
type quietBook struct{}

func (quietBook) SettlementSummary(context.Context, uint64, fr.Window) (fr.SettlementSummary, error) {
	return fr.SettlementSummary{}, nil
}

func (quietBook) OrderSettlementAwaitingAsOf(context.Context, uint64, string) (fr.SettlementAwaiting, error) {
	return fr.SettlementAwaiting{}, nil
}

func (quietBook) ExpenseDaily(context.Context, uint64, fr.Window) (fr.ExpenseTotals, error) {
	return fr.ExpenseTotals{}, nil
}

func (quietBook) LiabilityDaily(context.Context, uint64, fr.Window) (fr.LiabilityTotals, error) {
	return fr.LiabilityTotals{}, nil
}

func (quietBook) LiabilityPositionAsOf(context.Context, uint64, string) (fr.LiabilityPosition, error) {
	return fr.LiabilityPosition{}, nil
}

func (quietBook) OrderGoods(context.Context, uint64, fr.Window) (fr.OrderGoods, error) {
	return fr.OrderGoods{}, nil
}

func (quietBook) InventoryValueAsOf(context.Context, uint64, string) (fr.InventoryValue, error) {
	return fr.InventoryValue{}, nil
}

func (quietBook) AccountSummary(context.Context, uint64, fr.Window) (fr.AccountSummary, error) {
	return fr.AccountSummary{}, nil
}

func (quietBook) FinancialAccountShippingTotal(context.Context, uint64, fr.Window) (fr.AccountShipping, error) {
	return fr.AccountShipping{}, nil
}

func (quietBook) TeamType(context.Context, uint64) (teamv1.TeamType, error) {
	return teamv1.TeamType_TEAM_TYPE_SELLING, nil
}
