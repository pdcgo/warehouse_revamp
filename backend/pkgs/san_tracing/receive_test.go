package san_tracing

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"

	coltracepb "go.opentelemetry.io/proto/otlp/collector/trace/v1"
	commonpb "go.opentelemetry.io/proto/otlp/common/v1"
	resourcepb "go.opentelemetry.io/proto/otlp/resource/v1"
	tracepb "go.opentelemetry.io/proto/otlp/trace/v1"
	"google.golang.org/protobuf/encoding/protowire"
	"google.golang.org/protobuf/proto"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// The browser's door (the-browser-records-and-exports-its-own-spans): POST /v1/traces, a signed-in sender's spans
// cleaned and forwarded the server's own OTLP way. Every test forwards to a fake OTLP collector on 127.0.0.1 — never a
// real trace store, never a cloud account.

// senderToken is the one session token the fake check takes; it stands for the person senderIdentity names.
const senderToken = "session-of-ani"

func senderIdentity() *role_basev1.Identity {
	return &role_basev1.Identity{
		IdentityId:   7,
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
		Username:     "gudang-ani",
		Agent:        "web",
		AgentVersion: "1.4.0",
	}
}

// fakeSender is the token check the server hands the Receiver: senderToken is ani, anything else is refused.
func fakeSender(r *http.Request) (*role_basev1.Identity, error) {
	header := r.Header.Get("Authorization")
	if header == "" {
		return nil, errors.New("no token")
	}

	if header != "Bearer "+senderToken {
		return nil, errors.New("invalid token")
	}

	return senderIdentity(), nil
}

// receiveWorld is a Receiver behind a test server, forwarding (when configured) to a fake collector.
type receiveWorld struct {
	url       string
	collector *fakeCollector
}

// newReceiveWorld sets tracing up with cfg — its endpoint the fake collector's when forward is true, none otherwise.
func newReceiveWorld(t *testing.T, cfg Configuration, forward bool) *receiveWorld {
	t.Helper()

	keepGlobals(t)

	endpoint, transport, collector := startFakeCollector(t)

	cfg.SampleRatio = 1

	if forward {
		cfg.OtlpEndpoint = endpoint
	}

	tracing, err := Setup(context.Background(), cfg, withTransportCredentials(transport))
	if err != nil {
		t.Fatalf("Setup: %v", err)
	}

	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		_ = tracing.Shutdown(ctx)
	})

	server := httptest.NewServer(tracing.Receiver(fakeSender))
	t.Cleanup(server.Close)

	return &receiveWorld{url: server.URL + ReceivePath, collector: collector}
}

// post sends body as the browser's exporter does; token "" sends none.
func (w *receiveWorld) post(t *testing.T, contentType, token string, body io.Reader) (*http.Response, []byte) {
	t.Helper()

	req, err := http.NewRequest(http.MethodPost, w.url, body)
	if err != nil {
		t.Fatalf("NewRequest: %v", err)
	}

	req.Header.Set("Content-Type", contentType)

	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}

	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("POST %s: %v", ReceivePath, err)
	}

	defer func() { _ = res.Body.Close() }()

	answer, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatalf("read the answer: %v", err)
	}

	return res, answer
}

// postProto sends request as protobuf with the sender's token.
func (w *receiveWorld) postProto(t *testing.T, request *coltracepb.ExportTraceServiceRequest) (*http.Response, []byte) {
	t.Helper()

	return w.post(t, contentTypeProtobuf, senderToken, bytes.NewReader(marshal(t, request)))
}

// forwarded is the one export the collector received.
func (w *receiveWorld) forwarded(t *testing.T) *coltracepb.ExportTraceServiceRequest {
	t.Helper()

	requests := w.collector.receivedRequests()
	if len(requests) != 1 {
		t.Fatalf("the collector received %d exports, want 1", len(requests))
	}

	return requests[0]
}

func (w *receiveWorld) wantNothingForwarded(t *testing.T) {
	t.Helper()

	got := w.collector.receivedRequests()
	if len(got) != 0 {
		t.Fatalf("the collector received %d exports, want none", len(got))
	}
}

func marshal(t *testing.T, request *coltracepb.ExportTraceServiceRequest) []byte {
	t.Helper()

	body, err := proto.Marshal(request)
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}

	return body
}

func mustHex(t *testing.T, s string) []byte {
	t.Helper()

	raw, err := hex.DecodeString(s)
	if err != nil {
		t.Fatalf("hex %q: %v", s, err)
	}

	return raw
}

const (
	visitTraceID = "4bf92f3577b34da6a3ce929d0e0e4736"
	visitSpanID  = "00f067aa0ba902b7"
	callSpanID   = "b7ad6b7169203331"
)

