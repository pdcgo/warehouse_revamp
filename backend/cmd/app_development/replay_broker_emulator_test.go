package main

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"cloud.google.com/go/pubsub/v2"
	"cloud.google.com/go/pubsub/v2/apiv1/pubsubpb"
	"google.golang.org/api/iterator"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	settlement_service "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service"
	supplier_service "github.com/pdcgo/warehouse_revamp/backend/services/supplier_service"
)

// replayEmulatorSubs are the subscriptions the two replay brokers seek, on the topics `pubsub ensure` puts them on —
// made here by the same InitializeSubscriber, so ordered and pushing like the dev stack's.
var replayEmulatorSubs = []event_source.Subscription{
	{ID: settlement_service.FoldSubscription, Topic: "settlement-log-posted"},
	{ID: supplier_service.FoldSubscription, Topic: "restock-accepted"},
	{ID: supplier_service.CountCorrectedSubscription, Topic: "restock-received-count-corrected"},
	{ID: supplier_service.SalesPlacedSubscription, Topic: "order-placed"},
	{ID: supplier_service.SalesCancelledSubscription, Topic: "order-cancelled"},
}

// replayEmulatorClient connects to the live Pub/Sub emulator on a project of the test's own — never warehouse-dev or
// an e2e worker's — with every declared topic and the replay brokers' subscriptions. Skips without an emulator.
func replayEmulatorClient(t *testing.T, tag string) (*pubsub.Client, string) {
	t.Helper()

	ctx := context.Background()
	host := event_source.EmulatorHost()

	probeCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(probeCtx, http.MethodGet, "http://"+host+"/", nil)
	if err != nil {
		t.Fatal(err)
	}

	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Skipf("no Pub/Sub emulator on %s (docker compose --profile pubsub up -d): %v", host, err)
	}

	_ = res.Body.Close()

	project := fmt.Sprintf("replay-broker-test-%s-%d", tag, time.Now().UnixNano())

	client, err := event_source.NewPubsubEmulator(ctx, project)
	if err != nil {
		t.Fatal(err)
	}

	t.Cleanup(func() { _ = client.Close() })
	// Registered after the Close, so it runs first: the emulator keeps a project's subscriptions until it restarts.
	t.Cleanup(func() { dropReplayEmulatorProject(t, client, project) })

	err = event_source.InitializeTopic(ctx, client, event_source.TopicOptions{ProjectID: project})
	if err != nil {
		t.Fatal(err)
	}

	// Pushing to a port nothing listens on — nothing is published, so nothing is pushed.
	err = event_source.InitializeSubscriber(ctx, client, replayEmulatorSubs,
		event_source.SubscriberOptions{ProjectID: project, PushBaseURL: "http://localhost:1"})
	if err != nil {
		t.Fatal(err)
	}

	return client, project
}

func dropReplayEmulatorProject(t *testing.T, client *pubsub.Client, project string) {
	t.Helper()

	ctx := context.Background()

	subs := client.SubscriptionAdminClient.ListSubscriptions(ctx, &pubsubpb.ListSubscriptionsRequest{Project: "projects/" + project})

	for {
		sub, err := subs.Next()
		if errors.Is(err, iterator.Done) {
			break
		}

		if err != nil {
			t.Errorf("cleaning up %s: %v", project, err)

			break
		}

		err = client.SubscriptionAdminClient.DeleteSubscription(ctx, &pubsubpb.DeleteSubscriptionRequest{Subscription: sub.GetName()})
		if err != nil {
			t.Errorf("cleaning up %s: %v", sub.GetName(), err)
		}
	}

	topics := client.TopicAdminClient.ListTopics(ctx, &pubsubpb.ListTopicsRequest{Project: "projects/" + project})

	for {
		topic, err := topics.Next()
		if errors.Is(err, iterator.Done) {
			break
		}

		if err != nil {
			t.Errorf("cleaning up %s: %v", project, err)

			break
		}

		err = client.TopicAdminClient.DeleteTopic(ctx, &pubsubpb.DeleteTopicRequest{Topic: topic.GetName()})
		if err != nil {
			t.Errorf("cleaning up %s: %v", topic.GetName(), err)
		}
	}
}

