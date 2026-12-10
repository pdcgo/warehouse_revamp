package san_tracing

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net/http"
	"strings"
	"time"

	"go.opentelemetry.io/otel/attribute"
	coltracepb "go.opentelemetry.io/proto/otlp/collector/trace/v1"
	commonpb "go.opentelemetry.io/proto/otlp/common/v1"
	resourcepb "go.opentelemetry.io/proto/otlp/resource/v1"
	tracepb "go.opentelemetry.io/proto/otlp/trace/v1"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// The browser records spans of its own — page loads, navigations, each call as the person waited for it, browser
// errors, clicks — and sends them here (the-browser-records-and-exports-its-own-spans). The Receiver is that door:
// OTLP/HTTP, protobuf or JSON, the standard /v1/traces path, so the OpenTelemetry web SDK's exporter needs nothing but
// the server's address. It
//
//   - refuses a request without a valid session token (401) — nothing is read or forwarded;
//   - writes the sender's identity, from the token, onto every span it received, over any the browser sent;
//   - keeps only what a browser span may carry (browserKeys): the page's route pattern and its path ids, the call's
//     name, status and error text, an error's message and stack, the browser, the device kind, the build version, the
//     clicked element's test id — never a URL's query, a body or what is on the screen;
//   - refuses a request over MaxReceiveBytes (413), whole;
//   - forwards the rest through the server's OWN OTLP path: the endpoint, TLS and credentials the server's exporter
//     was set up with — Jaeger locally, Google Cloud Trace deployed. No endpoint configured = accepted and dropped.

// ReceivePath is OTLP/HTTP's traces path, where the browser's exporter posts its spans.
const ReceivePath = "/v1/traces"

// MaxReceiveBytes caps one request's body. ⚠ The build's figure: 1 MiB holds the web SDK's largest batch (512 spans
// of about 1 KiB in protobuf, or half as many in JSON); a request over it is refused whole, with nothing forwarded.
const MaxReceiveBytes = 1 << 20

// The service names a browser's spans are filed under in Jaeger / Cloud Trace — ⚠ the build's: the web app's by
// default, San Warehouse Extension's when its spans name it. Nothing else a browser names is taken: it cannot file its
// spans under the server's own name.
const (
	BrowserServiceName   = "app_web"
	ExtensionServiceName = "app_extension"
)

// AttrClickTestID is the click event's one attribute: the data-testid of the clicked element (or its nearest parent
// with one) — never the element's text.
const AttrClickTestID = "click.test_id"

// forwardTimeout bounds one request's forward, so a Jaeger that is down holds the browser's request a few seconds at
// most (its spans are then dropped and logged, as the server's own are). A var so a test can shorten it.
var forwardTimeout = 5 * time.Second

const (
	contentTypeProtobuf = "application/x-protobuf"
	contentTypeJSON     = "application/json"
	serviceNameKey      = "service.name"
)

// browserKeys are the attribute keys a browser span (and its resource, events, links and scope) may carry — the
// decision's point 3: what a server span may, nothing more. Any other key is dropped and counted in the span's
// dropped_attributes_count. ⚠ The list's exact keys are the build's: the OpenTelemetry semantic conventions' names.
var browserKeys = map[string]bool{
	// The page, as its route pattern (/orders/:id); its path ids are page.param.<name> (browserKeyPrefixes).
	"page.route": true,

	// The call: its name, its status and its error text, as on the server's span of the same call.
	"rpc.system":                   true,
	"rpc.service":                  true,
	"rpc.method":                   true,
	"rpc.connect_rpc.error_code":   true,
	"rpc.connect_rpc.status_code":  true,
	"rpc.grpc.status_code":         true,
	"http.method":                  true,
	"http.request.method":          true,
	"http.status_code":             true,
	"http.response.status_code":    true,
	"http.status_text":             true,
	"http.scheme":                  true,
	"url.scheme":                   true,
	"http.host":                    true,
	"server.address":               true,
	"server.port":                  true,
	"net.peer.name":                true,
	"net.peer.port":                true,
	"error.type":                   true,
	"message.type":                 true,
	"message.id":                   true,
	"message.uncompressed_size":    true,
	"http.response_content_length": true,

	// URLs — kept with the query and the fragment cut off (urlKeys).
	"http.url":    true,
	"url.full":    true,
	"http.target": true,
	"url.path":    true,

	// A browser error: its message and its stack (the `exception` event's conventions).
	"exception.type":       true,
	"exception.message":    true,
	"exception.stacktrace": true,
	"exception.escaped":    true,

	// The browser, the device kind (browser.mobile: a phone or not) and the app's build version.
	"browser.brands":      true,
	"browser.platform":    true,
	"browser.mobile":      true,
	"user_agent.original": true,
	"http.user_agent":     true,
	"service.version":     true,

	// A click: the clicked element's test id.
	AttrClickTestID: true,
}

