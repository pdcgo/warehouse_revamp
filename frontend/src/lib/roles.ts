import { Role } from "../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../gen/warehouse/team/v1/team_pb";

export const ROLE_LABEL: Record<number, string> = {
  [Role.UNSPECIFIED]: "-",
  [Role.ROOT]: "Root",
  // Never the bare word: `administrator` and the admin team's `admin_administrator` are one word apart
  // and worlds apart in power (the-two-administrators-have-distinct-labels).
  [Role.ADMINISTRATOR]: "System Administrator",
  [Role.SELLING_OWNER]: "Team Owner",
  [Role.SELLING_ADMIN]: "Team Admin",
  [Role.SELLING_CS]: "Customer Service",
  [Role.WAREHOUSE_OWNER]: "Warehouse Owner",
  [Role.WAREHOUSE_STAFF]: "Warehouse Staff",
  [Role.WAREHOUSE_ADMIN]: "Warehouse Admin",
  [Role.SYSTEM]: "System",
  // The admin team has roles of its own (the-admin-team-roles-are-added-first), and its Admin is never
  // the bare word either.
  [Role.ADMIN_OWNER]: "Admin Team Owner",
  [Role.ADMIN_ADMINISTRATOR]: "Admin Team Admin",
};

// A role's label. Every role now belongs to one team type, so the label no longer needs the team: the
// admin team stopped borrowing the selling pair (the-admin-team-roles-are-added-first). The parameter
// stays so callers keep passing the team where they know it.
export function roleLabel(role: Role | number | undefined, _teamType?: TeamType): string {
  return ROLE_LABEL[role ?? Role.UNSPECIFIED] ?? "Unknown";
}

// rolesFor lists the roles a team of this type HAS (every-role-has-a-code-name), highest first.
//
// It is the team's set, not what anybody may give — that is grantableRoles, below. ROOT and ADMIN
// exist only in the root team, the super-admin scope; offering them in a warehouse-team picker would
// just be a button that always errors.
export function rolesFor(teamType: TeamType | undefined): Role[] {
  switch (teamType) {
    case TeamType.WAREHOUSE:
      return [Role.WAREHOUSE_OWNER, Role.WAREHOUSE_ADMIN, Role.WAREHOUSE_STAFF];

    case TeamType.SELLING:
      return [Role.SELLING_OWNER, Role.SELLING_ADMIN, Role.SELLING_CS];

    case TeamType.ADMIN:
      return [Role.ADMIN_OWNER, Role.ADMIN_ADMINISTRATOR];

    case TeamType.ROOT:
      return [Role.ROOT, Role.ADMINISTRATOR];

    default:
      return [Role.SELLING_OWNER, Role.SELLING_ADMIN];
  }
}

// ── Who may do what to whom (docs/business/user/context_decision.md) ────────────────────────────
//
// ⚠ ALL OF IT IS UX ONLY, like every helper in this file: it decides what a screen OFFERS. The access
// interceptor and the handlers are the boundary. Until the user decisions are built the server does
// NOT check a caller's rank against the person's, so these functions are the prototype of that check.

/** How high a role stands. Inside a team: Owner > Admin > the floor role. Root and the Administrator
 *  stand above every team. */
export function roleRank(role: Role | undefined): number {
  switch (role) {
    case Role.ROOT:
      return 100;
    case Role.ADMINISTRATOR:
      return 90;
    case Role.SELLING_OWNER:
    case Role.WAREHOUSE_OWNER:
    case Role.ADMIN_OWNER:
      return 30;
    case Role.SELLING_ADMIN:
    case Role.WAREHOUSE_ADMIN:
    case Role.ADMIN_ADMINISTRATOR:
      return 20;
    case Role.SELLING_CS:
    case Role.WAREHOUSE_STAFF:
      return 10;
    default:
      return 0;
  }
}

