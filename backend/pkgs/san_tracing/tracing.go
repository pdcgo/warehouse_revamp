// Package san_tracing is the server's OpenTelemetry tracing (a-trace-runs-from-the-click-to-the-listener): ONE trace
// from the person's click, through every Connect RPC and every Pub/Sub event, to the listener that heard it.
//
// event_source has always written for this — it injects the trace context into every message it publishes and
// continues it in the push handler — but nothing set the pieces it relies on, so the global defaults (no-ops) carried
// and recorded nothing. Setup, once at start, installs them:
//
//   - the W3C TraceContext + Baggage propagator — ALWAYS, so a caller's trace is carried through the RPC and its
//     events even when nothing is recorded here;
//   - when an OTLP endpoint is configured, a TracerProvider exporting there — locally Jaeger (docker-compose, viewer
//     http://localhost:16686), deployed Google Cloud Trace (GoogleTelemetryEndpoint, signed with the service's own
//     account: `credentials: google`). The code is the same in both places; only the config changes. No address =
//     the exporter is off: nothing is recorded or sent, and nothing fails.
//
// The browser records spans of its own and posts them to the server (Receiver, POST /v1/traces —
// the-browser-records-and-exports-its-own-spans), which checks the sender's token, keeps what a browser span may carry,
// writes the sender's identity onto every span and forwards them the server's own way: the exporter's endpoint and
// credentials.
//
// What a span carries is decided too: the call's name, ids and names of things, the status and the error text, and the
// caller's identity (IdentityAttributes) — never a request body, never a successful event's body. A failed event's
// span keeps event.payload, as event_source's push handler writes it.
package san_tracing

import (
	"context"
	"errors"
	"fmt"
	"log"
	"math"
	"net/url"

	"connectrpc.com/connect"
	"connectrpc.com/otelconnect"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/exporters/otlp/otlptrace/otlptracegrpc"
	"go.opentelemetry.io/otel/propagation"
	"go.opentelemetry.io/otel/sdk/resource"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/trace"
	tracepb "go.opentelemetry.io/proto/otlp/trace/v1"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials"
)

// DefaultSampleRatio keeps every trace, everywhere (the owner's pick). One config value lowers it later if Cloud Trace
// gets expensive.
const DefaultSampleRatio = 1.0

// LocalJaegerEndpoint is the OTLP gRPC port of the Jaeger in docker-compose.yaml — what `san dev run` and the stable
// build point at.
const LocalJaegerEndpoint = "http://localhost:4317"

// defaultServiceName is what spans are filed under when a binary names none.
const defaultServiceName = "warehouse_revamp"

// Configuration is a binary's `tracing` settings. Each binary sets its own defaults (SampleRatio DefaultSampleRatio and
// its ServiceName) before the config layers are read.
type Configuration struct {
	// OtlpEndpoint is where spans go, as a URL: http://localhost:4317 is the local Jaeger's OTLP gRPC port (`http` =
	// plain text); a deployed collector is https://…. EMPTY = the exporter is off: nothing is recorded or sent, and
	// nothing fails — the trace context is still carried from the caller through the events.
	OtlpEndpoint string `env:"OTLP_ENDPOINT" yaml:"otlp_endpoint"`

	// SampleRatio is the share of NEW traces kept, 0 to 1 (1 keeps every one). A call that arrives carrying a trace
	// keeps its caller's choice (parent-based), so a trace the browser started is never cut in half here.
	SampleRatio float64 `env:"TRACE_SAMPLE_RATIO" yaml:"sample_ratio"`

	// ServiceName is the service.name the spans are filed under in Jaeger / Cloud Trace — app_development, app_stable,
	// shipment_service.
	ServiceName string `env:"TRACE_SERVICE_NAME" yaml:"service_name"`

	// Credentials is what every export proves itself with. EMPTY = nothing (the local Jaeger). CredentialsGoogle
	// ("google") = Google's Application Default Credentials — deployed, the service account the revision runs as,
	// read from the metadata server; never a key file in the repository. It needs an https endpoint (Google Cloud
	// Trace: GoogleTelemetryEndpoint) and files every span under ProjectID.
	Credentials string `env:"OTLP_CREDENTIALS" yaml:"credentials"`

	// ProjectID is the Google Cloud project the spans are filed under (the gcp.project_id resource attribute
	// Google's endpoint requires) — read with "google" credentials only. EMPTY = the credentials' own project.
	ProjectID string `env:"TRACE_PROJECT_ID" yaml:"project_id"`
}

