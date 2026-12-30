package selling_v1

import (
	"context"
	"time"

	"gorm.io/gorm"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// OrderStatus as stored in the `status` TEXT column — the eleven of the order context's status diagram
// (the-status-move-is-the-only-journey) and `picked` (picked-stands-between-confirmed-and-packed). This mapper is the only
// writer/reader, so validity is guarded here (no DB CHECK, cf. #80). 00015 moved every row from the old six.
const (
	orderStatusPending         = "pending"
	orderStatusProcessed       = "processed"
	orderStatusPicked          = "picked"
	orderStatusPacked          = "packed"
	orderStatusShipping        = "shipping"
	orderStatusShipped         = "shipped"
	orderStatusCompleted       = "completed"
	orderStatusProblem         = "problem"
	orderStatusLost            = "lost"
	orderStatusReturn          = "return"
	orderStatusReturnCompleted = "return_completed"
	orderStatusCancel          = "cancel"
)

// orderStatusTexts is the ONE pairing of a stored status and its proto value. Both directions read it,
// so a status added to one cannot be missing from the other.
var orderStatusTexts = map[string]sellingv1.OrderStatus{
	orderStatusPending:         sellingv1.OrderStatus_ORDER_STATUS_PENDING,
	orderStatusProcessed:       sellingv1.OrderStatus_ORDER_STATUS_PROCESSED,
	orderStatusPicked:          sellingv1.OrderStatus_ORDER_STATUS_PICKED,
	orderStatusPacked:          sellingv1.OrderStatus_ORDER_STATUS_PACKED,
	orderStatusShipping:        sellingv1.OrderStatus_ORDER_STATUS_SHIPPING,
	orderStatusShipped:         sellingv1.OrderStatus_ORDER_STATUS_SHIPPED,
	orderStatusCompleted:       sellingv1.OrderStatus_ORDER_STATUS_COMPLETED,
	orderStatusProblem:         sellingv1.OrderStatus_ORDER_STATUS_PROBLEM,
	orderStatusLost:            sellingv1.OrderStatus_ORDER_STATUS_LOST,
	orderStatusReturn:          sellingv1.OrderStatus_ORDER_STATUS_RETURN,
	orderStatusReturnCompleted: sellingv1.OrderStatus_ORDER_STATUS_RETURN_COMPLETED,
	orderStatusCancel:          sellingv1.OrderStatus_ORDER_STATUS_CANCEL,
}

// orderStatusToText is "" for UNSPECIFIED or a value this build does not know.
func orderStatusToText(s sellingv1.OrderStatus) string {
	for text, status := range orderStatusTexts {
		if status == s {
			return text
		}
	}

	return ""
}

// orderStatusFromText is UNSPECIFIED for a text this build does not know.
func orderStatusFromText(text string) sellingv1.OrderStatus {
	return orderStatusTexts[text]
}

// Which side wrote a timeline row (order-timeline-logs-replaces-order-events), as stored in its `from` column.
const (
	timelineFromWarehouse = "warehouse"
	timelineFromSelling   = "selling"
)

var timelineFroms = map[string]sellingv1.OrderTimelineFrom{
	timelineFromWarehouse: sellingv1.OrderTimelineFrom_ORDER_TIMELINE_FROM_WAREHOUSE,
	timelineFromSelling:   sellingv1.OrderTimelineFrom_ORDER_TIMELINE_FROM_SELLING,
}

// recordTimelineLogs appends rows to orders' timelines in one INSERT — one row for a placement, one per order for a
// batch move. The caller stamps CreatedAt, so a row and the change it describes share ONE moment
// (guidelines/event-guideline.md #2).
func recordTimelineLogs(tx *gorm.DB, logs []selling_service_models.OrderTimelineLog) error {
	if len(logs) == 0 {
		return nil
	}

	return tx.Create(&logs).Error
}

// timelineLogToProto maps one timeline row. A status this build does not know travels as UNSPECIFIED, which the
// screen shows as an unknown step rather than dropping the row — a gap reads as nothing having happened.
func timelineLogToProto(log *selling_service_models.OrderTimelineLog) *sellingv1.OrderTimelineLog {
	return &sellingv1.OrderTimelineLog{
		Id:            log.ID,
		Status:        orderStatusFromText(log.Status),
		Note:          log.Note,
		From:          timelineFroms[log.From],
		ActorId:       log.ActorID,
		CreatedAtUnix: log.CreatedAt.Unix(),
		// Where a return was accepted — 0 on every row but the accept's.
		AcceptingWarehouseId: log.AcceptingWarehouseID,
		// Whether THIS row's actor was Root or the System Administrator from outside the team (the "by Root team" badge).
		IsOverride: log.IsOverride,
		// Paksa Dikemas — the move made without the item scan (true only on such a `packed` row).
		Forced: log.Forced,
	}
}

// eventActor is WHO is doing this, for the history — 0 when the caller cannot be identified.
//
// Deliberately NOT draftAuthor's treatment, which refuses the request outright. A draft is personal,
// so an unidentifiable caller has no correct answer to receive; an event is a byproduct, and refusing
// to confirm an order because its history could not be attributed would let the record-keeping veto
// the work. 0 means "not recorded" everywhere in this system, and the timeline renders such a step
// with its date and no person.
func eventActor(ctx context.Context) uint64 {
	identity, err := san_auth.GetIdentity(ctx)
	if err != nil {
		return 0
	}

	return identity.GetIdentityId()
}

// eventOverride is whether eventActor is Root or the Administrator acting in a team they hold no role in — through
// the root-team bypass, not a membership (an-override-is-stamped-in-every-service). Stamped beside every actor this
// service records; false for a caller with no identity, as eventActor's 0 is.
func eventOverride(ctx context.Context) bool {
	return san_auth.IsOverride(ctx)
}

// eventIdentity is what the sender's identity PARAMETER takes (identity-is-a-sender-parameter): the
// caller's identity when the access interceptor put one on the ctx, and an explicit SYSTEM identity
// when it did not.
//
// san_auth.GetIdentity ERRORS rather than returning nil outside a request, so passing its error
// through would fail every event published by a worker, a backfill or tools/san. SystemIdentity names
// the agent on purpose — "the system did it" with no agent is indistinguishable from a call site that
// simply lost the user.
//
// ⚠ It is NOT the same thing as eventActor above. This says who caused the PUBLISH — an operator
// running a backfill six hours later. actor_id on the variant says who placed the ORDER, read from the
// stored row, and a consumer folding the fact reads that one.
func eventIdentity(ctx context.Context) *role_basev1.Identity {
	identity, err := san_auth.GetIdentity(ctx)
	if err != nil {
		return event_source.SystemIdentity("selling_service")
	}

	return identity
}

// orderToProto maps an order AS `reader` READS IT — the team the request is scoped to. Only the root team and the order's
// own selling team read the seller's money (readsSellerMoney, a-warehouse-sees-no-seller-money); for any other reader —
// the warehouse shipping it, its return warehouse — the money stays unset and never crosses the network. The reader is
// a parameter, never optional, so no answer carrying an order can forget to ask.
func orderToProto(o *selling_service_models.Order, reader uint64) *sellingv1.Order {
	money := readsSellerMoney(reader, o)

	items := make([]*sellingv1.OrderItem, 0, len(o.Items))

	// The list query selects the unit count; a detail, which loads the lines, counts them here.
	itemQuantity := o.ItemQuantity

	for i := range o.Items {
		if o.ItemQuantity == 0 {
			itemQuantity += int64(o.Items[i].Quantity)
		}

		item := &sellingv1.OrderItem{
			Id:          o.Items[i].ID,
			ProductId:   o.Items[i].ProductID,
			ProductCode: o.Items[i].ProductCode,
			Name:        o.Items[i].Name,
			Quantity:    o.Items[i].Quantity,
		}

		// The line's money is the seller's — what a unit cost it, a borrowed line's markup — so only its reader gets it.
		if money {
			item.UnitCost = o.Items[i].UnitCost
			// The rest of the line's frozen money, as the take priced it; absent = never frozen, never a 0.
			item.Total = o.Items[i].Total
			item.UnitCostWithMarkup = o.Items[i].UnitCostWithMarkup
			item.MarkupTotal = o.Items[i].MarkupTotal
		}

		items = append(items, item)
	}

	// Empty on every path but OrderDetail, which is the only one that preloads them.
	timeline := make([]*sellingv1.OrderTimelineLog, 0, len(o.TimelineLogs))
	for i := range o.TimelineLogs {
		timeline = append(timeline, timelineLogToProto(&o.TimelineLogs[i]))
	}

	out := &sellingv1.Order{
		Id:          o.ID,
		TeamId:      o.TeamID,
		ShopId:      o.ShopID,
		WarehouseId: o.WarehouseID,
		Status:      orderStatusFromText(o.Status),
		// From the order's one address row (one-address-per-order-and-per-draft).
		CustomerName:  o.Customer(),
		CustomerPhone: o.Phone(),
		Address:       orderAddressToProto(o),
		// The courier's id; the screen names it from shipment_service (the-channel-name-is-not-frozen).
		ShipmentChannelId: o.ShipmentChannelID,
		// No note: an order's notes are its timeline rows with no status (a-note-is-a-timeline-row).
		Receipt: orderReceiptToProto(o),
		// The storefront's own id for this order, verbatim in both directions.
		OrderExternalRefId: o.OrderExternalRefID,
		Items:              items,
		TimelineLogs:       timeline,
		CreatedAtUnix:      o.CreatedAt.Unix(),
		CreatedByUserId:    o.CreatedByUserID,
		// Whether the placement was an override — the "by Root team" badge beside the creator.
		IsOverride:   o.IsOverride,
		ItemQuantity: itemQuantity,
		// The number printed on the receipt — the proto's `receipt` being the file it is printed on.
		ReceiptCode:  o.Receipt,
		StatusAtUnix: statusAtUnix(o),
		// Absent stays absent: a nil fee is "never priced", never a fee of 0.
		WarehouseFee: o.WarehouseFee,
		// The platform's two dates; 0 = not recorded.
		PlatformCreatedAtUnix:        unixOrZero(o.PlatformCreatedAt),
		PlatformShipmentDeadlineUnix: unixOrZero(o.PlatformShipmentDeadline),
		// The buyer's marketplace username; "" = none.
		BuyerUsername: o.BuyerUsername,
		// The first entry into the status the list's date filter reads; 0 = not asked, or not recorded.
		DateEnteredAtUnix: unixOrZero(o.DateEnteredAt),
		// The key the order was created with (the-order-stores-its-idempotency-key).
		IdempotencyKey: o.IdempotencyKey,
		// The inventory transaction its stock was taken in; 0 = none recorded.
		TransactionId: uint64OrZero(o.TransactionID),
		// When its settlement account opened; 0 = not yet (a-missing-account-is-found-by-its-opened-at).
		SettlementOpenedAtUnix: unixOrZero(o.SettlementOpenedAt),
		// Where a return of it goes, read with it (only-the-return-warehouse-accepts-a-return); 0 = the team has none.
		ReturnWarehouseId: o.ReturnWarehouseID,
		// The return transaction its accepted return went back on the shelf in; 0 = not accepted back.
		ReturnTransactionId: uint64OrZero(o.ReturnTransactionID),
		// Cetak ulang label — a resi or label change after the last print, still in the building (needsReprint); and when
		// the label was last printed, 0 = never (a-changed-label-asks-the-warehouse-to-reprint).
		ReprintLabel:       needsReprint(o),
		LabelPrintedAtUnix: unixOrZero(o.LabelPrintedAt),
	}

	// THE SELLER'S MONEY, for its reader only (a-warehouse-sees-no-seller-money).
	if money {
		// The order's frozen money, as placeOrder wrote it — the owner's three header figures.
		out.GoodsCost = o.GoodsCost
		out.TotalCost = o.TotalCost
		// What the buyer paid, carried out as it was carried in — nothing here derives it and nothing may.
		out.PlatformTotal = o.PlatformTotal
		// What the marketplace says it will pay out, kept from the draft; unset = none
		// (an-order-carries-its-marketplace-deductions). Sent wherever platform_total is.
		out.IncomeBreakdown = incomeToProto(o.IncomeSubTotal, o.IncomeTotal, o.IncomeDeductions)
	}

	return out
}

// uint64OrZero is a nullable id as the contract spells it — 0 = none.
func uint64OrZero(id *uint64) uint64 {
	if id == nil {
		return 0
	}

	return *id
}

// unixOrZero is a nullable moment as unix seconds — 0 when it was never recorded, which is how the contract spells
// "none" for the platform's dates.
func unixOrZero(t *time.Time) int64 {
	if t == nil {
		return 0
	}

	return t.Unix()
}

// timeOrNil is the other direction: 0 from the wire is "none", stored as NULL — never as 1970.
func timeOrNil(unix int64) *time.Time {
	if unix <= 0 {
		return nil
	}

	t := time.Unix(unix, 0)

	return &t
}

// statusAtUnix is when the order entered its CURRENT status (a-filtered-status-shows-its-own-date): the list selects it
// with a subquery, a detail finds it on the timeline it loaded — the newest row moving the order into its status, so
// an order moved back into a status reads the later move. 0 when no row records it.
func statusAtUnix(o *selling_service_models.Order) int64 {
	if o.StatusAt != nil {
		return o.StatusAt.Unix()
	}

	var at int64

	for i := range o.TimelineLogs {
		log := &o.TimelineLogs[i]

		if log.Status == o.Status && log.CreatedAt.Unix() >= at {
			at = log.CreatedAt.Unix()
		}
	}

	return at
}

// orderAddressToProto reads the frozen address off the order row. Always returns a message (never
// nil): an order with no address is an EMPTY address, not a missing field — that keeps the client
// from having to null-check a value it will render either way.
func orderAddressToProto(o *selling_service_models.Order) *sellingv1.OrderAddress {
	a := o.Address
	if a == nil {
		return &sellingv1.OrderAddress{}
	}

	// NAMES ONLY (an-address-is-plain-names): an order keeps no region codes, so the four `_code` fields are always
	// empty on an order — a draft's address still carries them until order_draft_addresses lands.
	return &sellingv1.OrderAddress{
		ProvinsiName:  a.ProvinsiName,
		KabupatenName: a.KabupatenName,
		KecamatanName: a.KecamatanName,
		DesaName:      a.DesaName,
		KodePos:       a.PostalCode,
		AddressLine:   a.AddressLine,
	}
}

// orderReceiptToProto reads the attached shipping receipt off the order row. Always returns a
// message, never nil — an order with no receipt is an EMPTY receipt, exactly as an order with no
// address is an empty address, so a client renders it without null-checking. An empty `document_id`
// is what "none" means.
func orderReceiptToProto(o *selling_service_models.Order) *sellingv1.OrderReceipt {
	return &sellingv1.OrderReceipt{
		DocumentId: o.ReceiptDocumentID,
		Filename:   o.ReceiptFilename,
		MimeType:   o.ReceiptMimeType,
	}
}

// orderItemModels turns request lines into rows; `id` on the input is ignored.
// It deliberately reads NO MONEY from the request. Not unit_cost (#74): what the goods cost comes from the
// WAREHOUSE at order time, and a client supplying it would be writing its own margin — the one number
// nobody placing an order should get to choose. A line carries no price of its own
// (an-order-line-carries-no-marketplace-price), so there is nothing else in the request to read.
// placeOrder stamps every money column from the take after building these.
func orderItemModels(in []*sellingv1.OrderItem) []selling_service_models.OrderItem {
	out := make([]selling_service_models.OrderItem, 0, len(in))
	for _, it := range in {
		out = append(out, selling_service_models.OrderItem{
			ProductID:   it.GetProductId(),
			ProductCode: it.GetProductCode(),
			Name:        it.GetName(),
			Quantity:    it.GetQuantity(),
		})
	}

	return out
}
