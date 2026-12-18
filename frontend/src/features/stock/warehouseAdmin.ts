import { Role } from "../../gen/warehouse/role_base/v1/role_pb";

const ADMINS = new Set([Role.WAREHOUSE_OWNER, Role.WAREHOUSE_ADMIN, Role.ROOT, Role.ADMINISTRATOR]);

/** Who makes a rack (rack_flow.md) and adjusts its stock (adjustment_flow.md): the warehouse's admin, never its staff. */
export const isWarehouseAdmin = (role: Role) => ADMINS.has(role);
