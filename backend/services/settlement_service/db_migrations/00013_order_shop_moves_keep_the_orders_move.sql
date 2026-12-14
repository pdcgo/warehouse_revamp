-- +goose Up
-- +goose StatementBegin
-- A FIX THAT COMES BEFORE THE ACCOUNT IS KEPT (an-orders-shop-is-fixed-and-counted-on-the-day, backlog #222). Each claim
-- now also keeps the ORDER's own move as selling made it — the shop the order left and the shop it was filed under —
-- beside the ACCOUNT's applied move (from_shop_id / to_shop_id, unchanged: equal when nothing moved). Selling's history
-- is what settlement reads, whatever order the fixes and the order's events arrive in:
--   - the order event that OPENS the account opens it under the latest fix's order_to_shop_id (largest change_id);
--   - an order event naming a shop the account is not on lands on the account's shop when that shop is any fix's
--     order_from_shop_id — a shop the order was in before that fix.
-- 0 = not known.
--
-- EXISTING CLAIMS are filled from what they hold, the account's from / to: the shop the account was on is one the order
-- was in, and a claim that moved took the order to its to. A claim written before its account existed holds 0 / 0 and
-- stays unknown. (Dev and e2e data only — the app is not in production.)
ALTER TABLE order_settlement_shop_moves
    ADD COLUMN order_from_shop_id BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN order_to_shop_id   BIGINT NOT NULL DEFAULT 0;

UPDATE order_settlement_shop_moves
SET order_from_shop_id = from_shop_id,
    order_to_shop_id   = to_shop_id;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE order_settlement_shop_moves
    DROP COLUMN order_from_shop_id,
    DROP COLUMN order_to_shop_id;
-- +goose StatementEnd
