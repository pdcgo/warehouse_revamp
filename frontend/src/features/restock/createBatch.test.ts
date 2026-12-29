import { describe, expect, it } from "vitest";

import { RestockKind } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import type { CurrentTeam } from "../team/TeamContext";
import { canCreateBatch, isCreatedBatch, lossClaim } from "./createBatchRules";

// WHO MAY CREATE A BATCH, AND WHAT ITS LINE CLAIMS BACK FIRST (the-selling-owner-creates-a-batch) — the two rules the
// prototype draws with, each in one pure function the server mirrors (#560).

const team = (role: Role, readOnly = false) => ({ teamId: 12n, role, readOnly }) as unknown as CurrentTeam;

describe("canCreateBatch", () => {
  it("lets the selling Owner and up create a batch", () => {
    for (const role of [Role.SELLING_OWNER, Role.ROOT, Role.ADMINISTRATOR]) {
      expect(canCreateBatch(team(role))).toBe(true);
    }
  });

  it("refuses the selling Admin and CS, the warehouse and the admin team", () => {
    for (const role of [
      Role.SELLING_ADMIN,
      Role.SELLING_CS,
      Role.WAREHOUSE_ADMIN,
      Role.WAREHOUSE_STAFF,
      Role.ADMIN_OWNER,
      Role.ADMIN_ADMINISTRATOR,
    ]) {
      expect(canCreateBatch(team(role))).toBe(false);
    }
  });

  it("refuses a monitored team and no team at all", () => {
    expect(canCreateBatch(team(Role.SELLING_OWNER, true))).toBe(false);
    expect(canCreateBatch(null)).toBe(false);
    expect(canCreateBatch(undefined)).toBe(false);
  });
});

describe("isCreatedBatch", () => {
  it("reads the server's kind — a created batch, never a restock or an unread one", () => {
    expect(isCreatedBatch({ kind: RestockKind.CREATE_BATCH })).toBe(true);
    expect(isCreatedBatch({ kind: RestockKind.RESTOCK })).toBe(false);
    expect(isCreatedBatch({ kind: RestockKind.UNSPECIFIED })).toBe(false);
    expect(isCreatedBatch(null)).toBe(false);
    expect(isCreatedBatch(undefined)).toBe(false);
  });
});

describe("lossClaim", () => {
  it("claims the open loss first and leaves the rest for the new batch", () => {
    expect(lossClaim(24, 3)).toEqual({ claimed: 3, rest: 21 });
  });

  it("makes no new batch when the loss takes the whole line", () => {
    expect(lossClaim(3, 3)).toEqual({ claimed: 3, rest: 0 });
    expect(lossClaim(2, 3)).toEqual({ claimed: 2, rest: 0 });
  });

  it("claims nothing with no loss, and reads negatives as 0", () => {
    expect(lossClaim(10, 0)).toEqual({ claimed: 0, rest: 10 });
    expect(lossClaim(-1, 3)).toEqual({ claimed: 0, rest: 0 });
    expect(lossClaim(5, -2)).toEqual({ claimed: 0, rest: 5 });
  });
});
