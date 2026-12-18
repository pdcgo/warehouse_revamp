package stock_service_models

// The slot table a move's line is about.
const (
	SlotKindGood   = "good"   // stock_sku_slots
	SlotKindBroken = "broken" // stock_sku_broken_slots
)

// SlotMoveItem is a row of `stock_slot_move_items` — what one source slot gave to one new slot on the destination rack.
type SlotMoveItem struct {
	ID         uint64 `gorm:"primaryKey"`
	MoveID     uint64
	SkuID      uint64
	Kind       string
	FromSlotID uint64
	ToSlotID   uint64
	Count      uint64
}

func (SlotMoveItem) TableName() string {
	return "stock_slot_move_items"
}
