package product_v1

import (
	"errors"
	"fmt"

	"connectrpc.com/connect"

	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW product_service REFUSES — one helper per ProductServiceError case (each-service-declares-its-refusals-as-one-error-oneof;
// docs/faq/contract.md#how-does-a-service-refuse-a-request). Each keeps the Connect code and the English sentence the
// refusal had before, and adds its case as the error's detail; the frontend says it from `serviceError.product.<case>`.
// A refusal sent any other way fails san_refusal's guard test.

var (
	errProductCodeTaken  = errors.New("a product with this product code already exists — an archived one keeps its code, so check the archive too")
	errBundleNameEmpty   = errors.New("a bundle needs a name")
	errUnknownLockFilter = errors.New("unknown lock filter")
)

func refuse(code connect.Code, sentence error, err *productv1.ProductServiceError) error {
	return san_refusal.New(code, sentence, err)
}

// ── products ──

func productNotFound() error {
	return refuse(connect.CodeNotFound, errProductMissing, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_ProductNotFound{ProductNotFound: &productv1.ProductNotFoundError{}},
	})
}

func productCodeTaken() error {
	return refuse(connect.CodeAlreadyExists, errProductCodeTaken, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_ProductCodeTaken{ProductCodeTaken: &productv1.ProductCodeTakenError{}},
	})
}

func productCodePartBlank() error {
	return refuse(connect.CodeInvalidArgument, errBlankCodePart, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_ProductCodePartBlank{ProductCodePartBlank: &productv1.ProductCodePartBlankError{}},
	})
}

func teamHasNoCode(teamID uint64) error {
	return refuse(connect.CodeFailedPrecondition, errTeamHasNoCode, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_TeamHasNoCode{TeamHasNoCode: &productv1.TeamHasNoCodeError{TeamId: teamID}},
	})
}

func productCodeFixed(productID uint64) error {
	return refuse(connect.CodeFailedPrecondition, errCodeFixedByHistory, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_ProductCodeFixed{
			ProductCodeFixed: &productv1.ProductCodeFixedError{ProductId: productID},
		},
	})
}

func productHasHistory(productID uint64) error {
	return refuse(connect.CodeFailedPrecondition, errProductHasHistory, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_ProductHasHistory{
			ProductHasHistory: &productv1.ProductHasHistoryError{ProductId: productID},
		},
	})
}

func productInABundle(productID uint64, bundles int64) error {
	return refuse(connect.CodeFailedPrecondition, errProductInABundle, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_ProductInABundle{
			ProductInABundle: &productv1.ProductInABundleError{ProductId: productID, Bundles: uint32(bundles)},
		},
	})
}

func notAResearchTeam(teamID uint64) error {
	return refuse(connect.CodeFailedPrecondition, errNotAResearchTeam, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_NotAResearchTeam{NotAResearchTeam: &productv1.NotAResearchTeamError{TeamId: teamID}},
	})
}

// categoryDeleted is a create, or an edit that MOVES the product, naming a category that is deleted or never existed
// (product_category_live.go). The product form reads the case and says it under Kategori.
func categoryDeleted(categoryID uint64) error {
	return refuse(connect.CodeFailedPrecondition, fmt.Errorf("%w (category %d)", errCategoryGone, categoryID),
		&productv1.ProductServiceError{
			Err: &productv1.ProductServiceError_CategoryDeleted{
				CategoryDeleted: &productv1.CategoryDeletedError{CategoryId: categoryID},
			},
		})
}

// ── the list and Discover filters ──

func listOnlyFilter() error {
	return refuse(connect.CodeInvalidArgument, errListOnlyFilter, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_ListOnlyFilter{ListOnlyFilter: &productv1.ListOnlyFilterError{}},
	})
}

func discoverOnlyFilter() error {
	return refuse(connect.CodeInvalidArgument, errDiscoverOnlyFilter, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_DiscoverOnlyFilter{DiscoverOnlyFilter: &productv1.DiscoverOnlyFilterError{}},
	})
}

