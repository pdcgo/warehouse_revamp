package san_tracing

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/propagation"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	"go.opentelemetry.io/otel/trace"
	"google.golang.org/protobuf/types/known/timestamppb"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// keepGlobals puts otel's process-wide provider and propagator back after a test, since Setup replaces both.
func keepGlobals(t *testing.T) {
	t.Helper()

	provider := otel.GetTracerProvider()
	propagator := otel.GetTextMapPropagator()

	t.Cleanup(func() {
		otel.SetTracerProvider(provider)
		otel.SetTextMapPropagator(propagator)
	})
}

// A remote caller's trace — the browser's traceparent, as the server would have read it.
func remoteTrace(t *testing.T) (context.Context, trace.SpanContext) {
	t.Helper()

	traceID, err := trace.TraceIDFromHex("4bf92f3577b34da6a3ce929d0e0e4736")
	if err != nil {
		t.Fatalf("trace id: %v", err)
	}

	spanID, err := trace.SpanIDFromHex("00f067aa0ba902b7")
	if err != nil {
		t.Fatalf("span id: %v", err)
	}

	remote := trace.NewSpanContext(trace.SpanContextConfig{
		TraceID:    traceID,
		SpanID:     spanID,
		TraceFlags: trace.FlagsSampled,
		Remote:     true,
	})

	return trace.ContextWithRemoteSpanContext(context.Background(), remote), remote
}

// No endpoint = off: nothing is recorded, nothing fails, and the caller's trace is STILL carried — the propagator is
// set whatever the endpoint, so an RPC's event goes out under the browser's trace id even on a server that keeps none.
func TestNoEndpointRecordsNothingButStillCarriesTheTrace(t *testing.T) {
	keepGlobals(t)

	tracing, err := Setup(context.Background(), Configuration{SampleRatio: DefaultSampleRatio})
	if err != nil {
		t.Fatalf("Setup: %v", err)
	}

	if tracing.Recording() {
		t.Error("Recording() = true with no endpoint, want false")
	}

	ctx, remote := remoteTrace(t)

	_, span := otel.Tracer("test").Start(ctx, "a call")
	span.End()

	if span.IsRecording() {
		t.Error("a span started with no endpoint records, want a no-op span")
	}

	carrier := propagation.MapCarrier{}
	otel.GetTextMapPropagator().Inject(ctx, carrier)

	want := "00-" + remote.TraceID().String() + "-" + remote.SpanID().String() + "-01"
	if carrier["traceparent"] != want {
		t.Errorf("traceparent carried = %q, want %q", carrier["traceparent"], want)
	}

	err = tracing.Shutdown(context.Background())
	if err != nil {
		t.Errorf("Shutdown with nothing recorded: %v", err)
	}
}

// sample_ratio is a share of traces: outside 0..1 it means nothing, and a typo must stop the start, not quietly keep
// every trace or none.
func TestASampleRatioOutsideZeroToOneIsRefused(t *testing.T) {
	keepGlobals(t)

	for _, ratio := range []float64{-0.1, 1.5, math.NaN()} {
		_, err := Setup(context.Background(), Configuration{SampleRatio: ratio})
		if !errors.Is(err, errSampleRatio) {
			t.Errorf("sample_ratio %g: err = %v, want errSampleRatio", ratio, err)
		}
	}
}

