package user_v1

import (
	"errors"
	"testing"

	"connectrpc.com/connect"

	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
)

// internalRefusalCase is the case a refusal's UserServiceError sets (each-service-declares-its-refusals-as-one-error-oneof)
// — for the package's own tests; refusals_test.go has the same for the external ones. It fails when there is none.
func internalRefusalCase(t *testing.T, err error) string {
	t.Helper()

	var connectErr *connect.Error
	if !errors.As(err, &connectErr) {
		t.Fatalf("%v is not a Connect error", err)
	}

	for _, detail := range connectErr.Details() {
		msg, valueErr := detail.Value()
		if valueErr != nil {
			continue
		}

		typed, ok := msg.(*userv1.UserServiceError)
		if !ok {
			continue
		}

		reflected := typed.ProtoReflect()

		set := reflected.WhichOneof(reflected.Descriptor().Oneofs().ByName("err"))
		if set == nil {
			t.Fatalf("%v: its UserServiceError sets no case", err)
		}

		return string(set.Name())
	}

	t.Fatalf("%v carries no UserServiceError detail", err)

	return ""
}

// EVERY HELPER keeps its refusal's code and English sentence, and sets its own case — what the screen says.
func TestRefusals_EachHelperSetsItsCase(t *testing.T) {
	for _, c := range []struct {
		err      error
		code     connect.Code
		sentence string
		want     string
	}{
		{phoneCharacters(), connect.CodeInvalidArgument, "a phone is digits, with spaces, dashes, dots or brackets, and a + only at the start (a-phone-has-8-to-15-digits)", "phone_characters"},
		{phoneDigitCount(), connect.CodeInvalidArgument, "a phone has 8 to 15 digits (a-phone-has-8-to-15-digits)", "phone_digit_count"},
		{phoneCountryCodeZero(), connect.CodeInvalidArgument, "no country code starts with 0 — start with 0, or with + and the country code (a-phone-starts-with-0-or-a-country-code)", "phone_country_code_zero"},
		{phoneStart(), connect.CodeInvalidArgument, "start with 0, or with + and the country code (a-phone-starts-with-0-or-a-country-code)", "phone_start"},
		{phoneTooLong(), connect.CodeInvalidArgument, "a phone has 8 to 15 digits with its country code (a-phone-has-8-to-15-digits)", "phone_too_long"},
		{erasedNeverEdited(), connect.CodeFailedPrecondition, "an erased account is never edited (an-erased-account-is-final)", "erased_never_edited"},
		{erasedNeverGivenPassword(), connect.CodeFailedPrecondition, "an erased account is never given a password (an-erased-account-is-final)", "erased_never_given_password"},
		{erasedNeverUnsuspended(), connect.CodeFailedPrecondition, "an erased account is never unsuspended (an-erased-account-is-final)", "erased_never_unsuspended"},
		{erasedJoinsNoTeam(), connect.CodeFailedPrecondition, "an erased account joins no team (an-erased-account-is-final)", "erased_joins_no_team"},
		{erasedUsernameTaken("erased57"), connect.CodeAlreadyExists, "another account already holds the username erased57 — rename it, then erase again", "erased_username_taken"},
		{memberActionMissing(), connect.CodeInvalidArgument, "no action given", "member_action_missing"},
		{teamTypeUnchecked(42), connect.CodeFailedPrecondition, "cannot check team 42's type: it does not exist, or team_service is unreachable", "team_type_unchecked"},
		{photoEraseFailed(connect.NewError(connect.CodeNotFound, errors.New("no photo"))), connect.CodeNotFound, "the account is erased, but deleting its photos failed — erase it again to retry: no photo", "photo_erase_failed"},
	} {
		var connectErr *connect.Error
		if !errors.As(c.err, &connectErr) {
			t.Fatalf("%s: %v is not a Connect error", c.want, c.err)
		}

		if connectErr.Code() != c.code || connectErr.Message() != c.sentence {
			t.Errorf("%s: %v %q, want %v %q", c.want, connectErr.Code(), connectErr.Message(), c.code, c.sentence)
		}

		got := internalRefusalCase(t, c.err)
		if got != c.want {
			t.Errorf("case %s, want %s", got, c.want)
		}
	}
}
