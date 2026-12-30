import type { OrderTransactionRefusalReason } from "../src/gen/warehouse/inventory/v1/order_transaction_pb";
import { Role } from "../src/gen/warehouse/role_base/v1/role_pb";
import type { TeamType } from "../src/gen/warehouse/team/v1/team_pb";
import type { OrderLabelReason } from "../src/gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../src/gen/warehouse/selling/v1/order_pb";

// WHO is standing in front of the screen — set in a story's `beforeEach`, reset in preview.tsx.
//
// The stub's TeamAccessList answers every membership with this role, so a story can show what a team
// member WITHOUT the right sees (a CS on the accounts page: the balances, no buttons). Until this existed
// every signed-in story was a warehouse admin, and a rule like "seeing is team-wide, moving is admin and
// up" (financial_account) had only one side that could be looked at.
//
// ⚠ ITS OWN MODULE, for the reason settlementImportScenario.ts gives: a story imports it, and importing
// from stubTransport.ts would pull the whole stub into `npm run typecheck`.
export const sessionScenario = {
  role: Role.WAREHOUSE_ADMIN as Role,
  /**
   * `null` (the default) = a member of EVERY fixture team. A list = only those teams, plus the root team when
   * `role` is Root or the Administrator — someone who reaches every team without being in it
   * (the-switcher-offers-every-team). That is the only way a story can show a team you are NOT in.
   */
  memberOf: null as bigint[] | null,
  /**
   * A team's name as the person's memberships read it, by team id — so a story can show a LONG name (how the
   * workspace bubble and the switcher cut it) without renaming a fixture every other story counts on.
   */
  teamNames: {} as Record<string, string>,
  /**
   * Teams beyond the fixtures — a person in two dozen teams, or Root over a hundred (the team switcher's window,
   * the-workspace-is-a-window-in-the-middle). TeamList and TeamByIds serve them; the person is in them while `memberOf`
   * is null, or when it lists them. Not in `fixtures.teams`, so no list that counts the fixture teams moves.
   */
  extraTeams: [] as ExtraTeam[],
};

export interface ExtraTeam {
  id: bigint;
  type: TeamType;
  name: string;
}

/** What the last TeamCreate carried, so a story can assert the form sent the Owner it names. */
export const teamCreateScenario = {
  last: undefined as undefined | { name: string; ownerUserId: bigint },
};

/**
 * How many label checks the stub REFUSED as busy (a fake PDF marked `stub-result:busy`) — the only sign a story has
 * that a check answered, when its answer is that nothing appears (an-attached-file-is-up-to-15-mb-and-two-checks-run-at-once).
 */
export const receiptCheckScenario = {
  refused: 0,
};

/** What the last OrderExport was asked — the view, the status tab and the ticked ids (one-export-is-the-list-as-a-file). */
export const orderExportScenario = {
  last: undefined as undefined | { view: number; status: number; orderIds: bigint[]; rows: number },
};

/**
 * What the last OrderReceiptUpdate (Edit Resi) was asked — each field `undefined` when it was not sent, which is the
 * half a story pins: only what changed goes over the wire (the-seller-edits-the-resi-until-handover).
 */
/**
 * OrderLabels (a-warehouse-prints-the-labels-of-orders-it-ships): who asked for which order's label, and — when a story
 * sets it — the refusal the stub answers every asked order with, so a story can show what the screen says.
 *
 * A print of SEVERAL reads the files: `labelled` names orders the stub treats as having a label beside the fixtures'
 * (list rows carry no file of their own), and `unreadable` the ones whose file it answers as unreadable.
 */