// An endpoint without its scheme would be misread by the exporter, which then falls back to its own default
// address — so it is refused at start. With the scheme, Setup dials nothing and succeeds whether or not anything
// listens there, and Shutdown returns.
func TestAnEndpointMustBeAURLAndNeedNotAnswer(t *testing.T) {
	keepGlobals(t)

	for _, endpoint := range []string{"localhost:4317", "4317", "ftp://localhost:4317", "http://"} {
		_, err := Setup(context.Background(), Configuration{OtlpEndpoint: endpoint, SampleRatio: 1})
		if !errors.Is(err, errEndpoint) {
			t.Errorf("otlp_endpoint %q: err = %v, want errEndpoint", endpoint, err)
		}
	}

	// Port 1: nothing listens there.
	tracing, err := Setup(context.Background(), Configuration{OtlpEndpoint: "http://127.0.0.1:1", SampleRatio: 1})
	if err != nil {
		t.Fatalf("Setup with nothing listening: %v", err)
	}

	if !tracing.Recording() {
		t.Error("Recording() = false with an endpoint, want true")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// Nothing was recorded, so nothing is waiting to be sent: Shutdown ends at once.
	err = tracing.Shutdown(ctx)
	if err != nil {
		t.Errorf("Shutdown: %v", err)
	}
}

// A trace the caller sent keeps its sampling choice (parent-based): sample_ratio 0 keeps no NEW trace, but a call
// arriving inside a sampled one is still recorded, so a browser's trace is never cut in half.
func TestACallerSampledTraceIsKeptWhateverTheRatio(t *testing.T) {
	keepGlobals(t)

	recorder := tracetest.NewSpanRecorder()

	_, err := Setup(context.Background(), Configuration{SampleRatio: 0}, WithSpanProcessor(recorder))
	if err != nil {
		t.Fatalf("Setup: %v", err)
	}

	_, fresh := otel.Tracer("test").Start(context.Background(), "a new trace")
	fresh.End()

	ctx, remote := remoteTrace(t)

	_, inside := otel.Tracer("test").Start(ctx, "inside the caller's trace")
	inside.End()

	ended := recorder.Ended()
	if len(ended) != 1 || ended[0].Name() != "inside the caller's trace" {
		t.Fatalf("recorded %d spans (%v), want only the one inside the caller's trace", len(ended), spanNames(ended))
	}

	if ended[0].SpanContext().TraceID() != remote.TraceID() {
		t.Errorf("trace id = %s, want the caller's %s", ended[0].SpanContext().TraceID(), remote.TraceID())
	}
}

// The internal client's transport writes the caller's trace into the outgoing request, so the called service's RPC
// joins it — and leaves the request it was handed untouched.
func TestTheTransportCarriesTheTraceToTheCalledService(t *testing.T) {
	keepGlobals(t)

	_, err := Setup(context.Background(), Configuration{SampleRatio: 1}, WithSpanProcessor(tracetest.NewSpanRecorder()))
	if err != nil {
		t.Fatalf("Setup: %v", err)
	}

	got := make(chan string, 1)

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got <- r.Header.Get("traceparent")

		w.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(server.Close)

	ctx, span := otel.Tracer("test").Start(context.Background(), "the calling RPC")
	defer span.End()

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, server.URL+"/warehouse.team.v1.TeamService/TeamGet", nil)
	if err != nil {
		t.Fatalf("NewRequest: %v", err)
	}

	client := &http.Client{Transport: Transport(nil)}

	res, err := client.Do(req)
	if err != nil {
		t.Fatalf("Do: %v", err)
	}

	_ = res.Body.Close()

	want := "00-" + span.SpanContext().TraceID().String() + "-" + span.SpanContext().SpanID().String() + "-01"

	traceparent := <-got
	if traceparent != want {
		t.Errorf("the called service read traceparent %q, want %q", traceparent, want)
	}

	if req.Header.Get("traceparent") != "" {
		t.Error("the caller's own request was changed; a RoundTripper must write on a copy")
	}
}

// The five fields of who called — never expired_at — and a name field only when it is set.
func TestIdentityAttributesAreWhoCalled(t *testing.T) {
	full := &role_basev1.Identity{
		IdentityId:   42,
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
		Username:     "gudang-ani",
		Agent:        "web",
		AgentVersion: "1.4.0",
		ExpiredAt:    timestamppb.New(time.Unix(1_800_000_000, 0)),
	}

	got := attrMap(IdentityAttributes(full))

	want := map[string]string{
		AttrIdentityID:           "42",
		AttrIdentityType:         "IDENTITY_TYPE_GENERAL_USER",
		AttrIdentityUsername:     "gudang-ani",
		AttrIdentityAgent:        "web",
		AttrIdentityAgentVersion: "1.4.0",
	}

	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Errorf("IdentityAttributes = %v, want %v", got, want)
	}

	system := attrMap(IdentityAttributes(&role_basev1.Identity{
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_SYSTEM,
		Agent:        "settlement-backfill",
	}))

	wantSystem := map[string]string{
		AttrIdentityID:    "0",
		AttrIdentityType:  "IDENTITY_TYPE_SYSTEM",
		AttrIdentityAgent: "settlement-backfill",
	}

	if fmt.Sprint(system) != fmt.Sprint(wantSystem) {
		t.Errorf("a system identity = %v, want %v (no empty username or agent_version)", system, wantSystem)
	}

	if IdentityAttributes(nil) != nil {
		t.Error("no identity gave attributes, want none")
	}
}

