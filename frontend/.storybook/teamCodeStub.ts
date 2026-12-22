// THE TEAM CODE EDIT (backlog #150) — TeamCodePreview, TeamCodeUpdate (TeamService) and ProductLogList (ProductService)
// on the stub transport, with the server's rules (team_v1/team_code_preview.go, team_code_update.go,
// product_v1/product_log_list.go): only a SELLING team's code; the team's own code is SAME / no change; a code another
// team holds now — or held once (a former code is never given to another team) — is refused naming that team, the write
// with a TeamCodeTaken detail; a saved change gives the fixture team its new code (so TeamDetail and TeamList re-read it)
// and keeps the old one among its former codes.
//
// THE STORY IT TELLS — the accepted prototype's (accepts/141): Toko Anggrek (15) is SL-03 with 46 products (two archived)
// held in Gudang Pusat and Gudang Cabang, and was TA before; Toko Melati holds SL-01; Toko Kenanga was KNG before SL-02.
// Minyak (700), 702 and Tepung Karton (703) took SL-03-… two days ago when Budi Santoso changed the code — the Riwayat
// Produk lines.
//
// A ROOT EDIT'S LINE (backlog #179 part B, a-root-edit-of-a-product-writes-a-riwayat-line; product_v1/product_update_log.go):
// ProductUpdate, called by Root or the Administrator from OUTSIDE the team (the person's platform role, a member of other
// teams only — sessionScenario's `asPlatformOnly`), adds an `updated` line here — each field it changed, old → new as the
// server stores them, the signed-in person, badged; the team's own edits add none, and neither does an edit that changes
// nothing (productStub.ts calls `recordProductEdit`).

import { ConnectError, Code } from "@connectrpc/connect";

import type {
  TeamCodePreviewRequest,
  TeamCodeUpdateRequest,
} from "../src/gen/warehouse/team/v1/team_pb";
import { TeamCodePreviewVerdict, TeamType } from "../src/gen/warehouse/team/v1/team_pb";
import type { ProductLogListRequest } from "../src/gen/warehouse/product/v1/product_log_pb";
import { ProductLogField, ProductLogKind } from "../src/gen/warehouse/product/v1/product_log_pb";
import { Role } from "../src/gen/warehouse/role_base/v1/role_pb";
import { teams, users } from "./fixtures";
import { teamRefusal } from "./refusalStub";
import { sessionScenario } from "./sessionScenario";

const DAY = 24n * 3600n;
const nowUnix = () => BigInt(Math.floor(Date.now() / 1000));

/** Codes a team held before its current one — never given to another team (owner Q1 "A"). */
const FORMER_CODES = [
  { teamId: 13n, code: "KNG" },
  { teamId: 15n, code: "TA" },
];

/** How many products each team owns, archived included — what the confirm counts. */
const PRODUCT_COUNTS: Record<string, number> = { "12": 6, "13": 1, "15": 46 };

/** The warehouses holding stock of each team's products, by name — what the confirm says reprints (sorted, as served). */
const HOLDERS: Record<string, string[]> = {
  "12": ["Gudang Pusat"],
  "13": ["Gudang Pusat"],
  "15": ["Gudang Cabang", "Gudang Pusat"],
};

/** One product of each team, as the confirm's example: its code part after the team code (`ANG-001`). */
const SAMPLE_PARTS: Record<string, string> = { "12": "BERAS-5K", "13": "GULA-1K", "15": "ANG-001" };

/** Budi Santoso (fixtures.ts users) — who changed Toko Anggrek's code. */
const BUDI = 62n;

/** One field an `updated` line changed, as the server stores it (ProductLogChange). */
export interface StubLogChange {
  field: ProductLogField;
  oldValue: string;
  newValue: string;
}

interface StubLog {
  id: bigint;
  productId: bigint;
  oldCode: string;
  newCode: string;
  actorId: bigint;
  isOverride: boolean;
  createdAtUnix: bigint;
  /** Absent = a `code_changed` line (the team code edit's). */
  kind?: ProductLogKind;
  changes?: StubLogChange[];
}

