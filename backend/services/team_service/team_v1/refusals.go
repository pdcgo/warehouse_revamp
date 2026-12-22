package team_v1

import (
	"errors"
	"fmt"

	"connectrpc.com/connect"

	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW team_service REFUSES — one helper per TeamServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before, and adds its case as the error's detail; the frontend says it from `serviceError.team.<case>`.
// A refusal sent any other way fails san_refusal's guard test.

func refuse(code connect.Code, sentence error, err *teamv1.TeamServiceError) error {
	return san_refusal.New(code, sentence, err)
}

func teamNotFound() error {
	return refuse(connect.CodeNotFound, errTeamMissing, &teamv1.TeamServiceError{
		Err: &teamv1.TeamServiceError_TeamNotFound{TeamNotFound: &teamv1.TeamNotFoundError{}},
	})
}

// codeTaken is the AlreadyExists a refused code answers, naming the team that holds it now or held it once.
func codeTaken(taken *errCodeTaken) error {
	return refuse(connect.CodeAlreadyExists, errors.New(taken.Error()), &teamv1.TeamServiceError{
		Err: &teamv1.TeamServiceError_CodeTaken{CodeTaken: &teamv1.TeamCodeTakenError{
			TeamCode: taken.code,
			TeamName: taken.holder.Name,
			Former:   taken.holder.Former,
		}},
	})
}

var errCodeExists = errors.New("team_code already exists")

// codeExists is a code the unique index refused when its holder could not be named.
func codeExists() error {
	return refuse(connect.CodeAlreadyExists, errCodeExists, &teamv1.TeamServiceError{
		Err: &teamv1.TeamServiceError_CodeExists{CodeExists: &teamv1.TeamCodeExistsError{}},
	})
}

func codeBlank() error {
	return refuse(connect.CodeInvalidArgument, errBlankTeamCode, &teamv1.TeamServiceError{
		Err: &teamv1.TeamServiceError_CodeBlank{CodeBlank: &teamv1.TeamCodeBlankError{}},
	})
}

// codeNotSelling: only a selling team's code is changed. `sentence` is errNotSellingTeam, as the write met it.
func codeNotSelling(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &teamv1.TeamServiceError{
		Err: &teamv1.TeamServiceError_CodeNotSelling{CodeNotSelling: &teamv1.TeamCodeNotSellingError{}},
	})
}

// productCodeClash refuses a code change that would give one of the team's products a code another product carries.
// `cause` wraps ErrProductCodeClash; when it also wraps product_service's own clash, which names the product (its
// ClashCodes), the case carries the codes — the race's clash names none.
func productCodeClash(cause error) error {
	clash := &teamv1.ProductCodeClashError{}

	var named interface{ ClashCodes() (code, newCode string) }
	if errors.As(cause, &named) {
		clash.ProductCode, clash.NewCode = named.ClashCodes()
	}

	return refuse(connect.CodeAlreadyExists, cause, &teamv1.TeamServiceError{
		Err: &teamv1.TeamServiceError_ProductCodeClash{ProductCodeClash: clash},
	})
}

// teamTypeUnknown: a type that is not one of the four. `sentence` is teamTypeToText's.
func teamTypeUnknown(sentence error) error {
	return refuse(connect.CodeInvalidArgument, sentence, &teamv1.TeamServiceError{
		Err: &teamv1.TeamServiceError_TeamTypeUnknown{TeamTypeUnknown: &teamv1.TeamTypeUnknownError{}},
	})
}

func rootNotCreated() error {
	return refuse(connect.CodeInvalidArgument, errors.New("the root team is seeded, it cannot be created"), &teamv1.TeamServiceError{
		Err: &teamv1.TeamServiceError_RootNotCreated{RootNotCreated: &teamv1.RootTeamNotCreatedError{}},
	})
}

func rootNotDeleted() error {
	return refuse(connect.CodeInvalidArgument, errors.New("the root team cannot be deleted"), &teamv1.TeamServiceError{
		Err: &teamv1.TeamServiceError_RootNotDeleted{RootNotDeleted: &teamv1.RootTeamNotDeletedError{}},
	})
}

// markNotSelling: only a selling team carries this mark. `sentence` is errNotASellingTeam, as the write met it.
func markNotSelling(sentence error) error {
	return refuse(connect.CodeFailedPrecondition, sentence, &teamv1.TeamServiceError{
		Err: &teamv1.TeamServiceError_MarkNotSelling{MarkNotSelling: &teamv1.TeamMarkNotSellingError{}},
	})
}

// ownerRefused answers a TeamCreate whose Owner user_service refused (grantRefused): the code is user_service's, and so
// is the reason — its own UserServiceError detail rides along when it sent one (an error passed on keeps its origin's
// wrapper), and its sentence is the case's `reason` for a refusal it did not type (a permission refusal).
func ownerRefused(grantErr error) error {
	reason := connectMessage(grantErr)

	out := san_refusal.New(connect.CodeOf(grantErr), fmt.Errorf("the team was not created — its Owner was refused: %s", reason),
		&teamv1.TeamServiceError{
			Err: &teamv1.TeamServiceError_OwnerRefused{OwnerRefused: &teamv1.TeamOwnerRefusedError{Reason: reason}},
		})

	var origin *connect.Error
	if errors.As(grantErr, &origin) {
		for _, detail := range origin.Details() {
			out.AddDetail(detail)
		}
	}

	return out
}