// browserKeyPrefixes are key families a browser span may carry: one tag per id in the page's path.
var browserKeyPrefixes = []string{"page.param."}

// urlKeys hold a URL: kept without its query or fragment — the filters and search text a query carries never are.
var urlKeys = map[string]bool{"http.url": true, "url.full": true, "http.target": true, "url.path": true}

// Authenticate answers who sent a request of browser spans, from its session token — or an error when it carries no
// token, or one that is not valid. app_development's checks the token as every RPC's is checked.
type Authenticate func(r *http.Request) (*role_basev1.Identity, error)

// Receiver is the browser's door, POST ReceivePath: it checks the sender, cleans the spans and forwards them where
// the server's own spans go.
func (t *Tracing) Receiver(authenticate Authenticate) http.Handler {
	return &receiver{tracing: t, authenticate: authenticate}
}

type receiver struct {
	tracing      *Tracing
	authenticate Authenticate
}

var (
	errTooLarge  = fmt.Errorf("the spans are over %d bytes — send them in smaller batches", MaxReceiveBytes)
	errMediaType = errors.New("send OTLP spans as " + contentTypeProtobuf + " or " + contentTypeJSON)
	errNoSender  = errors.New("no signed-in sender")
)

func (rc *receiver) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		http.Error(w, "only POST", http.StatusMethodNotAllowed)

		return
	}

	// The token FIRST: a request without a valid one is refused before a byte of it is read.
	identity, err := rc.authenticate(r)
	if err == nil && identity == nil {
		err = errNoSender
	}

	if err != nil {
		http.Error(w, "sign in first: "+err.Error(), http.StatusUnauthorized)

		return
	}

	isJSON, err := requestFormat(r)
	if err != nil {
		http.Error(w, err.Error(), http.StatusUnsupportedMediaType)

		return
	}

	body, err := readBody(w, r)
	if errors.Is(err, errTooLarge) {
		http.Error(w, err.Error(), http.StatusRequestEntityTooLarge)

		return
	}

	if err != nil {
		http.Error(w, "the spans could not be read: "+err.Error(), http.StatusBadRequest)

		return
	}

	request, err := decodeRequest(body, isJSON)
	if err != nil {
		http.Error(w, "the spans are not OTLP: "+err.Error(), http.StatusBadRequest)

		return
	}

	spans := rc.tracing.clean(request, identity)

	response := &coltracepb.ExportTraceServiceResponse{}

	// No endpoint (tracing off): accepted and dropped, as the server's own spans are — nothing fails.
	if rc.tracing.forward != nil && spans > 0 {
		// Not the request's own context: a tab closing ends the request, and its last spans still go.
		ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), forwardTimeout)
		defer cancel()

		err = rc.tracing.forward.UploadTraces(ctx, request.GetResourceSpans())
		if err != nil {
			log.Printf("tracing: %d browser spans were not forwarded: %v", spans, err)

			response.PartialSuccess = &coltracepb.ExportTracePartialSuccess{
				RejectedSpans: int64(spans),
				ErrorMessage:  "the trace store did not take them",
			}
		}
	}

	writeResponse(w, response, isJSON)
}

// requestFormat is whether the body is OTLP's JSON (true) or its protobuf (false). A compressed body is refused: the
// browser's exporter sends it plain, and an inflated body would slip past MaxReceiveBytes.
func requestFormat(r *http.Request) (bool, error) {
	encoding := r.Header.Get("Content-Encoding")
	if encoding != "" && !strings.EqualFold(encoding, "identity") {
		return false, fmt.Errorf("a %q body is not read here — send the spans uncompressed", encoding)
	}

	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil {
		return false, errMediaType
	}

	switch mediaType {
	case contentTypeProtobuf:
		return false, nil
	case contentTypeJSON:
		return true, nil
	default:
		return false, errMediaType
	}
}

// readBody reads at most MaxReceiveBytes: past it the read stops and the request is refused whole, whether it declared
// its length or not.
func readBody(w http.ResponseWriter, r *http.Request) ([]byte, error) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, MaxReceiveBytes))
	if err != nil {
		var tooLarge *http.MaxBytesError

		if errors.As(err, &tooLarge) {
			return nil, errTooLarge
		}

		return nil, err
	}

	return body, nil
}