function defaultLogs(): StubLog[] {
  const at = nowUnix() - 2n * DAY - 3n * 3600n;

  return [
    { id: 9001n, productId: 700n, oldCode: "TA-ANG-001", newCode: "SL-03-ANG-001", actorId: BUDI, isOverride: false, createdAtUnix: at },
    { id: 9002n, productId: 702n, oldCode: "TA-ANG-003", newCode: "SL-03-ANG-003", actorId: BUDI, isOverride: false, createdAtUnix: at },
    { id: 9003n, productId: 703n, oldCode: "TA-ANG-004", newCode: "SL-03-ANG-004", actorId: BUDI, isOverride: false, createdAtUnix: at },
  ];
}

/** What the screens SENT this story — each preview asked and each write, in order. Reset per story. */
export const teamCodeScenario = {
  previews: [] as { teamId: bigint; teamCode: string }[],
  updates: [] as { teamId: bigint; teamCode: string }[],
  logReads: [] as { teamId: bigint; productId: bigint; page: number; limit: number }[],
};

let formerCodes = [...FORMER_CODES];
let logs = defaultLogs();
// A code another team takes between the preview and the write — the write's TeamCodeTaken then speaks (one story).
let takenInBetween: { code: string; holder: string } | null = null;
let failPreview = false;

// The fixture teams' codes as they were, so a saved change is undone for the next story.
const ORIGINAL_CODES = new Map(teams.map((t) => [t.id, t.teamCode]));

export function resetTeamCodeStub() {
  teamCodeScenario.previews.length = 0;
  teamCodeScenario.updates.length = 0;
  teamCodeScenario.logReads.length = 0;
  productEditScenario.lines.length = 0;
  formerCodes = [...FORMER_CODES];
  logs = defaultLogs();
  takenInBetween = null;
  failPreview = false;

  for (const team of teams) {
    team.teamCode = ORIGINAL_CODES.get(team.id) ?? team.teamCode;
  }
}

/** A `beforeEach`: another team takes `code` after the preview said it is free — the write is refused naming it. */
export function teamCodeTakenInBetweenForStory(code: string, holder: string) {
  return () => {
    takenInBetween = { code, holder };
  };
}

/** A `beforeEach`: TeamCodePreview fails (Unavailable) — the card says so, and nothing is confirmed. */
export function teamCodePreviewFailsForStory() {
  failPreview = true;
}

/** A `beforeEach`: the product's history is these many lines (newest first by id), by Budi — the pager's story. */
export function productLogsForStory(productId: bigint, count: number, { override = false } = {}) {
  return () => {
    const at = nowUnix() - DAY;
    logs = Array.from({ length: count }, (_, i) => ({
      id: 9100n + BigInt(i),
      productId,
      oldCode: `OLD${i}-ANG-001`,
      newCode: `NEW${i}-ANG-001`,
      actorId: BUDI,
      isOverride: override,
      createdAtUnix: at - BigInt(i) * 3600n,
    }));
  };
}

/**
 * A `beforeEach`: the product's history gains an `updated` line — Root (or whoever `actorId` is) edited it from outside the
 * team an hour ago, changing `changes` — on top of whatever lines it has (Minyak keeps its code change beside it).
 */
export function productEditLineForStory(
  productId: bigint,
  changes: StubLogChange[],
  { actorId = users[0]!.id, override = true, id = 9500n } = {},
) {
  return () => {
    logs = [
      ...logs,
      { id, productId, oldCode: "", newCode: "", actorId, isOverride: override, createdAtUnix: nowUnix() - 3600n, kind: ProductLogKind.UPDATED, changes },
    ];
  };
}

/**
 * Whether a write in `teamId` is an OVERRIDE — the stub's san_auth.IsOverride: Root or the Administrator, and not a member
 * of that team (sessionScenario.memberOf names the teams they are in; `null` = every team, so never an override).
 */
export function isOverrideForStory(teamId: bigint): boolean {
  const platform = sessionScenario.role === Role.ROOT || sessionScenario.role === Role.ADMINISTRATOR;

  return platform && sessionScenario.memberOf !== null && !sessionScenario.memberOf.includes(teamId);
}

