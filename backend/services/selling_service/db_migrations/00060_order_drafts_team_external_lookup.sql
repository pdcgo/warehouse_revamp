-- +goose Up
-- THE SIDE PANEL'S MARKS SEEK THEIR DRAFTS WITHOUT A SHOP (audits/services/selling_service/performances/OrderDraftByExternalRefs.md).
-- OrderDraftByExternalRefs with NO shop (the-panel-marks-what-is-already-in-our-system) asks a team's drafts on a Shopee
-- list page's order numbers in EVERY shop. order_drafts_team_shop_external_idx (00037) puts shop_id between team_id and
-- external_id, so without a shop it cannot seek on external_id and the read walked every draft (a Seq Scan at 60 000
-- drafts). This index is that ask's own key: one seek per ref, at any backlog. 00037's index stays — the order form's
-- per-shop ask keeps seeking on it.
--
-- Not unique: two apps may push the same ref, into one shop or two; the unique key stays (team_id, source, external_id).
CREATE INDEX order_drafts_team_external_idx ON order_drafts (team_id, external_id);

-- +goose Down
DROP INDEX IF EXISTS order_drafts_team_external_idx;