func str(key, value string) *commonpb.KeyValue {
	return stringKeyValue(key, value)
}

func anyValue(key string, value *commonpb.AnyValue) *commonpb.KeyValue {
	return &commonpb.KeyValue{Key: key, Value: value}
}

func intValue(v int64) *commonpb.AnyValue {
	return &commonpb.AnyValue{Value: &commonpb.AnyValue_IntValue{IntValue: v}}
}

// browserVisit is what a browser could send for one page visit: the visit's root span with a click and an error on
// it, and one call made from it — each carrying what a browser span may, and what it may not.
func browserVisit(t *testing.T) *coltracepb.ExportTraceServiceRequest {
	t.Helper()

	traceID := mustHex(t, visitTraceID)
	start := uint64(time.Date(2026, 12, 10, 10, 2, 3, 0, time.UTC).UnixNano())

	visit := &tracepb.Span{
		TraceId:           traceID,
		SpanId:            mustHex(t, visitSpanID),
		Name:              "/orders/:id",
		Kind:              tracepb.Span_SPAN_KIND_INTERNAL,
		StartTimeUnixNano: start,
		EndTimeUnixNano:   start + uint64(90*time.Second),
		Attributes: []*commonpb.KeyValue{
			str("page.route", "/orders/:id"),
			str("page.param.id", "12"),
			str("url.full", "http://localhost:5174/orders/12?search=Budi%20Santoso#notes"),
			str("http.url", "http://localhost:5174/orders/12?search=Budi"),
			str("url.query", "search=Budi"),
			str("app.search", "Budi Santoso"),
			str("screen.text", "Budi Santoso, Jl. Merdeka 1"),
			// A forged identity: the browser claims to be root.
			str(AttrIdentityID, "1"),
			str(AttrIdentityUsername, "root"),
			str(AttrIdentityType, "IDENTITY_TYPE_GENERAL_USER"),
		},
		Events: []*tracepb.Span_Event{
			{
				TimeUnixNano: start + uint64(time.Second),
				Name:         "click",
				Attributes: []*commonpb.KeyValue{
					str(AttrClickTestID, "order-detail-print"),
					str("click.text", "Cetak resi Budi"),
				},
			},
			{
				TimeUnixNano: start + uint64(2*time.Second),
				Name:         "exception",
				Attributes: []*commonpb.KeyValue{
					str("exception.type", "TypeError"),
					str("exception.message", "x is undefined"),
					str("exception.stacktrace", "TypeError: x is undefined\n    at OrderDetail (OrderDetail.tsx:42:7)"),
				},
			},
		},
		Status: &tracepb.Status{},
	}

	call := &tracepb.Span{
		TraceId:           traceID,
		SpanId:            mustHex(t, callSpanID),
		ParentSpanId:      mustHex(t, visitSpanID),
		Name:              "warehouse.selling.v1.OrderService/OrderDetail?connect=v1&message=eyJpZCI6MTJ9",
		Kind:              tracepb.Span_SPAN_KIND_CLIENT,
		StartTimeUnixNano: start + uint64(time.Second),
		EndTimeUnixNano:   start + uint64(1500*time.Millisecond),
		Attributes: []*commonpb.KeyValue{
			str("page.route", "/orders/:id"),
			str("rpc.service", "warehouse.selling.v1.OrderService"),
			str("rpc.method", "OrderDetail"),
			str("rpc.connect_rpc.error_code", "internal"),
			anyValue("http.response.status_code", intValue(500)),
			// A page.param with no name, and one holding a map — neither is a path id.
			str("page.param.", "12"),
			anyValue("page.param.meta", &commonpb.AnyValue{Value: &commonpb.AnyValue_KvlistValue{
				KvlistValue: &commonpb.KeyValueList{Values: []*commonpb.KeyValue{str("search", "Budi")}},
			}}),
			anyValue("browser.brands", &commonpb.AnyValue{Value: &commonpb.AnyValue_ArrayValue{
				ArrayValue: &commonpb.ArrayValue{Values: []*commonpb.AnyValue{
					{Value: &commonpb.AnyValue_StringValue{StringValue: "Chromium 131"}},
				}},
			}}),
		},
		Links: []*tracepb.Span_Link{
			{
				TraceId:    traceID,
				SpanId:     mustHex(t, visitSpanID),
				Attributes: []*commonpb.KeyValue{str("page.route", "/orders/:id"), str("link.note", "Budi")},
			},
		},
		Status: &tracepb.Status{Code: tracepb.Status_STATUS_CODE_ERROR, Message: "internal: the server failed"},
	}

	return &coltracepb.ExportTraceServiceRequest{ResourceSpans: []*tracepb.ResourceSpans{{
		Resource: &resourcepb.Resource{Attributes: []*commonpb.KeyValue{
			// The browser claims the server's own service name — it is filed under the browser's.
			str("service.name", "app_development"),
			str("service.version", "2026.12.10-791641af"),
			str("browser.platform", "Windows"),
			anyValue("browser.mobile", &commonpb.AnyValue{Value: &commonpb.AnyValue_BoolValue{BoolValue: false}}),
			str("browser.language", "id-ID"),
			str(AttrIdentityID, "1"),
			str(projectIDAttribute, "someone-elses-project"),
		}},
		ScopeSpans: []*tracepb.ScopeSpans{{
			Scope: &commonpb.InstrumentationScope{
				Name:       "warehouse-web",
				Version:    "1",
				Attributes: []*commonpb.KeyValue{str("scope.note", "Budi")},
			},
			Spans: []*tracepb.Span{visit, call},
		}},
	}}}
}

