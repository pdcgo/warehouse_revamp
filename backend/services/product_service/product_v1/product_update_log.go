package product_v1

import (
	"context"
	"strconv"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_service_models"
)

// A ROOT EDIT OF A PRODUCT WRITES A RIWAYAT LINE (backlog #179 part B, a-root-edit-of-a-product-writes-a-riwayat-line):
// when Root or the System Administrator edits a product of a team they hold no role in — san_auth.IsOverride, the one
// override rule (an-override-is-stamped-in-every-service) — ProductUpdate writes ONE `updated` line on the product's
// history (product_logs, the code change's table), in the same transaction as the edit: each field it changed, old → new,
// the person, is_override = true. The team's own edits write none (option B, not chosen), and neither does an edit that
// changes nothing. The Riwayat Produk card reads it through ProductLogList.

// overrideActor is who an override edit is recorded as — the signed-in person — and whether the call IS an override.
// Everyone else (the team's own Owner or Admin, a call with no person) answers false, and their edit writes no line.
func overrideActor(ctx context.Context) (uint64, bool) {
	if !san_auth.IsOverride(ctx) {
		return 0, false
	}

	identity, err := san_auth.GetIdentity(ctx)
	if err != nil {
		return 0, false
	}

	return identity.GetIdentityId(), true
}

// productBeforeEdit is what an override edit is about to change: the product's row and, when the edit replaces the
// pictures, its gallery in order.
type productBeforeEdit struct {
	product product_service_models.Product
	images  []product_service_models.ProductImage
}

// readBeforeEdit reads the product as it stands, under its row's lock — so two edits of one product serialise and each
// line's "old" is the value the edit really replaced, never one a concurrent edit already changed. The lock is FOR NO
// KEY UPDATE: exactly the one the row's own UPDATE takes a moment later, so the edit holds nothing it did not hold before
// (a tag put on — FOR KEY SHARE — still never waits for it), only earlier; a code correction's locks (the team's code,
// then the row FOR UPDATE in correctCode) are taken before it, as before. Only an override edit reads it.
func readBeforeEdit(tx *gorm.DB, teamID, productID uint64, withImages bool) (*productBeforeEdit, error) {
	before := productBeforeEdit{}

	err := tx.
		Clauses(clause.Locking{Strength: "NO KEY UPDATE"}).
		Select("id", "product_code", "name", "description", "category_id", "cross_markup_bps", "cross_locked",
			"reserved_stock", "research").
		Where("id = ? AND team_id = ?", productID, teamID).
		Take(&before.product).
		Error
	if err != nil {
		return nil, err
	}

	if !withImages {
		return &before, nil
	}

	err = tx.
		Select("url", "thumbnail_url").
		Where("product_id = ?", productID).
		Order("position ASC, id ASC").
		Find(&before.images).
		Error
	if err != nil {
		return nil, err
	}

	return &before, nil
}

// editChanges is each field the edit changes, in the form's order (code, name, description, category, pictures, markup,
// lock, minimum stock, then the Riset switch): a field the request leaves absent, or sends with the value it already has,
// is no change. A code
// correction is the code `correctCode` put into the update — it is only there when it differs. The description and the
// pictures are named with no old → new (no short text value).
func editChanges(
	before *productBeforeEdit,
	msg *productv1.ProductUpdateRequest,
	updates map[string]any,
	replaceImages bool,
) product_service_models.ProductLogChanges {
	old := &before.product
	changes := product_service_models.ProductLogChanges{}

	add := func(field, from, to string) {
		changes = append(changes, product_service_models.ProductLogChange{Field: field, Old: from, New: to})
	}

	newCode, correcting := updates["product_code"].(string)
	if correcting && newCode != old.ProductCode {
		add(product_service_models.ProductLogFieldProductCode, old.ProductCode, newCode)
	}

	if msg.Name != nil && msg.GetName() != old.Name {
		add(product_service_models.ProductLogFieldName, old.Name, msg.GetName())
	}

	if msg.Description != nil && msg.GetDescription() != old.Description {
		add(product_service_models.ProductLogFieldDescription, "", "")
	}

	if msg.CategoryId != nil && msg.GetCategoryId() != old.CategoryID {
		add(product_service_models.ProductLogFieldCategory,
			strconv.FormatUint(old.CategoryID, 10), strconv.FormatUint(msg.GetCategoryId(), 10))
	}

	if replaceImages && !sameGallery(before.images, msg.GetImages().GetItems()) {
		add(product_service_models.ProductLogFieldImages, "", "")
	}

	if msg.CrossMarkupBps != nil && msg.GetCrossMarkupBps() != old.CrossMarkupBps {
		add(product_service_models.ProductLogFieldCrossMarkup,
			strconv.FormatUint(uint64(old.CrossMarkupBps), 10), strconv.FormatUint(uint64(msg.GetCrossMarkupBps()), 10))
	}

	if msg.CrossLocked != nil && msg.GetCrossLocked() != old.CrossLocked {
		add(product_service_models.ProductLogFieldCrossLocked,
			strconv.FormatBool(old.CrossLocked), strconv.FormatBool(msg.GetCrossLocked()))
	}

	if msg.ReservedStock != nil && msg.GetReservedStock() != old.ReservedStock {
		add(product_service_models.ProductLogFieldReservedStock,
			strconv.FormatUint(uint64(old.ReservedStock), 10), strconv.FormatUint(uint64(msg.GetReservedStock()), 10))
	}

	// The Riset switch — only when the edit really changed it: ProductUpdate puts it into `updates` only then (a team
	// that is not a research team refuses the change before anything is written).
	research, marking := updates["research"].(bool)
	if marking && research != old.Research {
		add(product_service_models.ProductLogFieldResearch, strconv.FormatBool(old.Research), strconv.FormatBool(research))
	}

	return changes
}

// sameGallery is whether the pictures sent are the ones the product has — the same pictures in the same order (the
// first is the cover), each by its URL and thumbnail.
func sameGallery(old []product_service_models.ProductImage, sent []*productv1.ProductImage) bool {
	if len(old) != len(sent) {
		return false
	}

	for i := range old {
		if old[i].URL != sent[i].GetUrl() || old[i].ThumbnailURL != sent[i].GetThumbnailUrl() {
			return false
		}
	}

	return true
}

// writeEditLine appends the `updated` line — nothing when the edit changed nothing.
func writeEditLine(tx *gorm.DB, productID, actorID uint64, changes product_service_models.ProductLogChanges) error {
	if len(changes) == 0 {
		return nil
	}

	line := product_service_models.ProductLog{
		ProductID:  productID,
		Kind:       product_service_models.ProductLogUpdated,
		ActorID:    actorID,
		IsOverride: true,
		Changes:    changes,
	}

	return tx.Create(&line).Error
}
