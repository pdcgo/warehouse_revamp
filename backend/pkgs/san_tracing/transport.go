package san_tracing

import (
	"net/http"

	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/propagation"
)

// Transport carries the trace from one service's call to another's: it writes the call's trace context
// (`traceparent`, and `baggage` when there is any) into the request headers, so the called service's RPC span joins
// the caller's trace instead of starting its own. The services call each other over Connect at INTERNAL_BASE_URL, so
// without it a trace would stop at the first service-to-service hop.
//
// It adds no span and records nothing — not the URL, not a header, not the body; the called service's handler span
// (HandlerInterceptor) is the record of the call. A request whose ctx carries no trace goes out unchanged.
func Transport(base http.RoundTripper) http.RoundTripper {
	if base == nil {
		base = http.DefaultTransport
	}

	return propagatingTransport{base: base}
}

type propagatingTransport struct {
	base http.RoundTripper
}

func (p propagatingTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	// A RoundTripper must not change the request it is handed — the caller may reuse it — so the headers are written
	// on a copy.
	outgoing := req.Clone(req.Context())

	otel.GetTextMapPropagator().Inject(outgoing.Context(), propagation.HeaderCarrier(outgoing.Header))

	return p.base.RoundTrip(outgoing)
}
