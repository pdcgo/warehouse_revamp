// Package san_refusal is how a service REFUSES a request (each-service-declares-its-refusals-as-one-error-oneof,
// docs/technical/architecture/context_decision.md; the how-to: docs/faq/contract.md#how-does-a-service-refuse-a-request).
//
// A refusal is a request a person can meet and act on — a name left blank, a category deleted meanwhile, a product with
// a history — answered with a refusal code (InvalidArgument, FailedPrecondition, NotFound, AlreadyExists, Aborted,
// OutOfRange, ResourceExhausted). Each service declares its refusals in its proto as ONE `<Service>Error { oneof err }`,
// and every refusal goes out through New: the Connect code as before, the English sentence as the error's message (for
// the logs, and for a reader that does not know the case), and the wrapper as the error's detail, which the frontend
// decodes and says in id / en.
//
// A service calls New only from its own helpers, one per case (`refusals.go` in its handler package), so a handler
// reads `return nil, categoryHasProducts(id, n)`. The guard (guard_test.go) fails the build when a service it covers
// sends a refusal code as a bare `connect.NewError` sentence. A FAULT (Internal, Unavailable, …) is not a refusal: it
// stays a bare `connect.NewError`, and the screen says a translated sentence with its *Kode*.
package san_refusal

import (
	"errors"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
)

// New is a refusal: `code` as before, `sentence` as its message, and `detail` — the service's `<Service>Error`, one case
// set — as the error's detail. `sentence` is an error so a handler's own sentinel (`errCategoryGone`) still answers
// errors.Is through the Connect error.
//
// A detail that cannot be encoded is dropped rather than failing the refusal: the person still reads the sentence, which
// is what a reader that does not know the case shows.
func New(code connect.Code, sentence error, detail proto.Message) *connect.Error {
	out := connect.NewError(code, sentence)

	encoded, err := connect.NewErrorDetail(detail)
	if err == nil {
		out.AddDetail(encoded)
	}

	return out
}

// PassOn is an error a service passes on from another service it called in-process (financial_report reading its
// sources): the ORIGIN's code and every detail it carries are kept — a typed refusal stays the origin service's
// `<Service>Error`, which the screen says — with `sentence` (which should wrap `origin`, naming where it came from) as
// the message. An origin that is not a Connect error reads Unknown, as connect.CodeOf says: a fault.
//
// The origin service typed its own refusal; the passing service declares no case for it (the decision's build default:
// an error one service passes through from another keeps the origin service's wrapper).
func PassOn(origin error, sentence error) *connect.Error {
	out := connect.NewError(connect.CodeOf(origin), sentence)

	var connectErr *connect.Error
	if errors.As(origin, &connectErr) {
		for _, detail := range connectErr.Details() {
			out.AddDetail(detail)
		}
	}

	return out
}