/** Whether `role` manages the members of a team of `teamType`
 *  (the-admin-team-admin-alone-does-not-manage-members): every Owner, the warehouse and selling Admins,
 *  Root and the Administrator — not the admin team's Admin. */
export function managesMembers(role: Role | undefined, _teamType: TeamType | undefined): boolean {
  switch (role) {
    case Role.ROOT:
    case Role.ADMINISTRATOR:
    case Role.SELLING_OWNER:
    case Role.SELLING_ADMIN:
    case Role.WAREHOUSE_OWNER:
    case Role.WAREHOUSE_ADMIN:
    case Role.ADMIN_OWNER:
      return true;
    // The admin team's Admin reads the members and changes none of them. Its own role says so now,
    // so the team type is no longer needed to tell it from the selling Admin.
    case Role.ADMIN_ADMINISTRATOR:
    default:
      return false;
  }
}

/** The roles `caller` may give in a team of `teamType`:
 *  never Root (root-is-granted-only-through-san), the Administrator only by Root
 *  (root-grants-the-administrator), and otherwise only below your own (an-owner-never-makes-another-owner,
 *  no-admin-makes-another-admin). */
export function grantableRoles(teamType: TeamType | undefined, caller: Role | undefined): Role[] {
  const roles = rolesFor(teamType).filter((r) => r !== Role.ROOT);

  if (caller === Role.ROOT) return roles;
  if (caller === Role.ADMINISTRATOR) return roles.filter((r) => r !== Role.ADMINISTRATOR);
  if (!managesMembers(caller, teamType)) return [];

  return roles.filter((r) => roleRank(r) < roleRank(caller));
}

/** The role a create or add form starts on: the LOWEST on offer — the one a newcomer most often gets,
 *  and the least harm if left as is. Except in the root team, where every role on offer is a platform
 *  role: making someone the System Administrator is never a default, so the form starts empty. */
export function defaultGrant(teamType: TeamType | undefined, offered: Role[]): Role {
  if (teamType === TeamType.ROOT) return Role.UNSPECIFIED;

  return offered[offered.length - 1] ?? Role.UNSPECIFIED;
}

/** Whether `caller` may change the role of, or remove, a member holding `target`
 *  (change-role-only-below-your-own, removing-a-member-drops-their-shop-access). Nobody touches
 *  their own membership. */
export function canManageMember(args: {
  caller: Role | undefined;
  teamType: TeamType | undefined;
  target: Role | undefined;
  isSelf: boolean;
}): boolean {
  const { caller, teamType, target, isSelf } = args;

  if (isSelf) return false;
  if (target === Role.ROOT) return false;
  if (caller === Role.ROOT) return true;
  if (caller === Role.ADMINISTRATOR) return target !== Role.ADMINISTRATOR;
  if (!managesMembers(caller, teamType)) return false;

  return roleRank(target) < roleRank(caller);
}

/** Whether `caller` may suspend (or unsuspend) an account whose ROOT-TEAM role is `target`
 *  (only-root-and-the-administrator-suspend): Root suspends anyone but a Root; the Administrator
 *  anyone below Administrator; nobody suspends themselves. A team's Owner or Admin suspends nobody. */
export function canSuspendUser(args: { caller: Role | undefined; target: Role | undefined; isSelf: boolean }): boolean {
  const { caller, target, isSelf } = args;

  if (isSelf) return false;
  if (caller === Role.ROOT) return target !== Role.ROOT;
  if (caller === Role.ADMINISTRATOR) return target !== Role.ROOT && target !== Role.ADMINISTRATOR;

  return false;
}

/** Erasing is for a FORMER user — an account already suspended — by those who may suspend it
 *  (erase-keeps-the-row). */
export function canEraseUser(args: {
  caller: Role | undefined;
  target: Role | undefined;
  isSelf: boolean;
  suspended: boolean;
}): boolean {
  return args.suspended && canSuspendUser(args);
}