// valueText is an attribute's value as text, whatever its kind.
func valueText(value *commonpb.AnyValue) string {
	switch v := value.GetValue().(type) {
	case *commonpb.AnyValue_StringValue:
		return v.StringValue
	case *commonpb.AnyValue_IntValue:
		return strconv.FormatInt(v.IntValue, 10)
	case *commonpb.AnyValue_BoolValue:
		return strconv.FormatBool(v.BoolValue)
	case *commonpb.AnyValue_ArrayValue:
		items := []string{}

		for _, item := range v.ArrayValue.GetValues() {
			items = append(items, valueText(item))
		}

		return "[" + strings.Join(items, ",") + "]"
	default:
		return "<" + value.String() + ">"
	}
}

// attrs maps the attributes by key, failing on a key written twice.
func attrs(t *testing.T, kvs []*commonpb.KeyValue) map[string]string {
	t.Helper()

	m := map[string]string{}

	for _, kv := range kvs {
		_, twice := m[kv.GetKey()]
		if twice {
			t.Errorf("attribute %s written twice: %v", kv.GetKey(), kvs)
		}

		m[kv.GetKey()] = valueText(kv.GetValue())
	}

	return m
}

func keys(m map[string]string) []string {
	out := make([]string, 0, len(m))

	for k := range m {
		out = append(out, k)
	}

	slices.Sort(out)

	return out
}

func onlySpans(t *testing.T, request *coltracepb.ExportTraceServiceRequest) (*resourcepb.Resource, *commonpb.InstrumentationScope, []*tracepb.Span) {
	t.Helper()

	resourceSpans := request.GetResourceSpans()
	if len(resourceSpans) != 1 || len(resourceSpans[0].GetScopeSpans()) != 1 {
		t.Fatalf("forwarded %d resources, want 1 with 1 scope: %v", len(resourceSpans), request)
	}

	scopeSpans := resourceSpans[0].GetScopeSpans()[0]

	return resourceSpans[0].GetResource(), scopeSpans.GetScope(), scopeSpans.GetSpans()
}

var wantIdentity = map[string]string{
	AttrIdentityID:           "7",
	AttrIdentityType:         "IDENTITY_TYPE_GENERAL_USER",
	AttrIdentityUsername:     "gudang-ani",
	AttrIdentityAgent:        "web",
	AttrIdentityAgentVersion: "1.4.0",
}

// A signed-in person's spans reach the trace store as sent — ids, parents, times, names, status — each carrying who
// sent them, from the token: the five identity fields the server's own spans carry.
func TestASignedInSendersSpansArriveStampedWithTheirIdentity(t *testing.T) {
	world := newReceiveWorld(t, Configuration{ServiceName: "app_development"}, true)

	res, answer := world.postProto(t, browserVisit(t))
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status %d (%s), want 200", res.StatusCode, answer)
	}

	if res.Header.Get("Content-Type") != contentTypeProtobuf {
		t.Errorf("Content-Type = %q, want %s", res.Header.Get("Content-Type"), contentTypeProtobuf)
	}

	response := &coltracepb.ExportTraceServiceResponse{}

	err := proto.Unmarshal(answer, response)
	if err != nil || response.GetPartialSuccess() != nil {
		t.Errorf("answer = %v (%v), want an OTLP success with nothing rejected", response, err)
	}

	resource, _, spans := onlySpans(t, world.forwarded(t))

	if got := attrs(t, resource.GetAttributes())["service.name"]; got != BrowserServiceName {
		t.Errorf("service.name = %q, want %s", got, BrowserServiceName)
	}

	if len(spans) != 2 {
		t.Fatalf("forwarded %d spans, want 2", len(spans))
	}

	sent := browserVisit(t).GetResourceSpans()[0].GetScopeSpans()[0].GetSpans()

	for i, span := range spans {
		if !bytes.Equal(span.GetTraceId(), sent[i].GetTraceId()) || !bytes.Equal(span.GetSpanId(), sent[i].GetSpanId()) ||
			!bytes.Equal(span.GetParentSpanId(), sent[i].GetParentSpanId()) {
			t.Errorf("span %d: ids %x/%x/%x, want the browser's %x/%x/%x", i, span.GetTraceId(), span.GetSpanId(),
				span.GetParentSpanId(), sent[i].GetTraceId(), sent[i].GetSpanId(), sent[i].GetParentSpanId())
		}

		if span.GetStartTimeUnixNano() != sent[i].GetStartTimeUnixNano() ||
			span.GetEndTimeUnixNano() != sent[i].GetEndTimeUnixNano() || span.GetKind() != sent[i].GetKind() {
			t.Errorf("span %d: times or kind changed", i)
		}

		got := attrs(t, span.GetAttributes())

		for key, want := range wantIdentity {
			if got[key] != want {
				t.Errorf("span %q: %s = %q, want %q (the token's)", span.GetName(), key, got[key], want)
			}
		}
	}

	if spans[1].GetStatus().GetCode() != tracepb.Status_STATUS_CODE_ERROR ||
		spans[1].GetStatus().GetMessage() != "internal: the server failed" {
		t.Errorf("the call's status = %v, want the error and its text kept", spans[1].GetStatus())
	}
}

