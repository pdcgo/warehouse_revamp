import type { ConnectError } from "@connectrpc/connect";
import type { Timestamp } from "@bufbuild/protobuf/wkt";
import i18next from "i18next";

import { CustomShipmentKind, CustomShipmentStatus } from "../../gen/warehouse/inventory/v1/custom_shipment_pb";
import {
  AccountNotActiveReason,
  InventoryServiceErrorSchema,
  ReturnCountMismatchReason,
  TransferCountInvalidReason,
  type ReturnCountMismatchError,
  type TransferCountInvalidError,
} from "../../gen/warehouse/inventory/v1/inventory_error_pb";
import { OpnameDraftType } from "../../gen/warehouse/inventory/v1/opname_pb";
import { OrderTransactionRefusalReason } from "../../gen/warehouse/inventory/v1/order_transaction_pb";
import {
  RestockReference,
  RestockRequestStatus,
  type RestockReferenceHeld,
} from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { WarehouseTransferStatus } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { formatUnixDateTime } from "../../lib/datetime";
import { formatRupiahNumber } from "../../lib/money";
import { metricRefusal } from "./metricRefusal";
import { unhandledCase } from "./unhandledCase";

// inventory_service's refusals — stock, racks, restocks, transfers, stock counts, custom shipments, the order's take
// (proto/warehouse/inventory/v1/inventory_error.proto, 174 cases) — said from `serviceError.inventory.*`. A sentence
// that names a product, a rack or an account reads its NAME from the case — the server fills a product's name and a
// rack's code after the refusal (inventory_v1/refusal_names.go), and when it could not read them the sentence says
// *the product* / *the rack*. A status is said with the label its badge shows, a time in WIB, a count's starter by
// name — or *user #12* when no name was read (started_by empty, started_by_id set).
//
// A screen that ACTS on a case decodes the wrapper itself and keeps its own words: the order form and the draft's
// Promote read `orderTransactionRefused` (features/orders/takeRefusal.ts), the restock form `restockReferenceInUse`
// (features/restock/queries.ts `refusalsOf`). Everywhere else rpcError says the sentence below.

