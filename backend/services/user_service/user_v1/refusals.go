package user_v1

import (
	"errors"
	"fmt"

	"connectrpc.com/connect"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	userv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/user/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW user_service REFUSES — one helper per UserServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before, and adds its case as the error's detail; the frontend says it from `serviceError.user.<case>`.
// A refusal sent any other way fails san_refusal's guard test.
//
// Not here: a member rule's PermissionDenied (`refuse` in member_rules.go) and the Unauthenticated sign-in answers
// (*invalid username or password*, *current password is incorrect*, *invalid username or code*) — said as written.

func refuseAs(code connect.Code, sentence error, err *userv1.UserServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// ── an account ──

func userNotFound() error {
	return refuseAs(connect.CodeNotFound, errUserMissing, &userv1.UserServiceError{
		Err: &userv1.UserServiceError_UserNotFound{UserNotFound: &userv1.UserNotFoundError{}},
	})
}

func roleRequired() error {
	return refuseAs(connect.CodeInvalidArgument, errors.New("a role is required when creating a user inside a team"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_RoleRequired{RoleRequired: &userv1.RoleRequiredError{}},
		})
}

// accountTaken: a unique index refused the username, email or phone, the field not named. `sentence` is the write's own
// (a create's *already exists*, an edit's *already in use*).
func accountTaken(sentence string) error {
	return refuseAs(connect.CodeAlreadyExists, errors.New(sentence), &userv1.UserServiceError{
		Err: &userv1.UserServiceError_AccountTaken{AccountTaken: &userv1.AccountTakenError{}},
	})
}

func usernameReserved() error {
	return refuseAs(connect.CodeInvalidArgument,
		errors.New("a username of erased and digits is kept for erased accounts (erased-usernames-are-reserved)"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_UsernameReserved{UsernameReserved: &userv1.UsernameReservedError{}},
		})
}

func rootUsernameKept() error {
	return refuseAs(connect.CodeFailedPrecondition, errors.New("user 1 keeps the username root (the-username-is-editable)"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_RootUsernameKept{RootUsernameKept: &userv1.RootUsernameKeptError{}},
		})
}

func phoneCharacters() error {
	return refuseAs(connect.CodeInvalidArgument,
		errors.New("a phone is digits, with spaces, dashes, dots or brackets, and a + only at the start (a-phone-has-8-to-15-digits)"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_PhoneCharacters{PhoneCharacters: &userv1.PhoneCharactersError{}},
		})
}

func phoneDigitCount() error {
	return refuseAs(connect.CodeInvalidArgument, errors.New("a phone has 8 to 15 digits (a-phone-has-8-to-15-digits)"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_PhoneDigitCount{PhoneDigitCount: &userv1.PhoneDigitCountError{}},
		})
}

func phoneCountryCodeZero() error {
	return refuseAs(connect.CodeInvalidArgument,
		errors.New("no country code starts with 0 — start with 0, or with + and the country code (a-phone-starts-with-0-or-a-country-code)"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_PhoneCountryCodeZero{PhoneCountryCodeZero: &userv1.PhoneCountryCodeZeroError{}},
		})
}

func phoneStart() error {
	return refuseAs(connect.CodeInvalidArgument,
		errors.New("start with 0, or with + and the country code (a-phone-starts-with-0-or-a-country-code)"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_PhoneStart{PhoneStart: &userv1.PhoneStartError{}},
		})
}

func phoneTooLong() error {
	return refuseAs(connect.CodeInvalidArgument,
		errors.New("a phone has 8 to 15 digits with its country code (a-phone-has-8-to-15-digits)"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_PhoneTooLong{PhoneTooLong: &userv1.PhoneTooLongError{}},
		})
}

func phoneTaken() error {
	return refuseAs(connect.CodeAlreadyExists,
		errors.New("that phone number is already another account's — add that person instead (a-phone-or-email-belongs-to-one-account)"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_PhoneTaken{PhoneTaken: &userv1.PhoneTakenError{}},
		})
}

func emailTaken() error {
	return refuseAs(connect.CodeAlreadyExists,
		errors.New("that email is already another account's — add that person instead (a-phone-or-email-belongs-to-one-account)"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_EmailTaken{EmailTaken: &userv1.EmailTakenError{}},
		})
}

// ── suspended and erased accounts (an-erased-account-is-final, a-suspended-user-is-never-picked) ──

// errErased is the sentence of a refusal of an act on an erased account, saying which.
func errErased(what string) error {
	return fmt.Errorf("an erased account %s (an-erased-account-is-final)", what)
}

func erasedNeverEdited() error {
	return refuseAs(connect.CodeFailedPrecondition, errErased("is never edited"), &userv1.UserServiceError{
		Err: &userv1.UserServiceError_ErasedNeverEdited{ErasedNeverEdited: &userv1.ErasedNeverEditedError{}},
	})
}

func erasedNeverGivenPassword() error {
	return refuseAs(connect.CodeFailedPrecondition, errErased("is never given a password"), &userv1.UserServiceError{
		Err: &userv1.UserServiceError_ErasedNeverGivenPassword{
			ErasedNeverGivenPassword: &userv1.ErasedNeverGivenPasswordError{},
		},
	})
}

func erasedNeverUnsuspended() error {
	return refuseAs(connect.CodeFailedPrecondition, errErased("is never unsuspended"), &userv1.UserServiceError{
		Err: &userv1.UserServiceError_ErasedNeverUnsuspended{ErasedNeverUnsuspended: &userv1.ErasedNeverUnsuspendedError{}},
	})
}

func erasedJoinsNoTeam() error {
	return refuseAs(connect.CodeFailedPrecondition, errErased("joins no team"), &userv1.UserServiceError{
		Err: &userv1.UserServiceError_ErasedJoinsNoTeam{ErasedJoinsNoTeam: &userv1.ErasedJoinsNoTeamError{}},
	})
}

func suspendedNotAdded() error {
	return refuseAs(connect.CodeFailedPrecondition,
		errors.New("a suspended user cannot be added to a team (a-suspended-user-is-never-picked)"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_SuspendedNotAdded{SuspendedNotAdded: &userv1.SuspendedNotAddedError{}},
		})
}

func eraseNeedsSuspend() error {
	return refuseAs(connect.CodeFailedPrecondition,
		errors.New("only a suspended account is erased — suspend it first (erase-keeps-the-row)"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_EraseNeedsSuspend{EraseNeedsSuspend: &userv1.EraseNeedsSuspendError{}},
		})
}

func erasedUsernameTaken(username string) error {
	return refuseAs(connect.CodeAlreadyExists,
		fmt.Errorf("another account already holds the username %s — rename it, then erase again", username),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_ErasedUsernameTaken{
				ErasedUsernameTaken: &userv1.ErasedUsernameTakenError{Username: username},
			},
		})
}

// photoEraseFailed: the account is erased, but document_service failed to delete its photos — its code is passed on (a
// fault stays a fault on screen; the case is said only for a refusal).
func photoEraseFailed(cause error) error {
	return refuseAs(connect.CodeOf(cause),
		fmt.Errorf("the account is erased, but deleting its photos failed — erase it again to retry: %s", errorMessage(cause)),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_PhotoEraseFailed{PhotoEraseFailed: &userv1.PhotoEraseFailedError{}},
		})
}

