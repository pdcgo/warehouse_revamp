package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"cloud.google.com/go/pubsub/v2/apiv1/pubsubpb"
	"cloud.google.com/go/pubsub/v2/pstest"
	"connectrpc.com/connect"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/attribute"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	"go.opentelemetry.io/otel/trace"
	"google.golang.org/protobuf/types/known/timestamppb"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1/appv1connect"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/event_source"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_tracing"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// The browser's call as it will arrive (backlog #340): its own trace id and span id in a W3C traceparent, sampled.
const (
	trBrowserTrace = "4bf92f3577b34da6a3ce929d0e0e4736"
	trBrowserSpan  = "00f067aa0ba902b7"
	trSecret       = "tracing-test-secret"
	trProject      = "tracing-test"
	trPushPath     = "/event/tracing-test/push"

	// trBodyMarker is the request body's one recognisable text: no span may carry it.
	trBodyMarker = "a-request-body-no-span-may-carry"
)

// trIdentity is who calls — every field the decision puts on a span, and an expiry it leaves off.
func trIdentity() *role_basev1.Identity {
	return &role_basev1.Identity{
		IdentityId:   7,
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
		Username:     "gudang-ani",
		Agent:        "web",
		AgentVersion: "1.4.0",
	}
}

// trResolver makes the caller Root, so every policy the fake service's RPCs declare passes.
type trResolver struct{}

func (trResolver) Resolve(context.Context, uint64, uint64) (access_interceptors.Access, error) {
	return access_interceptors.Access{Role: role_basev1.Role_ROLE_ROOT, RootRole: role_basev1.Role_ROLE_ROOT}, nil
}

func (trResolver) Invalidate(context.Context, uint64) error { return nil }

// trApp stands in for a service whose write calls ANOTHER service over the internal client and then publishes an
// event — the two hops a trace has to survive.
type trApp struct {
	appv1connect.UnimplementedAppServiceHandler

	other appv1connect.AppServiceClient
	send  event_source.EventSender
}

func (a *trApp) AppCreate(ctx context.Context, _ *connect.Request[appv1.AppCreateRequest]) (*connect.Response[appv1.AppCreateResponse], error) {
	_, err := a.other.AppList(ctx, connect.NewRequest(&appv1.AppListRequest{
		TeamId: san_auth.RootTeamID,
		Page:   &commonv1.CommonPagination{Page: 1, Limit: 10},
	}))
	if err != nil {
		return nil, err
	}

	identity, err := san_auth.GetIdentity(ctx)
	if err != nil {
		return nil, err
	}

	err = a.send(ctx, identity, &eventsv1.Event{
		EventId:     "order-placed:7",
		OccurredAt:  timestamppb.New(time.Unix(1_700_000_000, 0)),
		AggregateId: "order:7",
		Message: &eventsv1.Event_OrderPlaced{
			OrderPlaced: &eventsv1.OrderPlaced{TeamId: 1, OrderId: 7},
		},
	})
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&appv1.AppCreateResponse{}), nil
}

func (a *trApp) AppList(context.Context, *connect.Request[appv1.AppListRequest]) (*connect.Response[appv1.AppListResponse], error) {
	return connect.NewResponse(&appv1.AppListResponse{}), nil
}

// trWorld is the server built with the app's own chain, a Pub/Sub that keeps what is published, and the recorder.
type trWorld struct {
	recorder *tracetest.SpanRecorder
	pubsub   *pstest.Server
	client   appv1connect.AppServiceClient
	token    string
}

