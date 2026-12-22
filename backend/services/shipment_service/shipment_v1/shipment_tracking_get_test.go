package shipment_v1_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"gorm.io/gorm"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	shipmentv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/shipment/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/shipment/v1/shipmentv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_biteship"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_grpc"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	shipment_service "github.com/pdcgo/warehouse_revamp/backend/services/shipment_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/shipment_service/shipment_service_models"
	shipment_v1 "github.com/pdcgo/warehouse_revamp/backend/services/shipment_service/shipment_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE TRACKING READ (an-orders-tracking-is-read-through-biteship): every state, against a fake Biteship that counts
// its calls — no test here calls Biteship.

// fakeTracker answers every lookup with `answer` / `err` and counts what it was asked. Safe for the race test.
type fakeTracker struct {
	mu     sync.Mutex
	answer *san_biteship.Tracking
	err    error
	calls  int
	asked  []string // "courier resi"
}

func (f *fakeTracker) PublicTracking(_ context.Context, waybillID, courierCode string) (*san_biteship.Tracking, error) {
	f.mu.Lock()
	defer f.mu.Unlock()

	f.calls++
	f.asked = append(f.asked, courierCode+" "+waybillID)

	if f.err != nil {
		return nil, f.err
	}

	return f.answer, nil
}

func (f *fakeTracker) set(answer *san_biteship.Tracking, err error) {
	f.mu.Lock()
	defer f.mu.Unlock()

	f.answer, f.err = answer, err
}

func (f *fakeTracker) count() int {
	f.mu.Lock()
	defer f.mu.Unlock()

	return f.calls
}

// t0 is the test clock's start; history times are before it.
var t0 = time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)

// inTransit is a parcel on its way: history oldest first, as Biteship sends it.
func inTransit() *san_biteship.Tracking {
	return &san_biteship.Tracking{
		ID:          "trk-1",
		WaybillID:   "JP123",
		CourierCode: "jne",
		Status:      san_biteship.StatusInTransit,
		Link:        "https://track.example/JP123",
		History: []san_biteship.Event{
			{Status: san_biteship.StatusPicked, Note: "picked up", UpdatedAt: t0.Add(-5 * time.Hour)},
			{Status: san_biteship.StatusInTransit, Note: "at the hub", UpdatedAt: t0.Add(-2 * time.Hour)},
		},
	}
}

func delivered() *san_biteship.Tracking {
	tr := inTransit()
	tr.Status = san_biteship.StatusDelivered
	tr.History = append(tr.History, san_biteship.Event{
		Status: san_biteship.StatusDelivered, Note: "received", UpdatedAt: t0.Add(-1 * time.Hour),
	})

	return tr
}

// clock is a movable now.
type clock struct{ at time.Time }

func (c *clock) now() time.Time { return c.at }

func trackingService(db *gorm.DB, tracker shipment_v1.Tracker, c *clock) *shipment_v1.Service {
	return shipment_v1.NewServiceWithClock(db, tracker, c.now)
}

func getTracking(t *testing.T, svc *shipment_v1.Service, channelID uint64, resi string) *shipmentv1.ShipmentTrackingGetResponse {
	t.Helper()

	resp, err := svc.ShipmentTrackingGet(context.Background(), connect.NewRequest(&shipmentv1.ShipmentTrackingGetRequest{
		ShipmentChannelId: channelID,
		Resi:              resi,
	}))
	if err != nil {
		t.Fatalf("ShipmentTrackingGet(%d, %q): %v", channelID, resi, err)
	}

	return resp.Msg
}

// keptRows counts the kept copies of one courier code + resi.
func keptRows(t *testing.T, db *gorm.DB, courier, resi string) []shipment_service_models.ShipmentTracking {
	t.Helper()

	var rows []shipment_service_models.ShipmentTracking

	err := db.
		Where("courier_code = ? AND resi = ?", courier, resi).
		Find(&rows).
		Error
	if err != nil {
		t.Fatalf("read shipment_trackings: %v", err)
	}

	return rows
}

func wantState(t *testing.T, got *shipmentv1.ShipmentTrackingGetResponse, want shipmentv1.ShipmentTrackingState) {
	t.Helper()

	if got.GetState() != want {
		t.Fatalf("state = %v, want %v", got.GetState(), want)
	}
}

// assertEmpty: a state with no copy carries nothing else.
func assertEmpty(t *testing.T, got *shipmentv1.ShipmentTrackingGetResponse) {
	t.Helper()

	if got.GetStatus() != "" || len(got.GetHistory()) != 0 || got.GetLink() != "" || got.GetReadAt() != nil {
		t.Fatalf("an answer with no copy carries %+v", got)
	}
}

