-- +goose Up
-- +goose StatementBegin
-- THE ORDER STATUS `picked` IS `packed` (the-picked-status-is-renamed-packed-inside-too, owner 2026-11-30: "B", then
-- "We don't go production, so it's safe"): one name from the database to the screen, which reads Dikemas / Packed
-- (the-picked-step-reads-dikemas). Every place selling keeps an ORDER status by its text moves with it:
--
--   orders.status                  'picked' → 'packed'
--   order_timeline_logs.status     the status a row moved INTO (00017)
--   order_daily_reports.metric     Order status moves' count 'moves_picked' → 'moves_packed' (00052), and its CHECK
--   order_event_logs.raw           a claimed OrderStatusChanged's fromStatus / toStatus — the stored protojson of the
--                                  event (00030), so a figure questioned later reads the status by its one name
--   orders_reprint_label_idx       its predicate names the status (00054) — recreated with the filter's new literal
--                                  (selling_v1.reprintLabelCondition), or the planner stops using it
--
-- 'packed' was this status's name BEFORE 00015 (packed → picked); 00015 moved every row off it and nothing has written
-- it since, so no row holds it today and nothing merges. No other service keeps an order status as text (a restock's
-- and a custom shipment's own `picked` are theirs, not an order's, and stay).
UPDATE orders SET status = 'packed' WHERE status = 'picked';

UPDATE order_timeline_logs SET status = 'packed' WHERE status = 'picked';

ALTER TABLE order_daily_reports DROP CONSTRAINT order_daily_reports_metric_check;
UPDATE order_daily_reports SET metric = 'moves_packed' WHERE metric = 'moves_picked';
ALTER TABLE order_daily_reports ADD CONSTRAINT order_daily_reports_metric_check
    CHECK (metric IN ('created', 'cancelled', 'return_created', 'return_arrived', 'lost_created', 'warehouse_fee',
                      'moves_confirmed', 'moves_back_to_pending', 'moves_packed', 'moves_handed_over', 'moves_shipped',
                      'moves_problem', 'moves_completed', 'moves_disputes_resolved'));

-- protojson spaces its output at random, so the match allows whitespace around the colon and keeps what it found.
UPDATE order_event_logs
SET raw = convert_to(regexp_replace(convert_from(raw, 'UTF8'),
                                    '"(fromStatus|toStatus)"(\s*):(\s*)"picked"', '"\1"\2:\3"packed"', 'g'), 'UTF8')
WHERE id LIKE 'order-status-changed:%'
  AND convert_from(raw, 'UTF8') ~ '"(fromStatus|toStatus)"\s*:\s*"picked"';

DROP INDEX IF EXISTS orders_reprint_label_idx;
CREATE INDEX orders_reprint_label_idx ON orders (id)
    WHERE label_printed_at IS NOT NULL AND receipt_changed_at > label_printed_at
      AND status IN ('pending', 'processed', 'packed');
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- Back to `picked`, every place the Up moved. Every 'packed' is this status (00015 left none of the old one), so the
-- way back is exact.
DROP INDEX IF EXISTS orders_reprint_label_idx;
CREATE INDEX orders_reprint_label_idx ON orders (id)
    WHERE label_printed_at IS NOT NULL AND receipt_changed_at > label_printed_at
      AND status IN ('pending', 'processed', 'picked');

UPDATE order_event_logs
SET raw = convert_to(regexp_replace(convert_from(raw, 'UTF8'),
                                    '"(fromStatus|toStatus)"(\s*):(\s*)"packed"', '"\1"\2:\3"picked"', 'g'), 'UTF8')
WHERE id LIKE 'order-status-changed:%'
  AND convert_from(raw, 'UTF8') ~ '"(fromStatus|toStatus)"\s*:\s*"packed"';

ALTER TABLE order_daily_reports DROP CONSTRAINT order_daily_reports_metric_check;
UPDATE order_daily_reports SET metric = 'moves_picked' WHERE metric = 'moves_packed';
ALTER TABLE order_daily_reports ADD CONSTRAINT order_daily_reports_metric_check
    CHECK (metric IN ('created', 'cancelled', 'return_created', 'return_arrived', 'lost_created', 'warehouse_fee',
                      'moves_confirmed', 'moves_back_to_pending', 'moves_picked', 'moves_handed_over', 'moves_shipped',
                      'moves_problem', 'moves_completed', 'moves_disputes_resolved'));

UPDATE order_timeline_logs SET status = 'picked' WHERE status = 'packed';

UPDATE orders SET status = 'picked' WHERE status = 'packed';
-- +goose StatementEnd
