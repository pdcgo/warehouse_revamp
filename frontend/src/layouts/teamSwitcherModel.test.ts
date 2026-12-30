import { describe, expect, it } from "vitest";

import { TeamType } from "../gen/warehouse/team/v1/team_pb";
import {
  allCount,
  allView,
  byName,
  mineView,
  othersCount,
  pageOf,
  parseRecent,
  RECENT_MAX,
  recentKey,
  recentToShow,
  serializeRecent,
  TEAMS_PER_PAGE,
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

  // Follow-up 2 — each type group pages on its own, 12 a page, in the browser.
  const nineteen = Array.from({ length: 19 }, (_, i) =>
    team(100 + i, `Toko ${String(i).padStart(2, "0")}`, TeamType.SELLING),
  );

  it("pages each group on its own, 12 a page — the count is the group's whole", () => {
    const first = mineView([PUSAT, BLITAR, ...nineteen], "", "all");
    const selling = first.groups[1]!;

    expect(TEAMS_PER_PAGE).toBe(12);
    expect([selling.count, selling.page, selling.hasNext, selling.teams.length]).toEqual([19, 1, true, 12]);
    expect(selling.teams.map((t) => t.name)).toEqual(nineteen.slice(0, 12).map((t) => t.name));
    // The warehouse group fits one page — ‹ [1] ›, nothing after it.
    expect([first.groups[0]!.page, first.groups[0]!.hasNext]).toEqual([1, false]);

    const second = mineView([PUSAT, BLITAR, ...nineteen], "", "all", { [TeamType.SELLING]: 2 }).groups[1]!;
    expect([second.count, second.page, second.hasNext]).toEqual([19, 2, false]);
    expect(second.teams.map((t) => t.name)).toEqual(nineteen.slice(12).map((t) => t.name));
  });

  it("reads a page past the end as the last one", () => {
    expect(pageOf(nineteen, 9)).toMatchObject({ page: 2, hasNext: false });
    expect(pageOf(nineteen, 0)).toMatchObject({ page: 1, hasNext: true });
    expect(pageOf([], undefined)).toEqual({ page: 1, teams: [], hasNext: false });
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
    // One page each — ‹ [1] ›, nothing after it.
    expect(v.groups.map((g) => [g.page, g.hasNext])).toEqual([
      [1, false],
      [1, false],
    ]);
  });

  it("counts a type from the server's total while not every team of it is on the page, and pages on", () => {
    // 119 selling teams, a page of them read; the person is in Toko Melati, which the server counts too.
    const selling = read(TeamType.SELLING, [ANGGREK, ASOKA], 119);
    const v = allView([selling], [selling], [MELATI], "", "all");

    expect(v.countOf.get(TeamType.SELLING)).toBe(118);
    expect(v.groups[0]!.page).toBe(1);
    expect(v.groups[0]!.hasNext).toBe(true);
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

  it("pages each type on its own: the page asked of it, a next page while the server's count runs past it", () => {
    const reads = [
      read(TeamType.WAREHOUSE, [BLITAR], 9),
      { ...read(TeamType.SELLING, [ANGGREK], 30), page: 3 },
    ];
    const v = allView(reads, reads, [], "", "all", { [TeamType.SELLING]: 3 });

    // Warehouse alone on its first page; selling on its third, the last of 30 at 12 a page.
    expect(v.groups.map((g) => [g.type, g.page, g.hasNext])).toEqual([
      [TeamType.WAREHOUSE, 1, false],
      [TeamType.SELLING, 3, false],
    ]);
    expect(allView(reads, reads, [], "", "all", { [TeamType.SELLING]: 2 }).groups[1]!.hasNext).toBe(true);
  });

  it("holds the pager's next while the page asked is on its way", () => {
    const selling = { ...read(TeamType.SELLING, [ANGGREK, ASOKA], 119), fetching: true };

    expect(allView([selling], [selling], [], "", "all", { [TeamType.SELLING]: 2 }).groups[0]!.hasNext).toBeUndefined();
  });

  it("keeps a page past the first drawn when it holds only the person's own teams — its pager is the way back", () => {
    const selling = { ...read(TeamType.SELLING, [MELATI], 13), page: 2 };
    const v = allView([selling], [selling], [MELATI], "", "all", { [TeamType.SELLING]: 2 });

    expect(v.groups.map((g) => [g.type, g.page, g.teams.length])).toEqual([[TeamType.SELLING, 2, 0]]);
    // …while a FIRST page holding only their own teams draws no group, as before.
    const first = read(TeamType.SELLING, [MELATI], 1);
    expect(allView([first], [first], [MELATI], "", "all").groups).toEqual([]);
  });

  it("counts from the server on a page past the first, even when that page holds the whole remainder", () => {
    // Page 2 of 13: one team on it — the count is still the server's, less the person's own teams.
    const selling = { ...read(TeamType.SELLING, [ASOKA], 13), page: 2 };

    expect(othersCount(selling, [MELATI], "")).toBe(12);
  });

  it("draws only the chip's type, paged", () => {
    const reads = [read(TeamType.WAREHOUSE, [BLITAR], 19), read(TeamType.SELLING, [ANGGREK], 19)];

    expect(allView(reads, reads, [], "", TeamType.SELLING).groups.map((g) => [g.type, g.hasNext])).toEqual([
      [TeamType.SELLING, true],
    ]);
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
