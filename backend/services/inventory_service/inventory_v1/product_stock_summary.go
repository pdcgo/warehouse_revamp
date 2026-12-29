package inventory_v1

import (
	"context"
	"database/sql"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// ProductStockSummary answers the Info tab's stat tiles in ONE read (#209) — Ready and Ongoing stock,
// when it was last counted, and the last delivery. One aggregate call keeps the header cheap.
//
// It answers only what THIS service owns. The Last-order and Last-return tiles link into other
// services (selling / return) and the page resolves them separately — this read never fabricates a
// number it cannot stand behind.
func (s *Service) ProductStockSummary(
	ctx context.Context,
	req *connect.Request[inventoryv1.ProductStockSummaryRequest],
) (*connect.Response[inventoryv1.ProductStockSummaryResponse], error) {
	warehouseID := req.Msg.GetTeamId()
	productID := req.Msg.GetProductId()

	db := s.db.WithContext(ctx)

	// READY — the units the batches hold here, and their value: every batch carries its price, so nothing is unknown. The
	// value is the warehouse's list's too (warehouseStockValue): one rule for the page and the list's *Stock value*.
	var readyQty int64

	err := db.Raw(`SELECT COALESCE(SUM(stock_count), 0) FROM batches WHERE warehouse_id = ? AND product_id = ?`,
		warehouseID, productID).Scan(&readyQty).Error
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	values, err := stockValueOf(db, warehouseID, []uint64{productID})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	readyValue := values[productID]

	// ONGOING — inbound on restocks not yet accepted, and the estimated cost of those lines. A created batch is left out —
	// stock only at its Terima (the-selling-owner-creates-a-batch), as Analytic's Ongoing Stock.
	type ongoing struct {
		Qty   int64
		Value float64
	}

	var o ongoing

	err = db.Raw(`
		SELECT COALESCE(SUM(i.count), 0) AS qty, COALESCE(SUM(i.total), 0) AS value
		FROM restock_items i
		JOIN restocks r ON r.id = i.restock_id
		WHERE r.warehouse_id = ? AND i.product_id = ? AND r.status IN ? AND r.kind = 'restock'`,
		warehouseID, productID, restockInboundStatuses).Scan(&o).Error
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	// Last counted — the most recent count on any rack: a recount's `adjustment` rack row, or a finished stock count
	// that held a row of it (lastCountedOf — the warehouse's list's *Last counted* too). Absent when never counted.
	counted, err := lastCountedOf(db, warehouseID, []uint64{productID})
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	lastCounted, wasCounted := counted[productID]

	// Last delivery — the newest restock that minted a batch of it here. NULL when never delivered here.
	var lastRestock sql.NullInt64

	err = db.Raw(`SELECT MAX(r.id) FROM restocks r JOIN batches b ON b.transaction_id = r.transaction_id
		 WHERE b.warehouse_id = ? AND b.product_id = ?`,
		warehouseID, productID).Scan(&lastRestock).Error
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	out := &inventoryv1.ProductStockSummaryResponse{
		ReadyQty:        readyQty,
		ReadyValue:      readyValue,
		OngoingQty:      o.Qty,
		OngoingValueEst: o.Value,
	}

	if wasCounted {
		out.LastCountedUnix = lastCounted.Unix()
	}
	if lastRestock.Valid {
		out.LastRestockId = uint64(lastRestock.Int64)
	}

	return connect.NewResponse(out), nil
}
