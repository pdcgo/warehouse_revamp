package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"cloud.google.com/go/pubsub/v2"
	"cloud.google.com/go/pubsub/v2/apiv1/pubsubpb"
	"google.golang.org/protobuf/types/known/durationpb"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
)

// backlogTestClient connects to the live emulator on a project of the test's own, so it never touches a project a run
// or the dev server uses. Skips without an emulator.
func backlogTestClient(t *testing.T, ctx context.Context, tag string) (*pubsub.Client, string) {
	t.Helper()

	if !emulatorAnswers(ctx, event_source.EmulatorHost()) {
		t.Skipf("no Pub/Sub emulator on %s (docker compose --profile pubsub up -d)", event_source.EmulatorHost())
	}

	project := fmt.Sprintf("san-backlog-test-%s-%d", tag, time.Now().UnixNano())

	client, err := event_source.NewPubsubEmulator(ctx, project)
	if err != nil {
		t.Fatal(err)
	}

	t.Cleanup(func() { _ = client.Close() })

	// Registered after the Close, so it runs before it: the project leaves nothing behind on the emulator, which keeps
	// every subscription (and its threads) until the container restarts — this test runs in every full run's Go step.
	t.Cleanup(func() { removeTestProject(t, client, project) })

	return client, project
}

// removeTestProject deletes a test project's subscriptions and topics (dropEventBacklog), and checks none is left.
func removeTestProject(t *testing.T, client *pubsub.Client, project string) {
	t.Helper()

	ctx := context.Background()

	_, _, err := dropEventBacklog(ctx, client, project)
	if err != nil {
		t.Errorf("cleaning up %s: %v", project, err)
	}

	subs, topics := subscriptionsOf(t, ctx, client, project), topicsOf(t, ctx, client, project)
	if len(subs) > 0 || len(topics) > 0 {
		t.Errorf("%d subscriptions and %d topics of %s left on the emulator", len(subs), len(topics), project)
	}
}

// makeSubs makes the named pull subscriptions on the project's topic "events" — as `pubsub ensure` makes them at a
// batch's start. One of each kind the e2e projects hold: ordered (every declared subscription) and not (the triage).
func makeSubs(t *testing.T, ctx context.Context, client *pubsub.Client, project string, subs ...string) {
	t.Helper()

	makeSubsOn(t, ctx, client, project, "events", subs...)
}

// makeSubsOn is makeSubs on any topic of the project.
func makeSubsOn(t *testing.T, ctx context.Context, client *pubsub.Client, project, topic string, subs ...string) {
	t.Helper()

	for i, id := range subs {
		_, err := client.SubscriptionAdminClient.CreateSubscription(ctx, &pubsubpb.Subscription{
			Name:                  "projects/" + project + "/subscriptions/" + id,
			Topic:                 "projects/" + project + "/topics/" + topic,
			EnableMessageOrdering: i%2 == 0,
		})
		if err != nil {
			t.Fatal(err)
		}
	}
}

// retainedFor is the retention event_source.ensureTopic gives every topic (its topicRetention, 31 days). A topic made
// by hand carries it too: on the emulator it is what hands a subscription made later the topic's whole history.
const retainedFor = 31 * 24 * time.Hour

// makeTopic makes the project's topic "events" as ensureTopic makes a topic — with its retention.
func makeTopic(t *testing.T, ctx context.Context, client *pubsub.Client, project string) {
	t.Helper()

	_, err := client.TopicAdminClient.CreateTopic(ctx, &pubsubpb.Topic{
		Name:                     "projects/" + project + "/topics/events",
		MessageRetentionDuration: durationpb.New(retainedFor),
	})
	if err != nil {
		t.Fatal(err)
	}
}

// declaredTopic is one topic the proto declares — one `pubsub ensure` makes.
func declaredTopic(t *testing.T) string {
	t.Helper()

	topics, err := event_source.DeclaredTopics()
	if err != nil || len(topics) == 0 {
		t.Fatalf("no declared topic: %v", err)
	}

	return topics[0]
}

func publishAll(t *testing.T, ctx context.Context, client *pubsub.Client, data ...string) {
	t.Helper()

	publishTo(t, ctx, client, "events", data...)
}