// decodeRequest reads an OTLP ExportTraceServiceRequest. Unknown fields are discarded, never carried on.
func decodeRequest(body []byte, isJSON bool) (*coltracepb.ExportTraceServiceRequest, error) {
	request := &coltracepb.ExportTraceServiceRequest{}

	if !isJSON {
		err := proto.UnmarshalOptions{DiscardUnknown: true}.Unmarshal(body, request)
		if err != nil {
			return nil, err
		}

		return request, nil
	}

	converted, err := otlpJSONToProtoJSON(body)
	if err != nil {
		return nil, err
	}

	err = protojson.UnmarshalOptions{DiscardUnknown: true}.Unmarshal(converted, request)
	if err != nil {
		return nil, err
	}

	return request, nil
}

// otlpJSONToProtoJSON rewrites OTLP/JSON's one exception to the protobuf JSON mapping: a span's and a link's trace and
// span ids are written in hex, where protojson reads bytes as base64. Numbers are kept digit for digit (UseNumber):
// a timestamp in nanoseconds does not fit a float.
func otlpJSONToProtoJSON(body []byte) ([]byte, error) {
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.UseNumber()

	var root map[string]any

	err := decoder.Decode(&root)
	if err != nil {
		return nil, err
	}

	_, err = decoder.Token()
	if !errors.Is(err, io.EOF) {
		return nil, errors.New("more after the JSON object")
	}

	for _, resourceSpans := range children(root, "resourceSpans", "resource_spans") {
		for _, scopeSpans := range children(resourceSpans, "scopeSpans", "scope_spans") {
			for _, span := range children(scopeSpans, "spans") {
				err = hexIDsToBase64(span, "traceId", "trace_id", "spanId", "span_id", "parentSpanId", "parent_span_id")
				if err != nil {
					return nil, err
				}

				for _, link := range children(span, "links") {
					err = hexIDsToBase64(link, "traceId", "trace_id", "spanId", "span_id")
					if err != nil {
						return nil, err
					}
				}
			}
		}
	}

	return json.Marshal(root)
}

// children are the objects in parent's array fields named keys (OTLP/JSON's lowerCamelCase or the proto's names).
// Anything of another shape is left where it is, for protojson to refuse.
func children(parent map[string]any, keys ...string) []map[string]any {
	var found []map[string]any

	for _, key := range keys {
		items, _ := parent[key].([]any)

		for _, item := range items {
			child, ok := item.(map[string]any)
			if ok {
				found = append(found, child)
			}
		}
	}

	return found
}

func hexIDsToBase64(object map[string]any, keys ...string) error {
	for _, key := range keys {
		value, ok := object[key].(string)
		if !ok || value == "" {
			continue
		}

		raw, err := hex.DecodeString(value)
		if err != nil {
			return fmt.Errorf("%s %q is not hex", key, value)
		}

		object[key] = base64.StdEncoding.EncodeToString(raw)
	}

	return nil
}

// clean makes the request what a browser may send, in place, and answers how many spans it holds: every resource is
// the browser's service with only browserKeys, every span, event, link and scope keeps only browserKeys (URLs without
// their query), a span's and an event's name lose any query, and every span carries the sender's identity — the
// token's, over whatever the browser wrote.
func (t *Tracing) clean(request *coltracepb.ExportTraceServiceRequest, identity *role_basev1.Identity) int {
	identityAttrs := IdentityAttributes(identity)
	spans := 0

	for _, resourceSpans := range request.GetResourceSpans() {
		resourceSpans.Resource = t.browserResource(resourceSpans.GetResource())

		for _, scopeSpans := range resourceSpans.GetScopeSpans() {
			scope := scopeSpans.GetScope()
			if scope != nil {
				var dropped uint32

				scope.Attributes, dropped = keepBrowserKeys(scope.GetAttributes())
				scope.DroppedAttributesCount += dropped
			}

			for _, span := range scopeSpans.GetSpans() {
				cleanSpan(span, identityAttrs)

				spans++
			}
		}
	}

	return spans
}

// browserResource is the resource a browser's spans are filed under: its service (BrowserServiceName unless it named
// ExtensionServiceName), the browserKeys it sent, and — deployed — the project Google's endpoint files spans under.
func (t *Tracing) browserResource(sent *resourcepb.Resource) *resourcepb.Resource {
	serviceName := BrowserServiceName

	for _, kv := range sent.GetAttributes() {
		if kv.GetKey() == serviceNameKey && kv.GetValue().GetStringValue() == ExtensionServiceName {
			serviceName = ExtensionServiceName
		}
	}

	kept, dropped := keepBrowserKeys(withoutKey(sent.GetAttributes(), serviceNameKey))

	attrs := append([]*commonpb.KeyValue{stringKeyValue(serviceNameKey, serviceName)}, kept...)

	if t.projectID != "" {
		attrs = append(attrs, stringKeyValue(projectIDAttribute, t.projectID))
	}

	return &resourcepb.Resource{
		Attributes:             attrs,
		DroppedAttributesCount: sent.GetDroppedAttributesCount() + dropped,
	}
}

