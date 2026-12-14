-- +goose Up
-- A DRAFT CARRIES THE RESI (docs/technical/frontend/san_warehouse_extension_decision.md#its-parts-talk-through-connectrpc-service-worker,
-- the 2026-12-08 line, owner A): the courier's tracking number the app read off the marketplace, so the order form
-- opened from the draft starts with it in its Resi field. '' is none — every draft before this has none, so the
-- default is already true to them.
--
-- OrderDraftPush / OrderDraftUpdate write it trimmed, up to 64 characters — the order's own rule
-- (OrderCreateRequest.receipt_code) — no CHECK here: the rule is the service's, as the order's is (orders.receipt).
--
-- No index and not unique: nothing reads drafts by their resi, and placing keeps whatever the order form checks today.
ALTER TABLE order_drafts ADD COLUMN receipt_code TEXT NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE order_drafts DROP COLUMN receipt_code;