/** The sentence for the InventoryServiceError `err` carries, or undefined when it carries none. */
export function inventoryRefusal(err: ConnectError): string | undefined {
  const [refusal] = err.findDetails(InventoryServiceErrorSchema);
  if (!refusal) {
    return undefined;
  }

  const e = refusal.err;

  switch (e.case) {
    case "stockOnOpname": {
      const v = e.value;
      return i18next.t("serviceError.inventory.stockOnOpname", {
        product: named(v.productName),
        rack: v.rackCode,
        session: v.countingSessionId,
        by: starter(v.startedBy, v.startedById),
        at: when(v.startedAt),
      });
    }
    case "rackOnOpname": {
      const v = e.value;
      return i18next.t("serviceError.inventory.rackOnOpname", {
        rack: v.rackCode,
        session: v.countingSessionId,
        by: starter(v.startedBy, v.startedById),
        at: when(v.startedAt),
      });
    }
    case "linesOnOpname": {
      const v = e.value;
      const [first] = v.lines;
      return i18next.t("serviceError.inventory.linesOnOpname", {
        count: v.lines.length,
        product: named(first?.productName ?? ""),
        wanted: first?.wanted ?? 0n,
        free: first?.free ?? 0n,
        rack: first?.rackCode ?? "",
        session: first?.countingSessionId ?? 0n,
        by: starter(first?.startedBy ?? "", first?.startedById ?? 0n),
        at: when(first?.startedAt),
      });
    }
    case "opnameActiveExists": {
      const v = e.value;
      return v.countingSessionId > 0n
        ? i18next.t("serviceError.inventory.opnameActiveExists.named", {
            session: v.countingSessionId,
            by: starter(v.startedBy, v.startedById),
            at: when(v.startedAt),
          })
        : i18next.t("serviceError.inventory.opnameActiveExists.bare");
    }
    case "orderTransactionRefused": {
      const v = e.value;
      return takeRefused(v.reason);
    }
    case "orderLineTwice":
      return i18next.t("serviceError.inventory.orderLineTwice");
    case "orderTransactionNotFound":
      return i18next.t("serviceError.inventory.orderTransactionNotFound");
    case "returnTakeNotFound":
      return i18next.t("serviceError.inventory.returnTakeNotFound");
    case "returnCountMismatch": {
      const v = e.value;
      return returnMismatch(v);
    }
    case "returnAlreadyShelved":
      return i18next.t("serviceError.inventory.returnAlreadyShelved");
    case "rackNotFound":
      return i18next.t("serviceError.inventory.rackNotFound");
    case "rackCodeTaken":
      return i18next.t("serviceError.inventory.rackCodeTaken");
    case "rackHoldsStock":
      return i18next.t("serviceError.inventory.rackHoldsStock");
    case "moveToItself":
      return i18next.t("serviceError.inventory.moveToItself");
    case "moveLineTwice":
      return i18next.t("serviceError.inventory.moveLineTwice");
    case "notOnTheRack": {
      const v = e.value;
      return i18next.t("serviceError.inventory.notOnTheRack", { product: named(v.productName) });
    }
    case "rackShort": {
      const v = e.value;
      return i18next.t("serviceError.inventory.rackShort", {
        product: named(v.productName),
        wanted: v.wanted,
        available: v.available,
      });
    }
    case "adjustNoRack":
      return i18next.t("serviceError.inventory.adjustNoRack");
    case "adjustUnplaced":
      return i18next.t("serviceError.inventory.adjustUnplaced");
    case "adjustFound":
      return i18next.t("serviceError.inventory.adjustFound");
    case "adjustBatchArgs":
      return i18next.t("serviceError.inventory.adjustBatchArgs");
    case "batchNotHere":
      return i18next.t("serviceError.inventory.batchNotHere");
    case "neverStockedHere": {
      const v = e.value;
      return i18next.t("serviceError.inventory.neverStockedHere", { product: named(v.productName) });
    }
    case "notEnoughStock": {
      const v = e.value;
      return i18next.t("serviceError.inventory.notEnoughStock", {
        product: named(v.productName),
        wanted: v.wanted,
        available: v.available,
      });
    }
    case "countTakesMoreThanHeld": {
      const v = e.value;
      return i18next.t("serviceError.inventory.countTakesMoreThanHeld", {
        product: named(v.productName),
        wanted: v.wanted,
        available: v.available,
      });
    }
    case "batchNotFound":
      return i18next.t("serviceError.inventory.batchNotFound");
    case "deliveryNotFound":
      return i18next.t("serviceError.inventory.deliveryNotFound");
    case "revalueReasonMissing":
      return i18next.t("serviceError.inventory.revalueReasonMissing");
    case "reasonTooLong":
      return i18next.t("serviceError.inventory.reasonTooLong");
    case "revaluePriceNotPositive":
      return i18next.t("serviceError.inventory.revaluePriceNotPositive");
    case "revalueNoUnits":
      return i18next.t("serviceError.inventory.revalueNoUnits");
    case "revaluePriceMoved":
      // The batch and its unit price now — the form still shows the price it opened with. Money as the app writes it.
      return i18next.t("serviceError.inventory.revaluePriceMoved", {
        batch: e.value.batchId,
        price: formatRupiahNumber(e.value.priceUnit),
      });
    case "revalueSamePrice":
      return i18next.t("serviceError.inventory.revalueSamePrice");
    case "foundNotFound":
      return i18next.t("serviceError.inventory.foundNotFound");
    case "foundArgs":
      return i18next.t("serviceError.inventory.foundArgs");
    case "foundNotWaiting":
      return i18next.t("serviceError.inventory.foundNotWaiting");
    case "foundOwnReport":
      return i18next.t("serviceError.inventory.foundOwnReport");
    case "foundReasonMissing":
      return i18next.t("serviceError.inventory.foundReasonMissing");
    case "foundProductNotFound":
      return i18next.t("serviceError.inventory.foundProductNotFound");
    case "foundRackGone":
      return i18next.t("serviceError.inventory.foundRackGone");
    case "foundNoPrice":
      return i18next.t("serviceError.inventory.foundNoPrice");
    case "foundOrderNoTake": {
      const v = e.value;
      return i18next.t("serviceError.inventory.foundOrderNoTake", { order: v.orderId });
    }
    case "foundNeverStockedHere": {
      const v = e.value;
      return i18next.t("serviceError.inventory.foundNeverStockedHere", { product: named(v.productName) });
    }
    case "foundOrderNotFound":
      return i18next.t("serviceError.inventory.foundOrderNotFound");
    case "foundOrderNotLost": {
      const v = e.value;
      return i18next.t("serviceError.inventory.foundOrderNotLost", {
        order: v.orderId,
        status: orderStatus(v.orderStatus),
      });
    }
    case "foundOrderOtherTeam": {
      const v = e.value;
      return i18next.t("serviceError.inventory.foundOrderOtherTeam", {
        product: named(v.productName),
        order: v.orderId,
      });
    }
    case "orderFoundNotTaken": {
      const v = e.value;
      const product = named(v.productName);
      return v.takenFromTeamId > 0n
        ? i18next.t("serviceError.inventory.orderFoundNotTaken.otherTeam", { order: v.orderId, product })
        : i18next.t("serviceError.inventory.orderFoundNotTaken.notInTake", { order: v.orderId, product });
    }
    case "orderFoundMoreThanTaken": {
      const v = e.value;
      return i18next.t("serviceError.inventory.orderFoundMoreThanTaken", {
        order: v.orderId,
        took: v.took,
        product: named(v.productName),
        already: v.alreadyFound,
        atMost: v.atMost,
      });
    }
    case "orderTakeGone": {
      const v = e.value;
      return i18next.t("serviceError.inventory.orderTakeGone", { order: v.orderId });
    }
    case "orderFoundReturned": {
      const v = e.value;
      return i18next.t("serviceError.inventory.orderFoundReturned", { order: v.orderId });
    }
    case "opnameNotFound":
      return i18next.t("serviceError.inventory.opnameNotFound");
    case "opnameRowNotFound":
      return i18next.t("serviceError.inventory.opnameRowNotFound");
    case "opnameRackNotHere":
      return i18next.t("serviceError.inventory.opnameRackNotHere");
    case "opnameRowExists":
      return i18next.t("serviceError.inventory.opnameRowExists");
    case "opnamePlanTarget":
      return i18next.t("serviceError.inventory.opnamePlanTarget");
    case "opnameReasonMissing": {
      const v = e.value;
      return i18next.t("serviceError.inventory.opnameReasonMissing", { draft: draftType(v.draftType) });
    }
    case "opnameNotActive":
      return i18next.t("serviceError.inventory.opnameNotActive");
    case "opnameNothingToCount":
      return i18next.t("serviceError.inventory.opnameNothingToCount");
    case "opnameRowCounted":
      return i18next.t("serviceError.inventory.opnameRowCounted");
    case "opnameRecountUsed":
      return i18next.t("serviceError.inventory.opnameRecountUsed");
    case "opnameNotRevealed":
      return i18next.t("serviceError.inventory.opnameNotRevealed");
    case "opnameNotCounted":
      return i18next.t("serviceError.inventory.opnameNotCounted");
    case "opnameNeverHere":
      return i18next.t("serviceError.inventory.opnameNeverHere");
    case "opnameRowsLeft":
      return i18next.t("serviceError.inventory.opnameRowsLeft");
    case "opnameOwnCount":
      return i18next.t("serviceError.inventory.opnameOwnCount");
    case "restockNotFound":
      return i18next.t("serviceError.inventory.restockNotFound");
    case "supplierNotFound":
      return i18next.t("serviceError.inventory.supplierNotFound");
    case "storeNotFound":
      return i18next.t("serviceError.inventory.storeNotFound");
    case "restockSupplierArchived":
      return i18next.t("serviceError.inventory.restockSupplierArchived");
    case "restockStoreArchived":
      return i18next.t("serviceError.inventory.restockStoreArchived");
    case "restockNotOngoing":
      return i18next.t("serviceError.inventory.restockNotOngoing");
    case "restockNotAcceptable":
      return i18next.t("serviceError.inventory.restockNotAcceptable");
    case "restockNotAccepted":
      return i18next.t("serviceError.inventory.restockNotAccepted");
    case "restockNoItems":
      return i18next.t("serviceError.inventory.restockNoItems");
    case "restockNotEditable":
      return i18next.t("serviceError.inventory.restockNotEditable");
    case "restockNotArrivable":
      return i18next.t("serviceError.inventory.restockNotArrivable");
    case "restockArrivedLinesOnly":
      return i18next.t("serviceError.inventory.restockArrivedLinesOnly");
    case "restockLineRemoved":
      return i18next.t("serviceError.inventory.restockLineRemoved");
    case "restockArrivedSupplierLocked":
      return i18next.t("serviceError.inventory.restockArrivedSupplierLocked");
    case "restockCountIncomplete":
      return i18next.t("serviceError.inventory.restockCountIncomplete");
    case "restockOverCount":
      return i18next.t("serviceError.inventory.restockOverCount");
    case "restockBrokenOverReceived":
      return i18next.t("serviceError.inventory.restockBrokenOverReceived");
    case "restockLineNoPlace":
      return i18next.t("serviceError.inventory.restockLineNoPlace");
    case "restockPlacementMismatch":
      return i18next.t("serviceError.inventory.restockPlacementMismatch");
    case "restockPlacementDuplicate":
      return i18next.t("serviceError.inventory.restockPlacementDuplicate");
    case "restockProductTwice":
      return i18next.t("serviceError.inventory.restockProductTwice");
    case "restockProductNotOwned":
      return i18next.t("serviceError.inventory.restockProductNotOwned");
    case "restockAccountRequired":
      return i18next.t("serviceError.inventory.restockAccountRequired");
    case "restockStoreWithoutSupplier":
      return i18next.t("serviceError.inventory.restockStoreWithoutSupplier");
    case "restockStoreNotTheSuppliers":
      return i18next.t("serviceError.inventory.restockStoreNotTheSuppliers");
    case "restockExpiryInvalid": {
      const v = e.value;
      return i18next.t("serviceError.inventory.restockExpiryInvalid", { expiry: v.expiry });
    }
    case "restockNoteEmpty":
      return i18next.t("serviceError.inventory.restockNoteEmpty");
    case "restockNoLabelPhoto":
      return i18next.t("serviceError.inventory.restockNoLabelPhoto");
    case "restockReferenceInUse": {
      const v = e.value;
      return referenceInUse(v.held);
    }
    case "accountNotActive": {
      const v = e.value;
      return accountNotActive(v.reason, v.accountName);
    }
    case "restockTagNotFound":
      return i18next.t("serviceError.inventory.restockTagNotFound");
    case "restockTagNameEmpty":
      return i18next.t("serviceError.inventory.restockTagNameEmpty");
    case "restockTagNotSystem":
      return i18next.t("serviceError.inventory.restockTagNotSystem");
    case "restockTagNameTaken":
      return i18next.t("serviceError.inventory.restockTagNameTaken");
    case "restockTagAppOwned":
      return i18next.t("serviceError.inventory.restockTagAppOwned");
    case "countReasonMissing":
      return i18next.t("serviceError.inventory.countReasonMissing");
    case "countLineTwice":
      return i18next.t("serviceError.inventory.countLineTwice");
    case "countLineUnknown":
      return i18next.t("serviceError.inventory.countLineUnknown");
    case "countNoChange": {
      const v = e.value;
      return i18next.t("serviceError.inventory.countNoChange", {
        product: named(v.productName),
        received: v.received,
      });
    }
    case "countBelowBroken": {
      const v = e.value;
      return i18next.t("serviceError.inventory.countBelowBroken", {
        product: named(v.productName),
        broken: v.broken,
      });
    }
    case "countOverLine": {
      const v = e.value;
      return i18next.t("serviceError.inventory.countOverLine", {
        product: named(v.productName),
        lineCount: v.lineCount,
      });
    }
    case "countNotAccepted": {
      const v = e.value;
      return v.transferStatus !== WarehouseTransferStatus.UNSPECIFIED
        ? i18next.t("serviceError.inventory.countNotAccepted.transfer", { status: transferStatus(v.transferStatus) })
        : i18next.t("serviceError.inventory.countNotAccepted.restock", { status: restockStatus(v.restockStatus) });
    }
    case "countStale": {
      const v = e.value;
      return i18next.t("serviceError.inventory.countStale", {
        product: named(v.productName),
        received: v.received,
        expected: v.expected,
      });
    }
    case "countOverBatch":
      return i18next.t("serviceError.inventory.countOverBatch");
    case "countOverRack":
      return i18next.t("serviceError.inventory.countOverRack");
    case "transferNotFound":
      return i18next.t("serviceError.inventory.transferNotFound");
    case "transferShort": {
      const v = e.value;
      return i18next.t("serviceError.inventory.transferShort", {
        count: v.lines.length,
        product: named(v.lines[0]?.productName ?? ""),
        wanted: v.lines[0]?.wanted ?? 0n,
        available: v.lines[0]?.available ?? 0n,
      });
    }
    case "transferWrongStatus": {
      const v = e.value;
      return i18next.t("serviceError.inventory.transferWrongStatus", {
        status: transferStatus(v.status),
        allowed: oneOf(v.allowed.map(transferStatus)),
      });
    }
    case "transferToItself":
      return i18next.t("serviceError.inventory.transferToItself");
    case "transferProductTwice":
      return i18next.t("serviceError.inventory.transferProductTwice");
    case "transferProductNotOwned":
      return i18next.t("serviceError.inventory.transferProductNotOwned");
    case "transferAccountRequired":
      return i18next.t("serviceError.inventory.transferAccountRequired");
    case "transferCountEveryLine":
      return i18next.t("serviceError.inventory.transferCountEveryLine");
    case "transferCountInvalid": {
      const v = e.value;
      return transferCountInvalid(v);
    }
    case "transferNoLabelPhoto":
      return i18next.t("serviceError.inventory.transferNoLabelPhoto");
    case "customShipmentNotFound":
      return i18next.t("serviceError.inventory.customShipmentNotFound");
    case "customShipmentRestockNotFound":
      return i18next.t("serviceError.inventory.customShipmentRestockNotFound");
    case "customShipmentKeyUsed":
      return i18next.t("serviceError.inventory.customShipmentKeyUsed");
    case "customShipmentShort": {
      const v = e.value;
      return i18next.t("serviceError.inventory.customShipmentShort", {
        count: v.lines.length,
        product: named(v.lines[0]?.productName ?? ""),
        wanted: v.lines[0]?.wanted ?? 0n,
        available: v.lines[0]?.available ?? 0n,
      });
    }
    case "reshipShort": {
      const v = e.value;
      const [first] = v.lines;
      const left = first ? first.broken - first.alreadySent - first.notFound : 0n;
      return i18next.t("serviceError.inventory.reshipShort", {
        count: v.lines.length,
        product: named(first?.productName ?? ""),
        wanted: first?.wanted ?? 0n,
        left: left > 0n ? left : 0n,
      });
    }
    case "customShipmentNotReceived": {
      const v = e.value;
      return i18next.t("serviceError.inventory.customShipmentNotReceived", {
        status: restockStatus(v.restockStatus),
      });
    }
    case "customShipmentAccountNeeded":
      return i18next.t("serviceError.inventory.customShipmentAccountNeeded");
    case "customShipmentWarehousePays":
      return i18next.t("serviceError.inventory.customShipmentWarehousePays");
    case "customShipmentSampleShape":
      return i18next.t("serviceError.inventory.customShipmentSampleShape");
    case "customShipmentReshipShape":
      return i18next.t("serviceError.inventory.customShipmentReshipShape");
    case "customShipmentLineTwice":
      return i18next.t("serviceError.inventory.customShipmentLineTwice");
    case "customShipmentNotOwned":
      return i18next.t("serviceError.inventory.customShipmentNotOwned");
    case "customShipmentWrongWarehouse":
      return i18next.t("serviceError.inventory.customShipmentWrongWarehouse");
    case "customShipmentLineUnknown":
      return i18next.t("serviceError.inventory.customShipmentLineUnknown");
    case "customShipmentTwoSuppliers":
      return i18next.t("serviceError.inventory.customShipmentTwoSuppliers");
    case "customShipmentWrongStatus": {
      const v = e.value;
      return i18next.t("serviceError.inventory.customShipmentWrongStatus", {
        status: shipmentStatus(v.status),
        allowed: oneOf(v.allowed.map(shipmentStatus)),
      });
    }
    case "customShipmentTeamPaysNot":
      return i18next.t("serviceError.inventory.customShipmentTeamPaysNot");
    case "notARequestedParcelSample": {
      const v = e.value;
      return v.customShipmentId > 0n
        ? i18next.t("serviceError.inventory.notARequestedParcelSample.parcel", {
            id: v.customShipmentId,
            kind: shipmentKind(v.kind),
            status: shipmentStatus(v.status),
          })
        : i18next.t("serviceError.inventory.notARequestedParcelSample.movement");
    }
    case "customShipmentCostNeeded":
      return i18next.t("serviceError.inventory.customShipmentCostNeeded");
    case "customShipmentCostRefused":
      return i18next.t("serviceError.inventory.customShipmentCostRefused");
    case "missingLineUnknown":
      return i18next.t("serviceError.inventory.missingLineUnknown");
    case "missingLineTwice": {
      const v = e.value;
      return v.rackId > 0n
        ? i18next.t("serviceError.inventory.missingLineTwice.onRack", { rack: rackNamed(v.rackCode) })
        : i18next.t("serviceError.inventory.missingLineTwice.noRack");
    }
    case "missingRack": {
      const v = e.value;
      return v.rackId > 0n
        ? i18next.t("serviceError.inventory.missingRack.notDrawn", { rack: rackNamed(v.rackCode) })
        : i18next.t("serviceError.inventory.missingRack.noRack");
    }
    case "missingReshipRack":
      return i18next.t("serviceError.inventory.missingReshipRack");
    case "missingTooMany": {
      const v = e.value;
      return v.rackId > 0n
        ? i18next.t("serviceError.inventory.missingTooMany.onRack", {
            product: named(v.productName),
            rack: rackNamed(v.rackCode),
            missing: v.missing,
            there: v.there,
          })
        : i18next.t("serviceError.inventory.missingTooMany.noRack", {
            product: named(v.productName),
            missing: v.missing,
            there: v.there,
          });
    }
    case "inboundOnly":
      return i18next.t("serviceError.inventory.inboundOnly");
    case "inboundLineUnknown":
      return i18next.t("serviceError.inventory.inboundLineUnknown");
    case "inboundLineTwice":
      return i18next.t("serviceError.inventory.inboundLineTwice");
    case "inboundCountMissing":
      return i18next.t("serviceError.inventory.inboundCountMissing");
    case "inboundOverCount":
      return i18next.t("serviceError.inventory.inboundOverCount");
    case "inboundBrokenOverReceived":
      return i18next.t("serviceError.inventory.inboundBrokenOverReceived");
    case "inboundNoRack":
      return i18next.t("serviceError.inventory.inboundNoRack");
    case "customShipmentTagNotFound":
      return i18next.t("serviceError.inventory.customShipmentTagNotFound");
    case "customShipmentTagNameEmpty":
      return i18next.t("serviceError.inventory.customShipmentTagNameEmpty");
    case "customShipmentTagNotSystem":
      return i18next.t("serviceError.inventory.customShipmentTagNotSystem");
    case "customShipmentTagNameTaken":
      return i18next.t("serviceError.inventory.customShipmentTagNameTaken");
    case "customShipmentTagAppOwned":
      return i18next.t("serviceError.inventory.customShipmentTagAppOwned");
    case "resolutionKeyUsed":
      return i18next.t("serviceError.inventory.resolutionKeyUsed");
    case "resolutionParcelNotFound":
      return i18next.t("serviceError.inventory.resolutionParcelNotFound");
    case "resolutionNotAProblem": {
      const v = e.value;
      return i18next.t("serviceError.inventory.resolutionNotAProblem", {
        status: restockStatus(v.restockStatus),
      });
    }
    case "resolutionReturnOnLost":
      return i18next.t("serviceError.inventory.resolutionReturnOnLost");
    case "resolutionParcelTaken":
      return i18next.t("serviceError.inventory.resolutionParcelTaken");
    case "resolutionParcelDead":
      return i18next.t("serviceError.inventory.resolutionParcelDead");
    case "restockAlreadySettled":
      return i18next.t("serviceError.inventory.restockAlreadySettled");
    case "resolutionShapeInvalid":
      return i18next.t("serviceError.inventory.resolutionShapeInvalid");
    case "reshippingNotOwned":
      return i18next.t("serviceError.inventory.reshippingNotOwned");
    case "reshippingLineTwice":
      return i18next.t("serviceError.inventory.reshippingLineTwice");
    case "reshippingSupplierInvalid":
      return i18next.t("serviceError.inventory.reshippingSupplierInvalid");
    case "stockSearchTooShort":
      return i18next.t("serviceError.inventory.stockSearchTooShort");
    case "supplierGoodsGroupUnknown":
      return i18next.t("serviceError.inventory.supplierGoodsGroupUnknown");
    case "metricFieldUnknown":
      return i18next.t("serviceError.inventory.metricFieldUnknown");
    case "metricValueHidden":
      return i18next.t("serviceError.inventory.metricValueHidden");
    case "metricRefused":
      return metricRefusal(e.value);
    case "createBatchOwnerOnly":
      return i18next.t("serviceError.inventory.createBatchOwnerOnly");
    case "restockIsCreatedBatch":
      return i18next.t("serviceError.inventory.restockIsCreatedBatch");
    case "createdBatchNotOpen":
      return i18next.t("serviceError.inventory.createdBatchNotOpen", {
        status: restockStatus(e.value.restockStatus),
      });
    case "createdBatchNoCourier":
      return i18next.t("serviceError.inventory.createdBatchNoCourier");
    case "createdBatchCorrectionClaims":
      return i18next.t("serviceError.inventory.createdBatchCorrectionClaims", {
        product: named(e.value.productName),
      });
    case undefined:
      return undefined;
    default:
      return unhandledCase(e);
  }
}

