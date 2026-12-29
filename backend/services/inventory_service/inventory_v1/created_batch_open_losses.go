package inventory_v1

import (
	"context"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// CreatedBatchOpenLosses is *Buat Batch*'s notice under each line (docs/business/inventory/batch_decision.md
// #the-selling-owner-creates-a-batch, point 7 — *"3 unit hilang di gudang ini masih terbuka — diklaim dulu"*): per
// product asked, the team's lost units in the warehouse that no found has claimed back yet — exactly what the created
// batch's Terima would claim first (inventory_mutations.PostCreatedBatch, the register's `lost` rows with
// claimed_stock_count < claimable_stock_count). A product with none is absent.
//
// Read without a lock, as the form reads: a found or a count may claim the same loss before the Terima, which re-reads
// the register under lock. The goods' owner only — the request's team (use_scope); the roles are the create's (the
// selling Owner and up, the request policy).
func (s *Service) CreatedBatchOpenLosses(
	ctx context.Context,
	req *connect.Request[inventoryv1.CreatedBatchOpenLossesRequest],
) (*connect.Response[inventoryv1.CreatedBatchOpenLossesResponse], error) {
	var rows []struct {
		ProductID uint64
		Units     int64
	}

	// The register's open-loss read, the one the claim uses (warehouse, team × product, lost, still claimable).
	err := s.db.
		WithContext(ctx).
		Model(&models.WarehouseStockProblem{}).
		Select("product_id, SUM(claimable_stock_count - claimed_stock_count) AS units").
		Where("warehouse_id = ? AND team_id = ? AND product_id IN ?",
			req.Msg.GetWarehouseId(), req.Msg.GetTeamId(), req.Msg.GetProductIds()).
		Where("problem_type = ? AND claimed_stock_count < claimable_stock_count", models.ProblemLost).
		Group("product_id").
		Order("product_id").
		Scan(&rows).
		Error
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	out := &inventoryv1.CreatedBatchOpenLossesResponse{
		Losses: make([]*inventoryv1.CreatedBatchOpenLoss, 0, len(rows)),
	}

	for _, r := range rows {
		out.Losses = append(out.Losses, &inventoryv1.CreatedBatchOpenLoss{ProductId: r.ProductID, Units: r.Units})
	}

	return connect.NewResponse(out), nil
}
