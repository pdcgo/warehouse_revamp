package san_refusal_test

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"connectrpc.com/connect"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

var errHasChildren = errors.New("cannot delete a category that still has sub-categories")

// The origin service's typed refusal, as category_v1's helper sends it.
func originRefusal() *connect.Error {
	return san_refusal.New(connect.CodeFailedPrecondition, errHasChildren, &categoryv1.CategoryServiceError{
		Err: &categoryv1.CategoryServiceError_HasChildren{
			HasChildren: &categoryv1.CategoryHasChildrenError{CategoryId: 7, Children: 2},
		},
	})
}

// detailOf is the CategoryServiceError err carries, nil when none.
func detailOf(t *testing.T, err *connect.Error) *categoryv1.CategoryServiceError {
	t.Helper()

	for _, detail := range err.Details() {
		msg, valueErr := detail.Value()
		if valueErr != nil {
			t.Fatalf("a detail that does not decode: %v", valueErr)
		}

		typed, ok := msg.(*categoryv1.CategoryServiceError)
		if ok {
			return typed
		}
	}

	return nil
}

func TestNewCarriesTheCodeTheSentenceAndTheCase(t *testing.T) {
	err := originRefusal()

	if err.Code() != connect.CodeFailedPrecondition {
		t.Fatalf("code %v, want failed_precondition", err.Code())
	}

	if err.Message() != errHasChildren.Error() {
		t.Fatalf("message %q, want the sentence %q", err.Message(), errHasChildren.Error())
	}

	if !errors.Is(err, errHasChildren) {
		t.Fatal("the sentence's sentinel is lost: errors.Is fails through the Connect error")
	}

	if detailOf(t, err).GetHasChildren().GetChildren() != 2 {
		t.Fatalf("detail %v, want has_children with 2 children", detailOf(t, err))
	}
}

// A service passing on another service's error keeps the origin's code AND its typed detail — the screen still says
// the origin's case — under its own sentence.
func TestPassOnKeepsTheOriginsCodeAndCase(t *testing.T) {
	origin := originRefusal()

	passed := san_refusal.PassOn(origin, fmt.Errorf("financial report: category: %w", origin))

	if passed.Code() != connect.CodeFailedPrecondition {
		t.Fatalf("code %v, want the origin's failed_precondition", passed.Code())
	}

	if detailOf(t, passed).GetHasChildren().GetCategoryId() != 7 {
		t.Fatalf("detail %v, want the origin's has_children naming category 7", detailOf(t, passed))
	}

	want := "financial report: category: " + origin.Error()
	if passed.Message() != want {
		t.Fatalf("message %q, want %q", passed.Message(), want)
	}

	if !errors.Is(passed, errHasChildren) {
		t.Fatal("the origin's sentinel is lost: errors.Is fails through the passed error")
	}
}

// An origin wrapped on its way (a port adding its own words) is still found.
func TestPassOnFindsAWrappedOrigin(t *testing.T) {
	wrapped := fmt.Errorf("the category port: %w", originRefusal())

	passed := san_refusal.PassOn(wrapped, fmt.Errorf("financial report: category: %w", wrapped))

	if passed.Code() != connect.CodeFailedPrecondition || detailOf(t, passed).GetHasChildren() == nil {
		t.Fatalf("code %v detail %v, want the origin's failed_precondition and has_children", passed.Code(),
			detailOf(t, passed))
	}
}

// A fault stays a fault: a cancelled read keeps Canceled, a plain Go error reads Unknown — no detail either way.
func TestPassOnKeepsAFault(t *testing.T) {
	canceled := san_refusal.PassOn(connect.NewError(connect.CodeCanceled, context.Canceled), errors.New("financial report: orders"))
	if canceled.Code() != connect.CodeCanceled || len(canceled.Details()) != 0 {
		t.Fatalf("code %v with %d details, want canceled and none", canceled.Code(), len(canceled.Details()))
	}

	plain := san_refusal.PassOn(errors.New("dial tcp: refused"), errors.New("financial report: orders"))
	if plain.Code() != connect.CodeUnknown || len(plain.Details()) != 0 {
		t.Fatalf("code %v with %d details, want unknown and none", plain.Code(), len(plain.Details()))
	}
}