// ── The words a case is said with ──

/** Who started the count: the name read, else `user #<id>` in the person's language. */
function starter(name: string, id: bigint): string {
  return name !== "" ? name : i18next.t("serviceError.inventory.userNumber", { id });
}

/** A count's start, in WIB as the app writes a time; an em dash when the refusal carries none. */
function when(at: Timestamp | undefined): string {
  return at === undefined ? "—" : formatUnixDateTime(at.seconds);
}

/** A product's name — *the product* when the refusal could not read it. */
function named(name: string): string {
  return name !== "" ? name : i18next.t("serviceError.inventory.theProduct");
}

/** A rack by its code — *the rack* when the refusal could not read it. */
function rackNamed(code: string): string {
  return code !== ""
    ? i18next.t("serviceError.inventory.rackCode", { code })
    : i18next.t("serviceError.inventory.theRack");
}

/** The statuses a change is allowed from, said as one choice: "Created or Processed". */
function oneOf(labels: string[]): string {
  return new Intl.ListFormat(i18next.language || undefined, { type: "disjunction" }).format(labels);
}

/** A restock's status, as RestockStatusBadge says it. */
function restockStatus(s: RestockRequestStatus): string {
  switch (s) {
    case RestockRequestStatus.ONGOING:
      return i18next.t("restock.status.ongoing");
    case RestockRequestStatus.ARRIVED:
      return i18next.t("restock.status.arrived");
    case RestockRequestStatus.ACCEPTED:
      return i18next.t("restock.status.accepted");
    case RestockRequestStatus.LOST:
      return i18next.t("restock.status.lost");
    case RestockRequestStatus.CANCELLED:
      return i18next.t("restock.status.cancelled");
    default:
      return i18next.t("restock.status.unspecified");
  }
}

