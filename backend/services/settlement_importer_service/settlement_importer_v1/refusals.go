package settlement_importer_v1

import (
	"errors"
	"fmt"

	"connectrpc.com/connect"

	marketplacev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/marketplace/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_refusal"
)

// HOW SettlementImporterService REFUSES — one helper per SettlementImporterServiceError case
// (each-service-declares-its-refusals-as-one-error-oneof; docs/faq/contract.md#how-does-a-service-refuse-a-request). Each
// keeps the Connect code and the English sentence the refusal had before, and adds its case as the error's detail; the
// frontend says it from `serviceError.settlementImporter.<case>`. A refusal sent any other way fails san_refusal's guard
// test.
//
// The shop check's sentences are also an import's ERROR line (checkShop reads them off the error, byte for byte).

var errShopNotInTeam = errors.New("This shop is not one of your team's shops — nothing was stored")

func newRefusal(code connect.Code, sentence error, err *settlement_importerv1.SettlementImporterServiceError) error {
	return san_refusal.New(code, sentence, err)
}

func uploadedFileNotFound() error {
	return newRefusal(connect.CodeNotFound, errFileMissing, &settlement_importerv1.SettlementImporterServiceError{
		Err: &settlement_importerv1.SettlementImporterServiceError_UploadedFileNotFound{
			UploadedFileNotFound: &settlement_importerv1.UploadedFileNotFoundError{},
		},
	})
}

func shopNotInTeam() error {
	return newRefusal(connect.CodeNotFound, errShopNotInTeam, &settlement_importerv1.SettlementImporterServiceError{
		Err: &settlement_importerv1.SettlementImporterServiceError_ShopNotInTeam{
			ShopNotInTeam: &settlement_importerv1.ShopNotInTeamError{},
		},
	})
}

// shopWrongMarketplace is `shop` asked for by a sync of `platform`'s, which it is not.
func shopWrongMarketplace(shop ShopCheck, platform marketplacev1.Marketplace) error {
	sentence := fmt.Errorf("%s is not a %s shop — nothing was stored", shop.Name, platformName(platform))

	return newRefusal(connect.CodeFailedPrecondition, sentence, &settlement_importerv1.SettlementImporterServiceError{
		Err: &settlement_importerv1.SettlementImporterServiceError_ShopWrongMarketplace{
			ShopWrongMarketplace: &settlement_importerv1.ShopWrongMarketplaceError{
				ShopId:      shop.ID,
				ShopName:    shop.Name,
				Marketplace: platform,
			},
		},
	})
}

// shopNoPrimaryCs is a-shop-with-no-primary-cs-cannot-import — the owner's words, the shop's name in front.
func shopNoPrimaryCs(shop ShopCheck) error {
	sentence := fmt.Errorf("%s has no primary CS — choose a primary CS first", shop.Name)

	return newRefusal(connect.CodeFailedPrecondition, sentence, &settlement_importerv1.SettlementImporterServiceError{
		Err: &settlement_importerv1.SettlementImporterServiceError_ShopNoPrimaryCs{
			ShopNoPrimaryCs: &settlement_importerv1.ShopNoPrimaryCsError{ShopId: shop.ID, ShopName: shop.Name},
		},
	})
}

func rowNotSettled(row tiktokStatementRow) error {
	sentence := fmt.Errorf(
		"row %s is not settled (settlement_status %d) — only a settled row syncs; nothing was synced", row.id, row.status)

	return newRefusal(connect.CodeInvalidArgument, sentence, &settlement_importerv1.SettlementImporterServiceError{
		Err: &settlement_importerv1.SettlementImporterServiceError_RowNotSettled{
			RowNotSettled: &settlement_importerv1.StatementRowNotSettledError{RowId: row.id, Status: row.status},
		},
	})
}

func rowWithoutCommission(row tiktokStatementRow) error {
	sentence := errors.New(
		"order row " + row.id + " came without its affiliate_commission — read its detail and sync it again; nothing was synced")

	return newRefusal(connect.CodeInvalidArgument, sentence, &settlement_importerv1.SettlementImporterServiceError{
		Err: &settlement_importerv1.SettlementImporterServiceError_RowWithoutCommission{
			RowWithoutCommission: &settlement_importerv1.StatementRowWithoutCommissionError{RowId: row.id},
		},
	})
}
