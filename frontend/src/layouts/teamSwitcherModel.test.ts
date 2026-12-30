import { describe, expect, it } from "vitest";

import { TeamType } from "../gen/warehouse/team/v1/team_pb";
import {
  allCount,
  allView,
  byName,
  mineView,
  othersCount,
  parseRecent,
  RECENT_MAX,
  recentKey,
  recentToShow,
  serializeRecent,
  withPick,
  type SwitchTeam,
  type TypeRead,
} from "./teamSwitcherModel";

// The *Ganti Tim* window's arithmetic (the-workspace-is-a-window-in-the-middle): the groups, the chips, their counts,
// and the teams used last.

const team = (id: number, name: string, type: TeamType): SwitchTeam => ({ id: BigInt(id), name, type, imageUrl: "" });

const ROOT = team(1, "Root", TeamType.ROOT);
const PUSAT = team(11, "Gudang Pusat", TeamType.WAREHOUSE);
const BLITAR = team(12, "gudang Blitar", TeamType.WAREHOUSE);
const MELATI = team(21, "Toko Melati", TeamType.SELLING);
const ANGGREK = team(22, "Toko Anggrek", TeamType.SELLING);
const ASOKA = team(23, "Toko Asoka", TeamType.SELLING);

describe("Tim saya — the person's own teams", () => {
  const mine = [MELATI, PUSAT, ASOKA, BLITAR, ANGGREK];

  it("groups by type in the types' order, A–Z inside, case aside", () => {
    const v = mineView(mine, "", "all");

    expect(v.groups.map((g) => g.type)).toEqual([TeamType.WAREHOUSE, TeamType.SELLING]);
    expect(v.groups[0]!.teams.map((t) => t.name)).toEqual(["gudang Blitar", "Gudang Pusat"]);
    expect(v.groups[1]!.teams.map((t) => t.name)).toEqual(["Toko Anggrek", "Toko Asoka", "Toko Melati"]);
    expect(v.groups.map((g) => g.count)).toEqual([2, 3]);
  });

  it("gives a chip to each type it holds, counted after the search, and keeps the chips while a search narrows", () => {
    const v = mineView(mine, "toko", "all");

    expect(v.chipTypes).toEqual([TeamType.WAREHOUSE, TeamType.SELLING]);
    expect(v.countOf.get(TeamType.WAREHOUSE)).toBe(0);
    expect(v.countOf.get(TeamType.SELLING)).toBe(3);
    expect(v.total).toBe(3);
    // The warehouse group has no row left — it is not drawn.
    expect(v.groups.map((g) => g.type)).toEqual([TeamType.SELLING]);
  });

  it("a type chip leaves its own group alone", () => {
    const v = mineView(mine, "", TeamType.WAREHOUSE);

    expect(v.groups.map((g) => g.type)).toEqual([TeamType.WAREHOUSE]);
    expect(v.total).toBe(5);
  });

  it("holds no chips when the tab holds one type — Semua and the type would list the same", () => {
    expect(mineView([MELATI, ANGGREK], "", "all").chipTypes).toEqual([]);
  });

  it("searches any part of the name, case aside", () => {
    expect(mineView(mine, "LAT", "all").groups.flatMap((g) => g.teams)).toEqual([MELATI]);
  });
});