func trSetup(t *testing.T) *trWorld {
	t.Helper()

	ctx := context.Background()

	provider := otel.GetTracerProvider()
	propagator := otel.GetTextMapPropagator()

	t.Cleanup(func() {
		otel.SetTracerProvider(provider)
		otel.SetTextMapPropagator(propagator)
	})

	recorder := tracetest.NewSpanRecorder()

	// The server's own Setup, recording in memory instead of sending to Jaeger.
	tracing, err := san_tracing.Setup(ctx, san_tracing.Configuration{SampleRatio: 1, ServiceName: "app_development"},
		san_tracing.WithSpanProcessor(recorder))
	if err != nil {
		t.Fatalf("san_tracing.Setup: %v", err)
	}

	fake := pstest.NewServer()
	t.Cleanup(func() { _ = fake.Close() })

	pubsubClient, err := event_source.NewPubsubEmulatorAt(ctx, fake.Addr, trProject)
	if err != nil {
		t.Fatalf("Pub/Sub client: %v", err)
	}

	t.Cleanup(func() { _ = pubsubClient.Close() })

	_, err = pubsubClient.TopicAdminClient.CreateTopic(ctx, &pubsubpb.Topic{Name: "projects/" + trProject + "/topics/order-placed"})
	if err != nil {
		t.Fatalf("creating the topic: %v", err)
	}

	signer := san_auth.NewSigner(trSecret, time.Hour)

	// The chain NewServeMux mounts on every handler.
	interceptors, err := handlerInterceptors(tracing, signer, trResolver{})
	if err != nil {
		t.Fatalf("handlerInterceptors: %v", err)
	}

	app := &trApp{send: event_source.NewPubsubEventSender(pubsubClient)}

	mux := http.NewServeMux()
	mux.Handle(appv1connect.NewAppServiceHandler(app, connect.WithInterceptors(interceptors...)))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	// The second hop goes out the way services call each other: the internal client, the caller's bearer forwarded.
	app.other = appv1connect.NewAppServiceClient(NewInternalHTTPClient(), server.URL,
		connect.WithInterceptors(san_auth.ForwardBearer()))

	token, err := signer.Sign(trIdentity(), time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return &trWorld{
		recorder: recorder,
		pubsub:   fake,
		client:   appv1connect.NewAppServiceClient(http.DefaultClient, server.URL),
		token:    token,
	}
}

// call is the browser's AppCreate: its bearer, its traceparent, and a body carrying trBodyMarker.
func (w *trWorld) call(t *testing.T) {
	t.Helper()

	req := connect.NewRequest(&appv1.AppCreateRequest{
		Name:        trBodyMarker,
		Description: trBodyMarker,
		ShowTo:      []teamv1.TeamType{teamv1.TeamType_TEAM_TYPE_ROOT},
	})
	req.Header().Set("Authorization", "Bearer "+w.token)
	req.Header().Set("traceparent", "00-"+trBrowserTrace+"-"+trBrowserSpan+"-01")

	_, err := w.client.AppCreate(context.Background(), req)
	if err != nil {
		t.Fatalf("AppCreate: %v", err)
	}
}

// push delivers the one published message to a listener through event_source's push handler, as the Pub/Sub push
// subscription POSTs it, and returns the trace the listener's ctx carried, the answer, and the message as pushed.
func (w *trWorld) push(t *testing.T, listen event_source.PushHandler) (trace.SpanContext, int, []byte) {
	t.Helper()

	messages := w.pubsub.Messages()
	if len(messages) != 1 {
		t.Fatalf("published %d messages, want 1", len(messages))
	}

	body, err := json.Marshal(event_source.PushRequest{
		Message: event_source.PushMessage{
			Data:       messages[0].Data,
			Attributes: messages[0].Attributes,
			MessageID:  messages[0].ID,
		},
		Subscription: "projects/" + trProject + "/subscriptions/tracing-test",
	})
	if err != nil {
		t.Fatalf("push body: %v", err)
	}

	var heard trace.SpanContext

	handler := event_source.NewMuxPushHandler(func(ctx context.Context, event *eventsv1.Event) error {
		heard = trace.SpanContextFromContext(ctx)

		return listen(ctx, event)
	})

	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, trPushPath, bytes.NewReader(body)))

	return heard, rec.Code, body
}

// trSpans finds the spans by role: the two RPC handler spans (the browser's call and the hop it made) and the
// listener's.
func trSpans(t *testing.T, recorder *tracetest.SpanRecorder) (create, list, listener sdktrace.ReadOnlySpan) {
	t.Helper()

	for _, span := range recorder.Ended() {
		switch span.Name() {
		case "warehouse.app.v1.AppService/AppCreate":
			create = span
		case "warehouse.app.v1.AppService/AppList":
			list = span
		case trPushPath:
			listener = span
		}
	}

	if create == nil || list == nil || listener == nil {
		names := []string{}
		for _, span := range recorder.Ended() {
			names = append(names, span.Name())
		}

		t.Fatalf("recorded spans %v, want AppCreate, AppList and the listener's", names)
	}

	return create, list, listener
}

// trAttrs is a span's attributes and its events' attributes, as text — everything the span would export.
func trAttrs(span sdktrace.ReadOnlySpan) (map[string]string, []string) {
	attrs := map[string]string{}

	for _, kv := range span.Attributes() {
		attrs[string(kv.Key)] = kv.Value.Emit()
	}

	var everything []string

	for key, value := range attrs {
		everything = append(everything, key+"="+value)
	}

	for _, event := range span.Events() {
		for _, kv := range event.Attributes {
			everything = append(everything, event.Name+":"+string(kv.Key)+"="+kv.Value.Emit())
		}
	}

	return attrs, everything
}

// wantIdentity checks a span carries the caller's five identity fields.
func wantIdentity(t *testing.T, who string, attrs map[string]string) {
	t.Helper()

	want := map[string]string{
		san_tracing.AttrIdentityID:           "7",
		san_tracing.AttrIdentityType:         "IDENTITY_TYPE_GENERAL_USER",
		san_tracing.AttrIdentityUsername:     "gudang-ani",
		san_tracing.AttrIdentityAgent:        "web",
		san_tracing.AttrIdentityAgentVersion: "1.4.0",
	}

	for key, value := range want {
		if attrs[key] != value {
			t.Errorf("%s span: %s = %q, want %q", who, key, attrs[key], value)
		}
	}
}

