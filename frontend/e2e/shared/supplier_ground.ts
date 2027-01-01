import { ROOT_USER_ID } from "../global-setup";
import { asRoot, today } from "./metric_ground";

// THE GROUND OF THE SUPPLIER ACCEPTANCE SPECS ON THE ADMIN TEAM'S PEMASOK AND THE ARCHIVE (#570) — seeded from the TEST
// RUNNER as root (Node fetch, no page), shared by supplier/admin_manage_admin_team_wants_to_manage_every_teams_suppliers
// and supplier/archive_{selling,admin_team}_wants_to_archive_and_unarchive (a-helper-lives-once-in-e2e-shared). The
// doc's `## seed` names (Selling 1, Supplier 1, Store 1 …) are each test's own, so every name carries the test's TAG
// (letters + the run SUFFIX) — the admin team's list holds EVERY selling team's suppliers, and a search for the tag finds
// exactly the test's own. Codes and usernames carry it too (a team code is at most 10 characters).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any>;

export const id = (v: unknown) => String(v ?? "0");

export const SUPPLIERS = "supplier.v1.SupplierService";
export const STORES = "supplier.v1.SupplierChannelService";
const RESTOCKS = "inventory.v1.RestockRequestService";

/** A team of `type`, owned by root — its people are added with `personIn`. */
export async function teamOf(type: "TEAM_TYPE_SELLING" | "TEAM_TYPE_WAREHOUSE" | "TEAM_TYPE_ADMIN", name: string, teamCode: string): Promise<string> {
  return id((await asRoot("team.v1.TeamService/TeamCreate", { type, name, teamCode, ownerUserId: ROOT_USER_ID })).team.id);
}

/** A person of `role` in `teamId`, signed in later with `signInAs(page, username, password, teamId)`. */
export async function personIn(teamId: string, username: string, password: string, role: string): Promise<void> {
  await asRoot("user.v1.UserService/CreateUser", { teamId, username, password, name: username, role });
}

/** A supplier kept by `teamId`. */
export async function supplierIn(teamId: string, name: string): Promise<string> {
  return id((await asRoot(`${SUPPLIERS}/SupplierCreate`, { teamId, name })).supplier.id);
}

/** A store of `supplierId` (kept by `teamId`). */
export async function storeOf(teamId: string, supplierId: string, name: string, channelType = "MARKETPLACE_SHOPEE"): Promise<string> {
  return id((await asRoot(`${STORES}/SupplierChannelCreate`, { teamId, supplierId, channelType, name })).channel.id);
}

export async function archiveSupplier(teamId: string, supplierId: string): Promise<void> {
  await asRoot(`${SUPPLIERS}/SupplierArchive`, { teamId, supplierId });
}

export async function archiveStore(teamId: string, channelId: string): Promise<void> {
  await asRoot(`${STORES}/SupplierChannelArchive`, { teamId, channelId });
}

/** One supplier as its keeping team reads it — `SupplierDetail` answers for a live or an archived one. */
export async function supplierAsKept(teamId: string, supplierId: string): Promise<Json> {
  return (await asRoot(`${SUPPLIERS}/SupplierDetail`, { teamId, supplierId })).supplier as Json;
}

/** The ids of `teamId`'s own suppliers — live, or (`archived`) its Supplier Archive. */
export async function ownSupplierIds(teamId: string, archived = false): Promise<string[]> {
  const res = await asRoot(`${SUPPLIERS}/SupplierList`, {
    teamId,
    filter: { scope: "SUPPLIER_LIST_SCOPE_OWN", ...(archived ? { status: "SUPPLIER_STATUS_ARCHIVED" } : {}) },
    page: { page: 1, limit: 200 },
  });

  return ((res.ids ?? []) as unknown[]).map(id);
}

/** Where a past restock lands: a warehouse and one shelf in it. */
export async function warehouseWithRack(name: string, code: string): Promise<{ warehouse: string; rack: string }> {
  const warehouse = await teamOf("TEAM_TYPE_WAREHOUSE", name, code);
  const rack = id((await asRoot("inventory.v1.RackService/RackCreate", { teamId: warehouse, code, name: code })).rack.id);

  return { warehouse, rack };
}

/**
 * A PAST RESTOCK of `teamId` naming `supplierId` (and its store `storeId`, when given) — raised, arrived and ACCEPTED in
 * `at` — the doc's *named on a past restock* (its figures reach the Supplier Report). It needs the team's own product and
 * account (`Product 1`, `Account 1` at Rp 0), made here under `code` (≤ 8 characters + the run's digits).
 */
export async function pastRestock(
  at: { warehouse: string; rack: string },
  teamId: string,
  code: string,
  supplierId: string,
  storeId?: string,
): Promise<string> {
  const category = id((await asRoot("category.v1.CategoryService/CategoryCreate", { name: `E2E ${code}` })).category.id);
  const product = (await asRoot("product.v1.ProductService/ProductCreate", { teamId, productCodePart: code, name: `Product 1 ${code}`, categoryId: category }))
    .product as Json;
  const account = id(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `Account 1 ${code}`,
        holderName: "E2E",
        accountNumber: `E2E-${code}`,
        openingBalance: 0,
        openingOn: today(),
      })
    ).account.id,
  );

  const raised = (
    await asRoot(`${RESTOCKS}/RestockRequestCreate`, {
      teamId,
      warehouseId: at.warehouse,
      financeAccountId: account,
      receipt: `E2E-${code}`,
      items: [
        {
          productId: id(product.id),
          productCode: String(product.productCode),
          name: String(product.name),
          count: 2,
          total: 20_000,
          supplierId,
          ...(storeId ? { supplierChannelId: storeId } : {}),
        },
      ],
    })
  ).request as Json;
  const arrived = (await asRoot(`${RESTOCKS}/RestockRequestArrive`, { teamId: at.warehouse, requestId: raised.id })).request as Json;
  await asRoot(`${RESTOCKS}/RestockRequestAccept`, {
    teamId: at.warehouse,
    requestId: raised.id,
    lines: (arrived.items as Json[]).map((i) => ({ itemId: i.id, receivedCount: i.count, placements: [{ placementId: at.rack, quantity: i.count }] })),
  });

  return id(raised.id);
}
