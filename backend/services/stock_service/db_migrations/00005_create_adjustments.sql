-- +goose Up
-- +goose StatementBegin

-- ADJUSTMENTS — goods on a rack turned out broken, lost, or found again (business/stock_thoni/adjustment_flow.md). One
-- type on one rack; it counts at once and is never changed or deleted.
CREATE TABLE stock_adjustments (
    id           BIGSERIAL   PRIMARY KEY,
    warehouse_id BIGINT      NOT NULL,
    type         TEXT        NOT NULL,
    rack_id      BIGINT      NOT NULL REFERENCES stock_racks (id),
    created_by   BIGINT      NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT stock_adjustments_type_known CHECK (type IN ('broken', 'lost', 'found'))
);

-- ADJUSTMENT_ITEMS — one row per source slot. The type names the slots' tables (broken, lost: from stock_sku_slots into
-- the broken or lost slots; found: from stock_sku_lost_slots into stock_sku_slots), so the two slot ids carry no foreign
-- key. A found unit with no recorded loss has no source.
CREATE TABLE stock_adjustment_items (
    id            BIGSERIAL PRIMARY KEY,
    adjustment_id BIGINT    NOT NULL REFERENCES stock_adjustments (id),
    sku_id        BIGINT    NOT NULL,
    from_slot_id  BIGINT,
    to_slot_id    BIGINT    NOT NULL,
    count         BIGINT    NOT NULL,

    CONSTRAINT stock_adjustment_items_count_positive CHECK (count > 0)
);

CREATE INDEX stock_adjustment_items_adjustment ON stock_adjustment_items (adjustment_id);
-- RestockDetail asks both ways: what has left this slot, and was it born of an adjustment.
CREATE INDEX stock_adjustment_items_from ON stock_adjustment_items (from_slot_id);
CREATE INDEX stock_adjustment_items_to ON stock_adjustment_items (to_slot_id);

-- NULL = broken or lost when the restock was received; set = it happened in the warehouse.
ALTER TABLE stock_sku_broken_slots ADD COLUMN adjustment_id BIGINT REFERENCES stock_adjustments (id);
ALTER TABLE stock_sku_lost_slots ADD COLUMN adjustment_id BIGINT REFERENCES stock_adjustments (id);

-- A lost record empties as its units are found.
ALTER TABLE stock_sku_lost_slots DROP CONSTRAINT stock_sku_lost_slots_count_positive;
ALTER TABLE stock_sku_lost_slots ADD CONSTRAINT stock_sku_lost_slots_count_not_negative CHECK (count >= 0);

-- Found goods look for the SKU's oldest loss in the warehouse, then for its newest good slot there.
CREATE INDEX stock_sku_lost_slots_open ON stock_sku_lost_slots (warehouse_id, sku_id, created_at, id) WHERE count > 0;
CREATE INDEX stock_sku_slots_newest ON stock_sku_slots (warehouse_id, sku_id, created_at DESC, id DESC);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX stock_sku_slots_newest;
DROP INDEX stock_sku_lost_slots_open;
ALTER TABLE stock_sku_lost_slots DROP CONSTRAINT stock_sku_lost_slots_count_not_negative;
-- NOT VALID: losses found in full stand at 0 and stay.
ALTER TABLE stock_sku_lost_slots ADD CONSTRAINT stock_sku_lost_slots_count_positive CHECK (count > 0) NOT VALID;
ALTER TABLE stock_sku_lost_slots DROP COLUMN adjustment_id;
ALTER TABLE stock_sku_broken_slots DROP COLUMN adjustment_id;
DROP TABLE stock_adjustment_items;
DROP TABLE stock_adjustments;
-- +goose StatementEnd
