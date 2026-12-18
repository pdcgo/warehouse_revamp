-- +goose Up
-- +goose StatementBegin
-- RackHistoryList asks what happened on ONE rack: the moves out of it, the moves into it, the adjustments on it. Its
-- placements, and the broken goods brought from another rack, are found by the slots' own rack indexes.
CREATE INDEX stock_slot_moves_from_rack ON stock_slot_moves (from_rack_id);
CREATE INDEX stock_slot_moves_to_rack ON stock_slot_moves (to_rack_id);
CREATE INDEX stock_adjustments_rack ON stock_adjustments (rack_id);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX stock_adjustments_rack;
DROP INDEX stock_slot_moves_to_rack;
DROP INDEX stock_slot_moves_from_rack;
-- +goose StatementEnd
