import { users } from "../../.storybook/fixtures";
import type { ExtraTeam } from "../../.storybook/sessionScenario";
import { TeamType } from "../gen/warehouse/team/v1/team_pb";
import { recentKey, serializeRecent, type SwitchTeam } from "./teamSwitcherModel";

// STORY-ONLY — the people with MANY teams the team switcher's window is for (owner: *"when there many team, its chaos,
// hard to find team"*, the-workspace-is-a-window-in-the-middle). Imported by `*.stories.tsx` only.

const extra = (id: number, type: TeamType, name: string): ExtraTeam => ({ id: BigInt(id), type, name });

/**
 * A member's 24 teams, as the accepted mock drew them: these 19 beside the five fixture teams make 5 warehouse teams and
 * 19 selling teams (with `memberOf` left null, the person is in every one).
 */
export const NINETEEN_MORE_TEAMS: ExtraTeam[] = [
  extra(101, TeamType.WAREHOUSE, "Gudang Blitar"),
  extra(102, TeamType.WAREHOUSE, "Gudang Malang"),
  extra(103, TeamType.WAREHOUSE, "Gudang Surabaya"),
  ...[
    "Toko Asoka",
    "Toko Bougenville",
    "Toko Cempaka",
    "Toko Dahlia",
    "Toko Flamboyan",
    "Toko Gardenia",
    "Toko Kamboja",
    "Toko Kemuning",
    "Toko Lavender",
    "Toko Lili",
    "Toko Matahari",
    "Toko Mawar",
    "Toko Sakura",
    "Toko Seruni",
    "Toko Teratai",
    "Toko Tulip",
  ].map((name, i) => extra(110 + i, TeamType.SELLING, name)),
];

const CITIES = ["Bandung", "Blitar", "Bogor", "Cirebon", "Kediri", "Madiun", "Malang", "Solo", "Tegal", "Yogya"];
const FLOWERS = ["Anyelir", "Dahlia", "Kenari", "Lotus", "Mawar", "Melur", "Nusa", "Seroja", "Soka", "Wijaya"];

/** Root's reach over a hundred more teams — the 19 above and a hundred selling teams, one per flower and city. */
export const A_HUNDRED_MORE_TEAMS: ExtraTeam[] = [
  ...NINETEEN_MORE_TEAMS,
  ...FLOWERS.flatMap((flower, f) =>
    CITIES.map((city, c) => extra(200 + f * CITIES.length + c, TeamType.SELLING, `Toko ${flower} ${city}`)),
  ),
];

/** As a switcher row — for planting the teams used last. */
export function asSwitchTeam(team: { id: bigint; type: TeamType; name: string }): SwitchTeam {
  return { id: team.id, type: team.type, name: team.name, imageUrl: "" };
}

/** A `beforeEach` (part): the signed-in story person picked these last, newest first (*Terakhir dipakai*). */
export function pickedLast(teams: { id: bigint; type: TeamType; name: string }[]) {
  return () => {
    localStorage.setItem(recentKey(users[0]!.id), serializeRecent(teams.map(asSwitchTeam)));
  };
}

/** A team of the 19 by name. */
export function more(name: string): ExtraTeam {
  const found = NINETEEN_MORE_TEAMS.find((t) => t.name === name);

  if (!found) {
    throw new Error(`no story team named ${name}`);
  }

  return found;
}