// TagIdentity writes onto a recording span and does nothing to a no-op one.
func TestTagIdentityWritesOntoTheCallsSpan(t *testing.T) {
	keepGlobals(t)

	recorder := tracetest.NewSpanRecorder()

	_, err := Setup(context.Background(), Configuration{SampleRatio: 1}, WithSpanProcessor(recorder))
	if err != nil {
		t.Fatalf("Setup: %v", err)
	}

	ctx, span := otel.Tracer("test").Start(context.Background(), "an RPC")
	TagIdentity(ctx, &role_basev1.Identity{IdentityId: 7, IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER})
	span.End()

	// A ctx with no span at all: nothing to write on, nothing panics.
	TagIdentity(context.Background(), &role_basev1.Identity{IdentityId: 8})

	got := attrMap(recorder.Ended()[0].Attributes())
	if got[AttrIdentityID] != "7" || got[AttrIdentityType] != "IDENTITY_TYPE_GENERAL_USER" {
		t.Errorf("the span's identity = %v, want id 7, a general user", got)
	}
}

// Against a REAL Jaeger: a span sent over OTLP is found through Jaeger's own query API under its service name. It
// needs a Jaeger running, so it is skipped unless pointed at one:
//
//	SAN_TRACING_OTLP=http://localhost:4317 SAN_TRACING_JAEGER_UI=http://localhost:16686 go test ./backend/pkgs/san_tracing/
func TestASpanReachesJaeger(t *testing.T) {
	endpoint := os.Getenv("SAN_TRACING_OTLP")
	ui := os.Getenv("SAN_TRACING_JAEGER_UI")

	if endpoint == "" || ui == "" {
		t.Skip("no Jaeger given — set SAN_TRACING_OTLP and SAN_TRACING_JAEGER_UI")
	}

	keepGlobals(t)

	service := fmt.Sprintf("san_tracing_test_%d", time.Now().UnixNano())

	tracing, err := Setup(context.Background(), Configuration{OtlpEndpoint: endpoint, SampleRatio: 1, ServiceName: service})
	if err != nil {
		t.Fatalf("Setup: %v", err)
	}

	_, span := otel.Tracer("test").Start(context.Background(), "a span for Jaeger")
	traceID := span.SpanContext().TraceID().String()
	span.End()

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// Shutdown sends what is buffered: the span is at Jaeger when it returns.
	err = tracing.Shutdown(ctx)
	if err != nil {
		t.Fatalf("Shutdown (the send): %v", err)
	}

	var found []string

	for range 20 {
		found = jaegerTrace(t, ui, traceID)
		if len(found) > 0 {
			break
		}

		time.Sleep(250 * time.Millisecond)
	}

	if !slices.Contains(found, service+"/a span for Jaeger") {
		t.Fatalf("Jaeger's trace %s holds %v, want the span under service %s", traceID, found, service)
	}
}

// jaegerTrace is "<service>/<operation>" for every span Jaeger's query API holds under traceID.
func jaegerTrace(t *testing.T, ui, traceID string) []string {
	t.Helper()

	res, err := http.Get(strings.TrimRight(ui, "/") + "/api/traces/" + traceID)
	if err != nil {
		t.Fatalf("Jaeger's query API: %v", err)
	}

	defer func() { _ = res.Body.Close() }()

	if res.StatusCode == http.StatusNotFound {
		return nil
	}

	body, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatalf("reading Jaeger's answer: %v", err)
	}

	var answer struct {
		Data []struct {
			Spans []struct {
				OperationName string `json:"operationName"`
				ProcessID     string `json:"processID"`
			} `json:"spans"`
			Processes map[string]struct {
				ServiceName string `json:"serviceName"`
			} `json:"processes"`
		} `json:"data"`
	}

	err = json.Unmarshal(body, &answer)
	if err != nil {
		t.Fatalf("Jaeger's answer: %v\n%s", err, body)
	}

	var spans []string

	for _, found := range answer.Data {
		for _, span := range found.Spans {
			spans = append(spans, found.Processes[span.ProcessID].ServiceName+"/"+span.OperationName)
		}
	}

	return spans
}

func attrMap(attrs []attribute.KeyValue) map[string]string {
	got := map[string]string{}

	for _, kv := range attrs {
		got[string(kv.Key)] = kv.Value.Emit()
	}

	return got
}

func spanNames[S interface{ Name() string }](spans []S) []string {
	names := make([]string, 0, len(spans))

	for _, span := range spans {
		names = append(names, span.Name())
	}

	return names
}
