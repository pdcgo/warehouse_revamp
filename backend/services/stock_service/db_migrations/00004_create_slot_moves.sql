-- +goose Up
-- +goose StatementBegin

-- SLOT_MOVES — one move of goods between two racks of one warehouse (business/stock_thoni/rack_flow.md "Pindah rak").
-- It changes no statement: the units stay in the same warehouse.
CREATE TABLE stock_slot_moves (
    id           BIGSERIAL   PRIMARY KEY,
    warehouse_id BIGINT      NOT NULL,
    from_rack_id BIGINT      NOT NULL REFERENCES stock_racks (id),
    to_rack_id   BIGINT      NOT NULL REFERENCES stock_racks (id),
    created_by   BIGINT      NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT stock_slot_moves_racks_differ CHECK (from_rack_id <> to_rack_id)
);

-- SLOT_MOVE_ITEMS — one row per source slot taken from. `kind` names the slots' table (good = stock_sku_slots, broken =
-- stock_sku_broken_slots), so the two slot ids carry no foreign key.
CREATE TABLE stock_slot_move_items (
    id           BIGSERIAL PRIMARY KEY,
    move_id      BIGINT    NOT NULL REFERENCES stock_slot_moves (id),
    sku_id       BIGINT    NOT NULL,
    kind         TEXT      NOT NULL,
    from_slot_id BIGINT    NOT NULL,
    to_slot_id   BIGINT    NOT NULL,
    count        BIGINT    NOT NULL,

    CONSTRAINT stock_slot_move_items_kind_known CHECK (kind IN ('good', 'broken')),
    CONSTRAINT stock_slot_move_items_count_positive CHECK (count > 0)
);

CREATE INDEX stock_slot_move_items_move ON stock_slot_move_items (move_id);
-- A moved slot is always NEW, so it is the destination of exactly one row. RestockDetail asks both ways: was this slot
-- born of a move, and what has left it.
CREATE UNIQUE INDEX stock_slot_move_items_to_unique ON stock_slot_move_items (kind, to_slot_id);
CREATE INDEX stock_slot_move_items_from ON stock_slot_move_items (kind, from_slot_id);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE stock_slot_move_items;
DROP TABLE stock_slot_moves;
-- +goose StatementEnd