/** What ProductUpdate changes of a product, field by field in the form's order — the server's editChanges. */
export function productEditChanges(
  before: {
    productCode: string;
    name: string;
    description: string;
    categoryId: bigint;
    images: { url: string; thumbnailUrl: string }[];
    crossMarkupBps: number;
    crossLocked: boolean;
    reservedStock: number;
  },
  req: {
    name?: string;
    description?: string;
    categoryId?: bigint;
    images?: { items?: { url: string; thumbnailUrl: string }[] };
    crossMarkupBps?: number;
    crossLocked?: boolean;
    reservedStock?: number;
  },
  newCode: string,
): StubLogChange[] {
  const out: StubLogChange[] = [];
  const add = (field: ProductLogField, oldValue = "", newValue = "") => out.push({ field, oldValue, newValue });
  const sent = req.images?.items ?? [];
  const sameGallery =
    sent.length === before.images.length &&
    sent.every((im, i) => im.url === before.images[i]!.url && (im.thumbnailUrl ?? "") === (before.images[i]!.thumbnailUrl ?? ""));

  if (newCode !== before.productCode) add(ProductLogField.PRODUCT_CODE, before.productCode, newCode);
  if (req.name !== undefined && req.name !== before.name) add(ProductLogField.NAME, before.name, req.name);
  if (req.description !== undefined && req.description !== before.description) add(ProductLogField.DESCRIPTION);
  if (req.categoryId !== undefined && req.categoryId !== before.categoryId) {
    add(ProductLogField.CATEGORY, before.categoryId.toString(), req.categoryId.toString());
  }
  if (req.images && !sameGallery) add(ProductLogField.IMAGES);
  if (req.crossMarkupBps !== undefined && req.crossMarkupBps !== before.crossMarkupBps) {
    add(ProductLogField.CROSS_MARKUP, String(before.crossMarkupBps), String(req.crossMarkupBps));
  }
  if (req.crossLocked !== undefined && req.crossLocked !== before.crossLocked) {
    add(ProductLogField.CROSS_LOCKED, String(before.crossLocked), String(req.crossLocked));
  }
  if (req.reservedStock !== undefined && req.reservedStock !== before.reservedStock) {
    add(ProductLogField.RESERVED_STOCK, String(before.reservedStock), String(req.reservedStock));
  }

  return out;
}

/** What the screens' ProductUpdate calls left on the history this story — each override edit's line. */
export const productEditScenario = { lines: [] as { productId: bigint; changes: StubLogChange[] }[] };

/**
 * ProductUpdate's history line (productStub.ts, after the edit landed): written only for an OVERRIDE that changed
 * something, by the signed-in person (fixtures' first user), badged — the server's writeEditLine.
 */
export function recordProductEdit(teamId: bigint, productId: bigint, changes: StubLogChange[]) {
  if (!isOverrideForStory(teamId) || changes.length === 0) return;

  const id = logs.reduce((max, log) => (log.id > max ? log.id : max), 9000n) + 1n;
  logs = [
    ...logs,
    { id, productId, oldCode: "", newCode: "", actorId: users[0]!.id, isOverride: true, createdAtUnix: nowUnix(), kind: ProductLogKind.UPDATED, changes },
  ];
  productEditScenario.lines.push({ productId, changes });
}

/**
 * The codes a product carried before, newest line first — its history's `old_code`s, as the Riwayat Produk card lists
 * them. What ProductCodesByIds answers as former codes and what the product search matches whole (backlog #152 —
 * productCodeScenario.ts).
 */
export function formerCodesInHistory(productId: bigint): string[] {
  return logs
    .filter((log) => log.productId === productId && (log.kind ?? ProductLogKind.CODE_CHANGED) === ProductLogKind.CODE_CHANGED)
    .sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
    .map((log) => log.oldCode);
}

/** The team other than `teamId` that holds `code` now, or held it once — a current holder first (team_codes.go). */
function holderOf(code: string, teamId: bigint): { name: string; former: boolean } | null {
  const now = teams.find((t) => t.id !== teamId && t.teamCode === code);
  if (now) return { name: now.name, former: false };

  const once = formerCodes.find((f) => f.teamId !== teamId && f.code === code);
  if (once) return { name: teams.find((t) => t.id === once.teamId)?.name ?? `#${once.teamId}`, former: true };

  return null;
}

