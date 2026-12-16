package liability_v1

import (
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
)

// SourceType is what caused an entry, in this package's own terms.
//
// A local type rather than the generated enum, because PostEntry is called from IN-PROCESS code —
// the restock acceptance (#184) and the order-event consumer (#186) — and a caller reaching for a
// proto enum to write a ledger row would be importing the wire format into a domain call.
type SourceType int

const (
	SourceTypeUnspecified SourceType = iota
	// The warehouse fulfilled an order, so the selling team owes it a fee (#186). SourceID is the
	// order. The business word says WHEN it is charged, where `handling_fee` said only that some
	// handling happened.
	SourceTypeOrderFee
	// The order sold another team's product (#186). SourceID is the order — one per owning team.
	SourceTypeProductFee
	// A confirmed payment (#188). SourceID is the payment.
	SourceTypePayment
	// Everything the warehouse laid out to receive one delivery — the courier's unplanned ask at the
	// door and anything else it paid to get the goods in. SourceID is the restock request, and the
	// amount is the sum of that request's cost lines.
	//
	// It was `restock_outlay`, and before that `cod_fee`. The money is INCIDENTAL by nature, which is
	// why no closed list of kinds can enumerate it.
	SourceTypeIncidentalFee
	// Stock the warehouse BROKE while holding it (#211). SourceID is the ADJUST MOVEMENT. The
	// warehouse owes the OWNING team: it holds the goods, the selling team owns them.
	SourceTypeBrokenGood
	// Stock the warehouse LOST while holding it — shrinkage, not breakage. Same direction and
	// valuation, a different thing to answer for.
	SourceTypeLostGood
	// Goods reimbursed and then FOUND AGAIN. Posted as a REVERSAL against the find's own movement.
	SourceTypeFound
	// What the courier asked at the warehouse's door for a RETURNED parcel (a-return-may-carry-the-couriers-ask). SourceID
	// is the ORDER. Its own type rather than SourceTypeIncidentalFee, whose SourceID is a restock: an order id and a
	// restock id can be the same number, and the idempotency key would take one for a redelivery of the other.
	SourceTypeReturnIncidentalFee
	// What the courier asked at the RECEIVING warehouse's door for a warehouse transfer (a-transfer-charge-is-a-transfer-fee).
	// SourceID is the TRANSFER — its own type for SourceTypeReturnIncidentalFee's reason: a transfer id and a restock id
	// can be the same number.
	SourceTypeTransferFee
	// What the warehouse paid the courier for a CUSTOM SHIPMENT it handed over, when the selling team picked *Gudang
	// bayar* (the-courier-is-paid-by-the-team-or-by-the-warehouse). SourceID is the CUSTOM SHIPMENT — its own type for
	// SourceTypeTransferFee's reason: a parcel id, a transfer id and a restock id can be the same number.
	SourceTypeCustomShipmentFee
)

// The text stored in `liability_logs.source_type`. No DB CHECK guards these (the mapper and the
// proto do), exactly as `orders.status` is handled — an IN-list is one more place to drift when the
// enum grows.
const (
	sourceOrderFee      = "order_fee"
	sourceProductFee    = "product_fee"
	sourcePayment       = "payment"
	sourceIncidentalFee = "incidental_fee"
	sourceBrokenGood    = "broken_good"
	sourceLostGood      = "lost_good"
	sourceFound         = "found"
	// The courier's ask at a return's door — an incidental fee, at a return.
	sourceReturnIncidentalFee = "return_incidental_fee"
	// The courier's ask at a transfer's receiving door (a-transfer-charge-is-a-transfer-fee).
	sourceTransferFee = "transfer_fee"
	// What the warehouse paid the courier for a custom shipment (*Gudang bayar*) — the business word
	// (the-ledger-speaks-the-business-words).
	sourceCustomShipmentFee = "custom_shipment_fee"
)

// sourceTypeText maps to storage. An UNSPECIFIED source returns "" and PostEntry refuses it: an entry
// that cannot say what caused it is unanswerable to the first question anybody asks a balance.
func sourceTypeText(t SourceType) string {
	switch t {
	case SourceTypeOrderFee:
		return sourceOrderFee
	case SourceTypeProductFee:
		return sourceProductFee
	case SourceTypePayment:
		return sourcePayment
	case SourceTypeIncidentalFee:
		return sourceIncidentalFee
	case SourceTypeBrokenGood:
		return sourceBrokenGood
	case SourceTypeLostGood:
		return sourceLostGood
	case SourceTypeFound:
		return sourceFound
	case SourceTypeReturnIncidentalFee:
		return sourceReturnIncidentalFee
	case SourceTypeTransferFee:
		return sourceTransferFee
	case SourceTypeCustomShipmentFee:
		return sourceCustomShipmentFee
	default:
		return ""
	}
}

// sourceTypeProto maps storage to the wire enum for the screens (#185). An unrecognised value reads
// as UNSPECIFIED rather than failing the row: a history that refuses to render because one entry
// carries a source this build does not know is worse than one line reading "unknown".
func sourceTypeProto(text string) liabilityv1.LiabilitySourceType {
	switch text {
	case sourceOrderFee:
		return liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_ORDER_FEE
	case sourceProductFee:
		return liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_PRODUCT_FEE
	case sourcePayment:
		return liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_PAYMENT
	case sourceIncidentalFee:
		return liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_INCIDENTAL_FEE
	case sourceBrokenGood:
		return liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_BROKEN_GOOD
	case sourceLostGood:
		return liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_LOST_GOOD
	case sourceFound:
		return liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_FOUND
	case sourceReturnIncidentalFee:
		return liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_RETURN_INCIDENTAL_FEE
	case sourceTransferFee:
		return liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_TRANSFER_FEE
	case sourceCustomShipmentFee:
		return liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_CUSTOM_SHIPMENT_FEE
	default:
		return liabilityv1.LiabilitySourceType_LIABILITY_SOURCE_TYPE_UNSPECIFIED
	}
}