// The browser cannot claim to be someone else: an identity it writes on a span or its resource is replaced by the
// token's, written once.
func TestAForgedIdentityIsOverwritten(t *testing.T) {
	world := newReceiveWorld(t, Configuration{}, true)

	res, answer := world.postProto(t, browserVisit(t))
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status %d (%s), want 200", res.StatusCode, answer)
	}

	resource, _, spans := onlySpans(t, world.forwarded(t))

	visit := attrs(t, spans[0].GetAttributes())
	if visit[AttrIdentityID] != "7" || visit[AttrIdentityUsername] != "gudang-ani" {
		t.Errorf("the visit's identity = %s/%s, want the token's 7/gudang-ani — the forged root stayed",
			visit[AttrIdentityID], visit[AttrIdentityUsername])
	}

	for key := range attrs(t, resource.GetAttributes()) {
		if strings.HasPrefix(key, "identity.") {
			t.Errorf("the resource kept the browser's %s", key)
		}
	}
}

// A browser span keeps only what the decision lets it carry: never a URL's query (an attribute, a span's or an event's
// name), never a key off the list (search text, screen text, a click's text), never a map value; the scope and the
// resource the same. What was dropped is counted on the span.
func TestAQueryAndAnUnknownAttributeAreDropped(t *testing.T) {
	world := newReceiveWorld(t, Configuration{}, true)

	// A field this proto does not know, written into a span and its resource's group — discarded, never carried on.
	unknown := protowire.AppendBytes(protowire.AppendTag(nil, 99, protowire.BytesType), []byte("Budi Santoso"))

	request := browserVisit(t)
	request.GetResourceSpans()[0].ProtoReflect().SetUnknown(unknown)
	request.GetResourceSpans()[0].GetScopeSpans()[0].GetSpans()[0].ProtoReflect().SetUnknown(unknown)

	res, answer := world.post(t, contentTypeProtobuf, senderToken, bytes.NewReader(marshal(t, request)))
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status %d (%s), want 200", res.StatusCode, answer)
	}

	forwarded := world.forwarded(t)

	resource, scope, spans := onlySpans(t, forwarded)

	if len(forwarded.GetResourceSpans()[0].ProtoReflect().GetUnknown()) != 0 ||
		len(spans[0].ProtoReflect().GetUnknown()) != 0 {
		t.Errorf("an unknown field was carried on")
	}

	visit := attrs(t, spans[0].GetAttributes())
	wantVisit := map[string]string{
		"page.route":    "/orders/:id",
		"page.param.id": "12",
		"url.full":      "http://localhost:5174/orders/12",
		"http.url":      "http://localhost:5174/orders/12",
	}

	for key, value := range wantIdentity {
		wantVisit[key] = value
	}

	if !mapsEqual(visit, wantVisit) {
		t.Errorf("the visit carries %v,\nwant %v", visit, wantVisit)
	}

	// url.query, app.search, screen.text and the three forged identity keys (written again from the token).
	if spans[0].GetDroppedAttributesCount() != 6 {
		t.Errorf("the visit's dropped_attributes_count = %d, want 6", spans[0].GetDroppedAttributesCount())
	}

	click := attrs(t, spans[0].GetEvents()[0].GetAttributes())
	if !mapsEqual(click, map[string]string{AttrClickTestID: "order-detail-print"}) ||
		spans[0].GetEvents()[0].GetDroppedAttributesCount() != 1 {
		t.Errorf("the click carries %v, want its test id alone (the text dropped and counted)", click)
	}

	exception := attrs(t, spans[0].GetEvents()[1].GetAttributes())
	if len(exception) != 3 || exception["exception.stacktrace"] == "" {
		t.Errorf("the error carries %v, want its type, message and stack", exception)
	}

	call := spans[1]
	if call.GetName() != "warehouse.selling.v1.OrderService/OrderDetail" {
		t.Errorf("the call's name = %q, want it without the query", call.GetName())
	}

	callAttrs := attrs(t, call.GetAttributes())
	for _, key := range []string{"page.param.", "page.param.meta"} {
		if _, kept := callAttrs[key]; kept {
			t.Errorf("the call kept %s", key)
		}
	}

	for _, key := range []string{"rpc.service", "rpc.method", "rpc.connect_rpc.error_code", "http.response.status_code"} {
		if callAttrs[key] == "" {
			t.Errorf("the call lost %s: %v", key, keys(callAttrs))
		}
	}

	if callAttrs["browser.brands"] != "[Chromium 131]" {
		t.Errorf("browser.brands = %q, want the list kept", callAttrs["browser.brands"])
	}

	link := attrs(t, call.GetLinks()[0].GetAttributes())
	if !mapsEqual(link, map[string]string{"page.route": "/orders/:id"}) {
		t.Errorf("the link carries %v, want page.route alone", link)
	}

	if len(scope.GetAttributes()) != 0 || scope.GetName() != "warehouse-web" {
		t.Errorf("the scope = %v, want its name and no attributes", scope)
	}

	gotResource := attrs(t, resource.GetAttributes())
	wantResource := map[string]string{
		"service.name":     BrowserServiceName,
		"service.version":  "2026.12.10-791641af",
		"browser.platform": "Windows",
		"browser.mobile":   "false",
	}

	if !mapsEqual(gotResource, wantResource) {
		t.Errorf("the resource carries %v,\nwant %v", gotResource, wantResource)
	}
}

