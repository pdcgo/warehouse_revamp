package app_v1

import (
	"context"
	"errors"
	"strings"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_service_models"
)

var (
	errVersionEmpty = errors.New("a version needs its version text")
	errNotAppFile   = errors.New("the file is not a confirmed app file of the root team — upload it again")
	errVersionTaken = errors.New("the app already has this version")
	errFileTaken    = errors.New("this file is already another version")
)

// AppVersionCreate records a version of an app from a file Root uploaded (RequestUpload with APP_FILE → PUT →
// ConfirmUpload) — Root alone. The version text is trimmed and unique in the app whatever the case; the note optional.
//
// THE ORDER:
//
//  1. AppFile(document) — the file must be a CONFIRMED app file of the root team, else INVALID_ARGUMENT (a pending
//     upload, another type, another team's file, an id nothing holds). Its name, size and type are copied onto the row.
//  2. One transaction: take the app row (FOR UPDATE — NOT_FOUND when the app is gone; FAILED_PRECONDITION for a built-in
//     connector, which takes no version — the-mcp-is-a-built-in-app), insert the version, recompute the app's newest
//     version and count from the table.
//  3. A REFUSED create (the app gone or a connector, the version text taken, the file already a version) deletes the
//     uploaded file after the transaction — unless a version holds it — so a refusal leaves no 50 MB orphan in storage.
//
// No row lock is held across a store call: AppFile runs before the transaction, the file delete after it.
func (s *Service) AppVersionCreate(
	ctx context.Context,
	req *connect.Request[appv1.AppVersionCreateRequest],
) (*connect.Response[appv1.AppVersionCreateResponse], error) {
	err := requireRoot(ctx)
	if err != nil {
		return nil, err
	}

	userID, err := callerID(ctx)
	if err != nil {
		return nil, err
	}

	msg := req.Msg
	documentID := msg.GetDocumentId()

	versionText := strings.TrimSpace(msg.GetVersion())
	if versionText == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, errVersionEmpty)
	}

	file, err := s.files.AppFile(ctx, documentID)
	if err != nil {
		if connect.CodeOf(err) == connect.CodeNotFound {
			return nil, connect.NewError(connect.CodeInvalidArgument, errNotAppFile)
		}

		return nil, internal(err)
	}

	version := app_service_models.AppVersion{
		AppID:       msg.GetAppId(),
		Version:     versionText,
		Note:        strings.TrimSpace(msg.GetNote()),
		DocumentID:  documentID,
		Filename:    file.Filename,
		SizeBytes:   file.SizeBytes,
		MimeType:    file.MimeType,
		CreatedByID: userID,
	}

	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		app, err := lockApp(tx, msg.GetAppId())
		if err != nil {
			return err
		}

		if app == nil {
			return appNotFound()
		}

		if app.IsConnector() {
			return connectorNoVersions()
		}

		err = tx.
			Create(&version).
			Error
		if err != nil {
			return err
		}

		return recomputeNewest(tx, app.ID)
	})
	if err != nil {
		return nil, s.refusedCreate(ctx, documentID, err)
	}

	names, err := s.namesOf(ctx, []*app_service_models.AppVersion{&version})
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&appv1.AppVersionCreateResponse{Version: versionToProto(&version, names)}), nil
}

// refusedCreate answers a create the transaction refused, after deleting its uploaded file unless a version holds it.
func (s *Service) refusedCreate(ctx context.Context, documentID string, cause error) error {
	answer := internal(cause)

	switch {
	case isUniqueViolation(cause):
		held, err := s.fileHeld(ctx, documentID)
		if err != nil {
			return err
		}

		answer = connect.NewError(connect.CodeAlreadyExists, errVersionTaken)
		if held {
			answer = connect.NewError(connect.CodeAlreadyExists, errFileTaken)
		}
	case connect.CodeOf(cause) == connect.CodeNotFound, connect.CodeOf(cause) == connect.CodeFailedPrecondition:
		answer = cause
	default:
		// An infrastructure failure is no refusal: the file is kept, and a retry can still record it.
		return answer
	}

	err := s.dropOrphan(ctx, documentID)
	if err != nil {
		return err
	}

	return answer
}
