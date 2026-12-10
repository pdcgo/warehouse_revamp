import { describe, expect, it } from "vitest";

import { ProductDivision } from "../../gen/warehouse/product/v1/product_pb";
import { divisionsOf, protoDivision, screenDivisions } from "./division";

const { PRIORITY, RESEARCH, GENERAL, UNSPECIFIED } = ProductDivision;

// A PRODUCT'S DIVISION(S) — the screen's copy of product_v1 `MarkedTeams.divisionsOf` (team_marks.go), every edge row: the
// team's two marks and the product's own mark, all eight ways. Prioritas while the team is a priority team; Riset only
// while the team is a research team AND the product is marked; both in that order; Umum alone when neither.
describe("divisionsOf", () => {
  const rows: [teamPriority: boolean, teamResearch: boolean, productResearch: boolean, want: ProductDivision[]][] = [
    [false, false, false, [GENERAL]],
    // A marked product of a team that is not a research team is not Riset — its mark stays stored, unread.
    [false, false, true, [GENERAL]],
    // A research team's product NOT marked is Umum.
    [false, true, false, [GENERAL]],
    [false, true, true, [RESEARCH]],
    [true, false, false, [PRIORITY]],
    [true, false, true, [PRIORITY]],
    [true, true, false, [PRIORITY]],
    // Both when both, Prioritas first — Umum never beside another.
    [true, true, true, [PRIORITY, RESEARCH]],
  ];

  it.each(rows)("team priority %s, team research %s, product marked %s", (teamPriority, teamResearch, productResearch, want) => {
    expect(divisionsOf({ teamPriority, teamResearch, productResearch })).toEqual(want);
  });
});

describe("the screen's names", () => {
  it("reads a row's divisions in its order, an UNSPECIFIED left out", () => {
    expect(screenDivisions([PRIORITY, RESEARCH])).toEqual(["priority", "research"]);
    expect(screenDivisions([GENERAL])).toEqual(["general"]);
    expect(screenDivisions([UNSPECIFIED])).toEqual([]);
  });

  it("asks each chip's division — Semua is no narrowing", () => {
    expect(protoDivision("all")).toBe(UNSPECIFIED);
    expect(protoDivision("priority")).toBe(PRIORITY);
    expect(protoDivision("research")).toBe(RESEARCH);
    expect(protoDivision("general")).toBe(GENERAL);
  });
});
