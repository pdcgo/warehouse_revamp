package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_tracing"
	document_v1 "github.com/pdcgo/warehouse_revamp/backend/services/document_service/document_v1"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
	settlement_importer_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_v1"
)

const shutdownGrace = 10 * time.Second

// firstGeneratedFileSweep is how long after start the first sweep runs — after the server is listening, never in the
// way of its start.
const firstGeneratedFileSweep = time.Minute

// firstNotificationSweep is how long after start the first notification sweep runs — as the generated-file sweep's.
const firstNotificationSweep = time.Minute

type App struct {
	server *http.Server

	// A settlement import runs detached from its request (an-import-finishes-whether-anyone-watches), so
	// the server's own drain cannot see it.
	importer *settlement_importer_v1.Service

	// The daily sweep of generated downloads (generated-files-are-kept-seven-days) runs in this process: nothing
	// else schedules a job.
	documents  *document_v1.Service
	sweepEvery time.Duration

	// The daily clean-up of notifications 3 months after they happened
	// (notifications-and-device-tokens-are-cleaned-up-after-three-months) — the same in-process ticker.
	notifications          *notification_v1.Service
	notificationSweepEvery time.Duration

	// The spans still buffered are sent after the server drains (a-trace-runs-from-the-click-to-the-listener).
	tracing *san_tracing.Tracing
}

func NewApp(
	server *http.Server,
	importer *settlement_importer_v1.Service,
	documents *document_v1.Service,
	notifications *notification_v1.Service,
	tracing *san_tracing.Tracing,
	cfg *Config,
) *App {
	return &App{
		server:                 server,
		importer:               importer,
		documents:              documents,
		sweepEvery:             cfg.GeneratedFileSweepEvery,
		notifications:          notifications,
		notificationSweepEvery: cfg.NotificationSweepEvery,
		tracing:                tracing,
	}
}

// Run serves until ctx is cancelled, then drains in-flight requests before returning.
func (a *App) Run(ctx context.Context) error {
	// Last, on every way out: the requests the drain finished have their spans buffered still.
	defer a.flushTraces()

	serveErr := make(chan error, 1)

	go func() {
		log.Printf("listening on %s", a.server.Addr)

		err := a.server.ListenAndServe()
		if errors.Is(err, http.ErrServerClosed) {
			serveErr <- nil

			return
		}

		serveErr <- err
	}()

	// Ends with ctx; a run in flight when the server stops rolls back its batch, and the next start sweeps it.
	if a.sweepEvery > 0 {
		go a.documents.SweepGeneratedFilesEvery(ctx, firstGeneratedFileSweep, a.sweepEvery)
	}

	// The same for the notifications' clean-up: a minute after start, then daily; a batch in flight at shutdown rolls back.
	if a.notificationSweepEvery > 0 {
		go a.notifications.SweepNotificationsEvery(ctx, firstNotificationSweep, a.notificationSweepEvery)
	}

	select {
	case err := <-serveErr:
		return err

	case <-ctx.Done():
		log.Println("shutting down")

		// IMPORTS FIRST, while the server still serves: an import calls the shop, orders, documents and
		// settlement through this same server, so waiting after Shutdown would only fail its every line.
		// One that outlasts the grace is left running and reads interrupted — the same file again
		// finishes it.
		a.waitForImports(shutdownGrace)

		// A fresh context: the one we were handed is already cancelled, and Shutdown needs
		// a live deadline to drain against.
		shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownGrace)
		defer cancel()

		return a.server.Shutdown(shutdownCtx)
	}
}

// flushTracesGrace bounds the last send of buffered spans: a Jaeger that is not running must not hold the exit.
const flushTracesGrace = 5 * time.Second

// flushTraces sends the spans still buffered; a failure is logged, never returned — the server already stopped.
func (a *App) flushTraces() {
	ctx, cancel := context.WithTimeout(context.Background(), flushTracesGrace)
	defer cancel()

	err := a.tracing.Shutdown(ctx)
	if err != nil {
		log.Printf("tracing: the last spans were not sent: %v", err)
	}
}

func (a *App) waitForImports(grace time.Duration) {
	finished := make(chan struct{})

	go func() {
		a.importer.Wait()
		close(finished)
	}()

	select {
	case <-finished:
	case <-time.After(grace):
		log.Println("settlement imports still running at shutdown — they will read interrupted")
	}
}
