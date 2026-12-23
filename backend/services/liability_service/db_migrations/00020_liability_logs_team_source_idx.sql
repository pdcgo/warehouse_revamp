-- +goose Up
-- +goose StatementBegin

-- THE CANCEL'S READ OF WHAT WAS CHARGED — a pure index (a-pure-index-is-added-without-asking): no query, write,
-- constraint or result changes. Backlog #550.
--
-- Every order cancel (ReverseOrder), and a placement that finds its cancel already kept (#549), reads the selling team's
-- order-fee legs of that one order: `team_id = ? AND source_id = ? AND reversal = false AND source_type IN
-- ('order_fee', 'product_fee')`. The read does not know the counterparties, and every index starting with team_id puts
-- counterparty_id (or created_at) second — so it walked ALL the team's entries of `liability_logs_source_idx`, a cost
-- that grows with every order the team ever placed. With (team_id, source_id) it is one probe.
--
-- Measured (TestPerf_OrderFeesReverseRead — a committed, vacuumed copy: a busy selling team's 10 000 orders, 22 000
-- legs, beside 1 096 000 legs of 40 sellers × 25 warehouses; one process, without → with → with → without): the read
-- 1.10 · 1.18 → 0.030 · 0.028 ms (custom and generic plan alike), a cancel 8.63 · 8.54 → 7.16 · 7.15 ms, a cancel that
-- comes first 2.98 · 3.01 → 1.68 · 1.72 ms; at 100 000 orders the read 11.86 · 11.06 → 0.026 · 0.030 ms and a cancel
-- 19.69 · 19.68 → 7.08 · 7.09 ms. No other read of liability_logs uses it or slows. Every leg adds one entry: the
-- INSERT 49–56 → 54–62 µs, every writer's whole call within noise (PostEntry 2.03 · 1.88 → 1.92 · 1.84 ms).
CREATE INDEX liability_logs_team_source_idx ON liability_logs (team_id, source_id);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX liability_logs_team_source_idx;
-- +goose StatementEnd