func publishTo(t *testing.T, ctx context.Context, client *pubsub.Client, topic string, data ...string) {
	t.Helper()

	pub := client.Publisher(topic)
	defer pub.Stop()

	for _, d := range data {
		_, err := pub.Publish(ctx, &pubsub.Message{Data: []byte(d)}).Get(ctx)
		if err != nil {
			t.Fatal(err)
		}
	}
}

// receiveFor pulls what a subscription delivers within d, acking each message.
func receiveFor(t *testing.T, ctx context.Context, client *pubsub.Client, sub string, d time.Duration) []string {
	t.Helper()

	var (
		mu  sync.Mutex
		got []string
	)

	rctx, cancel := context.WithTimeout(ctx, d)
	defer cancel()

	err := client.Subscriber(sub).Receive(rctx, func(_ context.Context, m *pubsub.Message) {
		mu.Lock()
		got = append(got, string(m.Data))
		mu.Unlock()
		m.Ack()
	})
	if err != nil && rctx.Err() == nil {
		t.Fatal(err)
	}

	sort.Strings(got)

	return got
}

func subscriptionsOf(t *testing.T, ctx context.Context, client *pubsub.Client, project string) []string {
	t.Helper()

	names, err := listNames(client.SubscriptionAdminClient.ListSubscriptions(ctx,
		&pubsubpb.ListSubscriptionsRequest{Project: "projects/" + project}).Next, (*pubsubpb.Subscription).GetName)
	if err != nil {
		t.Fatal(err)
	}

	sort.Strings(names)

	return names
}

func topicsOf(t *testing.T, ctx context.Context, client *pubsub.Client, project string) []string {
	t.Helper()

	names, err := listNames(client.TopicAdminClient.ListTopics(ctx,
		&pubsubpb.ListTopicsRequest{Project: "projects/" + project}).Next, (*pubsubpb.Topic).GetName)
	if err != nil {
		t.Fatal(err)
	}

	sort.Strings(names)

	return names
}

// ensureTopicsOnly is the topic half of the batch's `pubsub ensure` — every declared topic with ensureTopic's own
// retention, and its DLQ and triage subscription — so a test reads the topics a batch really gets, never a copy of
// their settings.
func ensureTopicsOnly(t *testing.T, ctx context.Context, client *pubsub.Client, project string) {
	t.Helper()

	err := ensureEvents(ctx, &bytes.Buffer{}, client, eventSetup{project: project, topicsOnly: true})
	if err != nil {
		t.Fatal(err)
	}
}

// The pin of #338: nothing published before the drop is delivered after it — neither what a subscription had not
// delivered nor what it had (and was acked) — on every subscription the batch then has: one made again under a
// dropped one's name, ordered or not, and one never made before. It runs on the topics `pubsub ensure` itself makes:
// they keep 31 days of history, and on the emulator a subscription MADE on such a topic is handed all of it — the
// tester's red on #338's first snapshot, which dropped only the subscriptions and whose pin, on a topic with no
// retention, could not see it.
func TestDropEventBacklogDeliversNothingTheTopicsHeld(t *testing.T) {
	ctx := context.Background()

	client, project := backlogTestClient(t, ctx, "pin")
	ensureTopicsOnly(t, ctx, client, project)

	topic := declaredTopic(t)
	makeSubsOn(t, ctx, client, project, topic, "acked", "unacked")

	publishTo(t, ctx, client, topic, "old-1", "old-2", "old-3")

	got := receiveFor(t, ctx, client, "acked", 4*time.Second)
	if strings.Join(got, ",") != "old-1,old-2,old-3" {
		t.Fatalf("before the drop %q delivered %v, want the three old ones (acked)", "acked", got)
	}

	_, _, err := dropEventBacklog(ctx, client, project)
	if err != nil {
		t.Fatal(err)
	}

	ensureTopicsOnly(t, ctx, client, project)
	makeSubsOn(t, ctx, client, project, topic, "acked", "unacked", "fresh")
	publishTo(t, ctx, client, topic, "new-1")

	for _, sub := range []string{"acked", "unacked", "fresh"} {
		got := receiveFor(t, ctx, client, sub, 4*time.Second)
		if strings.Join(got, ",") != "new-1" {
			t.Errorf("%s delivered %v after the drop, want only [new-1]", sub, got)
		}
	}
}

