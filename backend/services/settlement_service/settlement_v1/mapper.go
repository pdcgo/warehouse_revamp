package settlement_v1

import (
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
)

// The enums are stored as TEXT, matching `orders.status` and `liability_logs`. The mapping lives
// here and nowhere else, so a value can only drift in one file.
//
// ⚠ The text is the CONTRACT with the database. Renaming a constant in the proto is free; changing
// one of these strings rewrites history, because rows already carry the old spelling.

const (
	typeInitialTotal       = "initial_total"
	typeInitialTotalCancel = "initial_total_cancel"
	typeFund               = "fund"
	typeExternalAdsFee     = "external_ads_fee"
	typeAffiliateFee       = "affiliate_fee"
	typeMarketplaceAdjust  = "marketplace_adjustment"
	typeOther              = "other"
	typeSystemAdjustment   = "system_adjustment"

	// The five of 2026-09-24 — the importer produces all of them.
	typeWithdrawal            = "withdrawal"
	typeShipmentAdjustment    = "shipment_adjustment"
	typeLogisticReimbursement = "logistic_reimbursement"
	typePlatformReimbursement = "platform_reimbursement"
	typeMarketplaceProgram    = "marketplace_program"

	// The fourteenth, *Potongan* (the-create-deductions-are-sourced-order-create-deduction): one line of what the
	// marketplace says it keeps from an order's payout, posted by the order's placement. Part of the ESTIMATE
	// (isEstimateType): its change is the marketplace's amount with the sign flipped, and it never moves the shop
	// balance.
	typeDeduction = "deduction"

	// ⚠ Was "exporter" (#the-source-is-named-importer) — 00006 rewrote the rows a test or a local run
	// had left behind, so no stored row carries the old spelling.
	sourceImporter = "importer"
	sourceManual   = "manual"
	sourceOrder    = "order"
	// A platform's transaction posted one by one from the extension — the importer's ShopeeWalletSync
	// (the-extension-syncs-shopee-wallet-transactions). Counted like an imported row.
	sourceExtension = "extension"
	// The order's placement posting the marketplace's deductions, and its cancel reversing them
	// (the-create-deductions-are-sourced-order-create-deduction). The only source a deduction comes from.
	sourceOrderCreateDeduction = "order_create_deduction"
)

var settlementTypeText = map[settlementv1.SettlementType]string{
	settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL:          typeInitialTotal,
	settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL_CANCEL:   typeInitialTotalCancel,
	settlementv1.SettlementType_SETTLEMENT_TYPE_FUND:                   typeFund,
	settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE:       typeExternalAdsFee,
	settlementv1.SettlementType_SETTLEMENT_TYPE_AFFILIATE_FEE:          typeAffiliateFee,
	settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_ADJUSTMENT: typeMarketplaceAdjust,
	settlementv1.SettlementType_SETTLEMENT_TYPE_OTHER:                  typeOther,
	settlementv1.SettlementType_SETTLEMENT_TYPE_SYSTEM_ADJUSTMENT:      typeSystemAdjustment,
	settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL:             typeWithdrawal,
	settlementv1.SettlementType_SETTLEMENT_TYPE_SHIPMENT_ADJUSTMENT:    typeShipmentAdjustment,
	settlementv1.SettlementType_SETTLEMENT_TYPE_LOGISTIC_REIMBURSEMENT: typeLogisticReimbursement,
	settlementv1.SettlementType_SETTLEMENT_TYPE_PLATFORM_REIMBURSEMENT: typePlatformReimbursement,
	settlementv1.SettlementType_SETTLEMENT_TYPE_MARKETPLACE_PROGRAM:    typeMarketplaceProgram,
	settlementv1.SettlementType_SETTLEMENT_TYPE_DEDUCTION:              typeDeduction,
}

var settlementTypeEnum = reverseOf(settlementTypeText)

var sourceTypeText = map[settlementv1.SourceType]string{
	settlementv1.SourceType_SOURCE_TYPE_IMPORTER:               sourceImporter,
	settlementv1.SourceType_SOURCE_TYPE_MANUAL:                 sourceManual,
	settlementv1.SourceType_SOURCE_TYPE_ORDER:                  sourceOrder,
	settlementv1.SourceType_SOURCE_TYPE_EXTENSION:              sourceExtension,
	settlementv1.SourceType_SOURCE_TYPE_ORDER_CREATE_DEDUCTION: sourceOrderCreateDeduction,
}

var sourceTypeEnum = reverseOf(sourceTypeText)

// importedSource is whether a row came from a platform through settlement_importer — a file's line (importer) or a
// synced wallet transaction (extension): its shop row counts for the shop's primary CS, and it has a statement line.
func importedSource(sourceText string) bool {
	return sourceText == sourceImporter || sourceText == sourceExtension
}

func reverseOf[E comparable](forward map[E]string) map[string]E {
	back := make(map[string]E, len(forward))
	for enum, text := range forward {
		back[text] = enum
	}

	return back
}

// isInitialType reports whether a row moves the LIVE SALE rather than the balance alone. Both initial
// types do, in opposite directions, which is what makes `initial_total` a projection rather than a
// column somebody maintains.
func isInitialType(text string) bool {
	return text == typeInitialTotal || text == typeInitialTotalCancel
}

// isEstimateType reports whether a row belongs to the ESTIMATE rather than the flow of money — the sale and its cancel,
// and the order's create deductions (the-create-deductions-are-sourced-order-create-deduction): the payout that follows
// is already net of a deduction, so like the sale it moves the order's position but leaves the shop balance unchanged
// (the-log-keeps-an-order-balance-and-a-shop-balance). Only the two initial types move the live sale (isInitialType).
func isEstimateType(text string) bool {
	return isInitialType(text) || text == typeDeduction
}

// entryToProto carries both running balances (the-log-keeps-an-order-balance-and-a-shop-balance): the order's, unset on
// a shop entry, and the shop's, on every row.
func entryToProto(
	log *settlement_service_models.SettlementLog,
	actorName string,
) *settlementv1.SettlementEntry {
	entry := settlementv1.SettlementEntry{
		Id:             log.ID,
		UniqueId:       log.UniqueID,
		OrderId:        derefOrder(log.OrderID),
		ShopId:         log.ShopID,
		TeamId:         log.TeamID,
		ActorId:        log.ActorID,
		SourceType:     sourceTypeEnum[log.SourceType],
		SettlementType: settlementTypeEnum[log.SettlementType],
		Change:         log.Change,
		OrderBalance:   log.OrderBalance,
		ShopBalance:    log.ShopBalance,
		OccurredOn:     log.OccurredOn.Format(dateLayout),
		PostedOn:       log.PostedOn.Format(dateLayout),
		Note:           log.Note,
		ActorName:      actorName,
		UserId:         log.UserID,
		// The "by Root team" badge beside the actor (an-override-shows-a-platform-badge).
		IsOverride: log.IsOverride,
	}

	if log.ReversesID != nil {
		entry.ReversesId = *log.ReversesID
	}

	return &entry
}

func settlementToProto(
	state *settlement_service_models.OrderSettlement,
) *settlementv1.OrderSettlement {
	return &settlementv1.OrderSettlement{
		OrderId:         state.OrderID,
		InitialTotal:    state.InitialTotal,
		DeductionTotal:  state.DeductionTotal,
		LastBalance:     state.LastBalance,
		TeamId:          state.TeamID,
		ShopId:          state.ShopID,
		CreatedByUserId: state.CreatedByUserID,
	}
}
