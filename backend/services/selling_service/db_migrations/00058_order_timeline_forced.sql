-- +goose Up
-- PAKSA DIKEMAS IS STORED AS A MARK (docs/business/inventory/order_decision.md#a-warehouse-may-force-an-order-to-picked-without-scanning,
-- its 🔄 *Stored as a mark*; docs/technical/frontend/warehouse_order_list_decision.md#the-pick-station-design-is-accepted,
-- point 2): a warehouse may move a confirmed order to packed WITHOUT the item scan, and that move's history row says so —
-- *Dikemas · dipaksa, tanpa scan · oleh <who>* — so a wrong parcel can be traced later and forced moves can be counted.
--
-- On the move's own `packed` row, beside its actor and `from = warehouse`, rather than a column on `orders`: it describes
-- that one moment, and an order handed back to pending and packed again by scan keeps the earlier forced row as it was.
-- OrderStatusChange writes it, and only on a warehouse's processed → packed (refused on every other move). False on every
-- other row — no move before this column was forced, so the old rows are already true to what happened.
--
-- No index: nothing reads by it yet (counting or filtering forced moves is a later screen's, with its own measured index).
ALTER TABLE order_timeline_logs ADD COLUMN forced BOOLEAN NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE order_timeline_logs DROP COLUMN forced;
