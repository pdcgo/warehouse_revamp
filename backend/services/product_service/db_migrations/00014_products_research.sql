-- +goose Up
-- THE PRODUCT'S RISET SWITCH (a-research-team-marks-its-research-products, owner 2026-12-09).
--
-- Only a research team's products can be marked Riset — the team's switch is team_service's `teams.research`, set by
-- Root or the Administrator — and the team's own Selling Owner and Selling Admin (Root and the Administrator too) mark a
-- product through ProductUpdate. A product reads Riset only while its team is a research team: switched off, the team's
-- products keep this mark stored and none reads as Riset; switched back on, they read again. So this column is the
-- product's own switch, never its division — Discover computes the division from it and the team marks it is handed
-- (product_v1.TeamMarks), never joining `teams` (HARD RULE 3).
--
-- NOT NULL DEFAULT false: no product is marked until a person marks it.
--
-- No index: Discover's Riset narrows by `research AND team_id = ANY(<the research teams>)` over a handful of teams, which
-- products_team_active_idx already finds (≈ 1–2 ms at 30 000 products, 300 marked). A partial index on the marked rows
-- was measured in discover_division_perf_test.go, with and without in one process: −1.7 ms in one run, nothing in a
-- second (the planner then took a seq scan) — no gain worth a write-path index, so none (a-pure-index-is-added-without-asking).
ALTER TABLE products ADD COLUMN research BOOLEAN NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE products DROP COLUMN research;
