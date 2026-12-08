-- +goose Up
-- +goose StatementBegin
-- THE SEARCH OVER ENTRI TOKO'S REFERENCE COLUMN (docs/technical/frontend/settlement_report_decision.md#shop-entries-search-the-reference):
-- settlement asks, once per search, for the rows whose statement line's order ref holds the text —
-- SettlementLogIdsByOrderRef. Only a line POSTED to the shop because its ref found no order or several shows its ref,
-- so the index holds those alone (~9% of the lines), the ref and the row it posted carried in it. Its predicate is
-- repeated as a LITERAL in the read (shopRefLines), or the planner cannot prove it applies. Lines are written once and
-- never updated, so an import pays one small index insert per such line and nothing else.
CREATE INDEX uploaded_file_lines_shop_ref_idx ON uploaded_file_lines (uploaded_file_id)
    INCLUDE (order_ref, settlement_log_id)
    WHERE outcome = 'posted' AND reason IN ('no_order', 'several_orders');
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX IF EXISTS uploaded_file_lines_shop_ref_idx;
-- +goose StatementEnd
