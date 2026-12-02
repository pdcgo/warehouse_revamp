package inventory_v1

import (
	"context"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// CustomShipmentTagRename renames a custom-shipment tag — the admins' alone (custom-shipments-have-their-own-tag-list, the
// ⚠ row *kinds and admins*), a custom or a system tag (an app's own is FailedPrecondition; none exists yet); every parcel
// carrying it reads the new name at once. ONE NAME, ONE TAG: a name ANOTHER custom-shipment tag carries, any case, is
// AlreadyExists (the unique index decides, so two renames to one name at the same second cannot both pass); a change of
// case alone is a rename. An unknown tag is NotFound.
func (s *Service) CustomShipmentTagRename(
	ctx context.Context,
	req *connect.Request[inventoryv1.CustomShipmentTagRenameRequest],
) (*connect.Response[inventoryv1.CustomShipmentTagRenameResponse], error) {
	name := cleanCustomShipmentTagName(req.Msg.GetName())
	if name == "" {
		return nil, customShipmentTagErr(errCustomShipmentTagNameEmpty)
	}

	var tag *models.CustomShipmentTag

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var loadErr error

		tag, loadErr = customShipmentTagForAdmin(tx, req.Msg.GetTagId())
		if loadErr != nil {
			return loadErr
		}

		tag.Name = name
		tag.UpdatedAt = time.Now()

		updErr := tx.
			Model(tag).
			Updates(map[string]any{"name": tag.Name, "updated_at": tag.UpdatedAt}).
			Error
		if isUniqueViolation(updErr) {
			return errCustomShipmentTagNameTaken
		}

		return updErr
	})
	if err != nil {
		return nil, customShipmentTagErr(err)
	}

	return connect.NewResponse(&inventoryv1.CustomShipmentTagRenameResponse{Tag: customShipmentTagToProto(tag)}), nil
}