func mapsEqual(a, b map[string]string) bool {
	if len(a) != len(b) {
		return false
	}

	for k, v := range a {
		if b[k] != v {
			return false
		}
	}

	return true
}

// San Warehouse Extension files its spans under its own service; a browser naming anything else — the server's own
// name included — is filed under the web app's.
func TestOnlyTheExtensionNamesItsOwnService(t *testing.T) {
	for _, tc := range []struct{ sent, want string }{
		{ExtensionServiceName, ExtensionServiceName},
		{BrowserServiceName, BrowserServiceName},
		{"app_development", BrowserServiceName},
		{"", BrowserServiceName},
	} {
		t.Run(tc.sent, func(t *testing.T) {
			world := newReceiveWorld(t, Configuration{}, true)

			request := browserVisit(t)
			request.GetResourceSpans()[0].Resource.Attributes = []*commonpb.KeyValue{str("service.name", tc.sent)}

			res, answer := world.postProto(t, request)
			if res.StatusCode != http.StatusOK {
				t.Fatalf("status %d (%s), want 200", res.StatusCode, answer)
			}

			resource, _, _ := onlySpans(t, world.forwarded(t))

			got := attrs(t, resource.GetAttributes())
			if !mapsEqual(got, map[string]string{"service.name": tc.want}) {
				t.Errorf("resource = %v, want service.name %s alone", got, tc.want)
			}
		})
	}
}

// No token, or one that is not valid: refused (401) before anything is read, and nothing reaches the trace store.
func TestNoTokenOrABadTokenIsRefusedAndNothingForwarded(t *testing.T) {
	world := newReceiveWorld(t, Configuration{}, true)

	for _, token := range []string{"", "forged-token"} {
		res, answer := world.post(t, contentTypeProtobuf, token, bytes.NewReader(marshal(t, browserVisit(t))))
		if res.StatusCode != http.StatusUnauthorized {
			t.Errorf("token %q: status %d (%s), want 401", token, res.StatusCode, answer)
		}
	}

	world.wantNothingForwarded(t)

	// The same spans with the right token do arrive — the refusals above were the token's, not the collector's.
	res, answer := world.postProto(t, browserVisit(t))
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status %d (%s), want 200", res.StatusCode, answer)
	}

	world.forwarded(t)
}

