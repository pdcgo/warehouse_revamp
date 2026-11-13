package stock_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// RestockArrive — the warehouse marks the box as arrived (restock_flow.md, *Tandai Tiba di Gudang*). Only an
// `ongoing` restock of THIS warehouse; the courier's extra charge and its slip are recorded when there is one. The
// statements do not change.
func (s *Service) RestockArrive(
	ctx context.Context,
	req *connect.Request[stockv1.RestockArriveRequest],
) (*connect.Response[stockv1.RestockArriveResponse], error) {
	msg := req.Msg
	fee := msg.GetAdditionalShippingFee()

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		trx, status, err := lockedRestock(tx, msg.GetTxId())
		if err != nil {
			return err
		}

		if trx.WarehouseID != msg.GetWarehouseId() {
			return connect.NewError(connect.CodePermissionDenied, errors.New("this restock is going to another warehouse"))
		}

		if status != m.StatusOngoing {
			return illegal(status, "marked arrived")
		}

		err = logStatus(tx, trx.ID, m.StatusArrived, actorFrom(ctx))
		if err != nil {
			return err
		}

		if fee.GetValue() == 0 {
			return nil
		}

		err = tx.Model(&m.Transaction{}).Where("id = ?", trx.ID).Updates(map[string]any{
			"additional_shipping_fee":       fee.GetValue(),
			"additional_shipping_proof_url": blankToNil(fee.ImageOfProofUrl),
		}).Error
		if err != nil {
			return dbError(err)
		}

		return nil
	})
	if err != nil {
		return nil, err
	}

	// shortcut: the billing event is not published yet (*kirim kabar*) — publish_billed stays false; build it with the
	// other stock-restock events.

	return connect.NewResponse(&stockv1.RestockArriveResponse{}), nil
}
