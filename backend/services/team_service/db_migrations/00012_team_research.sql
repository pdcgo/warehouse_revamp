-- +goose Up
-- THE RESEARCH TEAM (a-research-team-marks-its-research-products, owner 2026-12-09).
--
-- Root or the Administrator turns a SELLING team into a research team (TeamResearchSet), and back. Only a research
-- team's products can be marked Riset — the product's own switch is product_service's `products.research` — and a
-- product reads Riset only while its team is one: switching the team off leaves its products' marks stored, and none of
-- them reads as Riset until the team is switched back on.
--
-- ON `teams`, BESIDE `priority_product` (00007) AND FOR ITS REASONS: a capability the platform grants, so never in
-- `team_infos` — TeamInfoUpdate is callable by the team's own Owner, and a team must not grant itself the feature.
--
-- product_service never reads this column (HARD RULE 3): the composition root asks TeamList for the research team ids
-- (`research_only`) and hands them over, as it does the priority ids.
--
-- NOT NULL DEFAULT false: no team is a research team until one is switched on.
ALTER TABLE teams ADD COLUMN research BOOLEAN NOT NULL DEFAULT false;

-- PARTIAL, on the true rows only, as idx_teams_priority_product: few teams are research teams, and this answers the one
-- query that reads the column — "which teams are research teams?".
CREATE INDEX idx_teams_research ON teams (id) WHERE research AND NOT deleted;

-- +goose Down
DROP INDEX IF EXISTS idx_teams_research;
ALTER TABLE teams DROP COLUMN research;
