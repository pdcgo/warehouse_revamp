package selling_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_marketplace"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
)

// errShopClosedForEdit is an edit of a closed shop (a-closed-shop-locks-all-but-its-grants) — the owner's words.
var errShopClosedForEdit = errors.New("the shop is closed — reopen the shop first")

// ShopUpdate edits a shop in the scoped team. Absent fields are left alone. The team_id clause
// scopes the write — a shop in another team reads as NotFound.
//
// A CLOSED shop is refused — FailedPrecondition, "reopen the shop first" (a-closed-shop-locks-all-but-its-grants): a
// closed shop is being paid out, not changed. Its grants and its primary CS stay editable through their own RPCs. The
// row is locked FOR NO KEY UPDATE first (lockShopRow), so an edit racing a close reads the status the close left.
func (s *Service) ShopUpdate(
	ctx context.Context,
	req *connect.Request[sellingv1.ShopUpdateRequest],
) (*connect.Response[sellingv1.ShopUpdateResponse], error) {
	teamID := req.Msg.GetTeamId()
	shopID := req.Msg.GetShopId()

	updates := map[string]any{}

	if req.Msg.Name != nil {
		updates["name"] = req.Msg.GetName()
	}

	if req.Msg.ShopCode != nil {
		updates["shop_code"] = req.Msg.GetShopCode()
	}

	if req.Msg.Marketplace != nil {
		updates["marketplace"] = san_marketplace.ToText(req.Msg.GetMarketplace())
	}

	if req.Msg.Description != nil {
		updates["description"] = req.Msg.GetDescription()
	}

	// The storefront's link (a-shop-has-an-optional-url): absent = leave alone, sent "" = clear it, sent = the create's
	// rule. A bad link is refused before the row is read.
	if req.Msg.Url != nil {
		link, err := shopURL(req.Msg.GetUrl())
		if err != nil {
			return nil, err
		}

		updates["url"] = link
	}

	var shop selling_service_models.Shop

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Check existence FIRST, and the status with it, under the row's lock — never inferred from RowsAffected.
		locked, err := lockShopRow(tx, teamID, shopID)
		if err != nil {
			return err
		}

		if locked.IsClosed() {
			return errShopClosedForEdit
		}

		if len(updates) > 0 {
			err = tx.
				Model(&selling_service_models.Shop{}).
				Where("id = ? AND team_id = ?", shopID, teamID).
				Updates(withUpdatedAt(updates)).
				Error
			if err != nil {
				return err
			}
		}

		return tx.Where("id = ? AND team_id = ?", shopID, teamID).First(&shop).Error
	})
	if err != nil {
		switch {
		case errors.Is(err, errShopMissing):
			return nil, notFound()
		case errors.Is(err, errShopClosedForEdit):
			return nil, connect.NewError(connect.CodeFailedPrecondition, errShopClosedForEdit)
		}

		return nil, dbError(err)
	}

	shops := []selling_service_models.Shop{shop}

	err = loadPrimaries(s.db.WithContext(ctx), shops)
	if err != nil {
		return nil, dbError(err)
	}

	return connect.NewResponse(&sellingv1.ShopUpdateResponse{Shop: toProto(&shops[0])}), nil
}