func tagFilterListOnly() error {
	return refuse(connect.CodeInvalidArgument, errTagFilterIsTheLists, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_TagFilterListOnly{TagFilterListOnly: &productv1.TagFilterListOnlyError{}},
	})
}

func unknownLockFilter() error {
	return refuse(connect.CodeInvalidArgument, errUnknownLockFilter, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_UnknownLockFilter{UnknownLockFilter: &productv1.UnknownLockFilterError{}},
	})
}

// ── bundles ──

func bundleNotFound() error {
	return refuse(connect.CodeNotFound, errBundleMissing, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_BundleNotFound{BundleNotFound: &productv1.BundleNotFoundError{}},
	})
}

func bundleNameEmpty() error {
	return refuse(connect.CodeInvalidArgument, errBundleNameEmpty, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_BundleNameEmpty{BundleNameEmpty: &productv1.BundleNameEmptyError{}},
	})
}

func bundleProductTwice(productID uint64, productName string) error {
	return refuse(connect.CodeInvalidArgument,
		fmt.Errorf("product %d is in the bundle twice — set its quantity instead", productID),
		&productv1.ProductServiceError{
			Err: &productv1.ProductServiceError_BundleProductTwice{
				BundleProductTwice: &productv1.BundleProductTwiceError{ProductId: productID, ProductName: productName},
			},
		})
}

func bundleProductMissing(productID uint64) error {
	return refuse(connect.CodeInvalidArgument, fmt.Errorf("product %d does not exist", productID),
		&productv1.ProductServiceError{
			Err: &productv1.ProductServiceError_BundleProductMissing{
				BundleProductMissing: &productv1.BundleProductMissingError{ProductId: productID},
			},
		})
}

// bundleProductArchived keeps the sentence an archived product had before it was its own case: to a bundle it does not
// exist.
func bundleProductArchived(productID uint64, productName string) error {
	return refuse(connect.CodeInvalidArgument, fmt.Errorf("product %d does not exist", productID),
		&productv1.ProductServiceError{
			Err: &productv1.ProductServiceError_BundleProductArchived{
				BundleProductArchived: &productv1.BundleProductArchivedError{ProductId: productID, ProductName: productName},
			},
		})
}

func bundleProductLocked(productID uint64, productName string) error {
	return refuse(connect.CodeInvalidArgument, fmt.Errorf("%s is locked by its owner and cannot be added", productName),
		&productv1.ProductServiceError{
			Err: &productv1.ProductServiceError_BundleProductLocked{
				BundleProductLocked: &productv1.BundleProductLockedError{ProductId: productID, ProductName: productName},
			},
		})
}

// ── product tags ──

func productTagNotFound() error {
	return refuse(connect.CodeNotFound, errProductTagMissing, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_TagNotFound{TagNotFound: &productv1.ProductTagNotFoundError{}},
	})
}

func productTagNameEmpty() error {
	return refuse(connect.CodeInvalidArgument, errProductTagNameEmpty, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_TagNameEmpty{TagNameEmpty: &productv1.ProductTagNameEmptyError{}},
	})
}

func productTagNameTaken() error {
	return refuse(connect.CodeAlreadyExists, errProductTagNameTaken, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_TagNameTaken{TagNameTaken: &productv1.ProductTagNameTakenError{}},
	})
}

func productTagNotSystem() error {
	return refuse(connect.CodeInvalidArgument, errProductTagNotSystem, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_TagNotSystem{TagNotSystem: &productv1.ProductTagNotSystemError{}},
	})
}

func productTagAppOwned() error {
	return refuse(connect.CodeFailedPrecondition, errProductTagAppOwned, &productv1.ProductServiceError{
		Err: &productv1.ProductServiceError_TagAppOwned{TagAppOwned: &productv1.ProductTagAppOwnedError{}},
	})
}