func cleanSpan(span *tracepb.Span, identityAttrs []attribute.KeyValue) {
	span.Name = withoutQuery(span.GetName())

	// The browser's own identity.* tags are dropped with every other unknown key; the token's are written after.
	kept, dropped := keepBrowserKeys(span.GetAttributes())
	span.Attributes = append(kept, otlpKeyValues(identityAttrs)...)
	span.DroppedAttributesCount += dropped

	for _, event := range span.GetEvents() {
		event.Name = withoutQuery(event.GetName())
		event.Attributes, dropped = keepBrowserKeys(event.GetAttributes())
		event.DroppedAttributesCount += dropped
	}

	for _, link := range span.GetLinks() {
		link.Attributes, dropped = keepBrowserKeys(link.GetAttributes())
		link.DroppedAttributesCount += dropped
	}
}

// keepBrowserKeys keeps the attributes a browser span may carry — a browserKeys key holding a plain value (text, a
// number, a flag, or a list of them) — with any URL's query cut, and counts the rest.
func keepBrowserKeys(attrs []*commonpb.KeyValue) ([]*commonpb.KeyValue, uint32) {
	kept := make([]*commonpb.KeyValue, 0, len(attrs))

	var dropped uint32

	for _, kv := range attrs {
		if !isBrowserKey(kv.GetKey()) || !isPlainValue(kv.GetValue()) {
			dropped++

			continue
		}

		if urlKeys[kv.GetKey()] {
			kv = stringKeyValue(kv.GetKey(), withoutURLQuery(kv.GetValue().GetStringValue()))
		}

		kept = append(kept, kv)
	}

	return kept, dropped
}

func isBrowserKey(key string) bool {
	if browserKeys[key] {
		return true
	}

	for _, prefix := range browserKeyPrefixes {
		if strings.HasPrefix(key, prefix) && len(key) > len(prefix) {
			return true
		}
	}

	return false
}

// isPlainValue is a value with no structure to hide anything in: text, a number, a flag, or a list of those. A map
// (kvlist) or raw bytes is not.
func isPlainValue(value *commonpb.AnyValue) bool {
	array, isArray := value.GetValue().(*commonpb.AnyValue_ArrayValue)
	if !isArray {
		return isScalar(value)
	}

	for _, item := range array.ArrayValue.GetValues() {
		if !isScalar(item) {
			return false
		}
	}

	return true
}

func isScalar(value *commonpb.AnyValue) bool {
	switch value.GetValue().(type) {
	case *commonpb.AnyValue_StringValue, *commonpb.AnyValue_BoolValue, *commonpb.AnyValue_IntValue,
		*commonpb.AnyValue_DoubleValue:
		return true
	default:
		return false
	}
}

// withoutURLQuery cuts a URL's query and fragment: https://host/orders/12?search=Budi#tab → https://host/orders/12.
func withoutURLQuery(u string) string {
	cut := strings.IndexAny(u, "?#")
	if cut < 0 {
		return u
	}

	return u[:cut]
}

// withoutQuery cuts a name at its query: a span named "GET /orders?search=Budi" is "GET /orders".
func withoutQuery(name string) string {
	before, _, _ := strings.Cut(name, "?")

	return before
}

func withoutKey(attrs []*commonpb.KeyValue, key string) []*commonpb.KeyValue {
	kept := make([]*commonpb.KeyValue, 0, len(attrs))

	for _, kv := range attrs {
		if kv.GetKey() != key {
			kept = append(kept, kv)
		}
	}

	return kept
}

func stringKeyValue(key, value string) *commonpb.KeyValue {
	return &commonpb.KeyValue{
		Key:   key,
		Value: &commonpb.AnyValue{Value: &commonpb.AnyValue_StringValue{StringValue: value}},
	}
}

// otlpKeyValues is IdentityAttributes on the wire — every identity field is text.
func otlpKeyValues(attrs []attribute.KeyValue) []*commonpb.KeyValue {
	values := make([]*commonpb.KeyValue, 0, len(attrs))

	for _, kv := range attrs {
		values = append(values, stringKeyValue(string(kv.Key), kv.Value.Emit()))
	}

	return values
}

// writeResponse answers in the request's own format, as OTLP/HTTP asks.
func writeResponse(w http.ResponseWriter, response *coltracepb.ExportTraceServiceResponse, isJSON bool) {
	var (
		body []byte
		err  error
	)

	contentType := contentTypeProtobuf

	if isJSON {
		contentType = contentTypeJSON
		body, err = protojson.Marshal(response)
	} else {
		body, err = proto.Marshal(response)
	}

	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)

		return
	}

	w.Header().Set("Content-Type", contentType)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(body)
}
