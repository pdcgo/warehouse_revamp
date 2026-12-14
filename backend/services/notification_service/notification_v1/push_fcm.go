package notification_v1

import (
	"context"
	"fmt"

	firebase "firebase.google.com/go/v4"
	"firebase.google.com/go/v4/messaging"
	"google.golang.org/api/option"
	"google.golang.org/protobuf/encoding/protojson"
)

// fcmBatchMax is FCM's own limit on messages per SendEach call.
const fcmBatchMax = 500

// FcmPushTransport sends through Firebase Cloud Messaging's HTTP v1 API with the Firebase Admin SDK for Go
// (the-notifications-are-pushed-through-fcm — the library approved by the owner's A), on the runtime's Google
// credentials (Application Default Credentials): no key in the repo or the config.
//
// Each push is a DATA message — the NotificationPush as protojson under PushDataKey — so the web app's service worker
// builds the sentence in the person's language, as the list does; `Urgency: high` so a phone shows it promptly.
type FcmPushTransport struct {
	client *messaging.Client
}

// NewFcmPushTransport opens FCM for the Firebase project. opts are for a test (a fake endpoint, no credentials).
func NewFcmPushTransport(ctx context.Context, projectID string, opts ...option.ClientOption) (*FcmPushTransport, error) {
	app, err := firebase.NewApp(ctx, &firebase.Config{ProjectID: projectID}, opts...)
	if err != nil {
		return nil, fmt.Errorf("firebase app for project %q: %w", projectID, err)
	}

	client, err := app.Messaging(ctx)
	if err != nil {
		return nil, fmt.Errorf("firebase messaging for project %q: %w", projectID, err)
	}

	return &FcmPushTransport{client: client}, nil
}

// Push sends each message, at most fcmBatchMax per FCM call. A token FCM answers UNREGISTERED or SENDER_ID_MISMATCH
// (a token of another Firebase project) is dead; any other failure is that push's error.
func (f *FcmPushTransport) Push(ctx context.Context, messages []PushMessage) []error {
	results := make([]error, len(messages))

	for start := 0; start < len(messages); start += fcmBatchMax {
		end := min(start+fcmBatchMax, len(messages))

		batch := make([]*messaging.Message, 0, end-start)
		for i := start; i < end; i++ {
			message, err := fcmMessage(&messages[i])
			if err != nil {
				results[i] = err
			}

			batch = append(batch, message)
		}

		f.sendBatch(ctx, batch, results[start:end])
	}

	return results
}

// sendBatch sends one batch and writes each message's answer into results — a message already failed (nil) is not
// sent.
func (f *FcmPushTransport) sendBatch(ctx context.Context, batch []*messaging.Message, results []error) {
	send := make([]*messaging.Message, 0, len(batch))
	at := make([]int, 0, len(batch))

	for i, message := range batch {
		if message != nil {
			send = append(send, message)
			at = append(at, i)
		}
	}

	if len(send) == 0 {
		return
	}

	response, err := f.client.SendEach(ctx, send)
	if err != nil {
		for _, i := range at {
			results[i] = err
		}

		return
	}

	for k, answer := range response.Responses {
		if answer.Success {
			continue
		}

		if messaging.IsUnregistered(answer.Error) || messaging.IsSenderIDMismatch(answer.Error) {
			results[at[k]] = fmt.Errorf("%w: %v", ErrDeadToken, answer.Error)

			continue
		}

		results[at[k]] = answer.Error
	}
}

// fcmMessage is one push as FCM sends it.
func fcmMessage(message *PushMessage) (*messaging.Message, error) {
	data, err := protojson.Marshal(message.Push)
	if err != nil {
		return nil, err
	}

	return &messaging.Message{
		Token: message.Token,
		Data:  map[string]string{PushDataKey: string(data)},
		Webpush: &messaging.WebpushConfig{
			Headers: map[string]string{"Urgency": "high"},
		},
	}, nil
}
