package san_biteship_test

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_biteship"
)

// Every test here talks to an httptest server — none calls Biteship.

const testKey = "biteship_test.fake-key-for-tests"

// fakeBiteship answers every request with status + body and records what it was asked.
type fakeBiteship struct {
	server *httptest.Server
	calls  atomic.Int32
	path   atomic.Value // the escaped path of the last request
	auth   atomic.Value // its authorization header
}

func newFake(t *testing.T, status int, body string) *fakeBiteship {
	t.Helper()

	f := &fakeBiteship{}
	f.server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.calls.Add(1)
		f.path.Store(r.URL.EscapedPath())
		f.auth.Store(r.Header.Get("authorization"))

		w.Header().Set("content-type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(f.server.Close)

	return f
}

func (f *fakeBiteship) client() *san_biteship.Client {
	return san_biteship.New(testKey, san_biteship.WithBaseURL(f.server.URL))
}

// okBody is Biteship's own example answer (trackings/retrieve), history oldest first as it sends it.
const okBody = `{
  "success": true,
  "messsage": "Successfully get tracking info",
  "object": "tracking",
  "id": "6051861741a37414e6637fab",
  "waybill_id": "0123082100003094",
  "courier": {"company": "jne", "name": null, "phone": null},
  "origin": {"contact_name": "John Doe", "address": "Jl. Medan Merdeka Barat"},
  "destination": {"contact_name": "Doe John", "address": "Jl. Medan Merdeka Timur"},
  "history": [
    {"note": "Order has been confirmed.", "service_type": "reg", "updated_at": "2021-03-16T18:17:00+07:00", "status": "confirmed"},
    {"note": "Courier is on the way to pick up item.", "updated_at": "2021-03-16T23:12:00+07:00", "status": "picking_up"},
    {"note": "Item is on the way.", "updated_at": "2021-03-17T09:29:00.5+07:00", "status": "droppingOff"},
    {"note": "Item is on the way to customer.", "updated_at": "2021-03-17T11:15:00+07:00", "status": "delivered"}
  ],
  "link": "https://example.com/01803918209312093",
  "order_id": null,
  "status": "delivered"
}`

func TestPublicTracking_ReadsBiteshipsAnswer(t *testing.T) {
	f := newFake(t, http.StatusOK, okBody)

	got, err := f.client().PublicTracking(context.Background(), "0123082100003094", "jne")
	if err != nil {
		t.Fatalf("PublicTracking: %v", err)
	}

	if got.ID != "6051861741a37414e6637fab" || got.WaybillID != "0123082100003094" || got.CourierCode != "jne" {
		t.Fatalf("ids = %q %q %q", got.ID, got.WaybillID, got.CourierCode)
	}

	if got.Status != san_biteship.StatusDelivered || !got.Status.Final() {
		t.Fatalf("status = %q", got.Status)
	}

	if got.Link != "https://example.com/01803918209312093" {
		t.Fatalf("link = %q", got.Link)
	}

	// The history keeps the order it was SENT in — never re-sorted.
	want := []san_biteship.Status{
		san_biteship.StatusConfirmed,
		san_biteship.StatusPickingUp,
		san_biteship.StatusDroppingOff,
		san_biteship.StatusDelivered,
	}
	if len(got.History) != len(want) {
		t.Fatalf("history has %d events, want %d", len(got.History), len(want))
	}

	for i, s := range want {
		if got.History[i].Status != s {
			t.Fatalf("history[%d].status = %q, want %q", i, got.History[i].Status, s)
		}
	}

	if got.History[0].Note != "Order has been confirmed." {
		t.Fatalf("history[0].note = %q", got.History[0].Note)
	}

	wib := time.FixedZone("WIB", 7*3600)
	if !got.History[0].UpdatedAt.Equal(time.Date(2021, 3, 16, 18, 17, 0, 0, wib)) {
		t.Fatalf("history[0].updated_at = %v", got.History[0].UpdatedAt)
	}

	if !got.History[2].UpdatedAt.Equal(time.Date(2021, 3, 17, 9, 29, 0, 500_000_000, wib)) {
		t.Fatalf("history[2].updated_at = %v (fractional seconds)", got.History[2].UpdatedAt)
	}
}

func TestPublicTracking_HistoryOrderIsKeptAsSent(t *testing.T) {
	// Newest first, as some couriers send it: it stays newest first.
	f := newFake(t, http.StatusOK, `{"success": true, "status": "in_transit", "courier": {"company": "jnt"},
	  "history": [
	    {"note": "b", "updated_at": "2026-12-02T10:00:00+07:00", "status": "in_transit"},
	    {"note": "a", "updated_at": "2026-12-01T10:00:00+07:00", "status": "picked"}
	  ]}`)

	got, err := f.client().PublicTracking(context.Background(), "JP1", "jnt")
	if err != nil {
		t.Fatalf("PublicTracking: %v", err)
	}

	if len(got.History) != 2 || got.History[0].Note != "b" || got.History[1].Note != "a" {
		t.Fatalf("history = %+v, want b then a", got.History)
	}

	if got.Link != "" {
		t.Fatalf("no link sent, got %q", got.Link)
	}
}

func TestPublicTracking_SendsTheKeyAndEscapesThePath(t *testing.T) {
	f := newFake(t, http.StatusOK, `{"success": true, "status": "picked", "history": []}`)

	_, err := f.client().PublicTracking(context.Background(), "JP 12/34?x#y", "jne")
	if err != nil {
		t.Fatalf("PublicTracking: %v", err)
	}

	if got := f.path.Load(); got != "/v1/trackings/JP%2012%2F34%3Fx%23y/couriers/jne" {
		t.Fatalf("path = %v", got)
	}

	if got := f.auth.Load(); got != testKey {
		t.Fatalf("authorization = %v, want the key as is", got)
	}
}

func TestPublicTracking_ABaseURLWithASlashStillHitsTheEndpoint(t *testing.T) {
	f := newFake(t, http.StatusOK, `{"success": true, "status": "picked"}`)

	c := san_biteship.New(testKey, san_biteship.WithBaseURL(f.server.URL+"/"))

	_, err := c.PublicTracking(context.Background(), "R1", "sicepat")
	if err != nil {
		t.Fatalf("PublicTracking: %v", err)
	}

	if got := f.path.Load(); got != "/v1/trackings/R1/couriers/sicepat" {
		t.Fatalf("path = %v", got)
	}
}

func TestParseStatus_EveryStatusBothForms(t *testing.T) {
	camel := map[san_biteship.Status]string{
		san_biteship.StatusConfirmed:       "confirmed",
		san_biteship.StatusAllocated:       "allocated",
		san_biteship.StatusPickingUp:       "pickingUp",
		san_biteship.StatusPicked:          "picked",
		san_biteship.StatusInTransit:       "inTransit",
		san_biteship.StatusDroppingOff:     "droppingOff",
		san_biteship.StatusReturnInTransit: "returnInTransit",
		san_biteship.StatusOnHold:          "onHold",
		san_biteship.StatusDelivered:       "delivered",
		san_biteship.StatusRejected:        "rejected",
		san_biteship.StatusCourierNotFound: "courierNotFound",
		san_biteship.StatusReturned:        "returned",
		san_biteship.StatusCancelled:       "cancelled",
		san_biteship.StatusDisposed:        "disposed",
	}

	if len(camel) != len(san_biteship.Statuses()) {
		t.Fatalf("%d statuses mapped, %d listed", len(camel), len(san_biteship.Statuses()))
	}

	for _, s := range san_biteship.Statuses() {
		if got := san_biteship.ParseStatus(string(s)); got != s {
			t.Errorf("ParseStatus(%q) = %q", s, got)
		}

		if got := san_biteship.ParseStatus(camel[s]); got != s {
			t.Errorf("ParseStatus(%q) = %q, want %q", camel[s], got, s)
		}

		if got := san_biteship.ParseStatus(" " + strings.ToUpper(string(s)) + " "); got != s {
			t.Errorf("ParseStatus(upper %q) = %q", s, got)
		}

		if !s.Known() {
			t.Errorf("%q is not Known", s)
		}
	}

	if san_biteship.ParseStatus("somethingNew").Known() {
		t.Fatal("an undocumented status reads as Known")
	}
}

func TestStatus_FinalIsDeliveredReturnedCancelledDisposed(t *testing.T) {
	final := map[san_biteship.Status]bool{
		san_biteship.StatusDelivered: true,
		san_biteship.StatusReturned:  true,
		san_biteship.StatusCancelled: true,
		san_biteship.StatusDisposed:  true,
	}

	for _, s := range san_biteship.Statuses() {
		if s.Final() != final[s] {
			t.Errorf("%q.Final() = %v, want %v", s, s.Final(), final[s])
		}
	}

	if san_biteship.Status("").Final() {
		t.Fatal("an empty status is Final")
	}
}

func TestPublicTracking_EachStatusMapsFromTheWire(t *testing.T) {
	for _, s := range san_biteship.Statuses() {
		f := newFake(t, http.StatusOK, `{"success": true, "status": "`+string(s)+`"}`)

		got, err := f.client().PublicTracking(context.Background(), "R1", "jne")
		if err != nil {
			t.Fatalf("%s: %v", s, err)
		}

		if got.Status != s {
			t.Fatalf("status %q read as %q", s, got.Status)
		}
	}
}

func TestPublicTracking_AnUnparsableTimeIsAnErrorNamingTheField(t *testing.T) {
	for _, at := range []string{"16/03/2021 18:17", "", "2021-03-16 18:17:00"} {
		f := newFake(t, http.StatusOK, `{"success": true, "status": "picked",
		  "history": [{"note": "ok", "updated_at": "2021-03-16T18:17:00+07:00", "status": "confirmed"},
		              {"note": "bad", "updated_at": "`+at+`", "status": "picked"}]}`)

		got, err := f.client().PublicTracking(context.Background(), "R1", "jne")
		if err == nil {
			t.Fatalf("%q: no error, got %+v", at, got)
		}

		if !strings.Contains(err.Error(), "history[1].updated_at") {
			t.Fatalf("%q: error %q does not name the field", at, err)
		}
	}
}

func TestPublicTracking_ErrorKinds(t *testing.T) {
	cases := []struct {
		name       string
		status     int
		body       string
		kind       error // nil = an APIError of no named kind
		wantStatus int
		wantCode   int
		wantMsg    string
	}{
		{"401", http.StatusUnauthorized, `{"success": false, "error": "Authorization failed", "code": 40101001}`,
			san_biteship.ErrUnauthorized, 401, 40101001, "Authorization failed"},
		{"403", http.StatusForbidden, `{"success": false, "error": "There's no match token for this key", "code": 40301001}`,
			san_biteship.ErrUnauthorized, 403, 40301001, "There's no match token for this key"},
		{"401 no code", http.StatusUnauthorized, `{"success": false, "error": "Unauthorized"}`,
			san_biteship.ErrUnauthorized, 401, 0, "Unauthorized"},
		{"403 no code", http.StatusForbidden, `{"success": false, "error": "Forbidden"}`,
			san_biteship.ErrUnauthorized, 403, 0, "Forbidden"},
		{"auth code under 400", http.StatusBadRequest, `{"success": false, "error": "Authentication for your key has failed.", "code": 40000001}`,
			san_biteship.ErrUnauthorized, 400, 40000001, "Authentication for your key has failed."},
		{"waybill not found code", http.StatusBadRequest, `{"success": false, "error": "Waybill not found. It's either not activated or expired", "code": 40003003}`,
			san_biteship.ErrNotFound, 400, 40003003, "Waybill not found. It's either not activated or expired"},
		{"404", http.StatusNotFound, `{"success": false, "error": "not found"}`,
			san_biteship.ErrNotFound, 404, 0, "not found"},
		{"failed to retrieve", http.StatusBadRequest, `{"success": false, "error": "Failed to retrieve tracking number.", "code": "40003001"}`,
			nil, 400, 40003001, "Failed to retrieve tracking number."},
		{"quota", http.StatusUnprocessableEntity, `{"success": false, "error": "You have reached your monthly Tracking API limit.", "code": 42200000}`,
			nil, 422, 42200000, "You have reached your monthly Tracking API limit."},
		{"500 not json", http.StatusInternalServerError, `<html>oops</html>`,
			nil, 500, 0, "Internal Server Error"},
		{"200 success false", http.StatusOK, `{"success": false, "error": "Courier tracking not available", "code": 40003002}`,
			nil, 200, 40003002, "Courier tracking not available"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			f := newFake(t, tc.status, tc.body)

			got, err := f.client().PublicTracking(context.Background(), "R1", "jne")
			if err == nil {
				t.Fatalf("no error, got %+v", got)
			}

			var apiErr *san_biteship.APIError
			if !errors.As(err, &apiErr) {
				t.Fatalf("%v is not an *APIError", err)
			}

			if apiErr.HTTPStatus != tc.wantStatus || apiErr.Code != tc.wantCode || apiErr.Message != tc.wantMsg {
				t.Fatalf("APIError = %+v, want %d / %d / %q", apiErr, tc.wantStatus, tc.wantCode, tc.wantMsg)
			}

			for _, kind := range []error{san_biteship.ErrUnauthorized, san_biteship.ErrNotFound, san_biteship.ErrNoAPIKey} {
				if errors.Is(err, kind) != (kind == tc.kind) {
					t.Fatalf("errors.Is(%v, %v) = %v", err, kind, errors.Is(err, kind))
				}
			}

			if strings.Contains(err.Error(), testKey) {
				t.Fatalf("the error carries the key: %q", err)
			}
		})
	}
}