/** A transfer's status, as WarehouseTransferStatusBadge says it. */
function transferStatus(s: WarehouseTransferStatus): string {
  switch (s) {
    case WarehouseTransferStatus.CREATED:
      return i18next.t("warehouseTransfer.status.created");
    case WarehouseTransferStatus.PROCESS:
      return i18next.t("warehouseTransfer.status.process");
    case WarehouseTransferStatus.SHIPPED:
      return i18next.t("warehouseTransfer.status.shipped");
    case WarehouseTransferStatus.ARRIVED:
      return i18next.t("warehouseTransfer.status.arrived");
    case WarehouseTransferStatus.ACCEPTED:
      return i18next.t("warehouseTransfer.status.accepted");
    case WarehouseTransferStatus.CANCELLED:
      return i18next.t("warehouseTransfer.status.cancelled");
    default:
      return i18next.t("warehouseTransfer.status.unspecified");
  }
}

/** A custom shipment's status — an outbound parcel's as its list says it, an inbound one's as the resolution's rows. */
function shipmentStatus(s: CustomShipmentStatus): string {
  switch (s) {
    case CustomShipmentStatus.REQUESTED:
      return i18next.t("customShipment.status.requested");
    case CustomShipmentStatus.PICKED:
      return i18next.t("customShipment.status.picked");
    case CustomShipmentStatus.HANDED_OVER:
      return i18next.t("customShipment.status.handedOver");
    case CustomShipmentStatus.CANCELLED:
      return i18next.t("customShipment.status.cancelled");
    case CustomShipmentStatus.ON_THE_WAY:
      return i18next.t("restock.status.ongoing");
    case CustomShipmentStatus.ARRIVED:
      return i18next.t("restock.status.arrived");
    case CustomShipmentStatus.RECEIVED:
      return i18next.t("restock.status.accepted");
    case CustomShipmentStatus.LOST:
      return i18next.t("restock.status.lost");
    default:
      return i18next.t("warehouseTransfer.status.unspecified");
  }
}

