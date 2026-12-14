-- +goose Up
-- A SHOP MAY CARRY ITS STOREFRONT'S LINK (docs/business/shop/context_decision.md#a-shop-has-an-optional-url): the link to
-- the shop on its marketplace, for a person to open from the shop's page and the shops list. '' is none — every shop
-- before this has none, so the default is already true to them.
--
-- ShopCreate / ShopUpdate write it trimmed, and only an absolute http:// or https:// link with a host, up to 500
-- characters (selling_v1/shop_url.go) — no CHECK here: the rule is the service's, as the marketplace's is.
--
-- No index and not unique: two shops may share a link, nothing reads shops by it, and the list's search does not look
-- at it. Never the shop's identity on the platform (the-picked-shop-is-trusted-no-platform-ref).
ALTER TABLE shops ADD COLUMN url TEXT NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE shops DROP COLUMN url;
