package stock_service

import (
	"net/http"

	"connectrpc.com/connect"

	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1/stockv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	stock_v1 "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_v1"
)

// NewRegister mounts stock_service's Connect handlers — RackService, MoveService, AdjustmentService, RestockService and SkuService, all
// served by the one stock_v1 impl — under the shared interceptor chain, and reports them for reflection.
func NewRegister(
	mux *http.ServeMux,
	stock *stock_v1.Service,
	opts connect.HandlerOption,
) san_grpc.RegisterHandler {
	return func() san_grpc.ServiceReflectNames {
		mux.Handle(stockv1connect.NewRackServiceHandler(stock, opts))
		mux.Handle(stockv1connect.NewMoveServiceHandler(stock, opts))
		mux.Handle(stockv1connect.NewAdjustmentServiceHandler(stock, opts))
		mux.Handle(stockv1connect.NewRestockServiceHandler(stock, opts))
		mux.Handle(stockv1connect.NewSkuServiceHandler(stock, opts))

		return san_grpc.ServiceReflectNames{
			stockv1connect.RackServiceName,
			stockv1connect.MoveServiceName,
			stockv1connect.AdjustmentServiceName,
			stockv1connect.RestockServiceName,
			stockv1connect.SkuServiceName,
		}
	}
}
