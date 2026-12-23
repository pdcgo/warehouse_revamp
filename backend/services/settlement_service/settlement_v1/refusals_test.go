package settlement_v1_test

import (
	"errors"
	"testing"

	"connectrpc.com/connect"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// refusalOf is the SettlementServiceError a refusal carries as its detail (each-service-declares-its-refusals-as-one-error-oneof)
// — the case the screen says. It fails the test when the error carries none.
func refusalOf(t *testing.T, err error) *settlementv1.SettlementServiceError {
	t.Helper()

	typed := refusalIn(err)
	if typed == nil {
		t.Fatalf("%v carries no SettlementServiceError detail", err)
	}

	return typed
}

// refusalIn is the SettlementServiceError err carries, or nil — for a helper that answers a bool (isWrongShop).
func refusalIn(err error) *settlementv1.SettlementServiceError {
	var connectErr *connect.Error
	if !errors.As(err, &connectErr) {
		return nil
	}

	for _, detail := range connectErr.Details() {
		msg, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		typed, ok := msg.(*settlementv1.SettlementServiceError)
		if ok {
			return typed
		}
	}

	return nil
}

// caseOf is the case err's SettlementServiceError sets — its field name, `wrong_shop` — or "" when it carries none.
func caseOf(err error) string {
	typed := refusalIn(err)
	if typed == nil {
		return ""
	}

	reflected := typed.ProtoReflect()

	set := reflected.WhichOneof(reflected.Descriptor().Oneofs().ByName("err"))
	if set == nil {
		return ""
	}

	return string(set.Name())
}

// wantRefusal fails unless err is a refusal carrying this SettlementServiceError case.
func wantRefusal(t *testing.T, err error, want string) {
	t.Helper()

	refusalOf(t, err)

	got := caseOf(err)
	if got != want {
		t.Fatalf("%v: case %q, want %q", err, got, want)
	}
}

// EVERY HELPER KEEPS TODAY'S CODE AND SENTENCE (each-service-declares-its-refusals-as-one-error-oneof): the refusal's
// Connect code and its English message are byte for byte what SettlementService sent before the cases existed — the
// literals below are copied from the code before the change — and each carries its own case, with its facts.
func TestEveryRefusalKeepsItsCodeAndSentence(t *testing.T) {
	cases := []struct {
		name     string
		code     connect.Code
		sentence string
	}{
		{"bad_date", connect.CodeInvalidArgument, "date must be YYYY-MM-DD"},
		{"unknown_settlement_type", connect.CodeInvalidArgument, "unknown settlement_type"},
		{"unknown_source_type", connect.CodeInvalidArgument, "unknown source_type"},
		{"initial_needs_order", connect.CodeInvalidArgument, "initial_total and initial_total_cancel must name an order"},
		{"deduction_needs_order", connect.CodeInvalidArgument, "deduction must name an order"},
		{"adjustment_is_shop_wide", connect.CodeInvalidArgument, "system_adjustment is shop-addressed and must not name an order"},
		{"withdrawal_is_shop_wide", connect.CodeInvalidArgument, "withdrawal is shop-addressed and must not name an order"},
		{"change_not_finite", connect.CodeInvalidArgument, "change must be a finite amount of rupiah"},
		{"shop_not_the_teams", connect.CodeNotFound, "shop #21 is not one of this team's shops"},
		{"no_primary_cs", connect.CodeFailedPrecondition, "the shop has no primary CS — choose one before importing its statements"},
		{"unique_id_taken", connect.CodeInvalidArgument, "unique_id already names an entry on another account"},
		{"wrong_shop", connect.CodeInvalidArgument, "this order's settlement belongs to another shop"},
		{"reverses_unknown", connect.CodeInvalidArgument, "reverses_id names no entry on this order"},
		{"reversal_not_opposite", connect.CodeInvalidArgument, "a reversal must carry the reversed entry's type and the opposite amount"},
		{"already_reversed", connect.CodeFailedPrecondition, "this entry is already reversed"},
		{"nothing_to_cancel", connect.CodeFailedPrecondition, "this order has no live sale to cancel"},
		{"sale_already_open", connect.CodeFailedPrecondition, "this order already has a live initial_total — reverse it before posting another"},
		{"cancel_exceeds_sale", connect.CodeFailedPrecondition, "initial_total_cancel exceeds this order's live sale"},
		{"no_account", connect.CodeNotFound, "this order has no settlement account"},
		{"shop_and_person", connect.CodeInvalidArgument, "a shop and a person cannot be read together — no settlement report holds both"},
		{"window_backwards", connect.CodeInvalidArgument, "the window's from must not be after its to"},
		{"retention_unreadable", connect.CodeFailedPrecondition,
			"cannot read how far back the subscription can redeliver — refusing rather than guessing: admin API down"},
		{"retention_empty", connect.CodeFailedPrecondition,
			"the subscription retains nothing a seek could redeliver — a replay would only delete " +
				"(the local Pub/Sub emulator always reads so: it reports no topic retention, and cannot replay)"},
		{"outside_retention", connect.CodeFailedPrecondition,
			"the replay can reach back to 2026-12-15 — 2026-11-22 is outside the subscription's retention; repair older damage with a system_adjustment"},
		{"event_lock_unreadable", connect.CodeFailedPrecondition, `settlement: process_event_lock is not {"lock":true|false}: "{}"`},
		{"replay_lock_held", connect.CodeFailedPrecondition,
			"process_event_lock is already held — another replay or a developer's maintenance is in progress"},
		{"broker_cannot_seek", connect.CodeFailedPrecondition,
			"the replay is refused before deleting anything — the reports are as they were: the emulator cannot replay"},
		{"metric_group_unread", connect.CodeInvalidArgument, "GROUP_TYPE_PRODUCT is not a group this service reads"},
		{"metric_refused", connect.CodeInvalidArgument, "no metric asked"},
	}

	every := settlement_v1.EveryRefusal()

	// Every case of the wrapper has a helper and a row here — a new case cannot go untested.
	oneof := (&settlementv1.SettlementServiceError{}).ProtoReflect().Descriptor().Oneofs().ByName("err")
	if oneof.Fields().Len() != len(cases) || len(every) != len(cases) {
		t.Fatalf("SettlementServiceError has %d cases, EveryRefusal %d, this table %d — want all equal",
			oneof.Fields().Len(), len(every), len(cases))
	}

	for _, c := range cases {
		err, ok := every[c.name]
		if !ok {
			t.Fatalf("%s: no helper in EveryRefusal", c.name)
		}

		var connectErr *connect.Error
		if !errors.As(err, &connectErr) {
			t.Fatalf("%s: %v is not a Connect error", c.name, err)
		}

		if connectErr.Code() != c.code {
			t.Errorf("%s: code %v, want %v", c.name, connectErr.Code(), c.code)
		}

		if connectErr.Message() != c.sentence {
			t.Errorf("%s: message\n  %q\nwant today's\n  %q", c.name, connectErr.Message(), c.sentence)
		}

		wantRefusal(t, err, c.name)
	}

	// The facts a case carries: the replay's two days. A not-found case carries no id — the request names it.
	outside := refusalOf(t, every["outside_retention"]).GetOutsideRetention()
	if outside.GetEarliest() != "2026-12-15" || outside.GetStart() != "2026-11-22" {
		t.Errorf("outside_retention = %v, want earliest 2026-12-15, start 2026-11-22", outside)
	}

	// The exported sentinel still answers errors.Is through the Connect error (the order's cancel matches it).
	if !errors.Is(every["nothing_to_cancel"], settlement_v1.ErrNothingToCancel) {
		t.Errorf("nothing_to_cancel does not wrap ErrNothingToCancel")
	}
}
