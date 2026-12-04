package app_service

import (
	"net/http"

	"connectrpc.com/connect"

	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1/appv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	app_v1 "github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_v1"
)

// NewRegister mounts app_service's AppService — the apps Root publishes and the teams download
// (root-publishes-apps-and-the-teams-download-them) — under the shared interceptor chain and reports it for reflection.
func NewRegister(
	mux *http.ServeMux,
	apps *app_v1.Service,
	opts connect.HandlerOption,
) san_grpc.RegisterHandler {
	return func() san_grpc.ServiceReflectNames {
		mux.Handle(appv1connect.NewAppServiceHandler(apps, opts))

		return san_grpc.ServiceReflectNames{
			appv1connect.AppServiceName,
		}
	}
}
