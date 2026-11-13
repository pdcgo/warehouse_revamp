package stock_service_models

// TransactionItem is a row of `stock_transaction_items` — one line of a restock: a SKU, its supplier, how many and
// what they cost together (without shipping).
type TransactionItem struct {
	ID         uint64 `gorm:"primaryKey"`
	TxID       uint64
	SkuID      uint64
	TeamID     uint64
	SupplierID uint64
	// The supplier's store it was bought from — NULL = offline. A store of SupplierID, checked at create.
	SupplierChannelID *uint64
	Count             uint64
	Total             uint64
}

func (TransactionItem) TableName() string {
	return "stock_transaction_items"
}