// canManageUsers mirrors the backend policy on CreateUser / TeamUserUpdate. (UserList also admits the
// admin team's Admin, who reads the members and manages none.)
//
// ⚠ THIS IS UX ONLY. Hiding a button hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canManageUsers(role: Role | undefined): boolean {
  switch (role) {
    case Role.ROOT:
    case Role.ADMINISTRATOR:
    case Role.SELLING_OWNER:
    case Role.SELLING_ADMIN:
    case Role.WAREHOUSE_OWNER:
    case Role.WAREHOUSE_ADMIN:
    case Role.ADMIN_OWNER:
      return true;

    default:
      return false;
  }
}

// isTeamManager mirrors the backend policy on TeamUpdate (change a team's name/picture): every team
// type's OWNER and ADMIN, plus global root/admin.
//
// ⚠ THIS IS UX ONLY. Hiding a control hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function isTeamManager(role: Role | undefined): boolean {
  switch (role) {
    case Role.ROOT:
    case Role.ADMINISTRATOR:
    case Role.SELLING_OWNER:
    case Role.SELLING_ADMIN:
    case Role.WAREHOUSE_OWNER:
    case Role.WAREHOUSE_ADMIN:
    case Role.ADMIN_OWNER:
    case Role.ADMIN_ADMINISTRATOR:
      return true;

    default:
      return false;
  }
}

// editsWarehouseProfile mirrors the policy on WarehouseInfoUpdate, WarehouseClosureAdd and WarehouseClosureDelete — the
// warehouse's hours, location and closures: its Owner and Admin, plus global root/admin
// (the-warehouse-sets-its-own-hours-in-settings). Warehouse Staff edit none of it, and see no editor.
//
// ⚠ UX ONLY, like isTeamManager above: the access interceptor is the boundary.
export function editsWarehouseProfile(role: Role | undefined): boolean {
  switch (role) {
    case Role.ROOT:
    case Role.ADMINISTRATOR:
    case Role.WAREHOUSE_OWNER:
    case Role.WAREHOUSE_ADMIN:
      return true;

    default:
      return false;
  }
}

// canImportSettlement mirrors the policy on both settlement imports and their file list — the
// settlement write set, CS and up, since every imported row posts under the uploader's token
// (cs-and-up-import-daily).
//
// ⚠ THIS IS UX ONLY. Hiding the menu entry hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canImportSettlement(role: Role | undefined): boolean {
  switch (role) {
    case Role.ROOT:
    case Role.ADMINISTRATOR:
    case Role.SELLING_OWNER:
    case Role.SELLING_ADMIN:
    case Role.SELLING_CS:
      return true;

    default:
      return false;
  }
}

// canMoveAccountMoney mirrors the policy on every financial-account WRITE — create, edit, archive,
// transfer, capital, reconcile, the shop link: admin and up, team or warehouse
// (seeing-is-team-wide-moving-is-admin-and-up). Seeing the accounts and their balances is every member.
//
// ⚠ THIS IS UX ONLY. Hiding a button hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canMoveAccountMoney(role: Role | undefined): boolean {
  // NOT isTeamManager: the admin team's roles edit their team and hold no money policy
  // (admin-team-roles-manage-only-their-team).
  return isTeamManager(role) && role !== Role.ADMIN_OWNER && role !== Role.ADMIN_ADMINISTRATOR;
}

// canSetUpRacks mirrors RackCreate, RackUpdate and RackDelete (rack.proto): the warehouse's Owner and Admin, Root and the
// Administrator. Staff READ the racks and MOVE goods between them (any-warehouse-member-may-move-goods) — they are offered
// neither New Rack nor a row's Edit / Delete (placement.md given 9, *cannot create rack*).
//
// ⚠ THIS IS UX ONLY. Hiding a button hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canSetUpRacks(role: Role | undefined): boolean {
  return (
    role === Role.ROOT || role === Role.ADMINISTRATOR || role === Role.WAREHOUSE_OWNER || role === Role.WAREHOUSE_ADMIN
  );
}