export const orderLabelScenario = {
  last: undefined as undefined | { teamId: bigint; orderIds: bigint[] },
  /**
   * The last call that RECORDED a print (`record_print`) — the print page's Print. The page's own reads of each label
   * (the viewer's read, nothing recorded) land in `last` but never here, so "opening the page prints nothing" is this.
   */
  printed: undefined as undefined | { teamId: bigint; orderIds: bigint[] },
  /** Whether the last print asked for the unboxing warning (the-unboxing-warning-is-one-sentence-on-each-label). */
  unboxing: undefined as undefined | boolean,
  refusal: undefined as undefined | OrderLabelReason,
  labelled: [] as bigint[],
  unreadable: [] as bigint[],
  /**
   * A document's file a story lends — ONE id's OrderLabels links it, so the print page can draw that label
   * (labelFiles/). A document not here keeps its `example.invalid` link.
   */
  files: {} as Record<string, string>,
};

/** OrderPrintByIds (the print page's one read of its orders): every request — the warehouse and the ids, as asked. */
export const orderPrintScenario = {
  calls: [] as { teamId: bigint; orderIds: bigint[] }[],
};

export const receiptUpdateScenario = {
  last: undefined as undefined | { orderId: bigint; receiptCode?: string; documentId?: string },
};

/**
 * THE WAREHOUSE REFUSING THE TAKE (a-refusal-names-its-reason-and-every-line). When set, OrderCreate (the create form's,
 * and the draft page's Promote)
 * answer as the server does once selling passes the take's refusal through: FailedPrecondition, carrying
 * InventoryServiceError's order_transaction_refused case with the reason and the lines. `undefined` (the default)
 * places the order.
 */
export const takeRefusalScenario = {
  refusal: undefined as
    | undefined
    | {
        reason: OrderTransactionRefusalReason;
        lines: { productId: bigint; wanted: bigint; available: bigint }[];
      },
};

/**
 * THE ORDER'S IDEMPOTENCY KEY (the-frontend-mints-the-idempotency-key, every-submit-mints-a-new-key). `sent` is every
 * key OrderCreate was sent, in order — refused submits included — so a story can pin that each submit minted its own.
 * `used` is every key an order already holds: the stub refuses one as the server does (the-order-refuses-a-used-key) —
 * AlreadyExists with the take's KEY_USED detail. A placed order adds its key; a refused one does not.
 */
export const orderKeyScenario = {
  sent: [] as string[],
  used: [] as string[],
};

/**
 * The team each OrderCreate the stub PLACED was sent for, in order — the session's, or the selling team the root team
 * picked (root-manages-every-teams-orders-from-the-root-team).
 */
export const orderCreateScenario = {
  teams: [] as bigint[],
};

/** A `beforeEach`: the next order this story places is refused at the take, for `reason`, naming `lines`. */
export function withTakeRefusal(
  reason: OrderTransactionRefusalReason,
  lines: { productId: bigint; wanted: bigint; available?: bigint }[],
) {
  return () => {
    takeRefusalScenario.refusal = {
      reason,
      lines: lines.map((line) => ({ ...line, available: line.available ?? 0n })),
    };
  };
}

/**
 * What the last order import (ShopeeOrderImport / TiktokOrderImport) was sent — which platform, which team (the
 * session's, or the selling team the root team picked), which shop, how many bytes.
 */
export const orderImportScenario = {
  last: undefined as undefined | { platform: "shopee" | "tiktok"; teamId: bigint; shopId: bigint; bytes: number },
};

/**
 * How many times the order census (OrderStat) was asked — so a story can pin that the seller's list reads its
 * statistics only once they are opened (the-statistics-are-shut-and-read-when-opened).
 */
export const orderStatScenario = { calls: 0 };

/**
 * What each OrderDraftList was asked (the-drafts-list-searches-and-filters-by-shop) — the filter's search and shop as they
 * arrived (`undefined` when the request carried no filter at all), the page asked for, and whether it was the summary's
 * oldest-first read — so a drafts story pins what the screen SENDS, not only the rows it draws.
 */
export const orderDraftListScenario = {
  requests: [] as { search: string | undefined; shopId: bigint | undefined; page: number; oldest: boolean }[],
};

