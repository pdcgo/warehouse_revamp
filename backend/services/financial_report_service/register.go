package financial_report_service

import (
	"net/http"

	"connectrpc.com/connect"

	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1/financial_reportv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	financial_report_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
)

// NewRegister mounts FinancialReportService (Laporan Keuangan's two reads, backlog #450) under the shared interceptor
// chain and returns the proto service name it exposes, so mounting and gRPC reflection come from the same call and
// cannot drift apart.
//
// The service owns no table and no event: no listener route, no db_migrations. Its figures come through the ports its
// constructor takes — the composition root's adapters over the owning services' handlers.
func NewRegister(
	mux *http.ServeMux,
	report *financial_report_v1.Service,
	opts connect.HandlerOption,
) san_grpc.RegisterHandler {
	return func() san_grpc.ServiceReflectNames {
		mux.Handle(financial_reportv1connect.NewFinancialReportServiceHandler(report, opts))

		return san_grpc.ServiceReflectNames{
			financial_reportv1connect.FinancialReportServiceName,
		}
	}
}
