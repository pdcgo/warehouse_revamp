package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	"cloud.google.com/go/pubsub/v2"
	"cloud.google.com/go/pubsub/v2/apiv1/pubsubpb"
	"github.com/urfave/cli/v3"
	"google.golang.org/api/iterator"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
)

// A FRESH E2E DATABASE MUST NEVER RECEIVE AN OLDER ONE'S EVENTS (backlog #338).
//
// A worker's emulator project (warehouse-e2e-w1 …, the live tree's warehouse-e2e) outlives every batch's database:
// the emulator keeps each subscription's undelivered messages in memory and keeps PUSHING them to the worker's API
// port, between batches and between runs, for as long as the container is up. So the next batch's server — on a
// fresh clone — was handed the events an earlier database published, and wrote them into rows of whichever teams
// now hold those ids: #331's first run on the e2e PC read 99+ notifications of transfers made three hours before.
// The retries are also what kept the emulator busy with no run live (~2.4 cores on the e2e PC).
//
// So the runner DROPS that backlog before each batch (nothing published earlier reaches it; the first batch of a run
// is the run's start) and after it (nothing is left retrying against a port nobody listens on until the next one).
// Between Playwright runs no server of that project is up, so no event of the batch itself is lost: the batch's own
// server starts after the first drop and is gone before the second.
//
// ⚠ HOW: the emulator answers a Seek with Unimplemented (gcr.io/google.com/cloudsdktool/google-cloud-cli:emulators,
// 2026-12-09), so a seek to now cannot do it there. It DELETES every subscription of the project — the undelivered
// messages go with them — and every topic, whose retained history the emulator would otherwise hand to any
// subscription made on it later (dropEventBacklog). e2e/global-setup.ts's `san pubsub ensure`, the first thing every
// Playwright run does after checking the emulator, makes them again, empty, before any test publishes. A subscription
// made on a topic made anew receives only what is published after it, as a seek to its making would.
//
// ⚠ It DISCARDS: the emulator only, and only an e2e project (e2eEventsProjectPrefix) — never the dev server's
// warehouse-dev, whose backlog is the dev database's own events waiting for `san dev run`.

// e2eEventsProjectPrefix starts every e2e events project: env.ts's default warehouse-e2e and each worker's
// warehouse-e2e-wN (e2eWorker.env, test_isolated.go). A batch on any other project is left alone.
const e2eEventsProjectPrefix = "warehouse-e2e"

// e2eEventsProjectDefault is frontend/e2e/env.ts's PUBSUB_PROJECT when E2E_PUBSUB_PROJECT is unset (the live tree's
// own runs on warehouse_test).
const e2eEventsProjectDefault = "warehouse-e2e"

// batchDropTimeout bounds one project's drop: a list and one delete per subscription, ~60 of them per project.
const batchDropTimeout = 30 * time.Second

// dropEventBacklog deletes EVERY subscription of project — the push ones and the pull ones (the `.dlq.triage` ones),
// so a dead letter of an older database is gone too — and with them every message not delivered yet; then EVERY
// topic of the project, and with them the history each retains. `san pubsub ensure` makes both again, empty. Returns
// how many subscriptions and topics it deleted. The emulator only: callers check.
//
// ⚠ THE TOPICS GO TOO. ensureTopic gives every topic 31 days of retention, and on the emulator a subscription MADE on
// a topic that retains messages — a new name, or a deleted one's made again — is handed every message the topic still
// holds, acked ones included (real Pub/Sub starts a new subscription at its making). Deleting only the subscriptions
// therefore replayed a worker's whole history into the next batch: the gate run on #338's first snapshot
// (runs/20261209-192541, e2e PC) pushed ~600 old events in 6 s into a fresh API, and 41 of 48 batches stopped on
// `too many clients already` before their first test. Subscriptions first, so none is left pushing from a topic
// already gone.
func dropEventBacklog(ctx context.Context, client *pubsub.Client, project string) (subs int, topics int, err error) {
	subNames, err := listNames(client.SubscriptionAdminClient.ListSubscriptions(ctx,
		&pubsubpb.ListSubscriptionsRequest{Project: "projects/" + project}).Next, (*pubsubpb.Subscription).GetName)
	if err != nil {
		return 0, 0, fmt.Errorf("listing the subscriptions of %s: %w", project, err)
	}

	for _, name := range subNames {
		err = client.SubscriptionAdminClient.DeleteSubscription(ctx, &pubsubpb.DeleteSubscriptionRequest{
			Subscription: name,
		})
		if err != nil {
			return subs, 0, fmt.Errorf("deleting %s: %w", name, err)
		}

		subs++
	}

	topicNames, err := listNames(client.TopicAdminClient.ListTopics(ctx,
		&pubsubpb.ListTopicsRequest{Project: "projects/" + project}).Next, (*pubsubpb.Topic).GetName)
	if err != nil {
		return subs, 0, fmt.Errorf("listing the topics of %s: %w", project, err)
	}

	for _, name := range topicNames {
		err = client.TopicAdminClient.DeleteTopic(ctx, &pubsubpb.DeleteTopicRequest{Topic: name})
		if err != nil {
			return subs, topics, fmt.Errorf("deleting %s: %w", name, err)
		}

		topics++
	}

	return subs, topics, nil
}