// WHAT THE LOCAL EMULATOR ANSWERS A REPLAY (backlog #341), proven on subscriptions made as the dev stack makes them:
//
//   - ReplayWindow reads 0 — the emulator reports no topic retention, and a fold's subscription keeps no acknowledged
//     messages (topic-retention-carries-the-replay) — so the services' window check refuses first, as it does today;
//   - a seek to a time answers Unimplemented — every fold's subscription is ORDERED, which the emulator does not seek;
//   - so each broker's CanSeek names the emulator, and keeps that answer: asked again with the client closed, it does
//     not dial.
//
// If the emulator ever starts answering otherwise, this test says which fact moved: re-check the replay's refusals.
func TestReplayBroker_TheEmulatorCannotReplay(t *testing.T) {
	ctx := context.Background()
	client, project := replayEmulatorClient(t, "emulator")

	for _, sub := range replayEmulatorSubs {
		window, err := event_source.SubscriptionReplayWindow(ctx, client, project, sub.ID)
		if err != nil || window != 0 {
			t.Fatalf("the emulator's replay window of %s = %v (%v), want 0 — it reports no topic retention", sub.ID, window, err)
		}

		err = event_source.SeekSubscription(ctx, client, project, sub.ID, time.Now())
		if !event_source.SeekIsUnimplemented(err) {
			t.Fatalf("a seek of %s on the emulator answered %v, want Unimplemented (an ordered subscription)", sub.ID, err)
		}
	}

	brokers := map[string]interface {
		ReplayWindow(ctx context.Context) (time.Duration, error)
		CanSeek(ctx context.Context) error
	}{
		settlement_service.FoldSubscription: NewReplayBroker(client),
		supplier_service.FoldSubscription:   NewSupplierReplayBroker(client),
	}

	for first, broker := range brokers {
		window, err := broker.ReplayWindow(ctx)
		if err != nil || window != 0 {
			t.Fatalf("%s broker's window = %v (%v), want 0", first, window, err)
		}

		err = broker.CanSeek(ctx)
		if err == nil || !strings.Contains(err.Error(), "local Pub/Sub emulator cannot replay") ||
			!strings.Contains(err.Error(), first) {
			t.Fatalf("%s broker's CanSeek = %v, want the emulator named, on %s", first, err, first)
		}
	}

	// LEARNT ONCE: a broker that has its answer never probes again — with its client closed it still answers the same.
	own, err := event_source.NewPubsubEmulator(ctx, project)
	if err != nil {
		t.Fatal(err)
	}

	broker := NewReplayBroker(own)

	first := broker.CanSeek(ctx)
	if first == nil {
		t.Fatal("CanSeek on the emulator = nil, want it refused")
	}

	_ = own.Close()

	again := broker.CanSeek(ctx)
	if again == nil || again.Error() != first.Error() {
		t.Fatalf("CanSeek after the client closed = %v, want the cached %v", again, first)
	}
}

// …and where the emulator CAN seek — a subscription without ordering — the probe says so: the check refuses only what
// cannot be replayed, it never refuses every replay.
func TestReplayBroker_ASubscriptionThatSeeksPassesTheProbe(t *testing.T) {
	ctx := context.Background()
	client, project := replayEmulatorClient(t, "seeks")

	const unordered = "replay-broker-unordered"

	_, err := client.SubscriptionAdminClient.CreateSubscription(ctx, &pubsubpb.Subscription{
		Name:  "projects/" + project + "/subscriptions/" + unordered,
		Topic: "projects/" + project + "/topics/settlement-log-posted",
	})
	if err != nil {
		t.Fatal(err)
	}

	broker := &replayBroker{client: client, subscription: unordered}

	err = broker.CanSeek(ctx)
	if err != nil {
		t.Fatalf("CanSeek on a subscription the emulator seeks = %v, want nil", err)
	}

	// One that cannot, among the subscriptions a broker seeks, refuses the whole replay.
	mixed := &replayBroker{client: client, subscription: unordered, also: []string{settlement_service.FoldSubscription}}

	err = mixed.CanSeek(ctx)
	if err == nil || !strings.Contains(err.Error(), settlement_service.FoldSubscription) {
		t.Fatalf("CanSeek with one ordered subscription among them = %v, want it refused, naming %s",
			err, settlement_service.FoldSubscription)
	}
}
