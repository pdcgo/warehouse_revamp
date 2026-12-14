package notification_v1

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"

	"google.golang.org/protobuf/encoding/protojson"
)

// FakePushesPath is where the fake's record is read (dev and e2e only — mounted only when the fake is the transport):
// GET with `?token=<the device's token>` answers what was pushed to that device, oldest first.
const FakePushesPath = "/dev/notification-pushes"

// The fake's tokens that act out FCM's two failures, so dev and e2e can reach them: a token starting with
// FakeDeadTokenPrefix is answered dead (its device is deleted), one starting with FakeFailTokenPrefix fails (logged,
// the notification kept). Every other token is sent.
const (
	FakeDeadTokenPrefix = "fake-dead-"
	FakeFailTokenPrefix = "fake-fail-"
)

// fakePushesKept is how many pushes the fake remembers — the oldest go first.
const fakePushesKept = 5000

var errFakePushFailed = fmt.Errorf("the fake push service failed this push (a %q token)", FakeFailTokenPrefix)

// FakePush is one push the fake recorded instead of sending it.
type FakePush struct {
	Token    string `json:"token"`
	UserID   uint64 `json:"user_id"`
	Platform string `json:"platform"`
	// The NotificationPush as FCM would carry it — its protojson.
	Push   json.RawMessage `json:"push"`
	SentAt time.Time       `json:"sent_at"`
}

// FakePushTransport is the push in dev and e2e (the-notifications-are-pushed-through-fcm, *dev and e2e*: a fake sender
// records what would be sent; only a deploy with the Firebase keys sends real pushes). It sends nothing: it logs each
// push and keeps it in memory, readable at FakePushesPath by its token. Restarting the server forgets them.
type FakePushTransport struct {
	mu     sync.Mutex
	pushes []FakePush
}

func NewFakePushTransport() *FakePushTransport {
	return &FakePushTransport{}
}

func (f *FakePushTransport) Push(_ context.Context, messages []PushMessage) []error {
	results := make([]error, len(messages))
	now := time.Now()

	f.mu.Lock()
	defer f.mu.Unlock()

	for i := range messages {
		message := &messages[i]

		switch {
		case strings.HasPrefix(message.Token, FakeDeadTokenPrefix):
			results[i] = fmt.Errorf("%w (the fake answers a %q token dead)", ErrDeadToken, FakeDeadTokenPrefix)

			continue
		case strings.HasPrefix(message.Token, FakeFailTokenPrefix):
			results[i] = errFakePushFailed

			continue
		}

		data, err := protojson.Marshal(message.Push)
		if err != nil {
			results[i] = err

			continue
		}

		f.pushes = append(f.pushes, FakePush{
			Token:    message.Token,
			UserID:   message.UserID,
			Platform: message.Platform.String(),
			Push:     data,
			SentAt:   now,
		})

		slog.Info("notification push (fake — nothing sent)",
			slog.Uint64("user_id", message.UserID),
			slog.Uint64("team_id", message.Push.GetTeamId()),
			slog.Uint64("notification_id", message.Push.GetNotification().GetId()),
			slog.String("kind", message.Push.GetNotification().GetKind().String()))
	}

	if over := len(f.pushes) - fakePushesKept; over > 0 {
		f.pushes = append([]FakePush(nil), f.pushes[over:]...)
	}

	return results
}

// Sent answers what was pushed to the token, oldest first.
func (f *FakePushTransport) Sent(token string) []FakePush {
	f.mu.Lock()
	defer f.mu.Unlock()

	out := []FakePush{}
	for _, push := range f.pushes {
		if push.Token == token {
			out = append(out, push)
		}
	}

	return out
}

// ServeHTTP answers GET FakePushesPath?token=… with `{"pushes": [...]}`. A token is required: the record is read one
// device at a time, never listed whole.
func (f *FakePushTransport) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "GET only", http.StatusMethodNotAllowed)

		return
	}

	token := r.URL.Query().Get("token")
	if token == "" {
		http.Error(w, "?token= is required", http.StatusBadRequest)

		return
	}

	w.Header().Set("Content-Type", "application/json")

	err := json.NewEncoder(w).Encode(map[string][]FakePush{"pushes": f.Sent(token)})
	if err != nil {
		slog.Warn("answering the fake pushes", slog.String("err", err.Error()))
	}
}