// canManageOpname mirrors the stock count's ADMIN policies — OpnameSessionCreate, Cancel, RowList, RowSendBack,
// FinalizePreview and Finalize: the warehouse's Owner and Admin, Root and the Administrator. Staff COUNT (OpnameRackCount,
// RowCount, MarkCounted, AddFound) and never see the book figure before counting (a-count-is-blind-then-revealed).
//
// ⚠ THIS IS UX ONLY. Hiding a button hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canManageOpname(role: Role | undefined): boolean {
  return (
    role === Role.ROOT || role === Role.ADMINISTRATOR || role === Role.WAREHOUSE_OWNER || role === Role.WAREHOUSE_ADMIN
  );
}

// canAdjustStock mirrors StockAdjust (inventory.proto — *correcting to a counted figure is a manager action*): the
// warehouse's Owner and Admin, Root and the Administrator. Staff record a broken unit at a stock count instead
// (broken-is-recorded-by-a-count-or-a-quick-adjust) — the rack page's row menu offers them no *Adjust Stock*.
//
// ⚠ THIS IS UX ONLY, like every helper here. The access interceptor is the only real boundary.
export function canAdjustStock(role: Role | undefined): boolean {
  return canManageOpname(role);
}

// canDecideFound mirrors FoundRequestApprove: the warehouse's Owner and Admin, Root and the Administrator
// (an-adjust-found-waits-for-the-owner-or-admin) — who read every request and reject any. Never the person who REPORTED
// it — that is the server's answer per request (`block` OWN_REPORT), checked against the person, not the role.
//
// ⚠ THIS IS UX ONLY, like every helper here. The access interceptor is the only real boundary.
export function canDecideFound(role: Role | undefined): boolean {
  return canManageOpname(role);
}

// canReportFound mirrors FoundRequestCreate, FoundRequestList and FoundRequestReject: the deciders and the warehouse's
// Staff (staff-may-report-a-found) — staff report, read only their own and withdraw them
// (the-reporter-may-withdraw-their-found); the server filters their list.
//
// ⚠ THIS IS UX ONLY, like every helper here. The access interceptor is the only real boundary.
export function canReportFound(role: Role | undefined): boolean {
  return canDecideFound(role) || role === Role.WAREHOUSE_STAFF;
}

// canTransferMoney mirrors FinancialAccountTransfer and FinancialAccountCapital: canMoveAccountMoney minus the
// warehouse Admin — moving money between accounts and capital stay the warehouse Owner's
// (the-warehouse-admin-equals-the-owner-except-money). The warehouse Admin still reconciles and keeps the accounts.
//
// ⚠ THIS IS UX ONLY. Hiding a button hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canTransferMoney(role: Role | undefined): boolean {
  return canMoveAccountMoney(role) && role !== Role.WAREHOUSE_ADMIN;
}

// canManageSuppliers mirrors SupplierCreate, SupplierUpdate and SupplierDelete (supplier.proto) — and the supplier's
// stores, SupplierChannelCreate / Update / Delete: Root, the Administrator, the selling Owner and Admin. Customer service
// reads the suppliers (SupplierList) and keeps none: the acceptance gives creating, editing and deleting a supplier to
// `selling:owner` · `selling:admin` alone (docs/acceptances/supplier/manage.md givens 1–7), so the CS is offered no
// New Supplier, no Edit and no Delete (#159).
//
// ⚠ THIS IS UX ONLY. Hiding a button hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canManageSuppliers(role: Role | undefined): boolean {
  switch (role) {
    case Role.ROOT:
    case Role.ADMINISTRATOR:
    case Role.SELLING_OWNER:
    case Role.SELLING_ADMIN:
      return true;

    default:
      return false;
  }
}

