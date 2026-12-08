-- +goose Up
-- +goose StatementBegin
-- THE LOG KEEPS AN ORDER BALANCE AND A SHOP BALANCE (docs/business/settlement/context_decision.md#the-log-keeps-an-order-balance-and-a-shop-balance).
-- Every row now carries two running balances:
--   - order_balance — today's `balance`, renamed: the ORDER's running position after the row (the gap in the profit).
--     A shop entry (order_id IS NULL) has none — NULL, where it used to hold the shop's own direct running balance.
--   - shop_balance — the SHOP's running total after the row over EVERY row of the shop, order rows and shop entries
--     alike, LEAVING OUT THE ESTIMATE (`initial_total` and `initial_total_cancel`): the flow of money in the shop. An
--     estimate row carries the previous value unchanged.
-- `shop_settlements.last_balance` becomes that shop balance's current value — one row for every shop with a log row (its
-- old meaning, the shop entries only, goes).
--
-- EXISTING ROWS are recomputed (dev and e2e data only — nothing is in production): shop_balance running per shop by id,
-- and every shop's account set to its last row's shop_balance — the same sum, so the next post continues the chain.
-- order_balance keeps the old values on order rows.
ALTER TABLE settlement_logs RENAME COLUMN balance TO order_balance;

ALTER TABLE settlement_logs ALTER COLUMN order_balance DROP NOT NULL;

UPDATE settlement_logs
SET order_balance = NULL
WHERE order_id IS NULL;

ALTER TABLE settlement_logs ADD COLUMN shop_balance double precision;

UPDATE settlement_logs l
SET shop_balance = r.running
FROM (
    SELECT id,
           COALESCE(SUM(change) FILTER (WHERE settlement_type NOT IN ('initial_total', 'initial_total_cancel'))
                        OVER (PARTITION BY shop_id ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW), 0) AS running
    FROM settlement_logs
) r
WHERE l.id = r.id;

ALTER TABLE settlement_logs ALTER COLUMN shop_balance SET NOT NULL;

-- One account per shop with any row, at its last row's shop_balance. A shop opened before keeps its team; a shop that
-- only had order rows gets the team of its rows (a shop belongs to one team).
INSERT INTO shop_settlements (shop_id, team_id, last_balance)
SELECT DISTINCT ON (shop_id) shop_id, team_id, shop_balance
FROM settlement_logs
ORDER BY shop_id, id DESC
ON CONFLICT (shop_id) DO UPDATE
SET last_balance = EXCLUDED.last_balance,
    updated_at   = NOW();
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- Back to one `balance`: a shop entry's is again the shop's own direct running balance, and `shop_settlements` again
-- holds the shop entries only — a shop with none loses its account.
UPDATE settlement_logs l
SET order_balance = r.running
FROM (
    SELECT id,
           SUM(change) OVER (PARTITION BY shop_id ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running
    FROM settlement_logs
    WHERE order_id IS NULL
) r
WHERE l.id = r.id;

ALTER TABLE settlement_logs ALTER COLUMN order_balance SET NOT NULL;

ALTER TABLE settlement_logs DROP COLUMN shop_balance;

ALTER TABLE settlement_logs RENAME COLUMN order_balance TO balance;

DELETE FROM shop_settlements s
WHERE NOT EXISTS (SELECT 1 FROM settlement_logs l WHERE l.shop_id = s.shop_id AND l.order_id IS NULL);

UPDATE shop_settlements s
SET last_balance = (SELECT COALESCE(SUM(l.change), 0) FROM settlement_logs l WHERE l.shop_id = s.shop_id AND l.order_id IS NULL),
    updated_at   = NOW();
-- +goose StatementEnd