// The same on a project's own topic made by hand with that retention: a message published before the drop is never
// delivered after it — while one published after it is — once the topic and its subscriptions are made again.
func TestDropEventBacklogDeliversNothingPublishedBeforeIt(t *testing.T) {
	ctx := context.Background()

	client, project := backlogTestClient(t, ctx, "pin")
	makeTopic(t, ctx, client, project)
	makeSubs(t, ctx, client, project, "ordered", "plain")

	publishAll(t, ctx, client, "old-1", "old-2", "old-3")

	subs, topics, err := dropEventBacklog(ctx, client, project)
	if err != nil {
		t.Fatal(err)
	}

	if subs != 2 || topics != 1 {
		t.Errorf("dropped %d subscriptions and %d topics, want 2 (ordered, plain) and 1 (events)", subs, topics)
	}

	makeTopic(t, ctx, client, project)
	makeSubs(t, ctx, client, project, "ordered", "plain")
	publishAll(t, ctx, client, "new-1")

	for _, sub := range []string{"ordered", "plain"} {
		got := receiveFor(t, ctx, client, sub, 4*time.Second)
		if strings.Join(got, ",") != "new-1" {
			t.Errorf("%s delivered %v after the drop, want only [new-1]", sub, got)
		}
	}
}

// What the drop deletes, the batch's `pubsub ensure` (e2e/global-setup.ts) makes again: every declared topic, its
// DLQ, every declared subscription and every triage one, pointed at the worker's push URL — nothing more, nothing
// less.
func TestEnsureMakesAgainEverythingTheDropDeleted(t *testing.T) {
	ctx := context.Background()

	client, project := backlogTestClient(t, ctx, "ensure")

	setup := eventSetup{project: project, pushBaseURL: "http://127.0.0.1:1"}

	err := ensureEvents(ctx, &bytes.Buffer{}, client, setup)
	if err != nil {
		t.Fatal(err)
	}

	made := subscriptionsOf(t, ctx, client, project)
	if len(made) <= len(declaredSubscriptions()) {
		t.Fatalf("ensure made %d subscriptions, want the %d declared plus the triage ones", len(made),
			len(declaredSubscriptions()))
	}

	madeTopics := topicsOf(t, ctx, client, project)

	declared, err := event_source.DeclaredTopics()
	if err != nil {
		t.Fatal(err)
	}

	if len(madeTopics) != 2*len(declared) {
		t.Fatalf("ensure made %d topics, want the %d declared and their DLQs", len(madeTopics), len(declared))
	}

	subs, topics, err := dropEventBacklog(ctx, client, project)
	if err != nil {
		t.Fatal(err)
	}

	if subs != len(made) || topics != len(madeTopics) {
		t.Errorf("dropped %d subscriptions and %d topics, want every one of the %d and the %d", subs, topics,
			len(made), len(madeTopics))
	}

	left, leftTopics := subscriptionsOf(t, ctx, client, project), topicsOf(t, ctx, client, project)
	if len(left) != 0 || len(leftTopics) != 0 {
		t.Errorf("left after the drop: %d subscriptions %v, %d topics %v", len(left), left, len(leftTopics),
			leftTopics)
	}

	err = ensureEvents(ctx, &bytes.Buffer{}, client, setup)
	if err != nil {
		t.Fatal(err)
	}

	again := subscriptionsOf(t, ctx, client, project)
	if strings.Join(again, "\n") != strings.Join(made, "\n") {
		t.Errorf("ensure made %d subscriptions again, want the same %d", len(again), len(made))
	}

	againTopics := topicsOf(t, ctx, client, project)
	if strings.Join(againTopics, "\n") != strings.Join(madeTopics, "\n") {
		t.Errorf("ensure made %d topics again, want the same %d", len(againTopics), len(madeTopics))
	}
}

// The drop is the project's alone: another project's backlog — another worker's, the dev server's — is untouched.
func TestDropEventBacklogLeavesOtherProjectsAlone(t *testing.T) {
	ctx := context.Background()

	client, project := backlogTestClient(t, ctx, "mine")
	other, otherProject := backlogTestClient(t, ctx, "other")

	for _, p := range []struct {
		c    *pubsub.Client
		name string
	}{{client, project}, {other, otherProject}} {
		makeTopic(t, ctx, p.c, p.name)
		makeSubs(t, ctx, p.c, p.name, "sub")
	}

	publishAll(t, ctx, client, "mine-old")
	publishAll(t, ctx, other, "other-old")

	_, _, err := dropEventBacklog(ctx, client, project)
	if err != nil {
		t.Fatal(err)
	}

	if len(topicsOf(t, ctx, other, otherProject)) != 1 {
		t.Errorf("the other project's topic was deleted")
	}

	got := receiveFor(t, ctx, other, "sub", 4*time.Second)
	if strings.Join(got, ",") != "other-old" {
		t.Errorf("the other project delivered %v, want [other-old]", got)
	}
}

