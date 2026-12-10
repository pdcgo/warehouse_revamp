package notification_service_test

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_service_models"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// The teams the push tests write for — no foreign key to `teams`, so plain ids no other package uses.
const (
	sellingTeam uint64 = 9_332_001 // the selling team: sends restocks, transfers and parcels
	warehouseA  uint64 = 9_332_002 // a warehouse: receives restocks and parcels, sends a transfer
	warehouseB  uint64 = 9_332_003 // another warehouse: receives the transfer
	goneTeam    uint64 = 9_332_004 // a team that no longer exists — absent from every name answer
)

var testTeams = []uint64{sellingTeam, warehouseA, warehouseB, goneTeam}

// The names the fake team reader answers — the names now, frozen into each item.
var teamNames = map[uint64]string{
	sellingTeam: "Toko Melati",
	warehouseA:  "Gudang Anggrek",
	warehouseB:  "Gudang Bakung",
}

// The records the cancel events name, as inventory's rows hold them.
const (
	knownRestock  uint64 = 7_702 // goes to warehouse A
	knownTransfer uint64 = 7_802 // A → B
	lostRecord    uint64 = 7_999 // no restock, no transfer by this id
)

// occurred is when every test act happened — the envelope's occurred_at.
var occurred = time.Date(2026, 12, 9, 8, 30, 0, 0, time.UTC)

var errLookupDown = errors.New("the lookup is down")

// fakeTeams answers names from teamNames; err makes it fail (team_service unreachable).
type fakeTeams struct {
	mu    sync.Mutex
	names map[uint64]string
	err   error
	asked int
}

func (f *fakeTeams) TeamNames(_ context.Context, ids []uint64) (map[uint64]string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()

	f.asked++

	if f.err != nil {
		return nil, f.err
	}

	out := map[uint64]string{}

	for _, id := range ids {
		name, ok := f.names[id]
		if ok {
			out[id] = name
		}
	}

	return out, nil
}

// fakeRestocks answers knownRestock's warehouse; any other restock is not found.
type fakeRestocks struct {
	err error
}

func (f *fakeRestocks) RestockWarehouse(_ context.Context, restockID uint64) (uint64, bool, error) {
	if f.err != nil {
		return 0, false, f.err
	}

	if restockID != knownRestock {
		return 0, false, nil
	}

	return warehouseA, true, nil
}

// fakeTransfers answers knownTransfer's two warehouses; any other transfer is not found.
type fakeTransfers struct {
	err error
}

func (f *fakeTransfers) TransferWarehouses(_ context.Context, transferID uint64) (uint64, uint64, bool, error) {
	if f.err != nil {
		return 0, 0, false, f.err
	}

	if transferID != knownTransfer {
		return 0, 0, false, nil
	}

	return warehouseA, warehouseB, true, nil
}

// recordingSender records every row Notify hands it after the commit.
type recordingSender struct {
	mu   sync.Mutex
	sent []notification_service_models.Notification
}

func (r *recordingSender) Send(_ context.Context, n *notification_service_models.Notification) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	r.sent = append(r.sent, *n)

	return nil
}

func (r *recordingSender) count() int {
	r.mu.Lock()
	defer r.mu.Unlock()

	return len(r.sent)
}

// world is the service mounted on a mux the way the composition root mounts it, with fake lookups.
type world struct {
	db        *gorm.DB
	mux       *http.ServeMux
	sender    *recordingSender
	teams     *fakeTeams
	restocks  *fakeRestocks
	transfers *fakeTransfers
	// pushes is the transport the register is handed — the fake, so its record route is mounted.
	pushes *notification_v1.FakePushTransport
}

