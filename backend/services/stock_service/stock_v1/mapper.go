package stock_v1

import (
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// restockHead is a transaction read with its last status, as List and Detail select it.
type restockHead struct {
	m.Transaction `gorm:"embedded"`
	LastStatus    string
}

// selectHead is the select list that fills a restockHead.
var selectHead = "stock_transactions.*, " + lastStatusOf("stock_transactions.id") + " AS last_status"

// restocksOut builds the wire rows for a page of restocks in two reads — every line of the page, and the dates of its
// steps — never one read per restock.
func restocksOut(db *gorm.DB, heads []restockHead) ([]*stockv1.Restock, error) {
	out := make([]*stockv1.Restock, 0, len(heads))
	if len(heads) == 0 {
		return out, nil
	}

	ids := make([]uint64, 0, len(heads))
	for _, h := range heads {
		ids = append(ids, h.ID)
	}

	items := []m.TransactionItem{}

	err := db.Where("tx_id IN ?", ids).Order("tx_id, id").Find(&items).Error
	if err != nil {
		return nil, dbError(err)
	}

	type stamp struct {
		TxID   uint64
		Status string
		At     time.Time
	}

	stamps := []stamp{}

	err = db.Raw(`
		SELECT tx_id, status, MIN(created_at) AS at
		FROM stock_transaction_status_logs
		WHERE tx_id IN ? AND status <> ?
		GROUP BY tx_id, status`, ids, m.StatusOngoing,
	).Scan(&stamps).Error
	if err != nil {
		return nil, dbError(err)
	}

	byID := make(map[uint64]*stockv1.Restock, len(heads))

	for _, h := range heads {
		r := &stockv1.Restock{
			Id:                         h.ID,
			TeamId:                     h.TeamID,
			WarehouseId:                h.WarehouseID,
			ShippingId:                 h.ShippingID,
			Receipt:                    h.Receipt,
			ShippingFee:                h.ShippingFee,
			AdditionalShippingFee:      h.AdditionalShippingFee,
			AdditionalShippingProofUrl: h.AdditionalShippingProofURL,
			ReceiptImageUrl:            h.ReceiptImageURL,
			OrderId:                    h.OrderID,
			Notes:                      h.Notes,
			Status:                     statusToProto[h.LastStatus],
			CreatedBy:                  h.CreatedBy,
			CreatedAt:                  timestamppb.New(h.CreatedAt),
		}

		if h.PaymentID != nil {
			r.PaymentId = *h.PaymentID
		}

		byID[h.ID] = r
		out = append(out, r)
	}

	seenSku := map[uint64]map[uint64]bool{}
	seenSupplier := map[uint64]map[uint64]bool{}

	for _, it := range items {
		r := byID[it.TxID]
		r.UnitCount += it.Count
		r.LineCount++
		r.ItemsTotal += it.Total

		if seenSku[it.TxID] == nil {
			seenSku[it.TxID] = map[uint64]bool{}
			seenSupplier[it.TxID] = map[uint64]bool{}
		}

		if !seenSku[it.TxID][it.SkuID] {
			seenSku[it.TxID][it.SkuID] = true
			r.SkuIds = append(r.SkuIds, it.SkuID)
		}

		if !seenSupplier[it.TxID][it.SupplierID] {
			seenSupplier[it.TxID][it.SupplierID] = true
			r.SupplierIds = append(r.SupplierIds, it.SupplierID)
		}
	}

	for _, s := range stamps {
		r := byID[s.TxID]
		at := timestamppb.New(s.At)

		switch s.Status {
		case m.StatusArrived:
			r.ArrivedAt = at
		case m.StatusApproved:
			r.ApprovedAt = at
		case m.StatusCancelled:
			r.CancelledAt = at
		}
	}

	return out, nil
}
