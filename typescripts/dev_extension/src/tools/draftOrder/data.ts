import type { Clients } from "../../lib/clients";
import { Role } from "@gen/warehouse/role_base/v1/role_pb";
import { TeamListDataType, TeamType } from "@gen/warehouse/team/v1/team_pb";
import { TeamAccessDataType } from "@gen/warehouse/user/v1/user_pb";
import { ShopListDataType, ShopListStatus } from "@gen/warehouse/selling/v1/selling_pb";
import { ShipmentChannelListDataType } from "@gen/warehouse/shipment/v1/shipment_pb";
import { FALLBACK_REGION, type RegionNames } from "./fakeDraft";

// The reads behind the draft tool's pickers. Every list here is the "guideline list shape" (items + ids): one slice of
// rows keyed by id, and the ids in order.

/** The root team — Root or the Administrator there reaches every team. */
const ROOT_TEAM_ID = 1n;

export interface TeamOption {
  id: bigint;
  name: string;
  /** Picked through the root team's reach, not a membership: the push is then an override, badged *by Root team*. */
  viaRoot: boolean;
}

export interface NamedOption {
  id: bigint;
  name: string;
}

function rows<T>(items: { d: { case: string | undefined; value?: unknown } }[], wanted: string): Record<string, T> {
  for (const it of items) {
    if (it.d.case === wanted) return (it.d.value as { mapData: Record<string, T> }).mapData;
  }
  return {};
}

/**
 * The selling teams a draft can land in: the person's own selling teams, and — for Root or the Administrator in the root
 * team — every selling team (OrderDraftPush admits both; the second is stamped as an override).
 */
export async function loadSellingTeams(c: Clients): Promise<TeamOption[]> {
  const res = await c.user.teamAccessList({
    dataRequest: [TeamAccessDataType.TEAM_ACCESS],
    page: { page: 1, limit: 200 },
  });
  const map = rows<{ teamId: bigint; teamName: string; teamType: TeamType; role: Role }>(res.items, "teamAccess");
  const memberships = res.ids.map((id) => map[id.toString()]).filter((m) => !!m);

  const own: TeamOption[] = memberships
    .filter((m) => m.teamType === TeamType.SELLING)
    .map((m) => ({ id: m.teamId, name: m.teamName, viaRoot: false }));

  const platform = memberships.some(
    (m) => m.teamId === ROOT_TEAM_ID && (m.role === Role.ROOT || m.role === Role.ADMINISTRATOR),
  );
  if (!platform) return own;

  const all = await c.team.teamList({
    filter: { teamType: TeamType.SELLING },
    dataRequest: [TeamListDataType.TEAM],
    page: { page: 1, limit: 200 },
  });
  const teams = rows<{ id: bigint; name: string }>(all.items, "team");
  const seen = new Set(own.map((t) => t.id.toString()));
  const reached = all.ids
    .map((id) => teams[id.toString()])
    .filter((t) => !!t && !seen.has(t.id.toString()))
    .map((t) => ({ id: t.id, name: t.name, viaRoot: true }));

  return [...own, ...reached];
}

/** The team's open shops the person may write on — OrderDraftPush needs a grant on the shop, or a manager. */
export async function loadShops(c: Clients, teamId: bigint): Promise<NamedOption[]> {
  const res = await c.shop.shopList({
    teamId,
    filter: { writable: true, status: ShopListStatus.OPEN },
    dataRequest: [ShopListDataType.SHOP],
    page: { page: 1, limit: 200 },
  });
  const map = rows<{ id: bigint; name: string; shopCode: string }>(res.items, "shop");
  return res.ids
    .map((id) => map[id.toString()])
    .filter((s) => !!s)
    .map((s) => ({ id: s.id, name: s.shopCode ? `${s.name} (${s.shopCode})` : s.name }));
}

/** Every warehouse team — the same list the order form's warehouse picker offers. */
export async function loadWarehouses(c: Clients): Promise<NamedOption[]> {
  const res = await c.team.teamList({
    filter: { teamType: TeamType.WAREHOUSE },
    dataRequest: [TeamListDataType.TEAM],
    page: { page: 1, limit: 200 },
  });
  const map = rows<{ id: bigint; name: string }>(res.items, "team");
  return res.ids.map((id) => map[id.toString()]).filter((t) => !!t).map((t) => ({ id: t.id, name: t.name }));
}

/** The couriers a draft may name (the-app-converts-the-courier-to-a-channel-id) — deleted ones left out. */
export async function loadChannelIds(c: Clients): Promise<bigint[]> {
  const res = await c.shipmentChannel.shipmentChannelList({
    filter: { includeDeleted: false },
    dataRequest: [ShipmentChannelListDataType.CHANNEL],
    page: { page: 1, limit: 200 },
  });
  return res.ids;
}

/**
 * One real place, picked at random down the four levels (4 reads) — its names exactly as region_service spells them, so
 * the draft's address pre-fills the order form's picker (RegionMatch). Falls back to a fixed real place when a level
 * cannot be read.
 */
export async function pickRegion(c: Clients, rand: () => number): Promise<RegionNames> {
  try {
    const names: string[] = [];
    let parent = "";
    let kodePos = "";

    for (let level = 0; level < 4; level++) {
      const res = await c.region.regionList({ parentCode: parent, page: { page: 1, limit: 200 } });
      if (res.regions.length === 0) return FALLBACK_REGION;
      const r = res.regions[Math.floor(rand() * res.regions.length)];
      names.push(r.name);
      parent = r.code;
      kodePos = r.kodePos;
    }

    return { provinsi: names[0], kabupaten: names[1], kecamatan: names[2], desa: names[3], kodePos };
  } catch {
    return FALLBACK_REGION;
  }
}
