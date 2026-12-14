package app_v1

import (
	"context"
	"errors"
	"strings"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_service_models"
)

var (
	errNameEmpty = errors.New("an app needs a name")
	errNameTaken = errors.New("another app already has this name")
)

// appFields is what Root writes on an app — the same rules on create and on update.
type appFields struct {
	name          string
	description   string
	usage         string
	showRoot      bool
	showSelling   bool
	showWarehouse bool
}

// appFieldsOf trims the name and description, keeps Cara pakai as typed (usageOf) and reads the ticks (the decision's
// *an app* row): a name is required, ≤ 80 (the contract), unique whatever the case (the index); at least one tick.
func appFieldsOf(name, description, usage string, show []teamv1.TeamType) (appFields, error) {
	fields := appFields{
		name:        strings.TrimSpace(name),
		description: strings.TrimSpace(description),
		usage:       usageOf(usage),
	}

	if fields.name == "" {
		return appFields{}, connect.NewError(connect.CodeInvalidArgument, errNameEmpty)
	}

	root, selling, warehouse, err := ticksOf(show)
	if err != nil {
		return appFields{}, err
	}

	fields.showRoot = root
	fields.showSelling = selling
	fields.showWarehouse = warehouse

	return fields, nil
}

// AppCreate publishes an app with no version yet — Root alone. ALREADY_EXISTS when the name is taken, whatever the case,
// or the icon is another app's. An icon (optional) must be a CONFIRMED app icon of the root team — checked with
// document_service before the row is written, else INVALID_ARGUMENT and nothing is written; its public URL is copied
// onto the row.
func (s *Service) AppCreate(
	ctx context.Context,
	req *connect.Request[appv1.AppCreateRequest],
) (*connect.Response[appv1.AppCreateResponse], error) {
	err := requireRoot(ctx)
	if err != nil {
		return nil, err
	}

	userID, err := callerID(ctx)
	if err != nil {
		return nil, err
	}

	msg := req.Msg

	fields, err := appFieldsOf(msg.GetName(), msg.GetDescription(), msg.GetUsage(), msg.GetShowTo())
	if err != nil {
		return nil, err
	}

	var newIcon icon

	if msg.IconDocumentId != nil {
		newIcon, err = s.iconOf(ctx, msg.GetIconDocumentId())
		if err != nil {
			return nil, err
		}
	}

	app := app_service_models.App{
		Name:           fields.name,
		Description:    fields.description,
		Kind:           app_service_models.AppKindDownload,
		Usage:          fields.usage,
		ShowRoot:       fields.showRoot,
		ShowSelling:    fields.showSelling,
		ShowWarehouse:  fields.showWarehouse,
		IconDocumentID: newIcon.documentID,
		IconURL:        newIcon.url,
		CreatedByID:    userID,
	}

	// Its own transaction, so a taken name rolls back alone (a savepoint inside a caller's transaction).
	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		return tx.
			Create(&app).
			Error
	})
	if err != nil {
		if isUniqueViolation(err) {
			return nil, s.alreadyExists(ctx, newIcon, 0)
		}

		return nil, internal(err)
	}

	return connect.NewResponse(&appv1.AppCreateResponse{App: appToProto(&app, nil)}), nil
}