func TestPublicTracking_ABodyThatIsNotJSONUnder200IsAnError(t *testing.T) {
	f := newFake(t, http.StatusOK, `not json`)

	_, err := f.client().PublicTracking(context.Background(), "R1", "jne")
	if err == nil {
		t.Fatal("no error")
	}

	var apiErr *san_biteship.APIError
	if errors.As(err, &apiErr) {
		t.Fatalf("a broken body is not Biteship's refusal: %v", err)
	}
}

func TestPublicTracking_AnEmptyKeyMakesNoRequest(t *testing.T) {
	f := newFake(t, http.StatusOK, okBody)

	for _, key := range []string{"", "   "} {
		c := san_biteship.New(key, san_biteship.WithBaseURL(f.server.URL))

		_, err := c.PublicTracking(context.Background(), "R1", "jne")
		if !errors.Is(err, san_biteship.ErrNoAPIKey) {
			t.Fatalf("key %q: %v, want ErrNoAPIKey", key, err)
		}
	}

	var nilClient *san_biteship.Client

	_, err := nilClient.PublicTracking(context.Background(), "R1", "jne")
	if !errors.Is(err, san_biteship.ErrNoAPIKey) {
		t.Fatalf("nil client: %v, want ErrNoAPIKey", err)
	}

	if n := f.calls.Load(); n != 0 {
		t.Fatalf("%d requests made without a key", n)
	}
}