// Tracing is what Setup installed. Its HandlerInterceptor goes first in every Connect handler chain, and Shutdown
// sends the spans still buffered when the server stops.
type Tracing struct {
	// provider is nil when nothing is recorded (no endpoint): the global no-op provider is left in place.
	provider   *sdktrace.TracerProvider
	propagator propagation.TextMapPropagator

	// forward sends the browser's spans (Receiver) through the server's own OTLP path: a client made with the
	// exporter's own options — the same endpoint, TLS and credentials. nil when no endpoint is configured: the
	// browser's spans are then accepted and dropped.
	forward traceClient

	// projectID is the Google Cloud project the server's spans are filed under ("google" credentials only) — the
	// browser's resource carries it too, since Google's endpoint refuses a span without one.
	projectID string
}

// traceClient is otlptracegrpc's client (otlptrace.Client): it uploads spans already in OTLP's wire form.
type traceClient interface {
	Start(ctx context.Context) error
	Stop(ctx context.Context) error
	UploadTraces(ctx context.Context, protoSpans []*tracepb.ResourceSpans) error
}

// Option changes what Setup installs.
type Option func(*options)

type options struct {
	processor sdktrace.SpanProcessor
	// transport replaces the TLS the exporter dials an https endpoint with (the host's roots) — a test's own
	// endpoint, with a certificate it made.
	transport credentials.TransportCredentials
}

// withTransportCredentials dials an https endpoint with creds instead of the host's root certificates.
func withTransportCredentials(creds credentials.TransportCredentials) Option {
	return func(o *options) {
		o.transport = creds
	}
}

// WithSpanProcessor records into processor as well as (or, with no endpoint, instead of) the OTLP exporter — a test's
// in-memory recorder (tracetest.NewSpanRecorder). It turns recording on even when no endpoint is configured.
func WithSpanProcessor(processor sdktrace.SpanProcessor) Option {
	return func(o *options) {
		o.processor = processor
	}
}

// Setup installs the propagator and, when cfg names an endpoint, the TracerProvider — process-wide (otel's globals,
// which event_source reads), so it runs ONCE, at start, before any handler is built.
//
// It dials nothing: the exporter connects lazily, so a Jaeger that is not running fails no start and no request —
// the batch of spans waiting for it is dropped after its retries, and the error is logged.
func Setup(ctx context.Context, cfg Configuration, opts ...Option) (*Tracing, error) {
	o := options{}

	for _, opt := range opts {
		opt(&o)
	}

	err := checkSampleRatio(cfg.SampleRatio)
	if err != nil {
		return nil, err
	}

	propagator := propagation.NewCompositeTextMapPropagator(propagation.TraceContext{}, propagation.Baggage{})
	otel.SetTextMapPropagator(propagator)

	tracing := &Tracing{propagator: propagator}

	if cfg.OtlpEndpoint == "" && o.processor == nil {
		log.Printf("tracing: off — no tracing.otlp_endpoint (the trace context is still carried)")

		return tracing, nil
	}

	serviceName := cfg.ServiceName
	if serviceName == "" {
		serviceName = defaultServiceName
	}

	attributes := []attribute.KeyValue{attribute.String("service.name", serviceName)}

	var exporter sdktrace.SpanExporter

	if cfg.OtlpEndpoint != "" {
		var exporterOpts []otlptracegrpc.Option

		exporterOpts, tracing.projectID, err = exporterOptions(ctx, cfg, o)
		if err != nil {
			return nil, err
		}

		exporter, err = otlptracegrpc.New(ctx, exporterOpts...)
		if err != nil {
			return nil, fmt.Errorf("tracing: the OTLP exporter for %s: %w", cfg.OtlpEndpoint, err)
		}

		// The browser's spans go out the same way (the-browser-records-and-exports-its-own-spans): a client of the
		// exporter's own options. Like the exporter's, its connection is made lazily — nothing is dialled here.
		forward := otlptracegrpc.NewClient(exporterOpts...)

		err = forward.Start(ctx)
		if err != nil {
			return nil, fmt.Errorf("tracing: the OTLP client for the browser's spans: %w", err)
		}

		tracing.forward = forward

		if tracing.projectID != "" {
			attributes = append(attributes, attribute.String(projectIDAttribute, tracing.projectID))
		}
	}

	// Schemaless and built by hand, not resource.Default(): Default reads OTEL_SERVICE_NAME and
	// OTEL_RESOURCE_ATTRIBUTES from the environment, and the stable build reads nothing from it.
	providerOpts := []sdktrace.TracerProviderOption{
		sdktrace.WithSampler(sdktrace.ParentBased(sdktrace.TraceIDRatioBased(cfg.SampleRatio))),
		sdktrace.WithResource(resource.NewSchemaless(attributes...)),
	}

	if exporter != nil {
		providerOpts = append(providerOpts, sdktrace.WithBatcher(exporter))
	}

	if o.processor != nil {
		providerOpts = append(providerOpts, sdktrace.WithSpanProcessor(o.processor))
	}

	tracing.provider = sdktrace.NewTracerProvider(providerOpts...)
	otel.SetTracerProvider(tracing.provider)

	if cfg.OtlpEndpoint != "" {
		log.Printf("tracing: %s → %s (sample_ratio %g%s)", serviceName, cfg.OtlpEndpoint, cfg.SampleRatio,
			credentialsNote(cfg.Credentials))
	}

	return tracing, nil
}