// newWorld mounts the service on db. The test teams start EMPTY.
func newWorld(t *testing.T, db *gorm.DB) *world {
	t.Helper()

	for _, sql := range []string{
		`DELETE FROM notifications WHERE team_id IN ?`,
		`DELETE FROM notification_heads WHERE team_id IN ?`,
	} {
		err := db.Exec(sql, testTeams).Error
		if err != nil {
			t.Fatalf("emptying the test teams: %v", err)
		}
	}

	w := &world{
		db:        db,
		mux:       http.NewServeMux(),
		sender:    &recordingSender{},
		teams:     &fakeTeams{names: teamNames},
		restocks:  &fakeRestocks{},
		transfers: &fakeTransfers{},
		pushes:    notification_v1.NewFakePushTransport(),
	}

	svc := notification_v1.NewService(db, nil, w.sender)
	lookups := notification_service.Lookups{Teams: w.teams, Restocks: w.restocks, Transfers: w.transfers}
	notification_service.NewRegister(w.mux, svc, lookups, w.pushes, connect.WithInterceptors())()

	return w
}

// push POSTs one event to /event/<sub>/push the way Pub/Sub's push does — the encoded envelope in a push request — and
// answers the HTTP status (2xx = ACK).
func (w *world) push(t *testing.T, subscription string, event *eventsv1.Event) int {
	t.Helper()

	data, err := protojson.Marshal(event)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}

	body, err := json.Marshal(event_source.PushRequest{
		Subscription: "projects/p/subscriptions/" + subscription,
		Message:      event_source.PushMessage{Data: data, MessageID: event.GetEventId()},
	})
	if err != nil {
		t.Fatalf("marshal push: %v", err)
	}

	rec := httptest.NewRecorder()
	w.mux.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/event/"+subscription+"/push", strings.NewReader(string(body))))

	return rec.Code
}

// deliver pushes one event and requires an ACK.
func (w *world) deliver(t *testing.T, subscription string, event *eventsv1.Event) {
	t.Helper()

	code := w.push(t, subscription, event)
	if code/100 != 2 {
		t.Fatalf("push to %s = %d, want an ACK", subscription, code)
	}
}

// rows is every notification the test teams hold, by team then id.
func (w *world) rows(t *testing.T) []notification_service_models.Notification {
	t.Helper()

	var rows []notification_service_models.Notification

	err := w.db.
		Where("team_id IN ?", testTeams).
		Order("team_id, id").
		Find(&rows).
		Error
	if err != nil {
		t.Fatalf("read notifications: %v", err)
	}

	return rows
}

// stamped gives the event its envelope as the publisher writes it: the derived event id, the aggregate, the time.
func stamped(eventID string, event *eventsv1.Event) *eventsv1.Event {
	event.EventId = eventID
	event.AggregateId = eventID
	event.OccurredAt = timestamppb.New(occurred)

	return event
}

// wantRow is one notification a test expects, written as literals — never through the mapping under test.
type wantRow struct {
	team      uint64
	kind      notificationv1.NotificationKind
	record    uint64
	actor     uint64
	actorName string
	other     uint64
	otherName string
}

// topicCase is one notifying topic: its subscription, an event of it (an override act when asked and the event carries
// the flag), and the rows it must write.
type topicCase struct {
	subscription string
	// overridable: the event carries actor_is_override.
	overridable bool
	event       func(override bool) *eventsv1.Event
	want        []wantRow
}