/** A custom shipment's kind, as its list says it. */
function shipmentKind(k: CustomShipmentKind): string {
  switch (k) {
    case CustomShipmentKind.SAMPLE:
      return i18next.t("customShipment.kind.sample");
    case CustomShipmentKind.RESTOCK_RESHIP:
      return i18next.t("customShipment.kind.reship");
    case CustomShipmentKind.SUPPLIER_RESHIPPING:
      return i18next.t("restockResolution.type.reshipping");
    default:
      return i18next.t("warehouseTransfer.status.unspecified");
  }
}

/** A count draft's kind, as OpnameBadges says it. */
function draftType(d: OpnameDraftType): string {
  switch (d) {
    case OpnameDraftType.BROKEN:
      return i18next.t("opnameSession.draft.broken");
    case OpnameDraftType.LOST:
      return i18next.t("opnameSession.draft.lost");
    case OpnameDraftType.SURPLUS:
      return i18next.t("opnameSession.draft.surplus");
    default:
      return i18next.t("opnameSession.draft.unspecified");
  }
}

/** An order's status word (selling's, as the found request reads it) with its stage label; the word itself if unknown. */
function orderStatus(s: string): string {
  switch (s) {
    case "pending":
      return i18next.t("orders.stage.pending");
    case "processed":
      return i18next.t("orders.stage.processed");
    case "picked":
      return i18next.t("orders.stage.picked");
    case "packed":
      return i18next.t("orders.stage.packed");
    case "shipping":
      return i18next.t("orders.stage.shipping");
    case "shipped":
      return i18next.t("orders.stage.shipped");
    case "completed":
      return i18next.t("orders.stage.completed");
    case "problem":
      return i18next.t("orders.stage.problem");
    case "lost":
      return i18next.t("orders.stage.lost");
    case "return":
      return i18next.t("orders.stage.return");
    case "return_completed":
      return i18next.t("orders.stage.return_completed");
    case "cancel":
      return i18next.t("orders.stage.cancel");
    default:
      return s;
  }
}

