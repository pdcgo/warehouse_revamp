package app_v1

import (
	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW app_service REFUSES — one helper per AppServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before, and adds its case as the error's detail; the frontend says it from `serviceError.app.<case>`.
// A refusal sent any other way fails san_refusal's guard test.

func refuse(code connect.Code, sentence error, err *appv1.AppServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// ── an app ──

func appNotFound() error {
	return refuse(connect.CodeNotFound, errAppNotFound, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_AppNotFound{AppNotFound: &appv1.AppNotFoundError{}},
	})
}

func appNameEmpty() error {
	return refuse(connect.CodeInvalidArgument, errNameEmpty, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_NameEmpty{NameEmpty: &appv1.AppNameEmptyError{}},
	})
}

func appNameTaken() error {
	return refuse(connect.CodeAlreadyExists, errNameTaken, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_NameTaken{NameTaken: &appv1.AppNameTakenError{}},
	})
}

func appNoTick() error {
	return refuse(connect.CodeInvalidArgument, errNoTick, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_NoTick{NoTick: &appv1.AppNoTickError{}},
	})
}

func iconNotConfirmed() error {
	return refuse(connect.CodeInvalidArgument, errNotAppIcon, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_IconNotConfirmed{IconNotConfirmed: &appv1.AppIconNotConfirmedError{}},
	})
}

func iconTaken() error {
	return refuse(connect.CodeAlreadyExists, errIconTaken, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_IconTaken{IconTaken: &appv1.AppIconTakenError{}},
	})
}

func iconBothWays() error {
	return refuse(connect.CodeInvalidArgument, errIconBothWays, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_IconBothWays{IconBothWays: &appv1.AppIconBothWaysError{}},
	})
}

// connectorKept refuses deleting a built-in connector (the-mcp-is-a-built-in-app): every database keeps it.
func connectorKept() error {
	return refuse(connect.CodeFailedPrecondition, errConnectorKept, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_ConnectorKept{ConnectorKept: &appv1.ConnectorKeptError{}},
	})
}

// ── a version ──

func versionNotFound() error {
	return refuse(connect.CodeNotFound, errVersionNotFound, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_VersionNotFound{VersionNotFound: &appv1.AppVersionNotFoundError{}},
	})
}

func versionEmpty() error {
	return refuse(connect.CodeInvalidArgument, errVersionEmpty, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_VersionEmpty{VersionEmpty: &appv1.AppVersionEmptyError{}},
	})
}

func fileNotConfirmed() error {
	return refuse(connect.CodeInvalidArgument, errNotAppFile, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_FileNotConfirmed{FileNotConfirmed: &appv1.AppFileNotConfirmedError{}},
	})
}

func versionTaken() error {
	return refuse(connect.CodeAlreadyExists, errVersionTaken, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_VersionTaken{VersionTaken: &appv1.AppVersionTakenError{}},
	})
}

func fileTaken() error {
	return refuse(connect.CodeAlreadyExists, errFileTaken, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_FileTaken{FileTaken: &appv1.AppFileTakenError{}},
	})
}

// connectorNoVersions refuses uploading or deleting a version of a built-in connector (the-mcp-is-a-built-in-app).
func connectorNoVersions() error {
	return refuse(connect.CodeFailedPrecondition, errConnectorNoVersions, &appv1.AppServiceError{
		Err: &appv1.AppServiceError_ConnectorNoVersions{ConnectorNoVersions: &appv1.ConnectorNoVersionsError{}},
	})
}