// topicCases is the decision's ⚠ topic → team table, one case per notifying topic, in its order.
func topicCases() []topicCase {
	return []topicCase{
		{
			subscription: notification_service.RestockCreatedSubscription,
			event: func(bool) *eventsv1.Event {
				return stamped("restock-created:7701", &eventsv1.Event{Message: &eventsv1.Event_RestockCreated{
					RestockCreated: &eventsv1.RestockCreated{
						RestockId: 7_701, TeamId: sellingTeam, WarehouseId: warehouseA,
						FinanceAccountId: 51, Amount: 1_250_000, ActorId: 11,
					},
				}})
			},
			want: []wantRow{{team: warehouseA, kind: notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CREATED,
				record: 7_701, actor: sellingTeam, actorName: "Toko Melati"}},
		},
		{
			subscription: notification_service.RestockCancelledSubscription,
			event: func(bool) *eventsv1.Event {
				return stamped("restock-cancelled:7702", &eventsv1.Event{Message: &eventsv1.Event_RestockCancelled{
					RestockCancelled: &eventsv1.RestockCancelled{
						RestockId: knownRestock, TeamId: sellingTeam, FinanceAccountId: 51, Amount: 900_000,
						MoneyReturned: true, ActorId: 11,
					},
				}})
			},
			want: []wantRow{{team: warehouseA, kind: notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CANCELLED,
				record: knownRestock, actor: sellingTeam, actorName: "Toko Melati"}},
		},
		{
			subscription: notification_service.RestockAcceptedSubscription,
			overridable:  true,
			event: func(override bool) *eventsv1.Event {
				return stamped("restock-accepted:7703", &eventsv1.Event{Message: &eventsv1.Event_RestockAccepted{
					RestockAccepted: &eventsv1.RestockAccepted{
						RestockId: 7_703, TeamId: sellingTeam, WarehouseId: warehouseA, WarehouseAdditionalCost: 15_000,
						ActorId: 21, ActorIsOverride: override,
					},
				}})
			},
			want: []wantRow{{team: sellingTeam, kind: notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_ACCEPTED,
				record: 7_703, actor: warehouseA, actorName: "Gudang Anggrek"}},
		},
		{
			subscription: notification_service.RestockReceivedCountCorrectedSubscription,
			overridable:  true,
			event: func(override bool) *eventsv1.Event {
				return stamped("restock-received-count-corrected:7704:3", &eventsv1.Event{
					Message: &eventsv1.Event_RestockReceivedCountCorrected{
						RestockReceivedCountCorrected: &eventsv1.RestockReceivedCountCorrected{
							RestockId: 7_704, TeamId: sellingTeam, WarehouseId: warehouseA, TransactionId: 3,
							ActorId: 21, ActorIsOverride: override,
						},
					},
				})
			},
			want: []wantRow{{team: sellingTeam,
				kind:   notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_RECEIVED_COUNT_CORRECTED,
				record: 7_704, actor: warehouseA, actorName: "Gudang Anggrek"}},
		},
		{
			subscription: notification_service.WarehouseTransferCreatedSubscription,
			event: func(bool) *eventsv1.Event {
				return stamped("warehouse-transfer-created:7801", &eventsv1.Event{
					Message: &eventsv1.Event_WarehouseTransferCreated{
						WarehouseTransferCreated: &eventsv1.WarehouseTransferCreated{
							TransferId: 7_801, TeamId: sellingTeam, FromWarehouseId: warehouseA, ToWarehouseId: warehouseB,
							FinanceAccountId: 51, Amount: 40_000, ActorId: 11,
						},
					},
				})
			},
			want: []wantRow{
				{team: warehouseA, kind: notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED,
					record: 7_801, actor: sellingTeam, actorName: "Toko Melati", other: warehouseB, otherName: "Gudang Bakung"},
				{team: warehouseB, kind: notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CREATED,
					record: 7_801, actor: sellingTeam, actorName: "Toko Melati", other: warehouseA, otherName: "Gudang Anggrek"},
			},
		},
		{
			subscription: notification_service.WarehouseTransferCancelledSubscription,
			event: func(bool) *eventsv1.Event {
				return stamped("warehouse-transfer-cancelled:7802", &eventsv1.Event{
					Message: &eventsv1.Event_WarehouseTransferCancelled{
						WarehouseTransferCancelled: &eventsv1.WarehouseTransferCancelled{
							TransferId: knownTransfer, TeamId: sellingTeam, FinanceAccountId: 51, Amount: 40_000, ActorId: 11,
						},
					},
				})
			},
			want: []wantRow{
				{team: warehouseA, kind: notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CANCELLED,
					record: knownTransfer, actor: sellingTeam, actorName: "Toko Melati", other: warehouseB, otherName: "Gudang Bakung"},
				{team: warehouseB, kind: notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_CANCELLED,
					record: knownTransfer, actor: sellingTeam, actorName: "Toko Melati", other: warehouseA, otherName: "Gudang Anggrek"},
			},
		},
		{
			subscription: notification_service.WarehouseTransferAcceptedSubscription,
			event: func(bool) *eventsv1.Event {
				return stamped("warehouse-transfer-accepted:7803", &eventsv1.Event{
					Message: &eventsv1.Event_WarehouseTransferAccepted{
						WarehouseTransferAccepted: &eventsv1.WarehouseTransferAccepted{
							TransferId: 7_803, TeamId: sellingTeam, FromWarehouseId: warehouseA, ToWarehouseId: warehouseB,
							WarehouseAdditionalCost: 5_000, ActorId: 31,
						},
					},
				})
			},
			// B acted; the selling team is told, the item naming the transfer's other warehouse — A, the sender.
			want: []wantRow{{team: sellingTeam,
				kind:   notificationv1.NotificationKind_NOTIFICATION_KIND_WAREHOUSE_TRANSFER_ACCEPTED,
				record: 7_803, actor: warehouseB, actorName: "Gudang Bakung", other: warehouseA, otherName: "Gudang Anggrek"}},
		},
		{
			subscription: notification_service.CustomShipmentCreatedSubscription,
			overridable:  true,
			event: func(override bool) *eventsv1.Event {
				return stamped("custom-shipment-created:7901", &eventsv1.Event{Message: &eventsv1.Event_CustomShipmentCreated{
					CustomShipmentCreated: &eventsv1.CustomShipmentCreated{
						CustomShipmentId: 7_901, TeamId: sellingTeam, WarehouseId: warehouseA, Amount: 22_000,
						ActorId: 11, ActorIsOverride: override,
					},
				}})
			},
			want: []wantRow{{team: warehouseA, kind: notificationv1.NotificationKind_NOTIFICATION_KIND_CUSTOM_SHIPMENT_CREATED,
				record: 7_901, actor: sellingTeam, actorName: "Toko Melati"}},
		},
		{
			subscription: notification_service.CustomShipmentCancelledSubscription,
			overridable:  true,
			event: func(override bool) *eventsv1.Event {
				return stamped("custom-shipment-cancelled:7902", &eventsv1.Event{
					Message: &eventsv1.Event_CustomShipmentCancelled{
						CustomShipmentCancelled: &eventsv1.CustomShipmentCancelled{
							CustomShipmentId: 7_902, TeamId: sellingTeam, WarehouseId: warehouseA, Amount: 22_000,
							ActorId: 11, ActorIsOverride: override,
						},
					},
				})
			},
			want: []wantRow{{team: warehouseA,
				kind:   notificationv1.NotificationKind_NOTIFICATION_KIND_CUSTOM_SHIPMENT_CANCELLED,
				record: 7_902, actor: sellingTeam, actorName: "Toko Melati"}},
		},
		{
			subscription: notification_service.CustomShipmentHandedOverSubscription,
			overridable:  true,
			event: func(override bool) *eventsv1.Event {
				return stamped("custom-shipment-handed-over:7903", &eventsv1.Event{
					Message: &eventsv1.Event_CustomShipmentHandedOver{
						CustomShipmentHandedOver: &eventsv1.CustomShipmentHandedOver{
							CustomShipmentId: 7_903, TeamId: sellingTeam, WarehouseId: warehouseA, WarehouseCost: 18_000,
							ActorId: 21, ActorIsOverride: override,
						},
					},
				})
			},
			want: []wantRow{{team: sellingTeam,
				kind:   notificationv1.NotificationKind_NOTIFICATION_KIND_CUSTOM_SHIPMENT_HANDED_OVER,
				record: 7_903, actor: warehouseA, actorName: "Gudang Anggrek"}},
		},
		{
			subscription: notification_service.CustomShipmentReceivedSubscription,
			overridable:  true,
			event: func(override bool) *eventsv1.Event {
				return stamped("custom-shipment-received:7904", &eventsv1.Event{
					Message: &eventsv1.Event_CustomShipmentReceived{
						CustomShipmentReceived: &eventsv1.CustomShipmentReceived{
							CustomShipmentId: 7_904, TeamId: sellingTeam, WarehouseId: warehouseA, RestockId: 7_703,
							DoorCharge: 9_000, ActorId: 21, ActorIsOverride: override,
						},
					},
				})
			},
			want: []wantRow{{team: sellingTeam,
				kind:   notificationv1.NotificationKind_NOTIFICATION_KIND_CUSTOM_SHIPMENT_RECEIVED,
				record: 7_904, actor: warehouseA, actorName: "Gudang Anggrek"}},
		},
		{
			subscription: notification_service.OrderReturnAcceptedSubscription,
			overridable:  true,
			event: func(override bool) *eventsv1.Event {
				return stamped("order-return-accepted:7951", &eventsv1.Event{Message: &eventsv1.Event_OrderReturnAccepted{
					OrderReturnAccepted: &eventsv1.OrderReturnAccepted{
						TeamId: sellingTeam, OrderId: 7_951, WarehouseId: warehouseA, CourierCharge: 7_000,
						ActorId: 21, ActorIsOverride: override,
					},
				}})
			},
			want: []wantRow{{team: sellingTeam, kind: notificationv1.NotificationKind_NOTIFICATION_KIND_ORDER_RETURN_ACCEPTED,
				record: 7_951, actor: warehouseA, actorName: "Gudang Anggrek"}},
		},
		{
			subscription: notification_service.LiabilityPaymentAcceptedSubscription,
			overridable:  true,
			event: func(override bool) *eventsv1.Event {
				return stamped("liability-payment-accepted:7961", &eventsv1.Event{
					Message: &eventsv1.Event_LiabilityPaymentAccepted{
						LiabilityPaymentAccepted: &eventsv1.LiabilityPaymentAccepted{
							PaymentId: 7_961, PayerTeamId: sellingTeam, CreditorTeamId: warehouseB, Amount: 300_000,
							FromAccountId: 51, ToAccountId: 52, ActorId: 31, ActorIsOverride: override,
						},
					},
				})
			},
			want: []wantRow{{team: sellingTeam,
				kind:   notificationv1.NotificationKind_NOTIFICATION_KIND_LIABILITY_PAYMENT_ACCEPTED,
				record: 7_961, actor: warehouseB, actorName: "Gudang Bakung"}},
		},
	}
}

