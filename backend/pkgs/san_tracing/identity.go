package san_tracing

import (
	"context"
	"strconv"

	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/trace"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// The keys a caller's identity is written under on a span — role_base.v1.Identity's fields, grouped under
// `identity.` so Jaeger lists them together and a search for `identity.id=42` finds every call a person made.
const (
	AttrIdentityID           = "identity.id"
	AttrIdentityType         = "identity.type"
	AttrIdentityUsername     = "identity.username"
	AttrIdentityAgent        = "identity.agent"
	AttrIdentityAgentVersion = "identity.agent_version"
)

// IdentityAttributes is who a span acted for: identity_id, identity_type, username, agent and agent_version —
// never expired_at, which says when a token dies, not who called. The id and the type are always written; a name
// field only when it is set, so an empty agent does not read as an agent named "".
//
// nil (no caller — a public RPC, an event published with no identity) gives none.
func IdentityAttributes(identity *role_basev1.Identity) []attribute.KeyValue {
	if identity == nil {
		return nil
	}

	attrs := []attribute.KeyValue{
		// A string, not an int64: an id is a uint64, and a search for it is a text match anyway.
		attribute.String(AttrIdentityID, strconv.FormatUint(identity.GetIdentityId(), 10)),
		attribute.String(AttrIdentityType, identity.GetIdentityType().String()),
	}

	if identity.GetUsername() != "" {
		attrs = append(attrs, attribute.String(AttrIdentityUsername, identity.GetUsername()))
	}

	if identity.GetAgent() != "" {
		attrs = append(attrs, attribute.String(AttrIdentityAgent, identity.GetAgent()))
	}

	if identity.GetAgentVersion() != "" {
		attrs = append(attrs, attribute.String(AttrIdentityAgentVersion, identity.GetAgentVersion()))
	}

	return attrs
}

// TagIdentity writes the identity onto the span ctx carries — the RPC's own span, when the access interceptor calls
// it the moment it knows who is calling. A ctx with no recording span (tracing off) makes it a no-op.
func TagIdentity(ctx context.Context, identity *role_basev1.Identity) {
	span := trace.SpanFromContext(ctx)
	if !span.IsRecording() {
		return
	}

	span.SetAttributes(IdentityAttributes(identity)...)
}