// A project with no subscriptions or topics yet (a fresh emulator, before the first batch's `pubsub ensure`) is
// nothing to drop.
func TestDropEventBacklogOnAnEmptyProject(t *testing.T) {
	ctx := context.Background()

	client, project := backlogTestClient(t, ctx, "empty")

	subs, topics, err := dropEventBacklog(ctx, client, project)
	if err != nil || subs != 0 || topics != 0 {
		t.Errorf("got %d, %d, %v; want 0, 0, nil", subs, topics, err)
	}
}

func TestBatchEventsProjectIsWhatEnvTsReads(t *testing.T) {
	t.Setenv("E2E_PUBSUB_PROJECT", "")

	got := batchEventsProject(nil)
	if got != "warehouse-e2e" {
		t.Errorf("no env: got %q, want env.ts's default warehouse-e2e", got)
	}

	t.Setenv("E2E_PUBSUB_PROJECT", "warehouse-e2e-w9")

	got = batchEventsProject(nil)
	if got != "warehouse-e2e-w9" {
		t.Errorf("the process's env: got %q", got)
	}

	w := &e2eWorker{Name: "w3", APIPort: 8183, UIPort: 5183, DB: "warehouse_test_w3", Project: "warehouse-e2e-w3"}

	got = batchEventsProject(w.env())
	if got != "warehouse-e2e-w3" {
		t.Errorf("a worker's batch: got %q, want its own project (the batch's env wins)", got)
	}
}

// Never a project that is not an e2e one: the dev server's backlog is its database's own events. Checked on a
// throwaway project — never warehouse-dev itself, which a broken guard (a mutant) would then really empty.
func TestDropBatchEventsLeavesANonE2EProjectAlone(t *testing.T) {
	ctx := context.Background()
	project := fmt.Sprintf("san-backlog-test-not-e2e-%d", time.Now().UnixNano())

	var client *pubsub.Client

	if emulatorAnswers(ctx, event_source.EmulatorHost()) {
		var err error

		client, err = event_source.NewPubsubEmulator(ctx, project)
		if err != nil {
			t.Fatal(err)
		}

		defer func() { _ = client.Close() }()
		defer removeTestProject(t, client, project)

		makeTopic(t, ctx, client, project)
		makeSubs(t, ctx, client, project, "sub")
	}

	line := dropBatchEvents(ctx, project, "before")
	if !strings.Contains(line, "left alone") || !strings.Contains(line, project) {
		t.Errorf("got %q", line)
	}

	if client != nil && len(subscriptionsOf(t, ctx, client, project)) != 1 {
		t.Errorf("the non-e2e project's subscription was deleted")
	}

	if client != nil && len(topicsOf(t, ctx, client, project)) != 1 {
		t.Errorf("the non-e2e project's topic was deleted")
	}
}

// An emulator that does not answer is global-setup's to report: the batch goes on, its log carries a ⚠ line.
func TestDropBatchEventsWithNoEmulatorIsAWarningLine(t *testing.T) {
	t.Setenv("PUBSUB_EMULATOR_HOST", deadEmulator)

	line := dropBatchEvents(context.Background(), "warehouse-e2e-w1", "before")
	if !strings.HasPrefix(line, "⚠") || !strings.Contains(line, deadEmulator) {
		t.Errorf("got %q", line)
	}
}

func TestDropBacklogCLIRefusesRealPubsub(t *testing.T) {
	err := dropBacklogCLI(context.Background(), os.Stdout, "pdcgudang", false)
	if err == nil || !strings.Contains(err.Error(), "emulator only") {
		t.Errorf("got %v, want a refusal naming the emulator", err)
	}
}

