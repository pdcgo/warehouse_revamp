-- +goose Up
-- AN ORDER CARRIES ITS MARKETPLACE DEDUCTIONS (docs/business/settlement/context_decision.md
-- #an-order-carries-its-marketplace-deductions, owner, 2026-12-21): what the marketplace says it will pay out for an
-- order — its subtotal (Shopee's Subtotal Pesanan, MERCHANDISE_SUBTOTAL), each line it takes or adds with its own words,
-- its own code and its SIGNED amount, and the total (ESCROW_AMOUNT, (Estimasi) Total Penghasilan). The extension reads
-- it at the draft push; the draft keeps it (OrderDraftPush writes it whole, never touched); the order created from the
-- draft keeps it as the draft's row stood when the order's transaction deleted it; Order Placed carries it to
-- settlement. Once an order has it, its Harga jual is the subtotal
-- (#harga-jual-is-the-subtotal-when-the-order-has-its-deductions).
--
-- The same three columns on both tables: `income_deductions` a JSON array `[{"name","code","amount"}]` in the
-- marketplace's order — the lines ride on their row (they are only ever read with it, never searched or joined). All
-- three NULL = no breakdown (an order typed by hand, one from before this, a file import, a marketplace not read yet):
-- today's behaviour, so the rows already stored stay NULL and nothing is backfilled. The CHECK keeps a breakdown whole —
-- never a subtotal without its total or its lines. `sub_total + Σ amount = total` is the push handler's check
-- (san_money.Equal — a 4-place tolerance, which a CHECK cannot share).
--
-- No index: nothing filters or sorts by them here (the Harga jual sort reads them later, measured there).
ALTER TABLE order_drafts
  ADD COLUMN income_sub_total double precision NULL,
  ADD COLUMN income_total double precision NULL,
  ADD COLUMN income_deductions jsonb NULL,
  ADD CONSTRAINT order_drafts_income_breakdown_whole CHECK (
    (income_sub_total IS NULL AND income_total IS NULL AND income_deductions IS NULL)
    OR (income_sub_total IS NOT NULL AND income_total IS NOT NULL AND income_deductions IS NOT NULL)
  );

ALTER TABLE orders
  ADD COLUMN income_sub_total double precision NULL,
  ADD COLUMN income_total double precision NULL,
  ADD COLUMN income_deductions jsonb NULL,
  ADD CONSTRAINT orders_income_breakdown_whole CHECK (
    (income_sub_total IS NULL AND income_total IS NULL AND income_deductions IS NULL)
    OR (income_sub_total IS NOT NULL AND income_total IS NOT NULL AND income_deductions IS NOT NULL)
  );

-- +goose Down
ALTER TABLE orders
  DROP CONSTRAINT orders_income_breakdown_whole,
  DROP COLUMN income_deductions,
  DROP COLUMN income_total,
  DROP COLUMN income_sub_total;

ALTER TABLE order_drafts
  DROP CONSTRAINT order_drafts_income_breakdown_whole,
  DROP COLUMN income_deductions,
  DROP COLUMN income_total,
  DROP COLUMN income_sub_total;