// A fresh lookup: ONE call with the channel's Biteship code and the TRIMMED resi; the answer is kept and answered
// TRACKED — the history newest first, Biteship's link, read_at the clock.
func TestShipmentTrackingGet_LooksUpKeepsAndAnswersNewestFirst(t *testing.T) {
	db := san_testdb.DB(t)
	fake := &fakeTracker{answer: inTransit()}
	svc := trackingService(db, fake, &clock{at: t0})

	got := getTracking(t, svc, seeded(t, db, "jne").ID, "  JP123  ")

	wantState(t, got, shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_TRACKED)

	if fake.count() != 1 || fake.asked[0] != "jne JP123" {
		t.Fatalf("asked %v, want one lookup of jne JP123", fake.asked)
	}

	if got.GetStatus() != "in_transit" || got.GetLink() != "https://track.example/JP123" {
		t.Fatalf("status %q link %q", got.GetStatus(), got.GetLink())
	}

	if !got.GetReadAt().AsTime().Equal(t0) {
		t.Fatalf("read_at = %v, want %v", got.GetReadAt().AsTime(), t0)
	}

	h := got.GetHistory()
	if len(h) != 2 || h[0].GetNote() != "at the hub" || h[1].GetNote() != "picked up" {
		t.Fatalf("history = %v, want newest first", h)
	}

	if h[0].GetStatus() != "in_transit" || !h[0].GetTime().AsTime().Equal(t0.Add(-2*time.Hour)) {
		t.Fatalf("history[0] = %v", h[0])
	}

	rows := keptRows(t, db, "jne", "JP123")
	if len(rows) != 1 || rows[0].Status != "in_transit" || len(rows[0].History) != 2 || !rows[0].ReadAt.Equal(t0) {
		t.Fatalf("kept rows = %+v", rows)
	}
}

// Events of one time keep the later-sent first; an older event sent last still sorts last.
func TestShipmentTrackingGet_HistoryIsNewestFirstWhateverOrderItCameIn(t *testing.T) {
	db := san_testdb.DB(t)

	same := t0.Add(-time.Hour)
	fake := &fakeTracker{answer: &san_biteship.Tracking{
		Status: san_biteship.StatusDroppingOff,
		History: []san_biteship.Event{
			{Status: san_biteship.StatusInTransit, Note: "b", UpdatedAt: same},
			{Status: san_biteship.StatusDroppingOff, Note: "c", UpdatedAt: same},
			{Status: san_biteship.StatusPicked, Note: "a", UpdatedAt: t0.Add(-3 * time.Hour)},
		},
	}}
	svc := trackingService(db, fake, &clock{at: t0})

	got := getTracking(t, svc, seeded(t, db, "jnt").ID, "JT9")

	var notes []string
	for _, e := range got.GetHistory() {
		notes = append(notes, e.GetNote())
	}

	if strings.Join(notes, ",") != "c,b,a" {
		t.Fatalf("history = %v, want c,b,a", notes)
	}
}

// A kept copy read under 30 minutes ago answers with NO lookup; at 31 minutes it is looked up again and the one row
// is refreshed.
func TestShipmentTrackingGet_AKeptCopyUnder30MinutesCostsNoLookup(t *testing.T) {
	db := san_testdb.DB(t)
	fake := &fakeTracker{answer: inTransit()}
	c := &clock{at: t0}
	svc := trackingService(db, fake, c)
	jne := seeded(t, db, "jne").ID

	getTracking(t, svc, jne, "JP123")

	c.at = t0.Add(29 * time.Minute)

	got := getTracking(t, svc, jne, "JP123")
	wantState(t, got, shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_TRACKED)

	if fake.count() != 1 {
		t.Fatalf("29 minutes later: %d lookups, want 1", fake.count())
	}

	if !got.GetReadAt().AsTime().Equal(t0) || got.GetStatus() != "in_transit" || len(got.GetHistory()) != 2 {
		t.Fatalf("the kept copy answered %+v", got)
	}

	c.at = t0.Add(31 * time.Minute)
	fake.set(delivered(), nil)

	got = getTracking(t, svc, jne, "JP123")
	wantState(t, got, shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_TRACKED)

	if fake.count() != 2 {
		t.Fatalf("31 minutes later: %d lookups, want 2", fake.count())
	}

	if got.GetStatus() != "delivered" || !got.GetReadAt().AsTime().Equal(c.at) || len(got.GetHistory()) != 3 {
		t.Fatalf("the fresh answer is %+v", got)
	}

	rows := keptRows(t, db, "jne", "JP123")
	if len(rows) != 1 || rows[0].Status != "delivered" || !rows[0].ReadAt.Equal(c.at) {
		t.Fatalf("kept rows = %+v, want one refreshed row", rows)
	}
}

