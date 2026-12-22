import { Code, ConnectError } from "@connectrpc/connect";
import type { MessageInitShape } from "@bufbuild/protobuf";

import { AppServiceErrorSchema } from "../src/gen/warehouse/app/v1/app_error_pb";
import { CategoryServiceErrorSchema } from "../src/gen/warehouse/category/v1/category_error_pb";
import { FinancialAccountServiceErrorSchema } from "../src/gen/warehouse/financial_account/v1/financial_account_error_pb";
import { InventoryServiceErrorSchema } from "../src/gen/warehouse/inventory/v1/inventory_error_pb";
import { ProductServiceErrorSchema } from "../src/gen/warehouse/product/v1/product_error_pb";
import { SellingServiceErrorSchema } from "../src/gen/warehouse/selling/v1/selling_error_pb";
import { TeamServiceErrorSchema } from "../src/gen/warehouse/team/v1/team_error_pb";
import { UserServiceErrorSchema } from "../src/gen/warehouse/user/v1/user_error_pb";
import { FinancialReportServiceErrorSchema } from "../src/gen/warehouse/financial_report/v1/financial_report_error_pb";
import { LiabilityServiceErrorSchema } from "../src/gen/warehouse/liability/v1/liability_error_pb";
import { ExpenseServiceErrorSchema } from "../src/gen/warehouse/expense/v1/expense_error_pb";
import { SettlementServiceErrorSchema } from "../src/gen/warehouse/settlement/v1/settlement_error_pb";
import { SupplierServiceErrorSchema } from "../src/gen/warehouse/supplier/v1/supplier_error_pb";
import { SettlementImporterServiceErrorSchema } from "../src/gen/warehouse/settlement_importer/v1/settlement_importer_error_pb";
import { RegionServiceErrorSchema } from "../src/gen/warehouse/region/v1/region_error_pb";
import { NotificationServiceErrorSchema } from "../src/gen/warehouse/notification/v1/notification_error_pb";
import { DocumentServiceErrorSchema } from "../src/gen/warehouse/document/v1/document_error_pb";
import { WarehouseServiceErrorSchema } from "../src/gen/warehouse/warehouse/v1/warehouse_error_pb";
import { ShipmentServiceErrorSchema } from "../src/gen/warehouse/shipment/v1/shipment_error_pb";

// A STUB REFUSES AS ITS SERVICE DOES (each-service-declares-its-refusals-as-one-error-oneof): the server's code and English
// sentence, and its `<Service>Error` as the error's detail — so a story reads what rpcError says on the live screen (the
// case, in id / en), and a screen that acts on a case (the product form's deleted category) sees the same detail.

type ProductCase = MessageInitShape<typeof ProductServiceErrorSchema>["err"];
type CategoryCase = MessageInitShape<typeof CategoryServiceErrorSchema>["err"];
type SellingCase = MessageInitShape<typeof SellingServiceErrorSchema>["err"];
type FinancialAccountCase = MessageInitShape<typeof FinancialAccountServiceErrorSchema>["err"];
type LiabilityCase = MessageInitShape<typeof LiabilityServiceErrorSchema>["err"];
type FinancialReportCase = MessageInitShape<typeof FinancialReportServiceErrorSchema>["err"];
type ExpenseCase = MessageInitShape<typeof ExpenseServiceErrorSchema>["err"];
type SettlementCase = MessageInitShape<typeof SettlementServiceErrorSchema>["err"];
type SupplierCase = MessageInitShape<typeof SupplierServiceErrorSchema>["err"];
type SettlementImporterCase = MessageInitShape<typeof SettlementImporterServiceErrorSchema>["err"];
type RegionCase = MessageInitShape<typeof RegionServiceErrorSchema>["err"];
type NotificationCase = MessageInitShape<typeof NotificationServiceErrorSchema>["err"];
type DocumentCase = MessageInitShape<typeof DocumentServiceErrorSchema>["err"];
type WarehouseCase = MessageInitShape<typeof WarehouseServiceErrorSchema>["err"];
type ShipmentCase = MessageInitShape<typeof ShipmentServiceErrorSchema>["err"];
type InventoryCase = MessageInitShape<typeof InventoryServiceErrorSchema>["err"];

/** product_service's refusal: `sentence` and `code` as the server sends them, `err` its ProductServiceError case. */
export function productRefusal(sentence: string, code: Code, err: ProductCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: ProductServiceErrorSchema, value: { err } }]);
}

/** CategoryService's refusal: `sentence` and `code` as the server sends them, `err` its CategoryServiceError case. */
export function categoryRefusal(sentence: string, code: Code, err: CategoryCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: CategoryServiceErrorSchema, value: { err } }]);
}

type UserCase = MessageInitShape<typeof UserServiceErrorSchema>["err"];
type TeamCase = MessageInitShape<typeof TeamServiceErrorSchema>["err"];
type AppCase = MessageInitShape<typeof AppServiceErrorSchema>["err"];