function sellingTeam(teamId: bigint) {
  const team = teams.find((t) => t.id === teamId && !t.deleted);
  if (!team) throw teamRefusal("team not found", Code.NotFound, { case: "teamNotFound", value: {} });
  if (team.type !== TeamType.SELLING) {
    throw teamRefusal("only a selling team's code can be changed", Code.FailedPrecondition, { case: "codeNotSelling", value: {} });
  }

  return team;
}

export const teamCodeService = {
  teamCodePreview: (req: TeamCodePreviewRequest) => {
    const code = req.teamCode.trim();
    teamCodeScenario.previews.push({ teamId: req.teamId, teamCode: code });

    if (failPreview) throw new ConnectError("the team service is unavailable", Code.Unavailable);
    if (code === "") throw teamRefusal("the team code is blank", Code.InvalidArgument, { case: "codeBlank", value: {} });

    const team = sellingTeam(req.teamId);
    if (team.teamCode === code) return { verdict: TeamCodePreviewVerdict.SAME };

    const holder = holderOf(code, req.teamId);
    if (holder) {
      return {
        verdict: holder.former ? TeamCodePreviewVerdict.FORMER : TeamCodePreviewVerdict.TAKEN,
        holderTeamName: holder.name,
      };
    }

    const key = req.teamId.toString();
    const part = SAMPLE_PARTS[key] ?? "";
    const products = PRODUCT_COUNTS[key] ?? 0;

    return {
      verdict: TeamCodePreviewVerdict.CHANGES,
      products,
      exampleOldCode: products > 0 && part ? `${team.teamCode}-${part}` : "",
      exampleNewCode: products > 0 && part ? `${code}-${part}` : "",
      warehouseNames: products > 0 ? (HOLDERS[key] ?? []) : [],
    };
  },

  teamCodeUpdate: (req: TeamCodeUpdateRequest) => {
    const code = req.teamCode.trim();
    teamCodeScenario.updates.push({ teamId: req.teamId, teamCode: code });

    if (code === "") throw teamRefusal("the team code is blank", Code.InvalidArgument, { case: "codeBlank", value: {} });

    const team = sellingTeam(req.teamId);
    if (team.teamCode === code) return { team: { ...team }, changed: false };

    const holder = takenInBetween && takenInBetween.code === code ? { name: takenInBetween.holder, former: false } : holderOf(code, req.teamId);
    if (holder) {
      throw teamRefusal(`team_code already exists — ${code} is ${holder.name}'s code`, Code.AlreadyExists, {
        case: "codeTaken",
        value: { teamCode: code, teamName: holder.name, former: holder.former },
      });
    }

    formerCodes = [...formerCodes.filter((f) => !(f.teamId === team.id && f.code === code)), { teamId: team.id, code: team.teamCode }];
    team.teamCode = code;

    const products = PRODUCT_COUNTS[req.teamId.toString()] ?? 0;

    return {
      team: { ...team },
      changed: true,
      productsRecomposed: products,
      productsTagged: Math.min(products, 2),
    };
  },

  productLogList: (req: ProductLogListRequest) => {
    const page = req.page?.page ?? 1;
    const limit = req.page?.limit ?? 20;
    teamCodeScenario.logReads.push({ teamId: req.teamId, productId: req.productId, page, limit });

    const mine = logs
      .filter((log) => log.productId === req.productId)
      .sort((a, b) => (a.createdAtUnix === b.createdAtUnix ? Number(b.id - a.id) : a.createdAtUnix < b.createdAtUnix ? 1 : -1));
    const start = (page - 1) * limit;

    return {
      logs: mine
        .slice(start, start + limit)
        .map((log) => ({ ...log, kind: log.kind ?? ProductLogKind.CODE_CHANGED, changes: log.changes ?? [] })),
      pageInfo: { currentPage: page, totalItems: BigInt(mine.length), totalPage: Math.ceil(mine.length / limit) },
    };
  },
};