// Recording reports whether spans are recorded here — false when no endpoint is configured.
func (t *Tracing) Recording() bool {
	return t.provider != nil
}

// HandlerInterceptor is otelconnect on a Connect handler — FIRST in the chain, so its span covers validation and
// the access check too (a refused call is still a span, with its status). It trusts the remote parent: a call carrying
// the browser's `traceparent` CONTINUES that trace instead of starting a new one linked to it. It records the
// procedure, the status, the error text and message sizes — never a message body.
func (t *Tracing) HandlerInterceptor() (connect.Interceptor, error) {
	return otelconnect.NewInterceptor(
		otelconnect.WithTrustRemote(),
		otelconnect.WithPropagator(t.propagator),
		otelconnect.WithTracerProvider(t.tracerProvider()),
		// Only spans are decided; metrics would go to the global no-op meter anyway.
		otelconnect.WithoutMetrics(),
	)
}

// Shutdown sends the spans still buffered and closes the browser spans' client. Call it after the server has drained
// (no browser request is forwarding any more), with a deadline of its own.
func (t *Tracing) Shutdown(ctx context.Context) error {
	var errs []error

	if t.provider != nil {
		errs = append(errs, t.provider.Shutdown(ctx))
	}

	if t.forward != nil {
		errs = append(errs, t.forward.Stop(ctx))
	}

	return errors.Join(errs...)
}

// tracerProvider is the provider spans are started on: Setup's, or the global one (a no-op) when nothing is recorded.
func (t *Tracing) tracerProvider() trace.TracerProvider {
	if t.provider == nil {
		return otel.GetTracerProvider()
	}

	return t.provider
}

var (
	errSampleRatio = errors.New("tracing.sample_ratio must be between 0 and 1 (1 keeps every trace)")
	errEndpoint    = errors.New("tracing.otlp_endpoint must be a URL such as http://localhost:4317 (http = plain text)")
)

func checkSampleRatio(ratio float64) error {
	if math.IsNaN(ratio) || ratio < 0 || ratio > 1 {
		return fmt.Errorf("%w — it is %g", errSampleRatio, ratio)
	}

	return nil
}

// exporterOptions are the OTLP gRPC options for cfg's endpoint — its TLS and its credentials, signing every export —
// and the project its spans are filed under (only with Google's credentials). The server's exporter and the browser
// spans' client are both made from them. otlptracegrpc builds its connection with grpc.NewClient, which dials
// lazily — so either succeeds whether or not anything listens there.
func exporterOptions(ctx context.Context, cfg Configuration, o options) ([]otlptracegrpc.Option, string, error) {
	err := checkEndpoint(cfg.OtlpEndpoint)
	if err != nil {
		return nil, "", err
	}

	err = checkCredentials(cfg)
	if err != nil {
		return nil, "", err
	}

	exporterOpts := []otlptracegrpc.Option{otlptracegrpc.WithEndpointURL(cfg.OtlpEndpoint)}

	if o.transport != nil {
		exporterOpts = append(exporterOpts, otlptracegrpc.WithTLSCredentials(o.transport))
	}

	projectID := ""

	if cfg.Credentials == CredentialsGoogle {
		var perRPC credentials.PerRPCCredentials

		perRPC, projectID, err = googleCredentials(ctx, cfg.ProjectID)
		if err != nil {
			return nil, "", err
		}

		exporterOpts = append(exporterOpts, otlptracegrpc.WithDialOption(grpc.WithPerRPCCredentials(perRPC)))
	}

	return exporterOpts, projectID, nil
}

// credentialsNote is the start log's word on what the exports are signed with.
func credentialsNote(kind string) string {
	if kind == "" {
		return ""
	}

	return ", credentials " + kind
}

// checkEndpoint refuses an address the exporter would misread: given `localhost:4317` (no scheme), the OTLP options
// log an error and fall back to their own default address, so spans would quietly go somewhere else.
func checkEndpoint(endpoint string) error {
	parsed, err := url.Parse(endpoint)
	if err != nil {
		return fmt.Errorf("%w — %q: %w", errEndpoint, endpoint, err)
	}

	if (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return fmt.Errorf("%w — it is %q", errEndpoint, endpoint)
	}

	return nil
}