// A request over MaxReceiveBytes is refused whole (413) — with its length declared or streamed without one — and
// nothing of it is forwarded; one just under it goes through.
func TestAnOversizeRequestIsRefusedWhole(t *testing.T) {
	world := newReceiveWorld(t, Configuration{}, true)

	sized := func(size int) []byte {
		request := browserVisit(t)
		span := request.GetResourceSpans()[0].GetScopeSpans()[0].GetSpans()[0]
		span.Events[1].Attributes[2] = str("exception.stacktrace", "")

		filler := size - len(marshal(t, request)) - 8
		span.Events[1].Attributes[2] = str("exception.stacktrace", strings.Repeat("a", filler))

		return marshal(t, request)
	}

	over := sized(MaxReceiveBytes + 1024)

	res, answer := world.post(t, contentTypeProtobuf, senderToken, bytes.NewReader(over))
	if res.StatusCode != http.StatusRequestEntityTooLarge {
		t.Errorf("declared length %d: status %d (%s), want 413", len(over), res.StatusCode, answer)
	}

	// A plain io.Reader: the client streams it with no Content-Length.
	res, answer = world.post(t, contentTypeProtobuf, senderToken, io.MultiReader(bytes.NewReader(over)))
	if res.StatusCode != http.StatusRequestEntityTooLarge {
		t.Errorf("streamed: status %d (%s), want 413", res.StatusCode, answer)
	}

	world.wantNothingForwarded(t)

	under := sized(MaxReceiveBytes - 1024)
	if len(under) > MaxReceiveBytes {
		t.Fatalf("the under-cap body is %d bytes", len(under))
	}

	res, answer = world.post(t, contentTypeProtobuf, senderToken, bytes.NewReader(under))
	if res.StatusCode != http.StatusOK {
		t.Fatalf("%d bytes: status %d (%s), want 200", len(under), res.StatusCode, answer)
	}

	world.forwarded(t)
}

// With no endpoint configured (tracing off — the e2e's servers, a bare go run) the spans are accepted and dropped:
// the browser gets OTLP's success, nothing is sent anywhere, and nothing fails.
func TestNoEndpointAcceptsAndDropsTheSpans(t *testing.T) {
	world := newReceiveWorld(t, Configuration{}, false)

	res, answer := world.postProto(t, browserVisit(t))
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status %d (%s), want 200", res.StatusCode, answer)
	}

	response := &coltracepb.ExportTraceServiceResponse{}

	err := proto.Unmarshal(answer, response)
	if err != nil || response.GetPartialSuccess() != nil {
		t.Errorf("answer = %v (%v), want a plain success", response, err)
	}

	res, answer = world.post(t, contentTypeJSON, senderToken, strings.NewReader(`{"resourceSpans":[]}`))
	if res.StatusCode != http.StatusOK || string(answer) != "{}" || res.Header.Get("Content-Type") != contentTypeJSON {
		t.Errorf("JSON: %d %q %q, want 200 {} in JSON", res.StatusCode, answer, res.Header.Get("Content-Type"))
	}

	// The token is still checked: tracing off is no open door.
	res, _ = world.post(t, contentTypeProtobuf, "", bytes.NewReader(marshal(t, browserVisit(t))))
	if res.StatusCode != http.StatusUnauthorized {
		t.Errorf("no token: status %d, want 401", res.StatusCode)
	}

	world.wantNothingForwarded(t)
}

// browserJSON is a page visit as the OpenTelemetry web SDK's JSON exporter writes it: hex ids, nanoseconds as text,
// enums as numbers.
const browserJSON = `{"resourceSpans":[{"resource":{"attributes":[` +
	`{"key":"service.name","value":{"stringValue":"app_web"}}]},` +
	`"scopeSpans":[{"scope":{"name":"warehouse-web"},"spans":[` +
	`{"traceId":"` + visitTraceID + `","spanId":"` + callSpanID + `","parentSpanId":"` + visitSpanID + `",` +
	`"name":"warehouse.selling.v1.OrderService/OrderDetail","kind":3,` +
	`"startTimeUnixNano":"1796893323123456789","endTimeUnixNano":1796893323623456789,` +
	`"attributes":[{"key":"page.route","value":{"stringValue":"/orders/:id"}},` +
	`{"key":"http.response.status_code","value":{"intValue":200}}],` +
	`"links":[{"traceId":"` + visitTraceID + `","spanId":"` + visitSpanID + `"}],` +
	`"status":{"code":0}}]}]}]}`

