package stock_service_models

import "time"

// The transaction types (model.md). Only restock is written today.
const (
	TypeRestock = "restock"
	TypeReturn  = "return"
)

// Transaction is a row of `stock_transactions` — one restock. Its status is the last row of its status log.
type Transaction struct {
	ID                         uint64 `gorm:"primaryKey"`
	Type                       string
	CreatedBy                  uint64
	TeamID                     uint64
	WarehouseID                uint64
	ShippingID                 uint64
	Receipt                    string
	ShippingFee                uint64
	AdditionalShippingFee      uint64
	AdditionalShippingProofURL *string `gorm:"column:additional_shipping_proof_url"`
	// The photo of the receipt — a private document_service id, not a URL (00002). NULL = none.
	ReceiptImageURL  *string `gorm:"column:receipt_image_url"`
	OrderID          *string
	Notes            *string
	PaymentID        *uint64
	PublishCreated   bool
	PublishCancelled bool
	PublishBilled    bool
	CreatedAt        time.Time
}

func (Transaction) TableName() string {
	return "stock_transactions"
}
