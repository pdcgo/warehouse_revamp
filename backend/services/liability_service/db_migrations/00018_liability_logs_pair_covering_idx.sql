-- +goose Up
-- +goose StatementBegin

-- THE POSITION PROBE'S COVERING INDEX — a pure index (a-pure-index-is-added-without-asking): no query, write, constraint
-- or result changes.
--
-- A pair's position at a moment is the `balance_after` of its last leg posted before it — LiabilityPositionAsOf's read,
-- and every Hutang & Piutang figure (metric_query.go's positionAt): `team_id, counterparty_id = the pair AND
-- created_at < edge ORDER BY id DESC LIMIT 1`. On `liability_logs_pair_idx (team_id, counterparty_id, id DESC)` that
-- probe walks back from the pair's newest leg and fetches every leg's heap row to test its created_at — a year back,
-- 366 heap rows per pair — and the root team probes all 2 000 pairs, twice per metric. With created_at and
-- balance_after INCLUDEd the walk is an index-only scan once autovacuum has set the visibility map (an append-only
-- table's insert-triggered autovacuum does). `liability_logs_pair_idx` stays: dropping it is not this migration's call.
--
-- Measured (TestPerf_LiabilityMetricCoveringIndex — 1 096 000 legs, 2 000 pairs, committed and vacuumed, one process,
-- without → with → with → without): root SUMMARY 2 900 · 2 794 → 171 · 188 ms, root by counterparty (a page of 20)
-- 240 · 248 → 57 · 60 ms, root monthly 4 635 · 3 906 → 2 053 · 2 462 ms, a warehouse's SUMMARY 32 · 20 → 5 · 5 ms,
-- LiabilityPositionAsOf a year back 6.6 · 7.1 → 1.9 · 2.4 ms; no other read of liability_logs slower. Every leg adds
-- one entry (two a posting): each writer's whole call stays within noise (PostEntry 2.26 · 1.99 → 2.22 · 1.99 ms), the
-- INSERT alone 46–60 µs either way.
CREATE INDEX liability_logs_pair_covering_idx
    ON liability_logs (team_id, counterparty_id, id DESC) INCLUDE (created_at, balance_after);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX liability_logs_pair_covering_idx;
-- +goose StatementEnd
