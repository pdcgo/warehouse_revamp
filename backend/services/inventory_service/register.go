package inventory_service

import (
	"net/http"

	"connectrpc.com/connect"

	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1/inventoryv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
)

// NewRegister mounts inventory_service's Connect handler under the shared interceptor chain and
// reports it for reflection.
func NewRegister(
	mux *http.ServeMux,
	inventory *inventory_v1.Service,
	opts connect.HandlerOption,
) san_grpc.RegisterHandler {
	// Inside the shared chain, so they run as the caller: a refusal a stock count makes names the person who started the
	// count, not their user id (an-abandoned-count-waits-for-the-admin, inventory_v1/count_lock_names.go); a refusal
	// naming a product or a rack by id carries its name too (a-move-is-all-or-nothing, inventory_v1/refusal_names.go).
	opts = connect.WithHandlerOptions(opts, connect.WithInterceptors(inventory.CountRefusalNames(), inventory.RefusalNames()))

	return func() san_grpc.ServiceReflectNames {
		mux.Handle(inventoryv1connect.NewInventoryServiceHandler(inventory, opts))
		mux.Handle(inventoryv1connect.NewRestockRequestServiceHandler(inventory, opts))
		mux.Handle(inventoryv1connect.NewRackServiceHandler(inventory, opts))
		// An order's take and its release, on the decided ledgers — called by the order service while it creates or
		// cancels an order (order_transaction_create.go, order_transaction_release.go).
		mux.Handle(inventoryv1connect.NewOrderTransactionServiceHandler(inventory, opts))
		// A selling team moving its own stock from one warehouse to another, on the decided ledgers (warehouse_transfer_*.go).
		mux.Handle(inventoryv1connect.NewWarehouseTransferServiceHandler(inventory, opts))
		// A parcel the warehouse sends that is not an order — a sample, or a restock's broken units back to its supplier
		// (custom_shipment_*.go, a-custom-shipment-is-a-parcel-that-is-not-an-order).
		mux.Handle(inventoryv1connect.NewCustomShipmentServiceHandler(inventory, opts))
		// The stock count — a session that snapshots and locks the shelf book, counts blind and finalizes into the
		// stock-problem register (opname_*.go).
		mux.Handle(inventoryv1connect.NewOpnameServiceHandler(inventory, opts))
		// A found at the shelf waiting for the warehouse Owner or Admin — reported, listed, approved, rejected, settled by
		// a count (found_request_*.go, an-adjust-found-waits-for-the-owner-or-admin).
		mux.Handle(inventoryv1connect.NewFoundRequestServiceHandler(inventory, opts))
		// Lost stock on the Analytic composer — `metrics/inventory/lost`, read from the report the loss's own transaction
		// writes (lost_metric_*.go, inventory-lost-counts-the-warehouses-custody-losses).
		mux.Handle(inventoryv1connect.NewInventoryAnalyticServiceHandler(inventory, opts))

		// THE LISTENER — /event/<sub_id>/push. A plain HTTP route, not a Connect RPC, so the roling ACL does not reach
		// it: it is the broker's door, restricted at the ingress. Push auth (OIDC/token) is a deployment concern.
		// InventoryTxCancel — the compensation of an order create that failed after its take (push_handler.go).
		mux.Handle("/event/"+InventoryTxCancelSubscription+"/push", event_source.NewMuxPushHandler(NewInventoryPushHandler(inventory)))
		// OrderCancelled — a cancelled order's stock released by its key (inventory-returns-stock-on-order-cancelled).
		mux.Handle("/event/"+InventoryOrderCancelledSubscription+"/push",
			event_source.NewMuxPushHandler(NewInventoryPushHandler(inventory)))
		// OrderStatusChanged and OrderReturnAccepted — a return on the way marked, and ended by the accept or a move into
		// lost (analytic-gains-an-assets-category, ongoing_return_listener.go).
		mux.Handle("/event/"+InventoryOrderMovedSubscription+"/push",
			event_source.NewMuxPushHandler(NewInventoryPushHandler(inventory)))
		mux.Handle("/event/"+InventoryOrderReturnAcceptedSubscription+"/push",
			event_source.NewMuxPushHandler(NewInventoryPushHandler(inventory)))

		return san_grpc.ServiceReflectNames{
			inventoryv1connect.InventoryServiceName,
			inventoryv1connect.RestockRequestServiceName,
			inventoryv1connect.RackServiceName,
			inventoryv1connect.OrderTransactionServiceName,
			inventoryv1connect.WarehouseTransferServiceName,
			inventoryv1connect.CustomShipmentServiceName,
			inventoryv1connect.OpnameServiceName,
			inventoryv1connect.FoundRequestServiceName,
			inventoryv1connect.InventoryAnalyticServiceName,
		}
	}
}