/**
 * THE RETURN ACCEPT (the-accept-is-the-status-return-completed). No fixture order is in `return`, and adding one would move
 * every count a list story pins — so a story names the orders the stub reads in `return` (`inReturn`), and an accept moves
 * one to `return_completed` (`accepted`) for the rest of that story. `labels` is what the accept answers for borrowed lines
 * (the server works them out from the return maps; a story says what it answered), `refusal` makes it refuse with that
 * message, and `last` is what the last OrderReturnAccept carried — per line the broken and missing counts, the note and
 * the sound units' racks (return_decision.md); `calls` counts them.
 */
export const returnAcceptScenario = {
  inReturn: [] as bigint[],
  accepted: [] as bigint[],
  labels: [] as {
    orderItemId: bigint;
    borrowedProductId: bigint;
    borrowedProductCode: string;
    ownProductId: bigint;
    ownProductCode: string;
    ownProductName: string;
    quantity: number;
  }[],
  refusal: undefined as string | undefined,
  last: undefined as
    | undefined
    | {
        teamId: bigint;
        orderId: bigint;
        lines: {
          orderItemId: bigint;
          broken: number;
          missing: number;
          note: string;
          placements: { rackId: bigint; quantity: number }[];
        }[];
        courierCharge: number;
        courierChargeNote: string;
      },
  calls: 0,
  /**
   * The status a story reads an order in, by id — no fixture is shipped, completed or in a problem, and a parcel the
   * warehouse receives (a-return-is-received-by-search-then-forced) is one of those. `inReturn` and `accepted` win over
   * it, so a forced return (OrderStatusChange to `return`) reads as one for the rest of the story.
   */
  statusOf: {} as Record<string, OrderStatus>,
};

/** A `beforeEach`: the stub reads this order in `status` (e.g. shipped) — what a parcel coming back may be in. */
export function withOrderStatus(orderId: bigint, status: OrderStatus) {
  return () => {
    returnAcceptScenario.statusOf = { ...returnAcceptScenario.statusOf, [orderId.toString()]: status };
  };
}

/** A `beforeEach`: the stub reads these orders in `return` — claimed back, waiting for the warehouse's accept. */
export function withOrdersInReturn(...orderIds: bigint[]) {
  return () => {
    returnAcceptScenario.inReturn = orderIds;
  };
}

/**
 * THE LABEL SCANS' KNOBS (scan-label-opens-the-pick-page, two-orders-on-one-label-are-shown-not-chosen): orders a story
 * reads under ANOTHER tracking number — so two can share one label, as a duplicated marketplace ref does — and every
 * OrderList search the stub was asked, so a story can show a scan went to the server.
 */
export const labelScanScenario = {
  receiptOf: {} as Record<string, string>,
  searches: [] as string[],
};

/** A `beforeEach`: these orders all carry the tracking number `code`. */
export function withSharedLabel(code: string, ...orderIds: bigint[]) {
  return () => {
    labelScanScenario.receiptOf = Object.fromEntries(orderIds.map((id) => [id.toString(), code]));
  };
}

/**
 * Every OrderStatusChange the stub answered, in order — the moves a story made (Mark Packed among them). A forced move
 * (Paksa Dikemas, a-warehouse-may-force-an-order-to-picked-without-scanning) is recorded with `forced: true`; a plain one
 * has no `forced` key, so the stories that pin a plain move stay as they were.
 *
 * `keep` — a story's opt-in (the pick station's and the status popup's) — keeps each move it answers: the order reads in
 * its new status afterwards (the list re-reads, as live), and the move's history row, with its forced mark, joins the
 * order's timeline (`logs`, which `withForcedPack` seeds too). Off by default: every other story's moves are answered and
 * forgotten, as before.
 */
export const statusChangeScenario = {
  calls: [] as { teamId: bigint; orderIds: bigint[]; to: OrderStatus; forced?: true }[],
  keep: false,
  logs: {} as Record<string, { id: bigint; status: OrderStatus; from: number; actorId: bigint; createdAtUnix: bigint; forced: boolean }[]>,
};

/** A `beforeEach`: the stub keeps every move the story makes (`statusChangeScenario.keep`). */
export function keepStatusMoves() {
  statusChangeScenario.keep = true;
}