// managesEveryTeamsSuppliers — who looks after EVERY selling team's suppliers from one list, the *Pemasok* menu line
// right after Inventaris (the-admin-team-manages-every-teams-suppliers, its *who* row; as
// the-admin-team-suppliers-prototype-is-accepted drew it):
//
//   | team        | role                                   | the line |
//   | ----------- | -------------------------------------- | -------- |
//   | the admin   | Admin Team Owner, Admin Team Admin     | yes      |
//   | the root    | Root, the System Administrator         | yes      |
//   | anything    | any other role, a selling / warehouse  | no       |
//
// The server's exception mirrors it (#569, `admin_team_manages_selling`): the admin team's two roles pass the supplier
// writes on a SELLING team's scope only; Root and the Administrator pass by their bypass.
//
// ⚠ THIS IS UX ONLY. Hiding a button hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function managesEveryTeamsSuppliers(teamType: TeamType | undefined, role: Role | undefined): boolean {
  if (teamType === TeamType.ADMIN) {
    return role === Role.ADMIN_OWNER || role === Role.ADMIN_ADMINISTRATOR;
  }

  if (teamType === TeamType.ROOT) {
    return role === Role.ROOT || role === Role.ADMINISTRATOR;
  }

  return false;
}

// canMoveExpenses mirrors ExpenseCreate and ExpenseAdjust (expense.proto): Root, the Administrator, the selling Owner and
// Admin, and the warehouse Owner and Admin (a-warehouse-records-its-expenses). Customer service and warehouse staff are
// absent from every expense RPC — a person taking orders or packing them has no reason to see or move the payroll
// number — so they are offered neither Record nor a row's Adjust / Cancel.
//
// ⚠ THIS IS UX ONLY. Hiding a button hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canMoveExpenses(role: Role | undefined): boolean {
  switch (role) {
    case Role.ROOT:
    case Role.ADMINISTRATOR:
    case Role.SELLING_OWNER:
    case Role.SELLING_ADMIN:
    case Role.WAREHOUSE_OWNER:
    case Role.WAREHOUSE_ADMIN:
      return true;

    default:
      return false;
  }
}

// canSetLiabilityTerms mirrors LiabilityTermsSet and LiabilityTermsDelete: Root, the Administrator, the selling Owner
// and Admin, and the warehouse OWNER — what a selling team pays a warehouse is the Owner's to set
// (the-warehouse-admin-equals-the-owner-except-money).
//
// ⚠ THIS IS UX ONLY. Hiding a button hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canSetLiabilityTerms(role: Role | undefined): boolean {
  switch (role) {
    case Role.ROOT:
    case Role.ADMINISTRATOR:
    case Role.SELLING_OWNER:
    case Role.SELLING_ADMIN:
    case Role.WAREHOUSE_OWNER:
      return true;

    default:
      return false;
  }
}

// canCreateBundle mirrors BundleCreate's policy: every selling role, the CS included — so the CS can turn a package
// listing into a bundle while mapping a draft (the-creator-or-an-admin-edits-a-bundle).
//
// ⚠ THIS IS UX ONLY. Hiding a button hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canCreateBundle(role: Role | undefined): boolean {
  switch (role) {
    case Role.ROOT:
    case Role.ADMINISTRATOR:
    case Role.SELLING_OWNER:
    case Role.SELLING_ADMIN:
    case Role.SELLING_CS:
      return true;

    default:
      return false;
  }
}

// canChangeBundle mirrors BundleUpdate and BundleDelete: the selling Owner and Admin, Root and the Administrator change
// any bundle of the team; a CS changes only a bundle they created (the-creator-or-an-admin-edits-a-bundle).
//
// ⚠ THIS IS UX ONLY — and the creator half is not even in the proto: the handler checks it. Never move a check from
// the backend into here.
export function canChangeBundle(args: { role: Role | undefined; createdByUserId: bigint; me: bigint | undefined }): boolean {
  switch (args.role) {
    case Role.ROOT:
    case Role.ADMINISTRATOR:
    case Role.SELLING_OWNER:
    case Role.SELLING_ADMIN:
      return true;

    case Role.SELLING_CS:
      return args.me !== undefined && args.createdByUserId === args.me;

    default:
      return false;
  }
}

