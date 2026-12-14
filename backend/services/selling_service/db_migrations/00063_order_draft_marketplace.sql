-- +goose Up
-- A DRAFT CARRIES ITS MARKETPLACE (docs/technical/frontend/san_warehouse_extension_decision.md
-- #an-extension-draft-carries-its-marketplace, owner, 2026-12-11): which marketplace the side panel read the order on —
-- Shopee or TikTok Shop, the tab's — so the order form opened from the draft starts with its Marketplace picked. The
-- shops table's own codes (`shops.marketplace`: 'shopee', 'tiktok', …, san_marketplace); '' = not known.
--
-- OrderDraftPush writes it on a new draft, and on a re-push only when the push sends one (not UNSPECIFIED) — the tab's
-- fact, never a person's edit: no touched mark, and OrderDraftUpdate does not take it. No CHECK here: the codes are the
-- service's (san_marketplace + the enum's defined_only), as `shops.marketplace`'s are (the #80 drift trap).
--
-- No index: nothing reads drafts by their marketplace.
ALTER TABLE order_drafts ADD COLUMN marketplace TEXT NOT NULL DEFAULT '';

-- ⚠ my spec — every draft that names a shop takes that shop's marketplace (warehouse_revamp holds no production data):
-- a draft pushed before this has none of its own, and its shop's is what the panel's tab was. A draft with no shop, or
-- whose shop is gone, stays ''. Both tables are selling's own.
UPDATE order_drafts d
SET marketplace = s.marketplace
FROM shops s
WHERE s.id = d.shop_id
  AND d.shop_id <> 0;

-- +goose Down
ALTER TABLE order_drafts DROP COLUMN marketplace;