// A final status is never looked up again — not even a day later.
func TestShipmentTrackingGet_AFinalStatusIsNeverLookedUpAgain(t *testing.T) {
	for _, final := range []san_biteship.Status{
		san_biteship.StatusDelivered, san_biteship.StatusReturned, san_biteship.StatusCancelled, san_biteship.StatusDisposed,
	} {
		t.Run(string(final), func(t *testing.T) {
			db := san_testdb.DB(t)
			answer := delivered()
			answer.Status = final
			fake := &fakeTracker{answer: answer}
			c := &clock{at: t0}
			svc := trackingService(db, fake, c)
			jne := seeded(t, db, "jne").ID

			getTracking(t, svc, jne, "JP123")

			c.at = t0.Add(24 * time.Hour)

			got := getTracking(t, svc, jne, "JP123")
			wantState(t, got, shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_TRACKED)

			if fake.count() != 1 || got.GetStatus() != string(final) {
				t.Fatalf("a day later: %d lookups, status %q", fake.count(), got.GetStatus())
			}
		})
	}

	// …while a status that is not final is looked up again after the window.
	db := san_testdb.DB(t)
	answer := delivered()
	answer.Status = san_biteship.StatusRejected
	fake := &fakeTracker{answer: answer}
	c := &clock{at: t0}
	svc := trackingService(db, fake, c)
	jne := seeded(t, db, "jne").ID

	getTracking(t, svc, jne, "JP123")
	c.at = t0.Add(24 * time.Hour)
	getTracking(t, svc, jne, "JP123")

	if fake.count() != 2 {
		t.Fatalf("rejected is not final, yet %d lookups", fake.count())
	}
}

// Biteship does not know the resi → NOT_FOUND, nothing kept.
func TestShipmentTrackingGet_AResiBiteshipDoesNotKnowIsNotFound(t *testing.T) {
	db := san_testdb.DB(t)
	notFound := &san_biteship.APIError{HTTPStatus: 400, Code: 40003003, Message: "Waybill not found"}
	fake := &fakeTracker{err: errors.Join(san_biteship.ErrNotFound, notFound)}
	svc := trackingService(db, fake, &clock{at: t0})

	got := getTracking(t, svc, seeded(t, db, "jne").ID, "NOPE1")

	wantState(t, got, shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_NOT_FOUND)
	assertEmpty(t, got)

	if fake.count() != 1 {
		t.Fatalf("%d lookups, want 1", fake.count())
	}

	if rows := keptRows(t, db, "jne", "NOPE1"); len(rows) != 0 {
		t.Fatalf("a not-found resi was kept: %+v", rows)
	}
}

// A failed lookup with no kept copy → LOOKUP_FAILED and nothing else; nothing kept.
func TestShipmentTrackingGet_AFailedLookupWithNoCopy(t *testing.T) {
	db := san_testdb.DB(t)
	fake := &fakeTracker{err: &san_biteship.APIError{HTTPStatus: 422, Code: 42200000, Message: "monthly limit"}}
	svc := trackingService(db, fake, &clock{at: t0})

	got := getTracking(t, svc, seeded(t, db, "jne").ID, "JP123")

	wantState(t, got, shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_LOOKUP_FAILED)
	assertEmpty(t, got)

	if rows := keptRows(t, db, "jne", "JP123"); len(rows) != 0 {
		t.Fatalf("a failed lookup kept %+v", rows)
	}
}

// A failed lookup after the window → LOOKUP_FAILED WITH the kept copy, its read_at saying how old it is; the copy
// stays as it was.
func TestShipmentTrackingGet_AFailedLookupAnswersTheKeptCopy(t *testing.T) {
	db := san_testdb.DB(t)
	fake := &fakeTracker{answer: inTransit()}
	c := &clock{at: t0}
	svc := trackingService(db, fake, c)
	jne := seeded(t, db, "jne").ID

	getTracking(t, svc, jne, "JP123")

	c.at = t0.Add(45 * time.Minute)
	fake.set(nil, errors.New("dial tcp: connection refused"))

	got := getTracking(t, svc, jne, "JP123")

	wantState(t, got, shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_LOOKUP_FAILED)

	if fake.count() != 2 {
		t.Fatalf("%d lookups, want 2", fake.count())
	}

	if got.GetStatus() != "in_transit" || len(got.GetHistory()) != 2 || !got.GetReadAt().AsTime().Equal(t0) ||
		got.GetLink() != "https://track.example/JP123" {
		t.Fatalf("the kept copy came back as %+v", got)
	}

	rows := keptRows(t, db, "jne", "JP123")
	if len(rows) != 1 || !rows[0].ReadAt.Equal(t0) {
		t.Fatalf("a failed lookup touched the copy: %+v", rows)
	}
}