// The web SDK's JSON arrives with its ids read as hex (OTLP/JSON's rule) and its nanoseconds digit for digit.
func TestTheBrowsersJSONArrivesWithItsHexIDs(t *testing.T) {
	world := newReceiveWorld(t, Configuration{}, true)

	res, answer := world.post(t, contentTypeJSON+"; charset=utf-8", senderToken, strings.NewReader(browserJSON))
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status %d (%s), want 200", res.StatusCode, answer)
	}

	if string(answer) != "{}" {
		t.Errorf("answer = %q, want {}", answer)
	}

	_, _, spans := onlySpans(t, world.forwarded(t))
	if len(spans) != 1 {
		t.Fatalf("forwarded %d spans, want 1", len(spans))
	}

	span := spans[0]

	if hex.EncodeToString(span.GetTraceId()) != visitTraceID || hex.EncodeToString(span.GetSpanId()) != callSpanID ||
		hex.EncodeToString(span.GetParentSpanId()) != visitSpanID {
		t.Errorf("ids %x/%x/%x, want the browser's hex read as bytes", span.GetTraceId(), span.GetSpanId(),
			span.GetParentSpanId())
	}

	link := span.GetLinks()[0]
	if hex.EncodeToString(link.GetTraceId()) != visitTraceID || hex.EncodeToString(link.GetSpanId()) != visitSpanID {
		t.Errorf("the link's ids %x/%x, want the browser's", link.GetTraceId(), link.GetSpanId())
	}

	if span.GetStartTimeUnixNano() != 1796893323123456789 || span.GetEndTimeUnixNano() != 1796893323623456789 {
		t.Errorf("times %d–%d, want them digit for digit", span.GetStartTimeUnixNano(), span.GetEndTimeUnixNano())
	}

	if span.GetKind() != tracepb.Span_SPAN_KIND_CLIENT {
		t.Errorf("kind = %v, want CLIENT", span.GetKind())
	}

	if attrs(t, span.GetAttributes())[AttrIdentityID] != "7" {
		t.Errorf("the JSON span carries no identity: %v", span.GetAttributes())
	}
}

// What the door cannot read is refused with OTLP/HTTP's codes, and nothing is forwarded: another method, another
// media type, a compressed body, a body that is not OTLP, OTLP/JSON with an id that is not hex.
func TestTheReceiverRefusesWhatItCannotRead(t *testing.T) {
	world := newReceiveWorld(t, Configuration{}, true)

	res, err := http.Get(world.url)
	if err != nil {
		t.Fatalf("GET: %v", err)
	}

	_ = res.Body.Close()

	if res.StatusCode != http.StatusMethodNotAllowed || res.Header.Get("Allow") != http.MethodPost {
		t.Errorf("GET: %d, Allow %q — want 405, POST", res.StatusCode, res.Header.Get("Allow"))
	}

	for _, tc := range []struct {
		name, contentType, body string
		want                    int
	}{
		{"text", "text/plain", "spans", http.StatusUnsupportedMediaType},
		{"no media type", "", "spans", http.StatusUnsupportedMediaType},
		{"not protobuf", contentTypeProtobuf, "\xff\xff\xff", http.StatusBadRequest},
		{"not JSON", contentTypeJSON, "{", http.StatusBadRequest},
		{"more after the JSON", contentTypeJSON, `{"resourceSpans":[]} {}`, http.StatusBadRequest},
		{"an id not hex", contentTypeJSON, strings.Replace(browserJSON, visitTraceID, "not-hex", 1), http.StatusBadRequest},
	} {
		res, answer := world.post(t, tc.contentType, senderToken, strings.NewReader(tc.body))
		if res.StatusCode != tc.want {
			t.Errorf("%s: status %d (%s), want %d", tc.name, res.StatusCode, answer, tc.want)
		}
	}

	req, err := http.NewRequest(http.MethodPost, world.url, bytes.NewReader(marshal(t, browserVisit(t))))
	if err != nil {
		t.Fatalf("NewRequest: %v", err)
	}

	req.Header.Set("Content-Type", contentTypeProtobuf)
	req.Header.Set("Content-Encoding", "gzip")
	req.Header.Set("Authorization", "Bearer "+senderToken)

	res, err = http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("POST gzip: %v", err)
	}

	_ = res.Body.Close()

	if res.StatusCode != http.StatusUnsupportedMediaType {
		t.Errorf("gzip: status %d, want 415", res.StatusCode)
	}

	world.wantNothingForwarded(t)
}

// A trace store that is down fails no request: the browser hears OTLP's success with the spans counted as rejected
// (so it does not send them again), within the forward's time limit.
func TestATraceStoreThatIsDownFailsNoRequest(t *testing.T) {
	keepGlobals(t)

	saved := forwardTimeout
	forwardTimeout = 300 * time.Millisecond

	t.Cleanup(func() { forwardTimeout = saved })

	tracing, err := Setup(context.Background(), Configuration{OtlpEndpoint: "http://127.0.0.1:1", SampleRatio: 1})
	if err != nil {
		t.Fatalf("Setup: %v", err)
	}

	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), time.Second)
		defer cancel()

		_ = tracing.Shutdown(ctx)
	})

	server := httptest.NewServer(tracing.Receiver(fakeSender))
	t.Cleanup(server.Close)

	world := &receiveWorld{url: server.URL + ReceivePath}

	started := time.Now()

	res, answer := world.postProto(t, browserVisit(t))
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status %d (%s), want 200", res.StatusCode, answer)
	}

	if elapsed := time.Since(started); elapsed > 3*time.Second {
		t.Errorf("the request took %s, want it bounded by the forward's limit", elapsed)
	}

	response := &coltracepb.ExportTraceServiceResponse{}

	err = proto.Unmarshal(answer, response)
	if err != nil || response.GetPartialSuccess().GetRejectedSpans() != 2 {
		t.Errorf("answer = %v (%v), want both spans counted as rejected", response, err)
	}
}

