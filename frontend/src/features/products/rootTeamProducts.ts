import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import type { RootTeamScopeSpec } from "../team/RootTeamScope";

// THE ROOT TEAM'S *PRODUK* (backlog #179, the-root-team-picks-a-selling-team-to-manage-its-products, built as
// the-root-team-products-prototype-is-accepted drew it): Root and the System Administrator, on the root team, pick a
// SELLING team — only a selling team owns a catalogue (only-a-selling-team-owns-a-catalogue) — and manage its products
// from there: its list, archive, product pages and form, each read and written exactly as inside that team. The scope
// itself is features/team/RootTeamScope.tsx; this is what Produk's page says, and the ids its stories and specs reach.
export const ROOT_PRODUCTS_SCOPE: RootTeamScopeSpec = {
  teamType: TeamType.SELLING,
  home: "/products",
  testId: "root-products",
  heading: "products.heading",
  lead: "products.rootTeam.lead",
  teamLabel: "products.rootTeam.teamLabel",
  pickPlaceholder: "products.rootTeam.pickPlaceholder",
  pickPrompt: "products.rootTeam.pickPrompt",
};
