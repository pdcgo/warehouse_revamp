-- +goose Up
-- +goose StatementBegin
-- THE FOURTEENTH TYPE, `deduction` (*Potongan*), gets its report column
-- (the-create-deductions-are-sourced-order-create-deduction). WIDENED WITH THE POST, never after it: the fold refuses
-- a type it has no column for, and nothing compares the report with the log (#the-reconcile-check-is-not-built).
--
-- ⚠ It counts in the POSITION like every column — the fold adds it to `change` and the carry — because a deduction
-- is part of the order's estimate: Estimasi −100.000, its deductions +12.000, the payout +88.000 leave the order, and
-- the report, at 0. Existing rows hold no deduction (none was posted before this), so the default 0 is exact.
ALTER TABLE shop_settlement_daily_reports
    ADD COLUMN deduction double precision NOT NULL DEFAULT 0;

ALTER TABLE user_settlement_daily_reports
    ADD COLUMN deduction double precision NOT NULL DEFAULT 0;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
ALTER TABLE user_settlement_daily_reports
    DROP COLUMN deduction;

ALTER TABLE shop_settlement_daily_reports
    DROP COLUMN deduction;
-- +goose StatementEnd