// A channel with no Biteship code → NOT_TRACKABLE, no lookup.
func TestShipmentTrackingGet_ACourierBiteshipCannotTrackIsNotTrackable(t *testing.T) {
	db := san_testdb.DB(t)
	fake := &fakeTracker{answer: inTransit()}
	svc := trackingService(db, fake, &clock{at: t0})

	for _, code := range []string{"spx", "lex"} {
		got := getTracking(t, svc, seeded(t, db, code).ID, "SPX1")

		wantState(t, got, shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_NOT_TRACKABLE)
		assertEmpty(t, got)
	}

	if fake.count() != 0 {
		t.Fatalf("%d lookups for a courier Biteship cannot track", fake.count())
	}
}

// No Biteship key (the service holds no tracker) → NOT_CONFIGURED, no lookup — and NewTracker makes none from an
// empty key.
func TestShipmentTrackingGet_NoKeyIsNotConfigured(t *testing.T) {
	db := san_testdb.DB(t)

	tracker := shipment_v1.NewTracker(san_biteship.Configuration{APIKey: "  ", BaseURL: "http://localhost:1"})
	if tracker != nil {
		t.Fatalf("an empty key made a tracker: %#v", tracker)
	}

	svc := trackingService(db, tracker, &clock{at: t0})

	got := getTracking(t, svc, seeded(t, db, "jne").ID, "JP123")

	wantState(t, got, shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_NOT_CONFIGURED)
	assertEmpty(t, got)

	if rows := keptRows(t, db, "jne", "JP123"); len(rows) != 0 {
		t.Fatalf("kept %+v with no key", rows)
	}
}

// NewTracker with a key reaches the configured base URL — one request, the key in its header.
func TestNewTracker_UsesTheConfiguredKeyAndBase(t *testing.T) {
	var gotPath, gotKey string

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath, gotKey = r.URL.EscapedPath(), r.Header.Get("authorization")
		_, _ = w.Write([]byte(`{"success": true, "status": "picked"}`))
	}))
	defer server.Close()

	tracker := shipment_v1.NewTracker(san_biteship.Configuration{APIKey: "biteship_test.fake", BaseURL: server.URL})
	if tracker == nil {
		t.Fatal("a key made no tracker")
	}

	_, err := tracker.PublicTracking(context.Background(), "JP 1", "gojek")
	if err != nil {
		t.Fatalf("PublicTracking: %v", err)
	}

	if gotPath != "/v1/trackings/JP%201/couriers/gojek" || gotKey != "biteship_test.fake" {
		t.Fatalf("path %q key %q", gotPath, gotKey)
	}
}

// A channel id that never existed → NotFound; a DELETED channel is still read (old orders).
func TestShipmentTrackingGet_AnUnknownChannelIsNotFoundADeletedOneIsRead(t *testing.T) {
	db := san_testdb.DB(t)
	fake := &fakeTracker{answer: inTransit()}
	svc := trackingService(db, fake, &clock{at: t0})

	_, err := svc.ShipmentTrackingGet(context.Background(), connect.NewRequest(&shipmentv1.ShipmentTrackingGetRequest{
		ShipmentChannelId: 987654321,
		Resi:              "JP123",
	}))
	if connectCode(t, err) != connect.CodeNotFound {
		t.Fatalf("unknown channel: %v, want NotFound", err)
	}

	if refusalOf(t, err).GetChannelNotFound() == nil {
		t.Fatalf("unknown channel: refusal %v, want channel_not_found", refusalOf(t, err))
	}

	pos := seeded(t, db, "pos")

	_, err = svc.ShipmentChannelDelete(context.Background(), connect.NewRequest(&shipmentv1.ShipmentChannelDeleteRequest{ChannelId: pos.ID}))
	if err != nil {
		t.Fatalf("delete pos: %v", err)
	}

	got := getTracking(t, svc, pos.ID, "P0S1")
	wantState(t, got, shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_TRACKED)

	if fake.count() != 1 || fake.asked[0] != "pos P0S1" {
		t.Fatalf("asked %v", fake.asked)
	}
}