// sourceTypeFromText is the inverse of sourceTypeText, for re-posting a movement the ledger already
// recorded — the reversal path reads a stored entry and posts its opposite (#186).
func sourceTypeFromText(text string) SourceType {
	switch text {
	case sourceOrderFee:
		return SourceTypeOrderFee
	case sourceProductFee:
		return SourceTypeProductFee
	case sourcePayment:
		return SourceTypePayment
	case sourceIncidentalFee:
		return SourceTypeIncidentalFee
	case sourceBrokenGood:
		return SourceTypeBrokenGood
	case sourceLostGood:
		return SourceTypeLostGood
	case sourceFound:
		return SourceTypeFound
	case sourceReturnIncidentalFee:
		return SourceTypeReturnIncidentalFee
	case sourceTransferFee:
		return SourceTypeTransferFee
	case sourceCustomShipmentFee:
		return SourceTypeCustomShipmentFee
	default:
		return SourceTypeUnspecified
	}
}

// The text stored in `liability_payments.status` (#188). Same reasoning as the source types above —
// no DB CHECK guards these, because an IN-list is one more place to drift when the enum grows.
const (
	paymentRecorded  = "recorded"
	paymentConfirmed = "confirmed"
	paymentRejected  = "rejected"
	// The payer took its pending claim back (a-pending-payment-is-cancelled-by-its-selling-team). Posts nothing.
	paymentCancelled = "cancelled"
)

// paymentStatusProto maps storage to the wire enum. An unrecognised value reads as UNSPECIFIED rather
// than failing the row: a list that refuses to render because one payment carries a status this build
// does not know is worse than one line reading "unknown".
//
// ⚠ That includes "reversed", written by the reverse RPC that an-accepted-payment-is-final removed.
// No screen ever called it, so no such row should exist — but if one does, it reads as unknown.
func paymentStatusProto(text string) liabilityv1.LiabilityPaymentStatus {
	switch text {
	case paymentRecorded:
		return liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_RECORDED
	case paymentConfirmed:
		return liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CONFIRMED
	case paymentRejected:
		return liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_REJECTED
	case paymentCancelled:
		return liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CANCELLED
	default:
		return liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_UNSPECIFIED
	}
}

// paymentStatusText is paymentStatusProto's inverse, for the payment list's status filter (each-payment-tab-splits-by-
// status). UNSPECIFIED answers "" — every status, no filter; so does a number this build does not know, which the
// contract's `defined_only` refuses before it gets here.
func paymentStatusText(status liabilityv1.LiabilityPaymentStatus) string {
	switch status {
	case liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_RECORDED:
		return paymentRecorded
	case liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CONFIRMED:
		return paymentConfirmed
	case liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_REJECTED:
		return paymentRejected
	case liabilityv1.LiabilityPaymentStatus_LIABILITY_PAYMENT_STATUS_CANCELLED:
		return paymentCancelled
	default:
		return ""
	}
}

// documentIDs flattens the proof association to the ids the wire carries.
//
// ⚠ NIL RATHER THAN AN EMPTY SLICE when there are none, which protobuf renders as an absent field.
// "No proof" and "the caller did not load it" look identical here on purpose: the distinction that
// matters to a reader is whether the payment HAS proof, and a payment recorded since
// a-payment-must-carry-proof always does.
func documentIDs(docs []liability_service_models.LiabilityPaymentDocument) []string {
	if len(docs) == 0 {
		return nil
	}

	out := make([]string, 0, len(docs))
	for i := range docs {
		out = append(out, docs[i].DocumentID)
	}

	return out
}

// paymentToProto carries the nil ConfirmedAt through as 0 — "not confirmed yet" rather than a date at
// the epoch. The status already says which, so a caller never has to read 0 as a timestamp. Who recorded the claim
// comes with their override flag — the payments table's Recorded by (the-team-balance-recorded-by-is-accepted) — and
// who decided it with theirs (a-payment-opens-in-a-popup): a nil DecidedAt is 0, as ConfirmedAt's is. The paying
// account's name and number are not the row's — LiabilityPaymentList fills them from financial_account_service.
func paymentToProto(p *liability_service_models.LiabilityPayment) *liabilityv1.LiabilityPayment {
	var confirmedAt int64
	if p.ConfirmedAt != nil {
		confirmedAt = p.ConfirmedAt.Unix()
	}

	var decidedAt int64
	if p.DecidedAt != nil {
		decidedAt = p.DecidedAt.Unix()
	}

	return &liabilityv1.LiabilityPayment{
		Id:                 p.ID,
		PayerTeamId:        p.PayerTeamID,
		CreditorTeamId:     p.CreditorTeamID,
		Amount:             p.Amount,
		Status:             paymentStatusProto(p.Status),
		Note:               p.Note,
		RecordedBy:         p.RecordedBy,
		RecordedIsOverride: p.RecordedIsOverride,
		ConfirmedBy:        p.ConfirmedBy,
		CreatedAtUnix:      p.CreatedAt.Unix(),
		ConfirmedAtUnix:    confirmedAt,
		DocumentIds:        documentIDs(p.Documents),
		Reason:             p.Reason,
		FromAccountId:      p.FromAccountID,
		ToAccountId:        p.ToAccountID,
		DecidedBy:          p.DecidedBy,
		DecidedAtUnix:      decidedAt,
		DecidedIsOverride:  p.DecidedIsOverride,
	}
}