/** user_service's refusal (UserService, AgentService): `sentence` and `code` as the server sends them, `err` its case. */
export function userRefusal(sentence: string, code: Code, err: UserCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: UserServiceErrorSchema, value: { err } }]);
}

/** team_service's refusal: `sentence` and `code` as the server sends them, `err` its TeamServiceError case. */
export function teamRefusal(sentence: string, code: Code, err: TeamCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: TeamServiceErrorSchema, value: { err } }]);
}

/** app_service's refusal: `sentence` and `code` as the server sends them, `err` its AppServiceError case. */
export function appRefusal(sentence: string, code: Code, err: AppCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: AppServiceErrorSchema, value: { err } }]);
}

/** selling_service's refusal: `sentence` and `code` as the server sends them, `err` its SellingServiceError case. */
export function sellingRefusal(sentence: string, code: Code, err: SellingCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: SellingServiceErrorSchema, value: { err } }]);
}

/**
 * financial_account_service's refusal (FinancialAccountService and FinancialAccountAnalyticService): `sentence` and `code`
 * as the server sends them, `err` its FinancialAccountServiceError case.
 */
export function financialAccountRefusal(sentence: string, code: Code, err: FinancialAccountCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: FinancialAccountServiceErrorSchema, value: { err } }]);
}

/** liability_service's refusal: `sentence` and `code` as the server sends them, `err` its LiabilityServiceError case. */
export function liabilityRefusal(sentence: string, code: Code, err: LiabilityCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: LiabilityServiceErrorSchema, value: { err } }]);
}

/** FinancialReportService's refusal: `sentence` and `code` as the server sends them, `err` its FinancialReportServiceError case. */
export function financialReportRefusal(sentence: string, code: Code, err: FinancialReportCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: FinancialReportServiceErrorSchema, value: { err } }]);
}

/**
 * expense_service's refusal (ExpenseService and ExpenseAnalyticService): `sentence` and `code` as the server sends them,
 * `err` its ExpenseServiceError case.
 */
export function expenseRefusal(sentence: string, code: Code, err: ExpenseCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: ExpenseServiceErrorSchema, value: { err } }]);
}

/** SettlementService's refusal: `sentence` and `code` as the server sends them, `err` its SettlementServiceError case. */
export function settlementRefusal(sentence: string, code: Code, err: SettlementCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: SettlementServiceErrorSchema, value: { err } }]);
}

/** SupplierService's refusal: `sentence` and `code` as the server sends them, `err` its SupplierServiceError case. */
export function supplierRefusal(sentence: string, code: Code, err: SupplierCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: SupplierServiceErrorSchema, value: { err } }]);
}

/** SettlementImporterService's refusal: `sentence` and `code` as the server sends them, `err` its SettlementImporterServiceError case. */
export function settlementImporterRefusal(sentence: string, code: Code, err: SettlementImporterCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: SettlementImporterServiceErrorSchema, value: { err } }]);
}

/** RegionService's refusal: `sentence` and `code` as the server sends them, `err` its RegionServiceError case. */
export function regionRefusal(sentence: string, code: Code, err: RegionCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: RegionServiceErrorSchema, value: { err } }]);
}

/** NotificationService's refusal: `sentence` and `code` as the server sends them, `err` its NotificationServiceError case. */
export function notificationRefusal(sentence: string, code: Code, err: NotificationCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: NotificationServiceErrorSchema, value: { err } }]);
}

/** DocumentService's refusal: `sentence` and `code` as the server sends them, `err` its DocumentServiceError case. */
export function documentRefusal(sentence: string, code: Code, err: DocumentCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: DocumentServiceErrorSchema, value: { err } }]);
}

/** warehouse_service's refusal (WarehouseFeeService, WarehouseInfoService): `sentence` and `code` as the server sends
 * them, `err` its WarehouseServiceError case. */
export function warehouseRefusal(sentence: string, code: Code, err: WarehouseCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: WarehouseServiceErrorSchema, value: { err } }]);
}

/** shipment_service's refusal (ShipmentChannelService, ShipmentTrackingService, ReceiptService): `sentence` and `code` as
 * the server sends them, `err` its ShipmentServiceError case. */
export function shipmentRefusal(sentence: string, code: Code, err: ShipmentCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: ShipmentServiceErrorSchema, value: { err } }]);
}

/**
 * inventory_service's refusal — stock, racks, restocks, transfers, counts, custom shipments, the order's take (and
 * selling's used key, a-used-key-reads-as-inventorys-refusal): `sentence` and `code` as the server sends them, `err` its
 * InventoryServiceError case.
 */
export function inventoryRefusal(sentence: string, code: Code, err: InventoryCase): ConnectError {
  return new ConnectError(sentence, code, undefined, [{ desc: InventoryServiceErrorSchema, value: { err } }]);
}