// caseOf is the topic case of a subscription.
func caseOf(t *testing.T, subscription string) topicCase {
	t.Helper()

	for _, c := range topicCases() {
		if c.subscription == subscription {
			return c
		}
	}

	t.Fatalf("no topic case for %s", subscription)

	return topicCase{}
}

// checkRows requires the rows to be exactly `want`, in team order, each of the event `eventID` at `occurred`.
func checkRows(t *testing.T, got []notification_service_models.Notification, eventID string, want []wantRow) {
	t.Helper()

	if len(got) != len(want) {
		t.Fatalf("%d rows %+v, want %d", len(got), got, len(want))
	}

	for i, w := range want {
		g := got[i]

		if g.TeamID != w.team || g.Kind != int16(w.kind) || g.RecordID != w.record ||
			g.ActorTeamID != w.actor || g.ActorTeamName != w.actorName ||
			g.OtherTeamID != w.other || g.OtherTeamName != w.otherName {
			t.Fatalf("row %d = team %d kind %d record %d actor %d %q other %d %q,\nwant team %d kind %d record %d actor %d %q other %d %q",
				i, g.TeamID, g.Kind, g.RecordID, g.ActorTeamID, g.ActorTeamName, g.OtherTeamID, g.OtherTeamName,
				w.team, w.kind, w.record, w.actor, w.actorName, w.other, w.otherName)
		}

		if g.EventID != eventID || !g.OccurredAt.Equal(occurred) {
			t.Fatalf("row %d = event %q at %v, want %q at %v", i, g.EventID, g.OccurredAt, eventID, occurred)
		}

		if g.TeamID == g.ActorTeamID {
			t.Fatalf("row %d notifies the acting team %d itself", i, g.TeamID)
		}
	}
}