// listNames reads a list iterator to its end — every name, before anything is deleted, so a delete never moves the
// page under the read.
func listNames[T any](next func() (T, error), name func(T) string) ([]string, error) {
	var names []string

	for {
		item, err := next()
		if errors.Is(err, iterator.Done) {
			return names, nil
		}

		if err != nil {
			return nil, err
		}

		names = append(names, name(item))
	}
}

// batchEventsProject is the emulator project a Playwright batch run with extraEnv publishes to — what
// frontend/e2e/env.ts reads: E2E_PUBSUB_PROJECT (the batch's own env wins over the process's, as exec takes the last
// value), else warehouse-e2e.
func batchEventsProject(extraEnv []string) string {
	project := os.Getenv("E2E_PUBSUB_PROJECT")

	for _, kv := range extraEnv {
		v, ok := strings.CutPrefix(kv, "E2E_PUBSUB_PROJECT=")
		if ok {
			project = v
		}
	}

	if project == "" {
		return e2eEventsProjectDefault
	}

	return project
}

// dropBatchEvents drops the batch's events backlog (dropEventBacklog) and says so in one line for the batch's log. It
// never stops the batch: an emulator that does not answer is e2e/global-setup.ts's to report (it names the fix), and a
// failed drop is a ⚠ line the log carries.
//
// A var so the runner's tests can see when a batch drops it, without an emulator.
var dropBatchEvents = func(ctx context.Context, project, when string) string {
	if !strings.HasPrefix(project, e2eEventsProjectPrefix) {
		return fmt.Sprintf("events: %s is not an e2e project (%s*) — its backlog is left alone %s the batch", project,
			e2eEventsProjectPrefix, when)
	}

	host := event_source.EmulatorHost()

	ctx, cancel := context.WithTimeout(ctx, batchDropTimeout)
	defer cancel()

	if !emulatorAnswers(ctx, host) {
		return fmt.Sprintf("⚠ events: the Pub/Sub emulator on %s does not answer — %s's backlog not dropped %s the "+
			"batch", host, project, when)
	}

	client, err := event_source.NewPubsubEmulator(ctx, project)
	if err != nil {
		return fmt.Sprintf("⚠ events: %s's backlog not dropped %s the batch: %v", project, when, err)
	}

	defer func() { _ = client.Close() }()

	start := time.Now()

	subs, topics, err := dropEventBacklog(ctx, client, project)
	if err != nil {
		return fmt.Sprintf("⚠ events: %s's backlog not dropped %s the batch: %v", project, when, err)
	}

	return fmt.Sprintf("events: %s the batch, %d subscriptions and %d topics of %s deleted at %s with every message "+
		"they held (%s) — the batch's `pubsub ensure` makes them again, empty", when, subs, topics, project,
		start.Format("15:04:05.000"), time.Since(start).Round(time.Millisecond))
}

// appendBatchLog adds lines to the end of a batch's log (runCapped creates it afresh, so a line written before the run
// would be lost). Its counts are read by their own patterns (countsFromLine), which these lines never match.
func appendBatchLog(path string, lines ...string) {
	f, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
	if err != nil {
		return
	}

	defer func() { _ = f.Close() }()

	for _, l := range lines {
		_, _ = fmt.Fprintln(f, l)
	}
}

// pubsubDropBacklogCommand is dropEventBacklog by hand: `san pubsub --project warehouse-e2e-w1 --emulator
// drop-backlog` — e.g. an emulator still busy pushing an old run's events to ports nobody listens on.
func pubsubDropBacklogCommand() *cli.Command {
	return &cli.Command{
		Name: "drop-backlog",
		Usage: "the emulator only: delete every subscription and topic of the project with every message they hold " +
			"(`pubsub ensure` makes them again, empty)",
		Action: func(ctx context.Context, cmd *cli.Command) error {
			return dropBacklogCLI(ctx, os.Stdout, cmd.String("project"), cmd.Bool("emulator"))
		},
	}
}

// dropBacklogCLI refuses real Pub/Sub: deleting a subscription or a topic there discards events a real consumer still
// owes its database, and setup never deletes (setup-ensures-safe-defaults-never-deletes).
func dropBacklogCLI(ctx context.Context, out io.Writer, project string, emulator bool) error {
	if !emulator {
		return errors.New("drop-backlog deletes subscriptions and topics with their events — it runs against the " +
			"emulator only (--emulator)")
	}

	client, err := event_source.NewPubsubEmulator(ctx, project)
	if err != nil {
		return err
	}

	defer func() { _ = client.Close() }()

	start := time.Now()

	subs, topics, err := dropEventBacklog(ctx, client, project)
	if err != nil {
		return err
	}

	fmt.Fprintf(out, "%d subscriptions and %d topics of %s deleted with every message they held (%s) — `san pubsub "+
		"ensure --project %s --emulator …` makes them again (an e2e batch and `san dev run` do it themselves)\n", subs,
		topics, project, time.Since(start).Round(time.Millisecond), project)

	return nil
}