// Deployed, the browser's spans go to Google Cloud Trace exactly as the server's do: signed with the service's own
// account (#346's credentials) and filed under the deploy's project — the project the browser named is not taken.
func TestGoogleCredentialsSignTheBrowsersSpansToo(t *testing.T) {
	fakeGoogleAccount(t, "account-project")

	world := newReceiveWorld(t, Configuration{
		ServiceName: "app_development",
		Credentials: CredentialsGoogle,
		ProjectID:   "deploy-project",
	}, true)

	res, answer := world.postProto(t, browserVisit(t))
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status %d (%s), want 200", res.StatusCode, answer)
	}

	exports := world.collector.received()
	if len(exports) != 1 {
		t.Fatalf("the collector received %d exports, want 1", len(exports))
	}

	if !slices.Equal(exports[0].authorization, []string{"Bearer " + fakeToken}) {
		t.Errorf("authorization = %q, want the service account's bearer token", exports[0].authorization)
	}

	if exports[0].resource[projectIDAttribute] != "deploy-project" {
		t.Errorf("%s = %q, want deploy-project", projectIDAttribute, exports[0].resource[projectIDAttribute])
	}

	if exports[0].resource["service.name"] != BrowserServiceName {
		t.Errorf("service.name = %q, want %s", exports[0].resource["service.name"], BrowserServiceName)
	}
}

// The browser's spans reach a real Jaeger 2.x through the door, under the web app's service, in the browser's own
// trace. Like TestASpanReachesJaeger it needs the local Jaeger, so it is skipped unless pointed at one:
//
//	SAN_TRACING_OTLP=http://localhost:4317 SAN_TRACING_JAEGER_UI=http://localhost:16686 go test ./backend/pkgs/san_tracing/
func TestABrowsersSpanReachesJaeger(t *testing.T) {
	endpoint := os.Getenv("SAN_TRACING_OTLP")
	ui := os.Getenv("SAN_TRACING_JAEGER_UI")

	if endpoint == "" || ui == "" {
		t.Skip("no Jaeger given — set SAN_TRACING_OTLP and SAN_TRACING_JAEGER_UI")
	}

	keepGlobals(t)

	tracing, err := Setup(context.Background(), Configuration{OtlpEndpoint: endpoint, SampleRatio: 1})
	if err != nil {
		t.Fatalf("Setup: %v", err)
	}

	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		_ = tracing.Shutdown(ctx)
	})

	server := httptest.NewServer(tracing.Receiver(fakeSender))
	t.Cleanup(server.Close)

	traceID := make([]byte, 16)

	_, err = rand.Read(traceID)
	if err != nil {
		t.Fatalf("trace id: %v", err)
	}

	name := fmt.Sprintf("/orders/:id visit %d", time.Now().UnixNano())

	request := browserVisit(t)
	spans := request.GetResourceSpans()[0].GetScopeSpans()[0].GetSpans()
	spans[0].Name = name

	for _, span := range spans {
		span.TraceId = traceID
	}

	world := &receiveWorld{url: server.URL + ReceivePath}

	res, answer := world.postProto(t, request)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("status %d (%s), want 200", res.StatusCode, answer)
	}

	response := &coltracepb.ExportTraceServiceResponse{}

	err = proto.Unmarshal(answer, response)
	if err != nil || response.GetPartialSuccess() != nil {
		t.Fatalf("answer = %v (%v) — Jaeger did not take the spans", response, err)
	}

	var found []string

	for range 20 {
		found = jaegerTrace(t, ui, hex.EncodeToString(traceID))
		if len(found) >= 2 {
			break
		}

		time.Sleep(250 * time.Millisecond)
	}

	want := []string{
		BrowserServiceName + "/" + name,
		BrowserServiceName + "/warehouse.selling.v1.OrderService/OrderDetail",
	}

	for _, span := range want {
		if !slices.Contains(found, span) {
			t.Errorf("Jaeger's trace %x holds %v, want %q", traceID, found, span)
		}
	}
}