/**
 * A `beforeEach`: this order was forced to packed (Paksa Dikemas) by `actorId` — it reads `packed`, and its timeline ends
 * in that move's row, marked forced (the history's *Dikemas · dipaksa, tanpa scan · oleh <who>*).
 */
export function withForcedPack(orderId: bigint, actorId: bigint) {
  return () => {
    withOrderStatus(orderId, OrderStatus.PACKED)();
    statusChangeScenario.logs = {
      ...statusChangeScenario.logs,
      [orderId.toString()]: [
        { id: 990n, status: OrderStatus.PACKED, from: 1, actorId, createdAtUnix: BigInt(Math.floor(Date.now() / 1000)), forced: true },
      ],
    };
  };
}

export function resetSessionScenario() {
  labelScanScenario.receiptOf = {};
  labelScanScenario.searches = [];
  statusChangeScenario.calls = [];
  statusChangeScenario.keep = false;
  statusChangeScenario.logs = {};
  sessionScenario.role = Role.WAREHOUSE_ADMIN;
  sessionScenario.memberOf = null;
  sessionScenario.teamNames = {};
  sessionScenario.extraTeams = [];
  teamCreateScenario.last = undefined;
  orderExportScenario.last = undefined;
  orderImportScenario.last = undefined;
  orderCreateScenario.teams = [];
  receiptUpdateScenario.last = undefined;
  orderLabelScenario.last = undefined;
  orderLabelScenario.printed = undefined;
  orderLabelScenario.unboxing = undefined;
  orderPrintScenario.calls = [];
  orderLabelScenario.refusal = undefined;
  orderLabelScenario.labelled = [];
  orderLabelScenario.unreadable = [];
  orderLabelScenario.files = {};
  receiptCheckScenario.refused = 0;
  takeRefusalScenario.refusal = undefined;
  orderKeyScenario.sent = [];
  orderKeyScenario.used = [];
  orderStatScenario.calls = 0;
  orderDraftListScenario.requests = [];
  returnAcceptScenario.inReturn = [];
  returnAcceptScenario.accepted = [];
  returnAcceptScenario.labels = [];
  returnAcceptScenario.refusal = undefined;
  returnAcceptScenario.last = undefined;
  returnAcceptScenario.statusOf = {};
  returnAcceptScenario.calls = 0;
}

/** A `beforeEach` that gives one team another name in the person's memberships — a long one, typically. */
export function withTeamName(teamId: bigint, name: string) {
  return () => {
    sessionScenario.teamNames = { ...sessionScenario.teamNames, [teamId.toString()]: name };
  };
}

/** A `beforeEach`: these teams exist besides the fixtures (sessionScenario.extraTeams). */
export function withExtraTeams(extra: ExtraTeam[]) {
  return () => {
    sessionScenario.extraTeams = extra;
  };
}

/** A `beforeEach`: Root or the Administrator, a member of the root team and of `memberOf` only. */
export function asPlatformOnly(role: Role, memberOf: bigint[] = []) {
  return () => {
    sessionScenario.role = role;
    sessionScenario.memberOf = memberOf;
  };
}

/** The admin team a story's admin-team member belongs to — not a fixture team, so no list that counts teams moves. */
export const ADMIN_TEAM = { id: 9n, name: "Tim Admin Pusat" };

/**
 * A `beforeEach`: a member of the ADMIN team — `ROLE_ADMIN_OWNER` unless said otherwise — and of `memberOf` only. They
 * reach every warehouse and selling team to READ it (the-admin-team-monitors-read-only): plant one of those with
 * `asTeam` and the screens draw it read-only, under the Monitoring strip.
 */
export function asAdminTeam(role: Role = Role.ADMIN_OWNER, memberOf: bigint[] = []) {
  return () => {
    sessionScenario.role = role;
    sessionScenario.memberOf = memberOf;
  };
}

/** A `beforeEach` that makes the signed-in person hold `role` in every team. */
export function asRole(role: Role) {
  return () => {
    sessionScenario.role = role;
  };
}
