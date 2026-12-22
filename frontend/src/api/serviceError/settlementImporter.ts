import type { ConnectError } from "@connectrpc/connect";
import i18next from "i18next";

import { marketplaceLabel } from "../../components/badges/MarketplaceBadge";
import { SettlementImporterServiceErrorSchema } from "../../gen/warehouse/settlement_importer/v1/settlement_importer_error_pb";
import { unhandledCase } from "./unhandledCase";

// SettlementImporterService's refusals (proto/warehouse/settlement_importer/v1/settlement_importer_error.proto), said
// from `serviceError.settlementImporter.*` — the Chrome side panel's syncs say them through rpcError too.

/** The sentence for the SettlementImporterServiceError `err` carries, or undefined when it carries none. */
export function settlementImporterRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(SettlementImporterServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "uploadedFileNotFound":
      return i18next.t("serviceError.settlementImporter.uploadedFileNotFound");
    case "shopNotInTeam":
      return i18next.t("serviceError.settlementImporter.shopNotInTeam");
    case "shopWrongMarketplace":
      return i18next.t("serviceError.settlementImporter.shopWrongMarketplace", {
        shop: e.value.shopName,
        marketplace: marketplaceLabel(e.value.marketplace),
      });
    case "shopNoPrimaryCs":
      return i18next.t("serviceError.settlementImporter.shopNoPrimaryCs", { shop: e.value.shopName });
    case "rowNotSettled":
      return i18next.t("serviceError.settlementImporter.rowNotSettled", { row: e.value.rowId });
    case "rowWithoutCommission":
      return i18next.t("serviceError.settlementImporter.rowWithoutCommission", { row: e.value.rowId });
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}
