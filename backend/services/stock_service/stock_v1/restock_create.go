package stock_v1

import (
	"context"
	"fmt"
	"strings"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	stockv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/stock/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/stock_service/stock_service_models"
)

// RestockCreate — the selling team's CS or admin raises a restock (restock_flow.md, *Transaksi restock dibuat*):
//
//  1. every line's product must be this team's — asked of product_service, outside the DB transaction — and payment_id
//     one of the team's active operational accounts (dibayar-dari-rekening-operasional-tim), asked of financial_account_service;
//  2. kunci resi: the receipt is free when no transaction holds it, or when the one that does is cancelled;
//  3. the transaction, its lines, its `ongoing` log and stock_ongoing on each SKU's statement, in one DB transaction.
func (s *Service) RestockCreate(
	ctx context.Context,
	req *connect.Request[stockv1.RestockCreateRequest],
) (*connect.Response[stockv1.RestockCreateResponse], error) {
	msg := req.Msg

	receipt := strings.TrimSpace(msg.GetReceipt())
	if receipt == "" {
		return nil, invalid("the receipt is required")
	}

	isWarehouse, err := s.teams.IsWarehouse(ctx, msg.GetWarehouseId())
	if err != nil {
		return nil, connect.NewError(connect.CodeUnavailable, err)
	}

	if !isWarehouse {
		return nil, invalid("team %d is not a warehouse", msg.GetWarehouseId())
	}

	productIDs := make([]uint64, 0, len(msg.GetItems()))
	for _, it := range msg.GetItems() {
		productIDs = append(productIDs, it.GetSkuId())
	}

	owners, err := s.products.Owners(ctx, msg.GetTeamId(), productIDs)
	if err != nil {
		return nil, connect.NewError(connect.CodeUnavailable, err)
	}

	// Periksa item terlampir: a single product that is not this team's refuses the whole restock.
	for _, id := range productIDs {
		if owners[id] != msg.GetTeamId() {
			return nil, invalid("product %d is not this team's", id)
		}
	}

	err = s.checkStores(ctx, msg)
	if err != nil {
		return nil, err
	}

	account, found, err := s.accounts.Account(ctx, msg.GetTeamId(), msg.GetPaymentId())
	if err != nil {
		return nil, connect.NewError(connect.CodeUnavailable, err)
	}

	if !found || !account.Active || !account.Operational {
		name := account.Name
		if !found {
			name = fmt.Sprintf("account %d", msg.GetPaymentId())
		}

		return nil, connect.NewError(connect.CodeFailedPrecondition,
			fmt.Errorf("%s is not one of the team's active operational accounts", name))
	}

	by := actorFrom(ctx)
	trx := m.Transaction{
		Type:            m.TypeRestock,
		CreatedBy:       by,
		TeamID:          msg.GetTeamId(),
		WarehouseID:     msg.GetWarehouseId(),
		ShippingID:      msg.GetShippingId(),
		Receipt:         receipt,
		ShippingFee:     msg.GetShippingFee(),
		OrderID:         blankToNil(msg.OrderId),
		Notes:           blankToNil(msg.Notes),
		PaymentID:       &msg.PaymentId,
		ReceiptImageURL: blankToNil(msg.ReceiptImageUrl),
	}

	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		err := tx.Exec(`SELECT pg_advisory_xact_lock(hashtextextended('resi:' || lower(?::text), 0))`, receipt).Error
		if err != nil {
			return dbError(err)
		}

		var inUse bool

		err = tx.Raw(`
			SELECT EXISTS (
				SELECT 1 FROM stock_transactions t
				WHERE lower(t.receipt) = lower(?)
				  AND `+lastStatusOf("t.id")+` IS DISTINCT FROM ?
			)`, receipt, m.StatusCancelled,
		).Scan(&inUse).Error
		if err != nil {
			return dbError(err)
		}

		if inUse {
			return connect.NewError(connect.CodeAlreadyExists, errReceiptInUse(receipt))
		}

		err = tx.Create(&trx).Error
		if err != nil {
			return dbError(err)
		}

		lines := make([]m.TransactionItem, 0, len(msg.GetItems()))
		deltas := map[uint64]statementDelta{}

		for _, it := range msg.GetItems() {
			lines = append(lines, m.TransactionItem{
				TxID:              trx.ID,
				SkuID:             it.GetSkuId(),
				TeamID:            msg.GetTeamId(),
				SupplierID:        it.GetSupplierId(),
				SupplierChannelID: storeOf(it),
				Count:             it.GetCount(),
				Total:             it.GetTotal(),
			})

			d := deltas[it.GetSkuId()]
			d.ongoing += int64(it.GetCount())
			deltas[it.GetSkuId()] = d
		}

		err = tx.Create(&lines).Error
		if err != nil {
			return dbError(err)
		}

		err = logStatus(tx, trx.ID, m.StatusOngoing, by)
		if err != nil {
			return err
		}

		return bumpStatements(tx, msg.GetWarehouseId(), deltas)
	})
	if err != nil {
		return nil, err
	}

	// shortcut: events not published yet (restock_flow.md *kirim kabar*) — publish_created stays false and no retry job
	// exists; build both when a listener for stock-restock events is written.

	return connect.NewResponse(&stockv1.RestockCreateResponse{TxId: trx.ID}), nil
}

// checkStores refuses a line whose store is not a store of that line's supplier (restock_flow.md: "kalau
// supplier_channel_id diisi, toko itu harus milik supplier_id di baris yang sama"). Asked once, outside the DB transaction.
func (s *Service) checkStores(ctx context.Context, msg *stockv1.RestockCreateRequest) error {
	seen := map[uint64]bool{}
	storeIDs := []uint64{}

	for _, it := range msg.GetItems() {
		id := it.GetSupplierChannelId()
		if id != 0 && !seen[id] {
			seen[id] = true
			storeIDs = append(storeIDs, id)
		}
	}

	if len(storeIDs) == 0 {
		return nil
	}

	suppliers, err := s.stores.Suppliers(ctx, msg.GetTeamId(), storeIDs)
	if err != nil {
		return connect.NewError(connect.CodeUnavailable, err)
	}

	for _, it := range msg.GetItems() {
		id := it.GetSupplierChannelId()
		if id != 0 && suppliers[id] != it.GetSupplierId() {
			return invalid("store %d is not a store of supplier %d", id, it.GetSupplierId())
		}
	}

	return nil
}

// storeOf is the line's store, nil when it names none (bought offline).
func storeOf(it *stockv1.RestockCreateItem) *uint64 {
	id := it.GetSupplierChannelId()
	if id == 0 {
		return nil
	}

	return &id
}

func blankToNil(v *string) *string {
	if v == nil || strings.TrimSpace(*v) == "" {
		return nil
	}

	trimmed := strings.TrimSpace(*v)

	return &trimmed
}
