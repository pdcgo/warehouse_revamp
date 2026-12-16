-- +goose Up
-- +goose StatementBegin
-- THE EXPENSE A ROW BELONGS TO, per team — Biaya's note search (#460, the-expenses-list-takes-the-list-shape): an expense
-- and its corrections match together, so ExpenseList keeps the rows whose expense (`expenseOfRow` in
-- expense_v1/expense_list.go — its own id, or the id an adjustment corrects) is IN the matched set. Without this index an
-- all-time search planned a nested-loop semi join that re-read the whole matched set for every row it walked (≈ 1.1 M
-- comparisons for 20 rows); with it, each row is one index lookup.
--
-- A pure index (a-pure-index-is-added-without-asking), measured by TestPerf_ExpenseListShape at 548 000 rows (ten teams,
-- 54 800 + 2 192 corrections each): an all-time search 652 / 621 → 151 ms (custom plan), 495 / 450 → 275 / 285 ms
-- (generic); an all-time account filter 100 → 25 ms (it reads the team off this smaller index instead of a parallel
-- seq scan of every team); every month read unchanged. Its writers — ExpenseCreate, ExpenseAdjust, the capital
-- listener — within noise (TestPerf_ExpenseListShapeWriters).
--
-- ⚠ The expression must stay byte-for-byte the query's (`expenseOfRow`), or the planner stops using it.
CREATE INDEX expense_records_team_expense_idx
    ON expense_records (team_id, (CASE WHEN adjusts_expense_id > 0 THEN adjusts_expense_id ELSE id END));
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX expense_records_team_expense_idx;
-- +goose StatementEnd