// Every batch goes through runPlaywrightBatch, which drops its project's backlog BEFORE Playwright starts (so the first
// batch of a run starts clean too) and AFTER it ends — with no server of that project up at either moment — and logs
// both.
func TestRunPlaywrightBatchDropsItsBacklogBeforeAndAfter(t *testing.T) {
	// A fake Playwright (node runs it, as playwrightArgv says) that notes it ran and prints a line reporter's total.
	frontend := t.TempDir()
	cli := filepath.Join(frontend, "node_modules", "@playwright", "test", "cli.js")

	err := os.MkdirAll(filepath.Dir(cli), 0o755)
	if err != nil {
		t.Fatal(err)
	}

	order := filepath.Join(frontend, "order.txt")

	err = os.WriteFile(cli, []byte(`require("fs").appendFileSync(`+fmt.Sprintf("%q", order)+
		`, "playwright " + process.env.E2E_PUBSUB_PROJECT + "\n"); console.log("  1 passed (1.0s)");`), 0o644)
	if err != nil {
		t.Fatal(err)
	}

	var calls []string

	old := dropBatchEvents
	dropBatchEvents = func(_ context.Context, project, when string) string {
		b, _ := os.ReadFile(order)
		calls = append(calls, fmt.Sprintf("drop %s %s (playwright ran %d times)", when, project,
			strings.Count(string(b), "playwright")))

		return "events: dropped " + when
	}

	t.Cleanup(func() { dropBatchEvents = old })

	w := &e2eWorker{Name: "w2", APIPort: 8182, UIPort: 5182, DB: "warehouse_test_w2", Project: "warehouse-e2e-w2"}
	b := &BatchResult{N: 1, Worker: w.Name, Specs: []string{"a.spec.ts"}, Cap: time.Minute}

	err = runPlaywrightBatch(context.Background(), frontend, b, "", t.TempDir(), nil, w.env()...)
	if err != nil {
		t.Skipf("no node to run the fake Playwright: %v", err)
	}

	want := []string{
		"drop before warehouse-e2e-w2 (playwright ran 0 times)",
		"drop after warehouse-e2e-w2 (playwright ran 1 times)",
	}
	if strings.Join(calls, "|") != strings.Join(want, "|") {
		t.Errorf("drops: %v, want %v", calls, want)
	}

	ran, _ := os.ReadFile(order)
	if strings.TrimSpace(string(ran)) != "playwright warehouse-e2e-w2" {
		t.Errorf("Playwright ran as %q", ran)
	}

	log, _ := os.ReadFile(b.Log)
	for _, line := range []string{"events: dropped before", "events: dropped after"} {
		if !strings.Contains(string(log), line) {
			t.Errorf("the batch log lacks %q:\n%s", line, log)
		}
	}

	if b.Counts.Passed != 1 {
		t.Errorf("the batch's counts %+v — the drop lines must not change what the log is read as", b.Counts)
	}
}

// A run stopped mid-batch (its context cancelled — Ctrl-C, the run's own stop) still drops the batch's backlog after
// it, on a context the stop did not cancel, and logs both lines — then returns the stop. Before, the after-drop was
// skipped whenever the run errored, leaving that batch's events pushing at a port nobody listens on.
func TestRunPlaywrightBatchDropsAfterEvenWhenTheRunStops(t *testing.T) {
	frontend := t.TempDir()

	var calls []string

	old := dropBatchEvents
	dropBatchEvents = func(ctx context.Context, project, when string) string {
		calls = append(calls, fmt.Sprintf("drop %s %s (ctx live: %v)", when, project, ctx.Err() == nil))

		return "events: dropped " + when
	}

	t.Cleanup(func() { dropBatchEvents = old })

	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	w := &e2eWorker{Name: "w4", APIPort: 8184, UIPort: 5184, DB: "warehouse_test_w4", Project: "warehouse-e2e-w4"}
	b := &BatchResult{N: 1, Worker: w.Name, Specs: []string{"a.spec.ts"}, Cap: time.Minute}

	err := runPlaywrightBatch(ctx, frontend, b, "", t.TempDir(), nil, w.env()...)
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("got %v, want the run's stop (context.Canceled)", err)
	}

	want := []string{
		"drop before warehouse-e2e-w4 (ctx live: false)",
		"drop after warehouse-e2e-w4 (ctx live: true)",
	}
	if strings.Join(calls, "|") != strings.Join(want, "|") {
		t.Errorf("drops: %v, want %v", calls, want)
	}

	log, _ := os.ReadFile(b.Log)
	for _, line := range []string{"events: dropped before", "events: dropped after"} {
		if !strings.Contains(string(log), line) {
			t.Errorf("the batch log lacks %q:\n%s", line, log)
		}
	}
}
