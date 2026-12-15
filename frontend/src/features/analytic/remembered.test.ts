import { describe, expect, it } from "vitest";

import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import {
  type ReportStore,
  carriesReport,
  isTeamDefault,
  loadRemembered,
  openingParams,
  rememberReport,
  rememberedKey,
  teamDefaultParams,
} from "./remembered";
import { REPORT_PARAMS, formatReportState, parseReportState } from "./url";

// analytic-opens-on-the-teams-default-report, the-last-report-is-remembered-on-the-device (rpc_provide_decision.md).

function memoryStore(): ReportStore & { data: Map<string, string> } {
  const data = new Map<string, string>();

  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

/** Storage that throws on every call — a locked-down browser profile. */
const refusing: ReportStore = {
  getItem: () => {
    throw new Error("denied");
  },
  setItem: () => {
    throw new Error("denied");
  },
  removeItem: () => {
    throw new Error("denied");
  },
};

const KEY = rememberedKey(61n, 12n);
const bare = () => new URLSearchParams();
const state = (search: string) => parseReportState(new URLSearchParams(search));

describe("the team's default", () => {
  it("is Orders created by shop for a selling team, by seller for a warehouse, by day for root, none for admin", () => {
    expect(teamDefaultParams(TeamType.SELLING).toString()).toBe("g=shop&m=metrics%2Forders%2Fcreated&r=30d");
    // owner "B" (🔄 2026-12-01, #188): the sellers it ships for.
    expect(teamDefaultParams(TeamType.WAREHOUSE).toString()).toBe("g=team&m=metrics%2Forders%2Fcreated&r=30d");
    // owner "A" (🔄 2026-12-01, #189): every team's orders added up per day.
    expect(teamDefaultParams(TeamType.ROOT).toString()).toBe("g=daily&m=metrics%2Forders%2Fcreated&r=30d");
    expect(teamDefaultParams(TeamType.ADMIN).toString()).toBe("");
    expect(teamDefaultParams(TeamType.UNSPECIFIED).toString()).toBe("");
    expect(teamDefaultParams(undefined).toString()).toBe("");
  });

  it("is the team's own: a seller's default is not a warehouse's", () => {
    const sellers = parseReportState(teamDefaultParams(TeamType.SELLING));

    expect(isTeamDefault(sellers, TeamType.SELLING)).toBe(true);
    expect(isTeamDefault(sellers, TeamType.WAREHOUSE)).toBe(false);
    expect(isTeamDefault(sellers, TeamType.ROOT)).toBe(false);
    expect(isTeamDefault(state("g=daily&m=metrics/orders/created"), TeamType.ROOT)).toBe(true);
    // The empty report is no longer root's default; it still is the admin team's — a bare link.
    expect(isTeamDefault(state(""), TeamType.ROOT)).toBe(false);
    expect(isTeamDefault(state(""), TeamType.ADMIN)).toBe(true);
  });

  it("ignores the page — a default on page 3 is still the default", () => {
    expect(isTeamDefault(state("g=shop&m=metrics/orders/created&p=3"), TeamType.SELLING)).toBe(true);
  });
});

describe("a link", () => {
  it("is bare only with none of the report's keys — every key the link is written with counts", () => {
    expect(carriesReport(bare())).toBe(false);
    expect(carriesReport(new URLSearchParams("utm=x"))).toBe(false);

    const full = formatReportState({
      ...state("g=daily&m=metrics/orders/created&r=7d&shop=1&team=2&warehouse=3&user=4&acc=5&s=key:asc&p=2&n=50&v=graph"),
      product: "6",
      supplier: "7",
    });
    for (const name of full.keys()) expect(REPORT_PARAMS).toContain(name);
    for (const name of REPORT_PARAMS) expect(carriesReport(new URLSearchParams({ [name]: "x" }))).toBe(true);
  });

  it("carrying a report opens exactly that report, whatever is remembered", () => {
    const store = memoryStore();
    store.setItem(KEY, "g=team&m=metrics/settlement&r=7d");

    expect(openingParams(new URLSearchParams("g=shop"), KEY, TeamType.SELLING, store)).toBeNull();
  });
});

describe("a bare link opens", () => {
  it("on the remembered report, at page 1", () => {
    const store = memoryStore();
    store.setItem(KEY, "g=team&m=metrics/settlement&r=7d&v=graph&p=4");

    expect(openingParams(bare(), KEY, TeamType.SELLING, store)?.toString()).toBe(
      "g=team&m=metrics%2Fsettlement&r=7d&v=graph",
    );
  });

  it("on the team's default when nothing is remembered", () => {
    expect(openingParams(bare(), KEY, TeamType.SELLING, memoryStore())?.toString()).toBe(
      teamDefaultParams(TeamType.SELLING).toString(),
    );
    expect(openingParams(bare(), KEY, TeamType.WAREHOUSE, memoryStore())?.toString()).toBe(
      teamDefaultParams(TeamType.WAREHOUSE).toString(),
    );
  });

  it("on root's default — every team's orders by day — with nothing remembered", () => {
    expect(openingParams(bare(), KEY, TeamType.ROOT, memoryStore())?.toString()).toBe(
      "g=daily&m=metrics%2Forders%2Fcreated&r=30d",
    );
  });

  it("on nothing for the admin team with nothing remembered — the empty report stays", () => {
    expect(openingParams(bare(), KEY, TeamType.ADMIN, memoryStore())).toBeNull();
  });

  it("on root's remembered report when there is one", () => {
    const store = memoryStore();
    store.setItem(KEY, "g=team&m=metrics/orders/created");

    expect(openingParams(bare(), KEY, TeamType.ROOT, store)?.get("g")).toBe("team");
  });

  it("on the admin team's remembered report when there is one", () => {
    const store = memoryStore();
    store.setItem(KEY, "g=daily&m=metrics/orders/created");

    expect(openingParams(bare(), KEY, TeamType.ADMIN, store)?.get("g")).toBe("daily");
  });

  it("on the default when the storage refuses", () => {
    expect(openingParams(bare(), KEY, TeamType.SELLING, refusing)?.toString()).toBe(
      teamDefaultParams(TeamType.SELLING).toString(),
    );
    expect(openingParams(bare(), KEY, TeamType.SELLING, null)?.toString()).toBe(
      teamDefaultParams(TeamType.SELLING).toString(),
    );
  });

  it("with a metric that no longer exists dropped, as a link drops it", () => {
    const store = memoryStore();
    store.setItem(KEY, "g=shop&m=metrics/gone,metrics/orders/created&r=7d");

    expect(openingParams(bare(), KEY, TeamType.SELLING, store)?.get("m")).toBe("metrics/orders/created");
  });
});

describe("remembering", () => {
  it("stores a custom report, without its page", () => {
    const store = memoryStore();
    rememberReport(KEY, state("g=daily&m=metrics/orders/created,metrics/ads&r=7d&p=3"), TeamType.SELLING, store);

    expect(store.data.get(KEY)).toBe("g=daily&m=metrics%2Forders%2Fcreated%2Cmetrics%2Fads&r=7d");
    expect(loadRemembered(KEY, store)?.metricIds).toEqual(["metrics/orders/created", "metrics/ads"]);
  });

  it("keeps a month range — Last 1 year comes back as a year, not the last 30 days (backlog #457)", () => {
    const store = memoryStore();
    rememberReport(KEY, state("g=product&m=metrics/inventory/lost&r=12m"), TeamType.SELLING, store);

    expect(store.data.get(KEY)).toBe("g=product&m=metrics%2Finventory%2Flost&r=12m");
    expect(loadRemembered(KEY, store)?.range).toEqual({ kind: "relative", months: 12 });
    // The default's own report over the last month is not the default (its 30 days): it is remembered too.
    expect(isTeamDefault(state("g=shop&m=metrics/orders/created&r=1m"), TeamType.SELLING)).toBe(false);
  });

  it("stores nothing for the team's default, and forgets what was stored", () => {
    const store = memoryStore();
    rememberReport(KEY, state("g=daily&m=metrics/orders/created"), TeamType.SELLING, store);
    expect(store.data.has(KEY)).toBe(true);

    rememberReport(KEY, parseReportState(teamDefaultParams(TeamType.SELLING)), TeamType.SELLING, store);
    expect(store.data.has(KEY)).toBe(false);
  });

  it("stores nothing for root's default either — its own, not a seller's", () => {
    const store = memoryStore();
    rememberReport(KEY, parseReportState(teamDefaultParams(TeamType.SELLING)), TeamType.ROOT, store);
    expect(store.data.has(KEY)).toBe(true);

    rememberReport(KEY, parseReportState(teamDefaultParams(TeamType.ROOT)), TeamType.ROOT, store);
    expect(store.data.has(KEY)).toBe(false);
  });

  it("keeps each person's and each team's report apart", () => {
    const store = memoryStore();
    rememberReport(rememberedKey(61n, 12n), state("g=daily&m=metrics/ads"), TeamType.SELLING, store);
    rememberReport(rememberedKey(62n, 12n), state("g=team&m=metrics/settlement"), TeamType.SELLING, store);
    rememberReport(rememberedKey(61n, 14n), state("g=user&m=metrics/ads"), TeamType.SELLING, store);

    expect(loadRemembered(rememberedKey(61n, 12n), store)?.groupBy).toBe("daily");
    expect(loadRemembered(rememberedKey(62n, 12n), store)?.groupBy).toBe("team");
    expect(loadRemembered(rememberedKey(61n, 14n), store)?.groupBy).toBe("user");
    expect(rememberedKey(61n, 12n)).toBe("analytic.report.v1:61:12");
  });

  it("never throws when the storage refuses", () => {
    expect(() => rememberReport(KEY, state("g=daily&m=metrics/ads"), TeamType.SELLING, refusing)).not.toThrow();
    expect(loadRemembered(KEY, refusing)).toBeNull();
  });
});
