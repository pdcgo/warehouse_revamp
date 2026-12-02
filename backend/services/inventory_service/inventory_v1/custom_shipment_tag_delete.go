package inventory_v1

import (
	"context"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// CustomShipmentTagDelete deletes a custom-shipment tag — the admins' alone (custom-shipments-have-their-own-tag-list,
// the ⚠ row *kinds and admins*): it leaves the custom shipments' list AND comes off every parcel that carries it, every
// team's, in ONE transaction. The tag's row is locked FOR UPDATE first, so a put-on in flight (which holds it FOR KEY
// SHARE, customShipmentTagHeld) commits before the parcels are taken off and is taken off with them, and a later one finds
// no tag (NotFound) — never a parcel left carrying a deleted tag. An app's own tag is FailedPrecondition (none exists
// yet); an unknown or already deleted tag is NotFound.
func (s *Service) CustomShipmentTagDelete(
	ctx context.Context,
	req *connect.Request[inventoryv1.CustomShipmentTagDeleteRequest],
) (*connect.Response[inventoryv1.CustomShipmentTagDeleteResponse], error) {
	var off int64

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		tag, loadErr := customShipmentTagForAdmin(tx, req.Msg.GetTagId())
		if loadErr != nil {
			return loadErr
		}

		offRes := tx.
			Where("tag_id = ?", tag.ID).
			Delete(&models.CustomShipmentTagLink{})
		if offRes.Error != nil {
			return offRes.Error
		}

		off = offRes.RowsAffected

		return tx.
			Delete(tag).
			Error
	})
	if err != nil {
		return nil, customShipmentTagErr(err)
	}

	return connect.NewResponse(&inventoryv1.CustomShipmentTagDeleteResponse{CustomShipmentCount: uint64(off)}), nil
}