describe("Semua tim — every team the person is not in", () => {
  const read = (type: TeamType, teams: SwitchTeam[], total = teams.length): TypeRead => ({ type, teams, total, pending: false });

  it("takes the person's own teams off the rows and the counts", () => {
    const whole = [read(TeamType.ROOT, [ROOT]), read(TeamType.WAREHOUSE, [BLITAR, PUSAT]), read(TeamType.SELLING, [ANGGREK, ASOKA, MELATI])];
    const v = allView(whole, whole, [ROOT, PUSAT], "", "all");

    expect(v.groups.map((g) => [g.type, g.count, g.teams.map((t) => t.id)])).toEqual([
      [TeamType.WAREHOUSE, 1, [12n]],
      [TeamType.SELLING, 3, [22n, 23n, 21n]],
    ]);
    // The root type holds only the root team, which they are in — no chip for it.
    expect(v.chipTypes).toEqual([TeamType.WAREHOUSE, TeamType.SELLING]);
    expect(v.total).toBe(4);
    expect(allCount(whole, [ROOT, PUSAT])).toBe(4);
    expect(v.more).toEqual([]);
  });

  it("counts a type from the server's total while not every team of it is read, and offers more", () => {
    // 119 selling teams, 2 read; the person is in Toko Melati, which the server counts too.
    const selling = read(TeamType.SELLING, [ANGGREK, ASOKA], 119);
    const v = allView([selling], [selling], [MELATI], "", "all");

    expect(v.countOf.get(TeamType.SELLING)).toBe(118);
    expect(v.more).toEqual([TeamType.SELLING]);
  });

  it("takes off only the own teams the search matches", () => {
    const selling = read(TeamType.SELLING, [ANGGREK], 40);

    expect(othersCount(selling, [MELATI], "anggrek")).toBe(40);
    expect(othersCount(selling, [MELATI], "melati")).toBe(39);
  });

  it("never counts fewer than the rows in hand", () => {
    expect(othersCount(read(TeamType.SELLING, [ANGGREK, ASOKA], 3), [MELATI, team(99, "Toko Lain", TeamType.SELLING)], "")).toBe(2);
  });

  it("says no count while a type is still being read", () => {
    expect(allCount([{ type: TeamType.SELLING, teams: [], total: 0, pending: true }], [])).toBeUndefined();
  });

  it("offers more only for the chip's type", () => {
    const reads = [read(TeamType.WAREHOUSE, [BLITAR], 9), read(TeamType.SELLING, [ANGGREK], 9)];

    expect(allView(reads, reads, [], "", TeamType.SELLING).more).toEqual([TeamType.SELLING]);
    expect(allView(reads, reads, [], "", TeamType.SELLING).groups.map((g) => g.type)).toEqual([TeamType.SELLING]);
  });
});

describe("Terakhir dipakai — the teams picked last", () => {
  it("puts a pick first, keeps a team once, and keeps four", () => {
    let list: SwitchTeam[] = [];
    for (const t of [PUSAT, MELATI, ASOKA, ANGGREK, BLITAR, MELATI]) {
      list = withPick(list, t);
    }

    expect(list.map((t) => t.id)).toEqual([21n, 12n, 22n, 23n]);
    expect(list).toHaveLength(RECENT_MAX);
  });

  it("round-trips through storage, and reads anything broken as none", () => {
    const list = [MELATI, PUSAT];

    expect(parseRecent(serializeRecent(list))).toEqual(list);
    expect(parseRecent(null)).toEqual([]);
    expect(parseRecent("{not json")).toEqual([]);
    expect(parseRecent(JSON.stringify({ id: "1" }))).toEqual([]);
    expect(parseRecent(JSON.stringify([{ id: "x1", name: "A", type: 3 }, { id: "7", name: "B", type: 4 }]))).toEqual([
      team(7, "B", TeamType.SELLING),
    ]);
  });

  it("is one list per person", () => {
    expect(recentKey(5n)).not.toBe(recentKey(6n));
  });

  it("shows a membership under its name now, and a team from Semua tim only while it is still reached", () => {
    const renamed = { ...MELATI, name: "Toko Melati Baru" };
    const outside = team(50, "Toko Luar", TeamType.SELLING);
    const adminTeam = team(9, "Tim Admin", TeamType.ADMIN);
    const list = [MELATI, outside, adminTeam];

    expect(recentToShow(list, [renamed], "none")).toEqual([renamed]);
    expect(recentToShow(list, [renamed], "every")).toEqual([renamed, outside, adminTeam]);
    // The admin team reads warehouse and selling teams only.
    expect(recentToShow(list, [renamed], "monitor")).toEqual([renamed, outside]);
  });
});

describe("byName", () => {
  it("orders two teams of one name by id", () => {
    expect([team(3, "A", TeamType.SELLING), team(2, "a", TeamType.SELLING)].sort(byName).map((t) => t.id)).toEqual([2n, 3n]);
  });
});
