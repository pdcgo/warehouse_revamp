-- +goose Up
-- +goose StatementBegin

-- A ROOT EDIT OF A PRODUCT WRITES A RIWAYAT LINE (backlog #179 part B — docs/business/product/context_decision.md:
-- a-root-edit-of-a-product-writes-a-riwayat-line; docs/business/user/context_decision.md:
-- an-override-is-stamped-in-every-service). When Root or the System Administrator edits a product of a team they hold no
-- role in (ProductUpdate, san_auth.IsOverride), the product's history (00011) gets ONE `updated` line in the SAME
-- transaction as the edit: each field the edit changed, old → new, who (actor_id), is_override = true. The team's own
-- edits write none (the decision's option B, not chosen); an edit that changes nothing writes none.
--
-- ⚠ BUILD DETAIL — the changes ride on the line as a JSONB ARRAY, not a child table:
--
--     [{"field": "name", "old": "Gula Aren Cair 500ml", "new": "Gula Aren Cair 1L"}, …]
--
-- at most eight (one per field ProductUpdate can change), in the form's order. They are only ever read WITH their line —
-- ProductLogList's one page read by (product_id, id DESC) on product_logs_product_idx — never searched, filtered or
-- joined, so a child table would cost a second INSERT per edit and a second read per page for nothing. Values are text
-- the screen formats (ids, basis points and units in decimal, a lock as true/false, a name or code as saved); a field with
-- no short text value (the description, the pictures) is named with both values empty. A `code_changed` line carries [].
--
-- The column CHECKs on the codes become one shape CHECK per kind: a `code_changed` line still needs both codes and no
-- changes; an `updated` line has no codes — a code correction is one of its changes, so it never reads as a FORMER code
-- (every former-code read keeps `kind = 'code_changed'`) — and at least one change. Adding the column with a constant
-- default rewrites no row; the new CHECK reads the table once.
ALTER TABLE product_logs ADD COLUMN changes JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE product_logs DROP CONSTRAINT product_logs_kind_check;
ALTER TABLE product_logs DROP CONSTRAINT product_logs_old_code_check;
ALTER TABLE product_logs DROP CONSTRAINT product_logs_new_code_check;

ALTER TABLE product_logs ADD CONSTRAINT product_logs_kind_shape_check CHECK (
    (kind = 'code_changed' AND old_code <> '' AND new_code <> '' AND changes = '[]'::jsonb)
    OR (kind = 'updated' AND old_code = '' AND new_code = '' AND jsonb_typeof(changes) = 'array'
        AND changes <> '[]'::jsonb)
);

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DELETE FROM product_logs WHERE kind = 'updated';

ALTER TABLE product_logs DROP CONSTRAINT product_logs_kind_shape_check;

ALTER TABLE product_logs ADD CONSTRAINT product_logs_kind_check CHECK (kind IN ('code_changed'));
ALTER TABLE product_logs ADD CONSTRAINT product_logs_old_code_check CHECK (old_code <> '');
ALTER TABLE product_logs ADD CONSTRAINT product_logs_new_code_check CHECK (new_code <> '');

ALTER TABLE product_logs DROP COLUMN changes;
-- +goose StatementEnd
