package category_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/category_service/category_service_models"
)

// CategoryCreate adds a node to the global taxonomy. parent_id = 0 makes it top-level; any other parent_id must be a
// live category: an id that is no category is InvalidArgument, a deleted one FailedPrecondition. The parent is HELD
// live until the insert commits (holdParent, backlog #319), so a sub-category added while its parent is being deleted
// either waits and is refused, or is waited for and counted by the delete — it never lands under a deleted parent.
func (s *Service) CategoryCreate(
	ctx context.Context,
	req *connect.Request[categoryv1.CategoryCreateRequest],
) (*connect.Response[categoryv1.CategoryCreateResponse], error) {
	category := &category_service_models.Category{
		Name:     req.Msg.GetName(),
		ParentID: parentIDPtr(req.Msg.GetParentId()),
	}

	err := s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if category.ParentID != nil {
			err := holdParent(tx, *category.ParentID)
			if err != nil {
				return err
			}
		}

		return tx.Create(category).Error
	})
	if err != nil {
		switch {
		case errors.Is(err, errParentMissing):
			return nil, connect.NewError(connect.CodeInvalidArgument, errParentMissing)
		case errors.Is(err, errParentDeleted):
			return nil, connect.NewError(connect.CodeFailedPrecondition, errParentDeleted)
		}

		return nil, dbError(err)
	}

	return connect.NewResponse(&categoryv1.CategoryCreateResponse{Category: toProto(category)}), nil
}