// The resi: trimmed, 1 to 100 characters after trimming, its case kept.
func TestShipmentTrackingGet_TheResiIsTrimmedAndCapped(t *testing.T) {
	db := san_testdb.DB(t)
	fake := &fakeTracker{answer: inTransit()}
	svc := trackingService(db, fake, &clock{at: t0})
	jne := seeded(t, db, "jne").ID

	for _, bad := range []string{"", "   ", strings.Repeat("A", 101), " " + strings.Repeat("A", 101) + " "} {
		_, err := svc.ShipmentTrackingGet(context.Background(), connect.NewRequest(&shipmentv1.ShipmentTrackingGetRequest{
			ShipmentChannelId: jne,
			Resi:              bad,
		}))
		if connectCode(t, err) != connect.CodeInvalidArgument {
			t.Fatalf("resi of %d characters: %v, want InvalidArgument", len(bad), err)
		}

		if refusalOf(t, err).GetResiMalformed() == nil {
			t.Fatalf("resi of %d characters: refusal %v, want resi_malformed", len(bad), refusalOf(t, err))
		}
	}

	if fake.count() != 0 {
		t.Fatalf("%d lookups for refused resis", fake.count())
	}

	long := "  " + strings.Repeat("a", 99) + "Z  "
	getTracking(t, svc, jne, long)

	if fake.count() != 1 || fake.asked[0] != "jne "+strings.Repeat("a", 99)+"Z" {
		t.Fatalf("asked %v, want the trimmed resi with its case kept", fake.asked)
	}
}

// ── who may call it ─────────────────────────────────────────────────────────────────────────────────────────────

// ANY SIGNED-IN USER (the decision's *the read* row, the form of receipt-check-needs-a-login): never public, no roles,
// no team scope.
func TestShipmentTrackingGet_PolicyIsAnySignedInUser(t *testing.T) {
	desc, err := protoregistry.GlobalFiles.FindDescriptorByName("warehouse.shipment.v1.ShipmentTrackingGetRequest")
	if err != nil {
		t.Fatalf("descriptor: %v", err)
	}

	md := desc.(protoreflect.MessageDescriptor)

	policy := san_auth.PolicyOf(md)
	if policy == nil || !policy.GetAllowOnlyAuthenticated() || policy.GetAllowAll() || len(policy.GetRoles()) != 0 {
		t.Fatalf("policy = %v, want allow_only_authenticated alone", policy)
	}
}

// Mounted as register.go mounts it, behind the app's chain: no token → Unauthenticated and no lookup; a signed-in
// user in no team is answered.
func TestShipmentTrackingGet_AnAnonymousCallIsRefused(t *testing.T) {
	db := san_testdb.DB(t)
	fake := &fakeTracker{answer: inTransit()}

	signer := san_auth.NewSigner("tracking-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, noRoles{}))

	mux := http.NewServeMux()
	san_grpc.Register(mux, shipment_service.NewRegister(mux, trackingService(db, fake, &clock{at: t0}), chain))

	server := httptest.NewServer(mux)
	defer server.Close()

	client := shipmentv1connect.NewShipmentTrackingServiceClient(server.Client(), server.URL)
	jne := seeded(t, db, "jne").ID

	ask := func(token string) (*shipmentv1.ShipmentTrackingGetResponse, error) {
		req := connect.NewRequest(&shipmentv1.ShipmentTrackingGetRequest{ShipmentChannelId: jne, Resi: "JP123"})
		if token != "" {
			req.Header().Set("Authorization", "Bearer "+token)
		}

		resp, err := client.ShipmentTrackingGet(context.Background(), req)
		if err != nil {
			return nil, err
		}

		return resp.Msg, nil
	}

	_, err := ask("")
	if connect.CodeOf(err) != connect.CodeUnauthenticated {
		t.Fatalf("no token: %v, want Unauthenticated", err)
	}

	if fake.count() != 0 {
		t.Fatalf("an anonymous call made %d lookups", fake.count())
	}

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   62,
		Username:     "warehouse-staff",
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatal(err)
	}

	got, err := ask(token)
	if err != nil {
		t.Fatalf("a signed-in user in no team: %v", err)
	}

	wantState(t, got, shipmentv1.ShipmentTrackingState_SHIPMENT_TRACKING_STATE_TRACKED)
}
