-- +goose Up

-- A RESI ANOTHER TEAM'S RESTOCK HOLDS (a-reference-in-use-stops-the-restock-form, its 🔄 2026-12-09, owner B — warn,
-- and let the save through): RestockReceiptHeldByOtherTeam asks whether a restock of any OTHER team, not cancelled,
-- carries the resi typed on the form — asked once per typing pause.
--
-- 00048's `restocks_receipt_in_use_idx` leads with `team_id`, so a question about every team but one walks the whole
-- index (Postgres 17 has no skip scan): 9–10 ms at 200 000 restocks for the usual answer, nobody, growing with every
-- restock of every team. This index is the resi alone, under 00048's own predicate and expression word for word — the
-- read repeats them — so it answers in one probe whatever the table's size (0.04 ms execution; probe:
-- inventory_v1/restock_receipt_held_by_other_team_perf_test.go). Not unique: two teams may hold one resi; the per-team
-- rule stays 00048's. Its columns are ones 00048 already indexes (`receipt`, and `status` in the predicate), so no update
-- that was HOT stops being HOT; a write that already adds 00048's entry adds this one beside it.
CREATE INDEX restocks_receipt_any_team_idx ON restocks (lower(btrim(receipt)))
    WHERE status <> 'cancelled' AND btrim(receipt) <> '';

-- +goose Down
DROP INDEX IF EXISTS restocks_receipt_any_team_idx;