// isGlobalAdmin: only root/admin may act outside a team (list all users, delete, suspend).
export function isGlobalAdmin(role: Role | undefined): boolean {
  return role === Role.ROOT || role === Role.ADMINISTRATOR;
}

// canRequestPayment mirrors LiabilityPaymentRequestSend: the creditor team's owner and admin, warehouse or selling —
// whichever is owed (a-creditor-may-request-payment). The request posts nothing, so the warehouse Admin may send it.
//
// ⚠ THIS IS UX ONLY. Hiding a button hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canRequestPayment(role: Role | undefined): boolean {
  return canSetLiabilityTerms(role) || role === Role.WAREHOUSE_ADMIN;
}

// canCancelPayment mirrors LiabilityPaymentCancel: the PAYING selling team's Owner and Admin, and Root and the
// Administrator, who pass every policy (a-pending-payment-is-cancelled-by-its-selling-team) — never the CS, and never a
// warehouse role: a warehouse's pending payment waits for its creditor, so the caller also checks the team is a selling
// one, as the server does.
//
// ⚠ THIS IS UX ONLY. Hiding a button hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canCancelPayment(role: Role | undefined, teamType: TeamType | undefined): boolean {
  if (teamType !== TeamType.SELLING) return false;

  switch (role) {
    case Role.ROOT:
    case Role.ADMINISTRATOR:
    case Role.SELLING_OWNER:
    case Role.SELLING_ADMIN:
      return true;
    default:
      return false;
  }
}

// canOverseeTeamAgents mirrors AgentConnectionTeamList, AgentConnectionTeamRevoke and TeamAgentPolicySet: the team's
// OWNER, Root and the Administrator — connecting an agent sends the team's data to a third party, so who may is the
// owner's decision, and the owner sees and revokes every connection reading the team
// (the-owner-decides-who-connects-an-agent). The team's Admin may connect one, and does not oversee the others.
//
// ⚠ THIS IS UX ONLY. Hiding a card hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canOverseeTeamAgents(role: Role | undefined): boolean {
  return role === Role.ROOT || role === Role.ADMINISTRATOR || role === Role.SELLING_OWNER || role === Role.WAREHOUSE_OWNER;
}

// connectNeedsOwnersConsent: the roles that may connect an agent to a team ONLY once its owner has turned it on — the
// selling CS and the warehouse staff (the-owner-decides-who-connects-an-agent). The owner, the admin and Root connect
// without asking. AgentConnect is the boundary; this only lets the connect page say why before the person tries.
export function connectNeedsOwnersConsent(role: Role | undefined): boolean {
  return role === Role.SELLING_CS || role === Role.WAREHOUSE_STAFF;
}

// canReadNotifications mirrors NotificationList and NotificationUnreadCount (notification.proto): every role of a selling
// and a warehouse team, Root and the Administrator — the roles that have the team's notification feed. The menu offers
// *Notifikasi* to them alone (notifications-open-from-a-menu-item-and-their-page: *every team and role that has the
// feed*); the admin team's own roles have none — nothing ever notifies the admin team, and the server refuses them.
//
// ⚠ THIS IS UX ONLY. Hiding a menu item hides nothing — the RPC is still reachable, and the access
// interceptor is the only real boundary. Never move a check from the backend into here.
export function canReadNotifications(role: Role | undefined): boolean {
  switch (role) {
    case Role.ROOT:
    case Role.ADMINISTRATOR:
    case Role.SELLING_OWNER:
    case Role.SELLING_ADMIN:
    case Role.SELLING_CS:
    case Role.WAREHOUSE_OWNER:
    case Role.WAREHOUSE_ADMIN:
    case Role.WAREHOUSE_STAFF:
      return true;

    default:
      return false;
  }
}