// ONE trace from the browser's call, through the RPC, the service-to-service hop it makes and the event it publishes,
// to the listener that hears it (a-trace-runs-from-the-click-to-the-listener): every span under the browser's trace id,
// each the child of the one before; the caller's identity on the RPC spans (from the access interceptor) and on the
// listener's (from the identity the event carries); and no request body, nor a successful event's body, anywhere.
func TestATraceRunsFromTheCallThroughTheEventToTheListener(t *testing.T) {
	w := trSetup(t)

	w.call(t)

	heard, code, _ := w.push(t, func(context.Context, *eventsv1.Event) error { return nil })
	if code != http.StatusOK {
		t.Fatalf("the listener answered %d, want 200 (ACK)", code)
	}

	create, list, listener := trSpans(t, w.recorder)

	// The browser's trace is CONTINUED (otelconnect trusts the remote parent), not started afresh and linked.
	if create.SpanContext().TraceID().String() != trBrowserTrace {
		t.Errorf("AppCreate's trace = %s, want the browser's %s", create.SpanContext().TraceID(), trBrowserTrace)
	}

	if create.Parent().SpanID().String() != trBrowserSpan {
		t.Errorf("AppCreate's parent = %s, want the browser's span %s", create.Parent().SpanID(), trBrowserSpan)
	}

	// The hop to another service joins it, under the RPC that made it.
	if list.SpanContext().TraceID().String() != trBrowserTrace || list.Parent().SpanID() != create.SpanContext().SpanID() {
		t.Errorf("AppList's span is in trace %s under %s, want trace %s under AppCreate's %s",
			list.SpanContext().TraceID(), list.Parent().SpanID(), trBrowserTrace, create.SpanContext().SpanID())
	}

	// The event carries it to the listener, under the RPC that published it.
	if listener.SpanContext().TraceID().String() != trBrowserTrace || listener.Parent().SpanID() != create.SpanContext().SpanID() {
		t.Errorf("the listener's span is in trace %s under %s, want trace %s under AppCreate's %s",
			listener.SpanContext().TraceID(), listener.Parent().SpanID(), trBrowserTrace, create.SpanContext().SpanID())
	}

	if heard.TraceID().String() != trBrowserTrace {
		t.Errorf("the listener's ctx carries trace %s, want %s", heard.TraceID(), trBrowserTrace)
	}

	createAttrs, createAll := trAttrs(create)
	listAttrs, listAll := trAttrs(list)
	listenerAttrs, listenerAll := trAttrs(listener)

	wantIdentity(t, "AppCreate", createAttrs)
	wantIdentity(t, "AppList (the hop)", listAttrs)
	wantIdentity(t, "the listener", listenerAttrs)

	if createAttrs["event.id"] != "order-placed:7" || listenerAttrs["event.id"] != "order-placed:7" {
		t.Errorf("event.id = %q on the RPC, %q on the listener, want order-placed:7 on both",
			createAttrs["event.id"], listenerAttrs["event.id"])
	}

	for who, all := range map[string][]string{"AppCreate": createAll, "AppList": listAll, "the listener": listenerAll} {
		for _, kv := range all {
			if strings.Contains(kv, trBodyMarker) {
				t.Errorf("%s span carries the request body: %s", who, kv)
			}

			if strings.Contains(kv, "event.payload") {
				t.Errorf("%s span carries a successful event's body: %s", who, kv)
			}
		}
	}
}

// A FAILED event keeps its body on the listener's span (owner B: handy when debugging, and only on failures), and the
// failure is still under the browser's trace with the caller's identity.
func TestAFailedEventKeepsItsBodyOnTheListenersSpan(t *testing.T) {
	w := trSetup(t)

	w.call(t)

	_, code, pushed := w.push(t, func(context.Context, *eventsv1.Event) error { return errors.New("the listener failed") })
	if code != http.StatusInternalServerError {
		t.Fatalf("the failing listener answered %d, want 500 (NACK)", code)
	}

	_, _, listener := trSpans(t, w.recorder)

	if listener.SpanContext().TraceID().String() != trBrowserTrace {
		t.Errorf("the failed listener's trace = %s, want %s", listener.SpanContext().TraceID(), trBrowserTrace)
	}

	attrs, _ := trAttrs(listener)
	wantIdentity(t, "the failed listener", attrs)

	var payload attribute.Value

	for _, event := range listener.Events() {
		for _, kv := range event.Attributes {
			if kv.Key == "event.payload" {
				payload = kv.Value
			}
		}
	}

	// push.go keeps the message exactly as it was pushed (unchanged by the decision).
	if payload.Emit() != string(pushed) {
		t.Errorf("the failed event's span payload = %q, want the pushed message %q", payload.Emit(), pushed)
	}

	// The event's body is the EVENT's, never the request's.
	if strings.Contains(payload.Emit(), trBodyMarker) {
		t.Error("the failed event's payload carries the request body")
	}
}