// ── memberships ──

func memberActionMissing() error {
	return refuseAs(connect.CodeInvalidArgument, errors.New("no action given"), &userv1.UserServiceError{
		Err: &userv1.UserServiceError_MemberActionMissing{MemberActionMissing: &userv1.MemberActionMissingError{}},
	})
}

func roleNotOfTeamType(role role_basev1.Role, teamType teamv1.TeamType) error {
	return refuseAs(connect.CodeInvalidArgument,
		fmt.Errorf("%s is not a role of a %s team (every-role-has-a-code-name)", role, teamType),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_RoleNotOfTeamType{
				RoleNotOfTeamType: &userv1.RoleNotOfTeamTypeError{Role: role, TeamType: teamType},
			},
		})
}

func teamTypeUnchecked(teamID uint64) error {
	return refuseAs(connect.CodeFailedPrecondition,
		fmt.Errorf("cannot check team %d's type: it does not exist, or team_service is unreachable", teamID),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_TeamTypeUnchecked{
				TeamTypeUnchecked: &userv1.TeamTypeUncheckedError{TeamId: teamID},
			},
		})
}

// ── Root (granted through san) ──

func rootNeedsActiveAccount() error {
	return refuseAs(connect.CodeFailedPrecondition,
		errors.New("a suspended or erased account is never made Root (a-suspended-user-is-never-picked)"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_RootNeedsActiveAccount{
				RootNeedsActiveAccount: &userv1.RootNeedsActiveAccountError{},
			},
		})
}

func notARoot() error {
	return refuseAs(connect.CodeFailedPrecondition, errors.New("this account is not a Root"), &userv1.UserServiceError{
		Err: &userv1.UserServiceError_NotARoot{NotARoot: &userv1.NotARootError{}},
	})
}

func lastRoot() error {
	return refuseAs(connect.CodeFailedPrecondition,
		errors.New("the last Root is never removed — add another first (root-can-be-several)"),
		&userv1.UserServiceError{
			Err: &userv1.UserServiceError_LastRoot{LastRoot: &userv1.LastRootError{}},
		})
}

// ── agents ──

// agentNotRegistered: `sentence` is the store's ErrUnknownClient.
func agentNotRegistered(sentence error) error {
	return refuseAs(connect.CodeNotFound, sentence, &userv1.UserServiceError{
		Err: &userv1.UserServiceError_AgentNotRegistered{AgentNotRegistered: &userv1.AgentNotRegisteredError{}},
	})
}

// agentRedirectNotRegistered: `sentence` is the store's ErrBadRedirect.
func agentRedirectNotRegistered(sentence error) error {
	return refuseAs(connect.CodeInvalidArgument, sentence, &userv1.UserServiceError{
		Err: &userv1.UserServiceError_AgentRedirectNotRegistered{
			AgentRedirectNotRegistered: &userv1.AgentRedirectNotRegisteredError{},
		},
	})
}

// agentRedirectUnreadable: `sentence` is the URL parser's.
func agentRedirectUnreadable(sentence error) error {
	return refuseAs(connect.CodeInvalidArgument, sentence, &userv1.UserServiceError{
		Err: &userv1.UserServiceError_AgentRedirectUnreadable{
			AgentRedirectUnreadable: &userv1.AgentRedirectUnreadableError{},
		},
	})
}

func connectionNameEmpty() error {
	return refuseAs(connect.CodeInvalidArgument, errConnectionNameEmpty, &userv1.UserServiceError{
		Err: &userv1.UserServiceError_ConnectionNameEmpty{ConnectionNameEmpty: &userv1.ConnectionNameEmptyError{}},
	})
}

func connectionNotFound() error {
	return refuseAs(connect.CodeNotFound, errConnectionMissing, &userv1.UserServiceError{
		Err: &userv1.UserServiceError_ConnectionNotFound{ConnectionNotFound: &userv1.ConnectionNotFoundError{}},
	})
}
