import type { LucideIcon } from "lucide-react";
import { FlaskConical, Star, Tag } from "lucide-react";

import { ProductDivision } from "../../gen/warehouse/product/v1/product_pb";

// A PRODUCT'S DIVISION — Prioritas · Riset · Umum (an-administrator-marks-a-team-prioritas,
// a-research-team-marks-its-research-products): Prioritas is a mark on the product's TEAM, Riset a research team's mark on
// the PRODUCT, Umum neither. The server answers it on every Discover row (ProductRowItem.divisions); the discover detail
// derives it here from the owning team's marks and the row's own `research`, by the SAME rule — `divisionsOf` below
// mirrors product_v1 `MarkedTeams.divisionsOf` (team_marks.go), and the Storybook stub answers its rows through it too.

/** Prioritas · Riset · Umum — the screen's names, the i18n keys `discover.division.<name>` and the URL's values. */
export const DIVISIONS = ["priority", "research", "general"] as const;
export type Division = (typeof DIVISIONS)[number];

// PRIORITAS · RISET · UMUM — each division's colour and icon, ONE place, read by the card's badge, the filter's chip and
// the discover detail's title alike (owner: *"prioritas riset dan umum ada iconnya"*, then *"pill … prioritas, riset dll
// ada iconnya"*), so the chip a seller clicks and the badge it narrows to carry the same mark
// (`prioritas-is-primary-riset-is-warning`).
//
// Prioritas the app's primary indigo with a star, Riset the warning amber with a flask, Umum teal with a tag. Two are ROLE
// names because the owner chose them by role — a palette change to primary or warning repaints them on purpose.
export const DIVISION: Record<Division, { palette: string; icon: LucideIcon }> = {
  priority: { palette: "primary", icon: Star },
  research: { palette: "warning", icon: FlaskConical },
  general: { palette: "teal", icon: Tag },
};

// The proto's value for each screen name and back. Keyed by the ENUM, so a value added to ProductDivision is a typecheck
// error here until the screen names it. UNSPECIFIED is Semua — no division, never a row's.
const SCREEN: Record<Exclude<ProductDivision, ProductDivision.UNSPECIFIED>, Division> = {
  [ProductDivision.PRIORITY]: "priority",
  [ProductDivision.RESEARCH]: "research",
  [ProductDivision.GENERAL]: "general",
};

const PROTO: Record<Division, Exclude<ProductDivision, ProductDivision.UNSPECIFIED>> = {
  priority: ProductDivision.PRIORITY,
  research: ProductDivision.RESEARCH,
  general: ProductDivision.GENERAL,
};

/** A row's divisions in the screen's names, in the server's order — an UNSPECIFIED (never sent) is left out. */
export function screenDivisions(divisions: readonly ProductDivision[]): Division[] {
  return divisions.flatMap((d) => (d === ProductDivision.UNSPECIFIED ? [] : [SCREEN[d]]));
}

/** What ProductDiscoverRequest.division asks for a chip — Semua (`"all"`) is UNSPECIFIED, no narrowing. */
export function protoDivision(division: Division | "all"): ProductDivision {
  return division === "all" ? ProductDivision.UNSPECIFIED : PROTO[division];
}

/**
 * A PRODUCT'S DIVISION(S), by the server's rule: Prioritas while its team is a priority team; Riset while its team is a
 * research team AND the product is marked — in that order, both when both; Umum alone when it is neither. A marked product
 * of a team that is not a research team is not Riset: its mark stays stored and reads again when the team is switched back.
 */
export function divisionsOf({
  teamPriority,
  teamResearch,
  productResearch,
}: {
  teamPriority: boolean;
  teamResearch: boolean;
  productResearch: boolean;
}): ProductDivision[] {
  const divisions: ProductDivision[] = [];

  if (teamPriority) {
    divisions.push(ProductDivision.PRIORITY);
  }

  if (teamResearch && productResearch) {
    divisions.push(ProductDivision.RESEARCH);
  }

  if (divisions.length === 0) {
    divisions.push(ProductDivision.GENERAL);
  }

  return divisions;
}