/** The order take's refusal, by its reason (a-refusal-names-its-reason-and-every-line). */
function takeRefused(reason: OrderTransactionRefusalReason): string {
  switch (reason) {
    case OrderTransactionRefusalReason.KEY_USED:
      return i18next.t("serviceError.inventory.orderTransactionRefused.keyUsed");
    case OrderTransactionRefusalReason.NOT_ALLOWED:
      return i18next.t("serviceError.inventory.orderTransactionRefused.notAllowed");
    case OrderTransactionRefusalReason.NOT_ENOUGH_STOCK:
      return i18next.t("serviceError.inventory.orderTransactionRefused.notEnoughStock");
    case OrderTransactionRefusalReason.BEING_COUNTED:
      return i18next.t("serviceError.inventory.orderTransactionRefused.beingCounted");
    default:
      return i18next.t("serviceError.inventory.orderTransactionRefused.other");
  }
}

/** Why the return's count does not match the take — one sentence per reason. */
function returnMismatch(v: ReturnCountMismatchError): string {
  const product = named(v.productName);

  switch (v.reason) {
    case ReturnCountMismatchReason.NOTHING_DRAWN:
      return i18next.t("serviceError.inventory.returnCountMismatch.nothingDrawn");
    case ReturnCountMismatchReason.NOT_TAKEN:
      return i18next.t("serviceError.inventory.returnCountMismatch.notTaken", { product });
    case ReturnCountMismatchReason.COUNTED_TWICE:
      return i18next.t("serviceError.inventory.returnCountMismatch.countedTwice", { product });
    case ReturnCountMismatchReason.UNITS_DO_NOT_ADD_UP:
      return i18next.t("serviceError.inventory.returnCountMismatch.unitsDoNotAddUp", {
        product,
        sound: v.sound,
        broken: v.broken,
        missing: v.missing,
        drew: v.drew,
      });
    case ReturnCountMismatchReason.NOT_ALL_PUT_AWAY:
      return i18next.t("serviceError.inventory.returnCountMismatch.notAllPutAway", {
        product,
        sound: v.sound,
        placed: v.placed,
      });
    case ReturnCountMismatchReason.OWN_COMES_BACK_AS_ITSELF:
      return i18next.t("serviceError.inventory.returnCountMismatch.ownComesBackAsItself", { product });
    case ReturnCountMismatchReason.BORROWED_COMES_BACK_MAPPED:
      return i18next.t("serviceError.inventory.returnCountMismatch.borrowedComesBackMapped", { product });
    case ReturnCountMismatchReason.PRODUCTS_UNCOUNTED:
      return i18next.t("serviceError.inventory.returnCountMismatch.productsUncounted", {
        counted: v.counted,
        taken: v.taken,
      });
    default:
      return i18next.t("serviceError.inventory.returnCountMismatch.other");
  }
}

