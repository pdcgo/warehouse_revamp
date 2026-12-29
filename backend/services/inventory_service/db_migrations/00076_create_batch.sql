-- +goose Up
-- +goose StatementBegin
-- A CREATED BATCH (docs/business/inventory/batch_decision.md#the-selling-owner-creates-a-batch, backlog #560): the
-- selling team's Owner and up bring goods in at the unit price they type — a restock of its own kind that names no
-- paying account, has no parcel and moves no money; the warehouse receives it at Terima as any restock.
--
-- 1. WHAT A RESTOCK IS. `kind` = 'restock' or 'create_batch'; every row already here is a restock (the default — a
--    constant default, so the column is added without rewriting the table).
ALTER TABLE restocks
    ADD COLUMN kind TEXT NOT NULL DEFAULT 'restock' CHECK (kind IN ('restock', 'create_batch'));

-- 2. A CREATED BATCH IS FREE OF MONEY AND PARCEL. Every column below is NOT NULL with an empty default (00005, 00024,
--    00030, 00052), so "empty" is '' or 0:
--      finance_account_id              — no paying account (a restock names the one that paid)
--      payment_type                    — no pre-account payment history
--      receipt                         — no tracking number (resi)
--      receipt_file                    — no photo of the label
--      shipment_id                     — no courier
--      shipment_cost                   — no shipping paid
--      invoice_ref_id                  — no store Order ID
--      warehouse_additional_cost       — no courier's charge at the door (Terima refuses one on a created batch)
--      warehouse_additional_cost_file  — no courier slip (kept only beside a charge)
--    The charge's NOTE is left out: Terima keeps a note as typed even with no charge, and a note moves no money.
ALTER TABLE restocks ADD CONSTRAINT restocks_create_batch_no_money_check CHECK (
    kind = 'restock' OR (
        finance_account_id = 0
        AND payment_type = ''
        AND receipt = ''
        AND receipt_file = ''
        AND shipment_id = 0
        AND shipment_cost = 0
        AND invoice_ref_id = ''
        AND warehouse_additional_cost = 0
        AND warehouse_additional_cost_file = ''
    ));

-- 3. ITS OWN LEDGER KIND (the decision's point 2): its Terima is one `create_batch` transaction, never `restock`, so
--    Analytic's Restock (`tx_type` / `change_type` 'restock') and the owner's restocked stock leave it out. 00025's list
--    plus 'create_batch'.
ALTER TABLE inventory_transactions DROP CONSTRAINT inventory_transactions_tx_type_check;
ALTER TABLE inventory_transactions ADD CONSTRAINT inventory_transactions_tx_type_check CHECK (tx_type IN (
    'order', 'restock', 'return', 'sample', 'transfer_in', 'transfer_out',
    'adjustment', 'revaluation', 'problem', 'found', 'move', 'create_batch'));

-- 4. ITS BATCH AND RACK ROWS, AND THE DAILY FOLD (written as 00043 wrote the corrections): 'create_batch' for its Terima,
--    'create_batch_correction' for a received-count correction of one — never 'restock_correction', which Analytic's
--    Restock reads.
ALTER TABLE batch_logs DROP CONSTRAINT batch_logs_change_type_check;
ALTER TABLE batch_logs ADD CONSTRAINT batch_logs_change_type_check CHECK (change_type IN (
    'order', 'revaluation', 'return', 'restock', 'adjustment', 'broken', 'lost',
    'transfer_in', 'transfer_out', 'found', 'sample', 'restock_correction', 'transfer_correction',
    'create_batch', 'create_batch_correction'));
ALTER TABLE product_placement_logs DROP CONSTRAINT product_placement_logs_change_type_check;
ALTER TABLE product_placement_logs ADD CONSTRAINT product_placement_logs_change_type_check CHECK (change_type IN (
    'order', 'restock', 'return', 'sample', 'transfer_in', 'transfer_out',
    'adjustment', 'move', 'broken', 'lost', 'found', 'restock_correction', 'transfer_correction',
    'create_batch', 'create_batch_correction'));
ALTER TABLE inventory_stock_daily_changes DROP CONSTRAINT inventory_stock_daily_changes_change_type_check;
ALTER TABLE inventory_stock_daily_changes ADD CONSTRAINT inventory_stock_daily_changes_change_type_check CHECK (change_type IN (
    'order', 'revaluation', 'return', 'restock', 'adjustment', 'broken', 'lost',
    'transfer_in', 'transfer_out', 'found', 'sample', 'restock_correction', 'transfer_correction',
    'create_batch', 'create_batch_correction'));
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
-- 00043's lists and 00025's back. A database holding a created batch's rows refuses the Down (its rows break the old
-- CHECKs) — on purpose: dropping them would lose stock.
ALTER TABLE inventory_stock_daily_changes DROP CONSTRAINT inventory_stock_daily_changes_change_type_check;
ALTER TABLE inventory_stock_daily_changes ADD CONSTRAINT inventory_stock_daily_changes_change_type_check CHECK (change_type IN (
    'order', 'revaluation', 'return', 'restock', 'adjustment', 'broken', 'lost',
    'transfer_in', 'transfer_out', 'found', 'sample', 'restock_correction', 'transfer_correction'));
ALTER TABLE product_placement_logs DROP CONSTRAINT product_placement_logs_change_type_check;
ALTER TABLE product_placement_logs ADD CONSTRAINT product_placement_logs_change_type_check CHECK (change_type IN (
    'order', 'restock', 'return', 'sample', 'transfer_in', 'transfer_out',
    'adjustment', 'move', 'broken', 'lost', 'found', 'restock_correction', 'transfer_correction'));
ALTER TABLE batch_logs DROP CONSTRAINT batch_logs_change_type_check;
ALTER TABLE batch_logs ADD CONSTRAINT batch_logs_change_type_check CHECK (change_type IN (
    'order', 'revaluation', 'return', 'restock', 'adjustment', 'broken', 'lost',
    'transfer_in', 'transfer_out', 'found', 'sample', 'restock_correction', 'transfer_correction'));
ALTER TABLE inventory_transactions DROP CONSTRAINT inventory_transactions_tx_type_check;
ALTER TABLE inventory_transactions ADD CONSTRAINT inventory_transactions_tx_type_check CHECK (tx_type IN (
    'order', 'restock', 'return', 'sample', 'transfer_in', 'transfer_out',
    'adjustment', 'revaluation', 'problem', 'found', 'move'));
ALTER TABLE restocks DROP CONSTRAINT restocks_create_batch_no_money_check;
ALTER TABLE restocks DROP COLUMN kind;
-- +goose StatementEnd
