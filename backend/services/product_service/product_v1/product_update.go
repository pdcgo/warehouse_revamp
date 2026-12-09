package product_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_service_models"
)

// ProductUpdate edits a product in the scoped team. Absent scalar fields are left alone; a present
// `images` wrapper REPLACES the whole gallery (and re-denormalises the cover), while a nil wrapper
// leaves the images untouched. The team_id clause scopes the write — another team's product is
// NotFound.
//
// The team's part of the CODE may be corrected only while the product has NO HISTORY — the line ProductDelete uses
// (the-field-is-product-code-composed-on-write): once it has been in a stock movement, an order line or a restock line a
// sticker can exist, and the code is fixed (FailedPrecondition). Sending the part it already has is not a correction, so
// a form that always sends it can still save a used product's name.
//
// An edit by Root or the Administrator from OUTSIDE the team (san_auth.IsOverride) also writes one `updated` line on the
// product's history — each field it changed, old → new, the person, the override flag — in this same transaction, and
// only when something changed (a-root-edit-of-a-product-writes-a-riwayat-line, product_update_log.go). The team's own
// edits write none.
func (s *Service) ProductUpdate(
	ctx context.Context,
	req *connect.Request[productv1.ProductUpdateRequest],
) (*connect.Response[productv1.ProductUpdateResponse], error) {
	teamID := req.Msg.GetTeamId()
	productID := req.Msg.GetProductId()
	actorID, override := overrideActor(ctx)

	updates := map[string]any{}

	if req.Msg.Name != nil {
		updates["name"] = req.Msg.GetName()
	}

	if req.Msg.Description != nil {
		updates["description"] = req.Msg.GetDescription()
	}

	if req.Msg.CategoryId != nil {
		updates["category_id"] = req.Msg.GetCategoryId()
	}

	// Present-and-0 means "charge nothing", absent means "leave whatever it was" — two different
	// instructions that a non-optional field could not tell apart.
	if req.Msg.CrossMarkupBps != nil {
		updates["cross_markup_bps"] = req.Msg.GetCrossMarkupBps()
	}

	// The list edits this one directly, a switch per row, so it arrives on its own with nothing else
	// in the message — which is exactly why every other field has to be absent-means-untouched.
	if req.Msg.CrossLocked != nil {
		updates["cross_locked"] = req.Msg.GetCrossLocked()
	}

	// Present-and-0 means "stop holding anything back"; absent means "leave the buffer alone".
	if req.Msg.ReservedStock != nil {
		updates["reserved_stock"] = req.Msg.GetReservedStock()
	}

	// A present wrapper (even with zero items) means "replace the gallery with exactly these".
	replaceImages := req.Msg.Images != nil
	newImages := req.Msg.GetImages().GetItems()

	if replaceImages {
		coverURL, coverThumb := coverOf(newImages)
		updates["default_image_url"] = coverURL
		updates["default_image_thumbnail_url"] = coverThumb
	}

	var product product_service_models.Product

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// A correction composes from the team's code INSIDE the transaction, under the team's product-code lock
		// (lockTeamProductCodes, backlog #149): the code can change now (a-team-code-change-recomposes-its-product-codes),
		// and the recompose takes the same lock — so a correction never stores the old prefix after the change. Taken
		// before the row's lock, as the recompose takes it before the rows'.
		newCode := ""

		if req.Msg.ProductCodePart != nil {
			lockErr := lockTeamProductCodes(tx, teamID)
			if lockErr != nil {
				return lockErr
			}

			var codeErr error

			newCode, codeErr = s.productCodeFor(ctx, teamID, req.Msg.GetProductCodePart())
			if codeErr != nil {
				return codeErr
			}
		}

		// Check existence FIRST — Postgres reports 0 rows affected when an UPDATE writes identical
		// values, so inferring NotFound from RowsAffected would misfire on a no-op resubmit.
		exists, err := productExists(tx, teamID, productID)
		if err != nil {
			return err
		}

		if !exists {
			return errProductMissing
		}

		if newCode != "" {
			err = s.correctCode(ctx, tx, teamID, productID, newCode, updates)
			if err != nil {
				return err
			}
		}

		// A MOVE to another category asks it as a create does — a deleted (or unknown) one is refused, a live one held
		// until this edit commits (product_category_live.go, backlog #318). The category it already has is not a move.
		if req.Msg.CategoryId != nil {
			err = s.refileOnLiveCategory(ctx, tx, teamID, productID, req.Msg.GetCategoryId())
			if err != nil {
				return err
			}
		}

		// THE RIWAYAT LINE's "old" side: an override edit reads what it is about to change under the row's lock — after a
		// correction's own lock, before the write (product_update_log.go). The team's own edits skip it.
		var before *productBeforeEdit

		if override {
			before, err = readBeforeEdit(tx, teamID, productID, replaceImages)
			if err != nil {
				return err
			}
		}

		if len(updates) > 0 {
			err = tx.
				Model(&product_service_models.Product{}).
				Where("id = ? AND team_id = ?", productID, teamID).
				Updates(withUpdatedAt(updates)).
				Error
			if err != nil {
				return err
			}
		}

		if replaceImages {
			// Swap the whole set: drop the old rows, insert the new ones in order.
			err = tx.
				Where("product_id = ?", productID).
				Delete(&product_service_models.ProductImage{}).
				Error
			if err != nil {
				return err
			}

			rows := modelImages(newImages)
			for i := range rows {
				rows[i].ProductID = productID
			}

			if len(rows) > 0 {
				err = tx.Create(&rows).Error
				if err != nil {
					return err
				}
			}
		}

		if override {
			err = writeEditLine(tx, productID, actorID, editChanges(before, req.Msg, updates, replaceImages))
			if err != nil {
				return err
			}
		}

		return tx.
			Preload("Images", func(db *gorm.DB) *gorm.DB {
				return db.Order("position ASC, id ASC")
			}).
			Where("id = ? AND team_id = ?", productID, teamID).
			First(&product).
			Error
	})
	if err != nil {
		// productCodeFor's refusals are Connect errors already.
		var connectErr *connect.Error

		switch {
		case errors.As(err, &connectErr):
			return nil, connectErr
		case errors.Is(err, errProductMissing):
			return nil, notFound()
		case errors.Is(err, errCodeFixedByHistory):
			return nil, connect.NewError(connect.CodeFailedPrecondition, err)
		case errors.Is(err, errNoHistoryReader):
			return nil, connect.NewError(connect.CodeInternal, err)
		}

		return nil, dbError(err)
	}

	return connect.NewResponse(&productv1.ProductUpdateResponse{Product: toProto(&product)}), nil
}

// correctCode adds the composed code to the update when it CHANGES the product's code and the product has no history.
// The row is locked first, so a correction and a delete — or two corrections — of one product serialise, and the history
// is asked under that lock, as ProductDelete asks it.
func (s *Service) correctCode(
	ctx context.Context,
	tx *gorm.DB,
	teamID, productID uint64,
	newCode string,
	updates map[string]any,
) error {
	var current product_service_models.Product

	err := tx.
		Clauses(clause.Locking{Strength: "UPDATE"}).
		Select("id", "product_code").
		Where("id = ? AND team_id = ?", productID, teamID).
		Take(&current).
		Error
	if err != nil {
		return err
	}

	if current.ProductCode == newCode {
		return nil
	}

	if s.history == nil {
		return errNoHistoryReader
	}

	used, err := s.history.ProductHasHistory(ctx, productID)
	if err != nil {
		return err
	}

	if used {
		return errCodeFixedByHistory
	}

	updates["product_code"] = newCode

	return nil
}
