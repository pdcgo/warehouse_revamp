package product_v1

import (
	"context"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_service_models"
)

// ProductLogList is a product's history, newest first, paged (backlog #149; HARD RULE 9) — the product page's Riwayat
// Produk card (the-team-code-and-product-tags-prototype-is-accepted). Two kinds of line: `code_changed`, which a team code
// change writes (a-team-code-change-recomposes-its-product-codes) — old code → new code, who, when; and `updated`, which
// ProductUpdate writes when Root or the Administrator edits the product from outside its team (backlog #179,
// a-root-edit-of-a-product-writes-a-riwayat-line) — each changed field old → new (`changes`), who, badged. Read by the team
// that OWNS the product (the request's policy keeps warehouses and other teams out); a product of another team — or none —
// is NotFound, archived ones answer.
func (s *Service) ProductLogList(
	ctx context.Context,
	req *connect.Request[productv1.ProductLogListRequest],
) (*connect.Response[productv1.ProductLogListResponse], error) {
	teamID := req.Msg.GetTeamId()
	productID := req.Msg.GetProductId()
	page := req.Msg.GetPage()

	db := s.db.WithContext(ctx)

	var owner []uint64

	err := db.
		Model(&product_service_models.Product{}).
		Where("id = ? AND team_id = ?", productID, teamID).
		Pluck("id", &owner).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	if len(owner) == 0 {
		return nil, productNotFound()
	}

	query := db.
		Model(&product_service_models.ProductLog{}).
		Where("product_id = ?", productID)

	var total int64

	err = query.
		Session(&gorm.Session{}).
		Count(&total).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	var rows []product_service_models.ProductLog

	err = query.
		Session(&gorm.Session{}).
		Order("id DESC").
		Offset(int((page.GetPage() - 1) * page.GetLimit())).
		Limit(int(page.GetLimit())).
		Find(&rows).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	logs := make([]*productv1.ProductLog, 0, len(rows))
	for i := range rows {
		logs = append(logs, productLogToProto(&rows[i]))
	}

	return connect.NewResponse(&productv1.ProductLogListResponse{
		Logs: logs,
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page.GetPage(),
			TotalPage:   totalPages(total, page.GetLimit()),
			TotalItems:  uint64(total),
		},
	}), nil
}

func productLogToProto(row *product_service_models.ProductLog) *productv1.ProductLog {
	return &productv1.ProductLog{
		Id:            row.ID,
		ProductId:     row.ProductID,
		Kind:          productLogKindToProto(row.Kind),
		OldCode:       row.OldCode,
		NewCode:       row.NewCode,
		ActorId:       row.ActorID,
		IsOverride:    row.IsOverride,
		CreatedAtUnix: row.CreatedAt.Unix(),
		Changes:       productLogChangesToProto(row.Changes),
	}
}

// productLogChangesToProto maps an `updated` line's stored changes, in their order; nil (no field) for any other line.
func productLogChangesToProto(changes product_service_models.ProductLogChanges) []*productv1.ProductLogChange {
	if len(changes) == 0 {
		return nil
	}

	out := make([]*productv1.ProductLogChange, 0, len(changes))
	for _, c := range changes {
		out = append(out, &productv1.ProductLogChange{
			Field:    productLogFieldToProto(c.Field),
			OldValue: c.Old,
			NewValue: c.New,
		})
	}

	return out
}

// productLogFieldToProto maps a stored field word to the wire enum; an unknown word is UNSPECIFIED, never a guess.
func productLogFieldToProto(field string) productv1.ProductLogField {
	switch field {
	case product_service_models.ProductLogFieldProductCode:
		return productv1.ProductLogField_PRODUCT_LOG_FIELD_PRODUCT_CODE
	case product_service_models.ProductLogFieldName:
		return productv1.ProductLogField_PRODUCT_LOG_FIELD_NAME
	case product_service_models.ProductLogFieldDescription:
		return productv1.ProductLogField_PRODUCT_LOG_FIELD_DESCRIPTION
	case product_service_models.ProductLogFieldCategory:
		return productv1.ProductLogField_PRODUCT_LOG_FIELD_CATEGORY
	case product_service_models.ProductLogFieldImages:
		return productv1.ProductLogField_PRODUCT_LOG_FIELD_IMAGES
	case product_service_models.ProductLogFieldCrossMarkup:
		return productv1.ProductLogField_PRODUCT_LOG_FIELD_CROSS_MARKUP
	case product_service_models.ProductLogFieldCrossLocked:
		return productv1.ProductLogField_PRODUCT_LOG_FIELD_CROSS_LOCKED
	case product_service_models.ProductLogFieldReservedStock:
		return productv1.ProductLogField_PRODUCT_LOG_FIELD_RESERVED_STOCK
	case product_service_models.ProductLogFieldResearch:
		return productv1.ProductLogField_PRODUCT_LOG_FIELD_RESEARCH
	default:
		return productv1.ProductLogField_PRODUCT_LOG_FIELD_UNSPECIFIED
	}
}

// productLogKindToProto maps the stored word to the wire enum; an unknown word is UNSPECIFIED, never a guess (the CHECK
// makes it unreachable).
func productLogKindToProto(kind string) productv1.ProductLogKind {
	switch kind {
	case product_service_models.ProductLogCodeChanged:
		return productv1.ProductLogKind_PRODUCT_LOG_KIND_CODE_CHANGED
	case product_service_models.ProductLogUpdated:
		return productv1.ProductLogKind_PRODUCT_LOG_KIND_UPDATED
	default:
		return productv1.ProductLogKind_PRODUCT_LOG_KIND_UNSPECIFIED
	}
}
