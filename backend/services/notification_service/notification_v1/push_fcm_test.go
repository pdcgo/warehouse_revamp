package notification_v1_test

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"google.golang.org/api/option"
	"google.golang.org/protobuf/encoding/protojson"

	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// fcmFake is FCM's HTTP v1 send endpoint, answering by the token: `unregistered-…` → 404 UNREGISTERED, `mismatch-…` →
// 403 SENDER_ID_MISMATCH, `invalid-…` → 400 INVALID_ARGUMENT (a failure the SDK does not retry — it retries an outage
// with backoff), anything else → sent. It keeps every request it was sent.
type fcmFake struct {
	mu       sync.Mutex
	requests []fcmRequest
}

type fcmRequest struct {
	Path    string
	Message struct {
		Token   string            `json:"token"`
		Data    map[string]string `json:"data"`
		Webpush struct {
			Headers map[string]string `json:"headers"`
		} `json:"webpush"`
	} `json:"message"`
}

func (f *fcmFake) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	body, _ := io.ReadAll(r.Body)

	var req fcmRequest

	_ = json.Unmarshal(body, &req)
	req.Path = r.URL.Path

	f.mu.Lock()
	f.requests = append(f.requests, req)
	f.mu.Unlock()

	w.Header().Set("Content-Type", "application/json")

	fcmError := func(code int, status, errorCode string) {
		w.WriteHeader(code)
		_, _ = w.Write([]byte(`{"error": {"status": "` + status + `", "message": "test error", "details": [` +
			`{"@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError", "errorCode": "` + errorCode + `"}]}}`))
	}

	token := req.Message.Token

	switch {
	case strings.HasPrefix(token, "unregistered-"):
		fcmError(http.StatusNotFound, "NOT_FOUND", "UNREGISTERED")
	case strings.HasPrefix(token, "mismatch-"):
		fcmError(http.StatusForbidden, "PERMISSION_DENIED", "SENDER_ID_MISMATCH")
	case strings.HasPrefix(token, "invalid-"):
		fcmError(http.StatusBadRequest, "INVALID_ARGUMENT", "INVALID_ARGUMENT")
	default:
		_, _ = w.Write([]byte(`{"name": "projects/warehouse-test/messages/1"}`))
	}
}

func newFcm(t *testing.T) (*notification_v1.FcmPushTransport, *fcmFake) {
	t.Helper()

	fake := &fcmFake{}
	server := httptest.NewServer(fake)
	t.Cleanup(server.Close)

	transport, err := notification_v1.NewFcmPushTransport(context.Background(), "warehouse-test",
		option.WithEndpoint(server.URL), option.WithoutAuthentication())
	if err != nil {
		t.Fatalf("NewFcmPushTransport: %v", err)
	}

	return transport, fake
}

// FCM THROUGH THE ADMIN SDK: each message goes to the project's v1 send endpoint as a DATA message — the push's
// protojson under `push`, `Urgency: high`; UNREGISTERED and SENDER_ID_MISMATCH are dead tokens; any other failure is a
// failed push, never a dead token — INVALID_ARGUMENT too, which can be the message rather than the token.
func TestFcmPushTransport_SendsDataMessagesAndNamesDeadTokens(t *testing.T) {
	transport, fake := newFcm(t)

	push := &notificationv1.NotificationPush{
		TeamId: 9_331_002, TeamName: "Gudang Cempaka",
		Notification: &notificationv1.Notification{Id: 77, Kind: notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CREATED, RecordId: 102},
	}

	messages := []notification_v1.PushMessage{
		{Token: "ok-1", Push: push},
		{Token: "unregistered-1", Push: push},
		{Token: "mismatch-1", Push: push},
		{Token: "invalid-1", Push: push},
		{Token: "ok-2", Push: push},
	}

	results := transport.Push(context.Background(), messages)

	if results[0] != nil || results[4] != nil {
		t.Fatalf("the good tokens: %v, %v — want sent", results[0], results[4])
	}

	for _, i := range []int{1, 2} {
		if !errors.Is(results[i], notification_v1.ErrDeadToken) {
			t.Fatalf("%s: %v, want a dead token", messages[i].Token, results[i])
		}
	}

	if results[3] == nil || errors.Is(results[3], notification_v1.ErrDeadToken) {
		t.Fatalf("INVALID_ARGUMENT: %v, want a failed push that is NOT a dead token", results[3])
	}

	fake.mu.Lock()
	defer fake.mu.Unlock()

	if len(fake.requests) != len(messages) {
		t.Fatalf("FCM got %d requests, want %d", len(fake.requests), len(messages))
	}

	for _, req := range fake.requests {
		if req.Path != "/projects/warehouse-test/messages:send" || req.Message.Webpush.Headers["Urgency"] != "high" {
			t.Fatalf("a request to %s with headers %v", req.Path, req.Message.Webpush.Headers)
		}

		got := &notificationv1.NotificationPush{}

		err := protojson.Unmarshal([]byte(req.Message.Data[notification_v1.PushDataKey]), got)
		if err != nil || got.GetTeamName() != "Gudang Cempaka" || got.GetNotification().GetId() != 77 || len(req.Message.Data) != 1 {
			t.Fatalf("the data %v (%v), want only the push under %q", req.Message.Data, err, notification_v1.PushDataKey)
		}
	}
}

// MORE THAN ONE FCM CALL HOLDS: 501 messages — past SendEach's 500 — every one sent and answered in order.
func TestFcmPushTransport_PastFiveHundredEveryMessageIsAnswered(t *testing.T) {
	transport, fake := newFcm(t)

	push := &notificationv1.NotificationPush{TeamId: 1, Notification: &notificationv1.Notification{Id: 1}}
	messages := make([]notification_v1.PushMessage, 501)

	for i := range messages {
		messages[i] = notification_v1.PushMessage{Token: "ok", Push: push}
	}

	messages[500].Token = "unregistered-last"

	results := transport.Push(context.Background(), messages)

	for i, result := range results[:500] {
		if result != nil {
			t.Fatalf("message %d: %v", i, result)
		}
	}

	if !errors.Is(results[500], notification_v1.ErrDeadToken) {
		t.Fatalf("the 501st: %v, want its own answer — a dead token", results[500])
	}

	fake.mu.Lock()
	defer fake.mu.Unlock()

	if len(fake.requests) != 501 {
		t.Fatalf("FCM got %d requests, want 501", len(fake.requests))
	}
}
