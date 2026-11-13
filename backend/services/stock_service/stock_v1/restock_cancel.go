package stock_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// RestockCancel — the selling team cancels its own restock (restock_flow.md, *Catat Pembatalan*). Only while it is
// still `ongoing`; what it put on stock_ongoing is taken back off, and its receipt is free again.
func (s *Service) RestockCancel(
	ctx context.Context,
	req *connect.Request[stockv1.RestockCancelRequest],
) (*connect.Response[stockv1.RestockCancelResponse], error) {
	msg := req.Msg

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		trx, status, err := lockedRestock(tx, msg.GetTxId())
		if err != nil {
			return err
		}

		if trx.TeamID != msg.GetTeamId() {
			return connect.NewError(connect.CodePermissionDenied, errors.New("this restock is another team's"))
		}

		if status != m.StatusOngoing {
			return illegal(status, "cancelled")
		}

		err = logStatus(tx, trx.ID, m.StatusCancelled, actorFrom(ctx))
		if err != nil {
			return err
		}

		lines := []m.TransactionItem{}

		err = tx.Where("tx_id = ?", trx.ID).Find(&lines).Error
		if err != nil {
			return dbError(err)
		}

		deltas := map[uint64]statementDelta{}

		for _, l := range lines {
			d := deltas[l.SkuID]
			d.ongoing -= int64(l.Count)
			deltas[l.SkuID] = d
		}

		return bumpStatements(tx, trx.WarehouseID, deltas)
	})
	if err != nil {
		return nil, err
	}

	// shortcut: the cancelled event is not published yet (*kirim kabar*) — publish_cancelled stays false; build it
	// with the other stock-restock events.

	return connect.NewResponse(&stockv1.RestockCancelResponse{}), nil
}
