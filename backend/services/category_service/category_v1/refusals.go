package category_v1

import (
	"fmt"

	"connectrpc.com/connect"

	categoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/category/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW CategoryService REFUSES — one helper per CategoryServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before, and adds its case as the error's detail; the frontend says it from `serviceError.category.<case>`.
// A refusal sent any other way fails san_refusal's guard test.

func refuse(code connect.Code, sentence error, err *categoryv1.CategoryServiceError) error {
	return san_refusal.New(code, sentence, err)
}

func categoryNotFound() error {
	return refuse(connect.CodeNotFound, errCategoryMissing, &categoryv1.CategoryServiceError{
		Err: &categoryv1.CategoryServiceError_CategoryNotFound{CategoryNotFound: &categoryv1.CategoryNotFoundError{}},
	})
}

func categoryNameTaken() error {
	return refuse(connect.CodeAlreadyExists, errNameTaken, &categoryv1.CategoryServiceError{
		Err: &categoryv1.CategoryServiceError_NameTaken{NameTaken: &categoryv1.CategoryNameTakenError{}},
	})
}

func parentNotFound(parentID uint64) error {
	return refuse(connect.CodeInvalidArgument, errParentMissing, &categoryv1.CategoryServiceError{
		Err: &categoryv1.CategoryServiceError_ParentNotFound{
			ParentNotFound: &categoryv1.ParentNotFoundError{ParentId: parentID},
		},
	})
}

func parentDeleted(parentID uint64) error {
	return refuse(connect.CodeFailedPrecondition, errParentDeleted, &categoryv1.CategoryServiceError{
		Err: &categoryv1.CategoryServiceError_ParentDeleted{
			ParentDeleted: &categoryv1.ParentDeletedError{ParentId: parentID},
		},
	})
}

func selfParent(categoryID uint64) error {
	return refuse(connect.CodeInvalidArgument, errSelfParent, &categoryv1.CategoryServiceError{
		Err: &categoryv1.CategoryServiceError_SelfParent{
			SelfParent: &categoryv1.SelfParentError{CategoryId: categoryID},
		},
	})
}

func categoryHasChildren(categoryID uint64, children int64) error {
	return refuse(connect.CodeFailedPrecondition, errHasChildren, &categoryv1.CategoryServiceError{
		Err: &categoryv1.CategoryServiceError_HasChildren{
			HasChildren: &categoryv1.CategoryHasChildrenError{CategoryId: categoryID, Children: uint32(children)},
		},
	})
}

func categoryHasProducts(categoryID uint64, products int64) error {
	sentence := fmt.Errorf("%w (%d) — file them under another category first", errHasProducts, products)

	return refuse(connect.CodeFailedPrecondition, sentence, &categoryv1.CategoryServiceError{
		Err: &categoryv1.CategoryServiceError_HasProducts{
			HasProducts: &categoryv1.CategoryHasProductsError{CategoryId: categoryID, Products: uint32(products)},
		},
	})
}