func TestPublicTracking_AnEmptyWaybillOrCourierMakesNoRequest(t *testing.T) {
	f := newFake(t, http.StatusOK, okBody)

	for _, args := range [][2]string{{"", "jne"}, {"R1", ""}} {
		_, err := f.client().PublicTracking(context.Background(), args[0], args[1])
		if err == nil {
			t.Fatalf("%q: no error", args)
		}
	}

	if n := f.calls.Load(); n != 0 {
		t.Fatalf("%d requests made", n)
	}
}

func TestPublicTracking_ContextCancelStopsTheCall(t *testing.T) {
	release := make(chan struct{})

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-release:
		case <-r.Context().Done():
		}
	}))
	defer server.Close()
	defer close(release)

	ctx, cancel := context.WithCancel(context.Background())
	time.AfterFunc(50*time.Millisecond, cancel)

	c := san_biteship.New(testKey, san_biteship.WithBaseURL(server.URL))

	started := time.Now()

	_, err := c.PublicTracking(ctx, "R1", "jne")
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v, want context.Canceled", err)
	}

	if took := time.Since(started); took > 5*time.Second {
		t.Fatalf("the cancel took %v", took)
	}
}

func TestWithHTTPClient_ItsTimeoutApplies(t *testing.T) {
	release := make(chan struct{})

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-release:
		case <-r.Context().Done():
		}
	}))
	defer server.Close()
	defer close(release)

	c := san_biteship.New(testKey,
		san_biteship.WithBaseURL(server.URL),
		san_biteship.WithHTTPClient(&http.Client{Timeout: 50 * time.Millisecond}),
	)

	_, err := c.PublicTracking(context.Background(), "R1", "jne")
	if err == nil {
		t.Fatal("no timeout")
	}

	var apiErr *san_biteship.APIError
	if errors.As(err, &apiErr) {
		t.Fatalf("a timeout is not Biteship's refusal: %v", err)
	}
}
