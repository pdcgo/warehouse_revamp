import { describe, expect, it } from "vitest";

import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { canSetShopAccount, shopLinkMove } from "./shopAccount";

// WHO SEES THE SHOP SIDE'S *Atur Akun Toko* (the-withdrawal-account-is-set-from-the-shop-side): whoever may already
// press *Arahkan* on the account page — canWrite + canMoveAccountMoney — and never on a closed shop
// (a-closed-shop-takes-no-new-account-link).

const SETTERS = [Role.ROOT, Role.ADMINISTRATOR, Role.SELLING_OWNER, Role.SELLING_ADMIN, Role.WAREHOUSE_OWNER, Role.WAREHOUSE_ADMIN];
const OTHERS = [
  Role.UNSPECIFIED,
  Role.SELLING_CS,
  Role.WAREHOUSE_STAFF,
  Role.SYSTEM,
  Role.ADMIN_OWNER,
  Role.ADMIN_ADMINISTRATOR,
  undefined,
];

describe("canSetShopAccount", () => {
  it("offers it to every role that may move an account's money, on an open shop", () => {
    for (const role of SETTERS) {
      expect(canSetShopAccount({ writable: true, role }, false), Role[role]).toBe(true);
    }
  });

  it("offers it to no other role — CS, staff, the admin team's own roles, nobody", () => {
    for (const role of OTHERS) {
      expect(canSetShopAccount({ writable: true, role }, false), role === undefined ? "undefined" : Role[role]).toBe(false);
    }
  });

  it("covers every role there is — a new one is placed on one side on purpose", () => {
    const named = Object.values(Role).filter((v): v is Role => typeof v === "number");

    expect([...SETTERS, ...OTHERS.filter((r) => r !== undefined)].sort()).toEqual([...named].sort());
  });

  it("offers it on no closed shop, whoever asks", () => {
    for (const role of [...SETTERS, ...OTHERS]) {
      expect(canSetShopAccount({ writable: true, role }, true)).toBe(false);
    }
  });

  it("offers it to no monitor — the admin team reads a team it monitors, writes nothing", () => {
    for (const role of SETTERS) {
      expect(canSetShopAccount({ writable: false, role }, false)).toBe(false);
    }
  });
});

describe("shopLinkMove", () => {
  it("is a first link when the shop names no account", () => {
    expect(shopLinkMove(null, 1301n)).toBe("first");
  });

  it("moves the shop off the account it names now", () => {
    expect(shopLinkMove({ id: 1301n }, 1302n)).toBe("moves");
  });

  it("has nothing to do when the shop already withdraws there", () => {
    expect(shopLinkMove({ id: 1301n }, 1301n)).toBe("already");
  });
});