/** A resi / an Order ID another restock of the team holds — each named with its holder. */
function referenceInUse(held: RestockReferenceHeld[]): string {
  const receipt = held.find((h) => h.reference === RestockReference.RECEIPT);
  const invoiceRef = held.find((h) => h.reference === RestockReference.INVOICE_REF);

  if (receipt && invoiceRef) {
    return i18next.t("serviceError.inventory.restockReferenceInUse.both", {
      receiptId: receipt.holderId,
      invoiceRefId: invoiceRef.holderId,
    });
  }

  if (receipt) {
    return i18next.t("serviceError.inventory.restockReferenceInUse.receipt", {
      id: receipt.holderId,
      status: restockStatus(receipt.holderStatus),
    });
  }

  if (invoiceRef) {
    return i18next.t("serviceError.inventory.restockReferenceInUse.invoiceRef", {
      id: invoiceRef.holderId,
      status: restockStatus(invoiceRef.holderStatus),
    });
  }

  return i18next.t("serviceError.inventory.restockReferenceInUse.other");
}

/** Why the paying account is not one of the team's active ones. */
function accountNotActive(reason: AccountNotActiveReason, account: string): string {
  switch (reason) {
    case AccountNotActiveReason.NOT_THE_TEAMS:
      return i18next.t("serviceError.inventory.accountNotActive.notTheTeams");
    case AccountNotActiveReason.ARCHIVED:
      return i18next.t("serviceError.inventory.accountNotActive.archived", { account });
    case AccountNotActiveReason.NO_BANK:
      return i18next.t("serviceError.inventory.accountNotActive.noBank", { account });
    default:
      return i18next.t("serviceError.inventory.accountNotActive.other");
  }
}

/** Why a transfer's counted line does not add up — one sentence per reason. */
function transferCountInvalid(v: TransferCountInvalidError): string {
  const product = named(v.productName);

  switch (v.reason) {
    case TransferCountInvalidReason.OVER_SENT:
      return i18next.t("serviceError.inventory.transferCountInvalid.overSent", {
        product,
        received: v.received,
        sent: v.sent,
      });
    case TransferCountInvalidReason.BROKEN_OVER_RECEIVED:
      return i18next.t("serviceError.inventory.transferCountInvalid.brokenOverReceived", {
        product,
        broken: v.broken,
        received: v.received,
      });
    case TransferCountInvalidReason.NOT_ALL_PUT_AWAY:
      return i18next.t("serviceError.inventory.transferCountInvalid.notAllPutAway", {
        product,
        good: v.good,
        placed: v.placed,
      });
    default:
      return i18next.t("serviceError.inventory.transferCountInvalid.other");
  }
}
