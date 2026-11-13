package stock_service_models

import "time"

// The statuses of a transaction (model.md, TRANSACTION_STATUS_LOGS).
const (
	StatusOngoing   = "ongoing"
	StatusArrived   = "arrived"
	StatusApproved  = "approved"
	StatusCancelled = "cancelled"
)

// TransactionStatusLog is a row of `stock_transaction_status_logs` — one step, and who took it.
type TransactionStatusLog struct {
	ID        uint64 `gorm:"primaryKey"`
	TxID      uint64
	Status    string
	CreatedBy uint64
	CreatedAt time.Time
}

func (TransactionStatusLog) TableName() string {
	return "stock_transaction_status_logs"
}
