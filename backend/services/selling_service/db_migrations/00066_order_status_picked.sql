-- +goose Up
-- +goose StatementBegin
-- THE ORDER STATUS `picked` (picked-stands-between-confirmed-and-packed): the goods are off the racks and not packed yet,
-- between `processed` and `packed`. A status is text with no CHECK (the mapper guards it), so no column changes and no
-- stored order moves: a processed order stays processed, a packed one packed.
--
--   orders_reprint_label_idx   its predicate names the statuses a parcel is still in the building at (00054, 00057) —
--                              recreated with `picked`, the filter's own literal (selling_v1.reprintLabelCondition), or
--                              the planner stops using it
--
-- ⚠ `picked` was `packed`'s name until 00057, which moved every row off it — so no row holds it today, and one that does
-- from here on means the new status alone.
DROP INDEX IF EXISTS orders_reprint_label_idx;
CREATE INDEX orders_reprint_label_idx ON orders (id)
    WHERE label_printed_at IS NOT NULL AND receipt_changed_at > label_printed_at
      AND status IN ('pending', 'processed', 'picked', 'packed');
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- A picked order is processed again: its goods still have to be packed, which is what processed means without this status.
-- Its timeline row becomes a NOTE, so who and when stay on the history and no report counts it as a second confirm.
UPDATE orders SET status = 'processed' WHERE status = 'picked';

UPDATE order_timeline_logs
SET note = CASE WHEN note = '' THEN 'picked' ELSE note END, status = ''
WHERE status = 'picked';

DROP INDEX IF EXISTS orders_reprint_label_idx;
CREATE INDEX orders_reprint_label_idx ON orders (id)
    WHERE label_printed_at IS NOT NULL AND receipt_changed_at > label_printed_at
      AND status IN ('pending', 'processed', 'packed');
-- +goose StatementEnd
