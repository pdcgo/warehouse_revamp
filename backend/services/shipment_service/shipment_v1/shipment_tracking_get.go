package shipment_v1

import (
	"context"
	"errors"
	"log/slog"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm/clause"

	shipmentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/shipment/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_biteship"
	"github.com/pdcgo/warehouse_revamp/backend/services/shipment_service/shipment_service_models"
)

// keptFor is how long a kept copy answers without a lookup (an-orders-tracking-is-read-through-biteship, the build's
// default: *the 30-minute window*). A copy whose status is final answers for good.
const keptFor = 30 * time.Minute

// resiMaxRunes caps the resi after trimming. The proto's `max_len` is the transport's looser cap.
const resiMaxRunes = 100

var errResiShape = errors.New("the resi must be 1 to 100 characters")

// ShipmentTrackingGet answers a resi's tracking through Biteship (an-orders-tracking-is-read-through-biteship):
//
//  1. the channel — any, a deleted one included (old orders) — gives the Biteship code; "" → NOT_TRACKABLE, no call;
//  2. no Biteship key on this server → NOT_CONFIGURED, no call;
//  3. a kept copy read under 30 minutes ago, or whose status is final → it answers, no call;
//  4. else ONE lookup: an answer is kept (upsert on courier code + resi) and answered TRACKED; a resi Biteship does
//     not know → NOT_FOUND, nothing new kept; any other failure → LOOKUP_FAILED with the kept copy, if any.
//
// No transaction and no lock is held across the lookup: two opens at the same second may both pay, and the upsert
// leaves one row (the decision's *what is kept* row). Tracking reports only — no order's status moves from it.
func (s *Service) ShipmentTrackingGet(
	ctx context.Context,
	req *connect.Request[shipmentv1.ShipmentTrackingGetRequest],
) (*connect.Response[shipmentv1.ShipmentTrackingGetResponse], error) {
	resi := strings.TrimSpace(req.Msg.GetResi())

	n := utf8.RuneCountInString(resi)
	if n < 1 || n > resiMaxRunes {
		return nil, connect.NewError(connect.CodeInvalidArgument, errResiShape)
	}

	var channels []shipment_service_models.ShipmentChannel

	err := s.db.
		WithContext(ctx).
		Select("id", "biteship_courier_code").
		Where("id = ?", req.Msg.GetShipmentChannelId()).
		Limit(1).
		Find(&channels).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	if len(channels) == 0 {
		return nil, notFound()
	}

	courierCode := channels[0].BiteshipCourierCode
	if courierCode == "" {
		return trackingState(shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_NOT_TRACKABLE), nil
	}

	if s.tracker == nil {
		return trackingState(shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_NOT_CONFIGURED), nil
	}

	kept, err := s.keptTracking(ctx, courierCode, resi)
	if err != nil {
		return nil, err
	}

	if kept != nil && (s.now().Sub(kept.ReadAt) < keptFor || san_biteship.Status(kept.Status).Final()) {
		return trackingAnswer(shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_TRACKED, kept), nil
	}

	got, err := s.tracker.PublicTracking(ctx, resi, courierCode)
	if errors.Is(err, san_biteship.ErrNotFound) {
		return trackingState(shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_NOT_FOUND), nil
	}

	if err != nil {
		// The error is Biteship's answer or the transport's — never the key, which only rides in a header.
		slog.WarnContext(ctx, "shipment tracking lookup failed",
			slog.String("courier", courierCode),
			slog.Bool("kept_copy", kept != nil),
			slog.String("error", err.Error()),
		)

		return trackingAnswer(shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_LOOKUP_FAILED, kept), nil
	}

	fresh := keptFromBiteship(courierCode, resi, got, s.now())

	err = s.keepTracking(ctx, fresh)
	if err != nil {
		return nil, err
	}

	return trackingAnswer(shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_TRACKED, fresh), nil
}

// keptTracking reads the kept copy of one courier code + resi — ONE select on the unique key — or nil.
func (s *Service) keptTracking(
	ctx context.Context,
	courierCode, resi string,
) (*shipment_service_models.ShipmentTracking, error) {
	var rows []shipment_service_models.ShipmentTracking

	err := s.db.
		WithContext(ctx).
		Where("courier_code = ? AND resi = ?", courierCode, resi).
		Limit(1).
		Find(&rows).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	if len(rows) == 0 {
		return nil, nil
	}

	return &rows[0], nil
}

// keepTracking writes the answer over any kept copy of the same courier code + resi, in ONE statement — so two
// lookups that raced both land, and one row stays.
func (s *Service) keepTracking(ctx context.Context, row *shipment_service_models.ShipmentTracking) error {
	err := s.db.
		WithContext(ctx).
		Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "courier_code"}, {Name: "resi"}},
			DoUpdates: clause.AssignmentColumns([]string{"status", "link", "history", "read_at", "updated_at"}),
		}).
		Create(row).
		Error
	if err != nil {
		return dbError(err)
	}

	return nil
}

// keptFromBiteship turns Biteship's answer into the row to keep; the history as Biteship sent it.
func keptFromBiteship(
	courierCode, resi string,
	got *san_biteship.Tracking,
	readAt time.Time,
) *shipment_service_models.ShipmentTracking {
	history := make(shipment_service_models.ShipmentTrackingHistory, 0, len(got.History))
	for _, e := range got.History {
		history = append(history, shipment_service_models.ShipmentTrackingEvent{
			At:     e.UpdatedAt,
			Status: string(e.Status),
			Note:   e.Note,
		})
	}

	return &shipment_service_models.ShipmentTracking{
		CourierCode: courierCode,
		Resi:        resi,
		Status:      string(got.Status),
		Link:        got.Link,
		History:     history,
		ReadAt:      readAt,
	}
}

func trackingState(state shipmentv1.ShipmentTrackingState) *connect.Response[shipmentv1.ShipmentTrackingGetResponse] {
	return connect.NewResponse(&shipmentv1.ShipmentTrackingGetResponse{State: state})
}

// trackingAnswer answers a state with a kept (or fresh) copy — nil leaves every field but the state empty. The
// history goes out NEWEST FIRST: by time, and among events of one time the later-sent first.
func trackingAnswer(
	state shipmentv1.ShipmentTrackingState,
	row *shipment_service_models.ShipmentTracking,
) *connect.Response[shipmentv1.ShipmentTrackingGetResponse] {
	if row == nil {
		return trackingState(state)
	}

	events := make([]shipment_service_models.ShipmentTrackingEvent, 0, len(row.History))
	for i := len(row.History) - 1; i >= 0; i-- {
		events = append(events, row.History[i])
	}

	sort.SliceStable(events, func(a, b int) bool {
		return events[a].At.After(events[b].At)
	})

	history := make([]*shipmentv1.ShipmentTrackingEvent, 0, len(events))
	for _, e := range events {
		history = append(history, &shipmentv1.ShipmentTrackingEvent{
			Time:   timestamppb.New(e.At),
			Status: e.Status,
			Note:   e.Note,
		})
	}

	return connect.NewResponse(&shipmentv1.ShipmentTrackingGetResponse{
		State:   state,
		Status:  row.Status,
		History: history,
		Link:    row.Link,
		ReadAt:  timestamppb.New(row.ReadAt),
	})
}
