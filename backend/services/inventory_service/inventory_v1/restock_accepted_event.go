package inventory_v1

import (
	"context"
	"log/slog"
	"strconv"
	"time"

	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// jakarta is the system's calendar (the-system-runs-on-jakarta-time) — the accept's day is a Jakarta day. Fixed +7:
// WIB has no daylight saving, and a fixed zone needs no tzdata on the host.
var jakarta = time.FixedZone("WIB", 7*60*60)

// publishAccepted announces a committed accept as `RestockAccepted`.
//
// ⚠ A PUBLISH FAILURE DOES NOT FAIL THE ACCEPT. The goods are on the shelf and that is the truth; the event is how a
// supplier's figures learn of it (no-outbox-the-publish-is-trusted). A lost publish is logged with its event_id —
// the figures are then short that restock until a replay or an adjustment, never wrong in the other direction.
//
// `acceptLog` is the trail row the accept just wrote. It rides on a COPY of the restock, so the event reads the
// accept's override stamp from the stored row exactly as the backfill does, and the response still shows the restock
// as it was loaded.
func (s *Service) publishAccepted(
	ctx context.Context,
	rr *inventory_service_models.Restock,
	acceptLog inventory_service_models.RestockLog,
) {
	announced := *rr
	announced.Logs = []inventory_service_models.RestockLog{acceptLog}

	event := RestockAcceptedEvent(&announced)

	err := s.events(ctx, publishIdentity(ctx), event)
	if err != nil {
		slog.ErrorContext(ctx, "restock accepted but RestockAccepted was not published — the supplier's figures "+
			"are short this restock",
			"event_id", event.GetEventId(),
			"error", err,
		)
	}
}

// RestockAcceptedEvent builds the event an ACCEPTED restock announces — its items, its problem rows and its accept's
// trail row loaded. Pure, and exported: the accept sends it, and `san supplier backfill-figures` builds the very same
// event for a restock accepted before the event existed (past-accepts-are-backfilled-once), so the two cannot disagree.
func RestockAcceptedEvent(rr *inventory_service_models.Restock) *eventsv1.Event {
	acceptedAt := rr.UpdatedAt
	if rr.AcceptedAt != nil {
		acceptedAt = *rr.AcceptedAt
	}

	supplierID := commonLineSupplier(rr.Items)

	problems := problemCountsByProduct(rr.Problems)

	lines := make([]*eventsv1.RestockAcceptedLine, 0, len(rr.Items))

	for _, item := range rr.Items {
		counts := problems[item.ProductID]

		lines = append(lines, &eventsv1.RestockAcceptedLine{
			ItemId:       item.ID,
			ProductId:    item.ProductID,
			OrderedCount: item.Count,
			TotalPrice:   item.Total,
			// What was in the box, less what was broken — the batch's sellable count.
			AcceptedCount:     item.ReceivedCount - counts.broken,
			BrokenCount:       counts.broken,
			MissingCount:      counts.missing,
			SupplierId:        idOrZero(item.SupplierID),
			SupplierChannelId: idOrZero(item.SupplierChannelID),
		})
	}

	ref := strconv.FormatUint(rr.ID, 10)

	return &eventsv1.Event{
		// DERIVED from the restock, never a fresh UUID: a restock is accepted once, so a republish, a replay and the
		// backfill all collide in the fold's dedup.
		EventId: "restock-accepted:" + ref,
		// The accept — the one clock for this fact, identical on a republish.
		OccurredAt:  timestamppb.New(acceptedAt),
		AggregateId: "restock:" + ref,
		Message: &eventsv1.Event_RestockAccepted{
			RestockAccepted: &eventsv1.RestockAccepted{
				RestockId:   rr.ID,
				TeamId:      rr.TeamID,
				WarehouseId: rr.WarehouseID,
				SupplierId:  supplierID,
				AcceptedOn:  acceptedAt.In(jakarta).Format("2006-01-02"),
				Lines:       lines,
				// restock-accepted-carries-every-line: the instant, beside the day derived from it.
				AcceptedAtUnix: acceptedAt.Unix(),
				// The courier's charge, which balance posts as the selling team's debt to the warehouse
				// (balance-posts-the-couriers-debt-from-the-event), and who counted the box in — both from the stored row.
				WarehouseAdditionalCost:     rr.WarehouseAdditionalCost,
				WarehouseAdditionalCostNote: rr.WarehouseAdditionalCostNote,
				ActorId:                     rr.AcceptedByUserID,
				// Whether that person counted it in as an override — the accept's trail row, the one place inventory stores
				// it for this act (an-override-is-stamped-in-every-service).
				ActorIsOverride: acceptIsOverride(rr),
			},
		},
	}
}

// acceptIsOverride is the override stamp on the accept's own trail row — the one that moved the restock INTO accepted.
// The restock row carries one actor per act and no flag, so the trail is where the accept's answer lives (00034). False
// when that row is not loaded, or predates the column.
func acceptIsOverride(rr *inventory_service_models.Restock) bool {
	for i := range rr.Logs {
		row := rr.Logs[i]
		if row.ToStatus == restockStatusAccepted && row.FromStatus != restockStatusAccepted {
			return row.IsOverride
		}
	}

	return false
}

// AcceptedRestocks is every ACCEPTED restock that names a supplier, oldest first, loaded the way RestockAcceptedEvent
// needs it — its items in order, its problem rows, and the accept's trail row (its override stamp). For
// `san supplier backfill-figures` (past-accepts-are-backfilled-once) and `san supplier backfill-links`
// (restock-accepted-links-the-product-to-its-channel): what "accepted" is stored as stays inventory's to know. A created
// batch is left out: its Terima publishes no RestockAccepted (the-selling-owner-creates-a-batch — never bought from its
// supplier, and no courier's charge), so a backfill must not announce it either.
func AcceptedRestocks(db *gorm.DB) *gorm.DB {
	return db.
		Model(&inventory_service_models.Restock{}).
		Preload("Items", func(db *gorm.DB) *gorm.DB { return db.Order("id ASC") }).
		Preload("Problems").
		Preload("Logs", "to_status = ? AND from_status <> ?", restockStatusAccepted, restockStatusAccepted).
		Where("status = ?", restockStatusAccepted).
		Where("restocks.kind = ?", restockKindRestock).
		Where("EXISTS (SELECT 1 FROM restock_items i " +
			"WHERE i.restock_id = restocks.id AND i.supplier_id IS NOT NULL)").
		Order("id")
}

// RestockAcceptedEventsOn is the RestockAccepted event of every restock accepted on the Jakarta day that names a
// supplier, oldest first — built by RestockAcceptedEvent, the accept's own builder, so it is the very event the accept
// sent. For `san report refold --report supplier-restock-daily` (a-wrong-day-is-refolded-from-the-log): what
// "accepted on a day" is stored as stays inventory's to know. The day is the accept's instant in WIB, the event's
// `accepted_on`.
func RestockAcceptedEventsOn(db *gorm.DB, day string) ([]*eventsv1.Event, error) {
	start, err := time.ParseInLocation("2006-01-02", day, jakarta)
	if err != nil {
		return nil, err
	}

	restocks := []inventory_service_models.Restock{}

	err = AcceptedRestocks(db).
		Where("COALESCE(restocks.accepted_at, restocks.updated_at) >= ?", start).
		Where("COALESCE(restocks.accepted_at, restocks.updated_at) < ?", start.AddDate(0, 0, 1)).
		Find(&restocks).
		Error
	if err != nil {
		return nil, err
	}

	events := make([]*eventsv1.Event, 0, len(restocks))
	for i := range restocks {
		events = append(events, RestockAcceptedEvent(&restocks[i]))
	}

	return events, nil
}

// commonLineSupplier is the one supplier every line names, or 0 when they disagree or one names none.
//
// supplier_service's figures fold each LINE under its own supplier (the-supplier-comes-from-the-restock-until-lines-
// name-a-store — switched 2026-11-14); this restock-level id stays on the event for a consumer reading the restock as
// a whole. Being 0 whenever a line names none is load-bearing: supplier_service reads a line naming no supplier as the
// restock's (an event from before lines carried theirs), so a restock-level id beside such a line would credit it.
func commonLineSupplier(items []inventory_service_models.RestockItem) uint64 {
	var supplier uint64

	for i := range items {
		id := idOrZero(items[i].SupplierID)
		if id == 0 || (supplier != 0 && supplier != id) {
			return 0
		}

		supplier = id
	}

	return supplier
}

// publishIdentity is who caused the publish: the caller when a request put one on the ctx, and an explicit system
// identity otherwise (identity-is-a-sender-parameter).
func publishIdentity(ctx context.Context) *role_basev1.Identity {
	identity, err := san_auth.GetIdentity(ctx)
	if err != nil {
		return event_source.SystemIdentity("inventory_service")
	}

	return identity
}
