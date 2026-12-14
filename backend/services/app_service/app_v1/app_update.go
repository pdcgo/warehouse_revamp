package app_v1

import (
	"context"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_service_models"
)

// AppUpdate replaces an app's name, description, ticks and Cara pakai WHOLE — Root alone, the same rules as AppCreate.
// NOT_FOUND for an unknown app; ALREADY_EXISTS when another app holds the name, whatever the case, or the icon. A tick
// taken off holds from the next read (the decision's *a change of ticks* row): a team type that loses it no longer
// lists the app nor gets a new link.
//
// THE ICON, three ways (apps-get-a-detail-page-an-icon-and-a-markdown-guide): neither icon_document_id nor remove_icon
// keeps it; icon_document_id replaces it; remove_icon takes it off; both → INVALID_ARGUMENT. THE ORDER:
//
//  1. a new icon is checked with document_service (AppIcon) first — not a confirmed app icon → INVALID_ARGUMENT, nothing
//     written; no lock is held across the call;
//  2. one transaction: take the app row (FOR UPDATE — two updates of one app run one after the other, so each reads the
//     icon the other left), read the OLD icon, write the row;
//  3. after the commit, delete the old icon's file when the row no longer names it. The row already points at the new
//     icon (or none), so a failed delete is logged and never fails the write — an unreferenced file is left, never a row
//     naming a deleted one. The app's own icon named again is a keep: nothing is deleted.
func (s *Service) AppUpdate(
	ctx context.Context,
	req *connect.Request[appv1.AppUpdateRequest],
) (*connect.Response[appv1.AppUpdateResponse], error) {
	err := requireRoot(ctx)
	if err != nil {
		return nil, err
	}

	msg := req.Msg

	fields, err := appFieldsOf(msg.GetName(), msg.GetDescription(), msg.GetUsage(), msg.GetShowTo())
	if err != nil {
		return nil, err
	}

	replace := msg.IconDocumentId != nil
	if replace && msg.GetRemoveIcon() {
		return nil, connect.NewError(connect.CodeInvalidArgument, errIconBothWays)
	}

	var newIcon icon

	if replace {
		newIcon, err = s.iconOf(ctx, msg.GetIconDocumentId())
		if err != nil {
			return nil, err
		}
	}

	var (
		app     *app_service_models.App
		oldIcon string
	)

	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		locked, err := lockApp(tx, msg.GetAppId())
		if err != nil {
			return err
		}

		if locked == nil {
			return appNotFound()
		}

		updates := map[string]any{
			"name":           fields.name,
			"description":    fields.description,
			"usage":          fields.usage,
			"show_root":      fields.showRoot,
			"show_selling":   fields.showSelling,
			"show_warehouse": fields.showWarehouse,
			"updated_at":     gorm.Expr("now()"),
		}

		if replace || msg.GetRemoveIcon() {
			updates["icon_document_id"] = newIcon.documentID
			updates["icon_url"] = newIcon.url

			if locked.IconDocumentID != nil && (newIcon.documentID == nil || *newIcon.documentID != *locked.IconDocumentID) {
				oldIcon = *locked.IconDocumentID
			}
		}

		err = tx.
			Model(&app_service_models.App{}).
			Where("id = ?", locked.ID).
			Updates(updates).
			Error
		if err != nil {
			return err
		}

		found, err := findApp(tx, locked.ID)
		if err != nil {
			return err
		}

		app = found

		return nil
	})
	if err != nil {
		if isUniqueViolation(err) {
			return nil, s.alreadyExists(ctx, newIcon, msg.GetAppId())
		}

		return nil, internal(err)
	}

	if app == nil {
		return nil, appNotFound()
	}

	if oldIcon != "" {
		s.dropReplacedIcon(ctx, oldIcon)
	}

	latest, err := s.latestOf(ctx, app)
	if err != nil {
		return nil, err
	}

	return connect.NewResponse(&appv1.AppUpdateResponse{App: appToProto(app, latest)}), nil
}
