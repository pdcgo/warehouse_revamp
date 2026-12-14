package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"time"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_tracing"
)

// shutdownGrace is how long in-flight requests get after SIGTERM. Cloud Run allows 10 s before it kills the
// container, and a label check — the slowest call here — is milliseconds on a real label.
const shutdownGrace = 10 * time.Second

type App struct {
	server  *http.Server
	cfg     *Config
	tracing *san_tracing.Tracing
}

func NewApp(server *http.Server, cfg *Config, tracing *san_tracing.Tracing) *App {
	return &App{server: server, cfg: cfg, tracing: tracing}
}

// flushTracesGrace bounds the last send of buffered spans: a collector that does not answer must not hold the exit.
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

// Run serves until ctx is cancelled, then drains in-flight requests before returning.
func (a *App) Run(ctx context.Context) error {
	// Last, on every way out: the requests the drain finished have their spans buffered still.
	defer a.flushTraces()

	serveErr := make(chan error, 1)

	go func() {
		if a.cfg.CloudRunService != "" {
			log.Printf("shipment_service listening on %s (Cloud Run service %s)", a.server.Addr, a.cfg.CloudRunService)
		} else {
			log.Printf("shipment_service listening on %s", a.server.Addr)
		}

		err := a.server.ListenAndServe()
		if errors.Is(err, http.ErrServerClosed) {
			serveErr <- nil

			return
		}

		serveErr <- err
	}()

	select {
	case err := <-serveErr:
		return err

	case <-ctx.Done():
		log.Println("shutting down")

		// A fresh context: the one we were handed is already cancelled, and Shutdown needs a live deadline.
		shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownGrace)
		defer cancel()

		return a.server.Shutdown(shutdownCtx)
	}
}
