package settlement_v1_test

import (
	"testing"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// SOURCE_TYPE_EXTENSION (the-extension-syncs-shopee-wallet-transactions): a Shopee wallet transaction synced from the
// extension is imported money, one transaction at a time — its shop row counts for the shop's primary CS like an
// imported one (user-id-is-the-orders-creator-else-the-shops-primary-cs), the log stores the source as `extension`,
// and the wire reads it back as EXTENSION, never as another source.
func TestSettlementPost_AnExtensionShopRowCountsForThePrimaryCS(t *testing.T) {
	db := san_testdb.DB(t)
	primary := primaryIs(shopPrimaryCS)
	svc := settlement_v1.NewService(db, nil, nil, primary, nil, nil, nil)

	in := importedShopRow("shopee:wallet:7700000000000000201", settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL, -150_000)
	in.SourceType = settlementv1.SourceType_SOURCE_TYPE_EXTENSION

	result, err := postShop(t, svc, in)
	if err != nil {
		t.Fatalf("PostEntry: %v", err)
	}

	if result.Entry.UserID != shopPrimaryCS {
		t.Errorf("user_id = %d, want the primary CS %d — an extension row is imported money", result.Entry.UserID, shopPrimaryCS)
	}

	if result.Entry.ActorID != uploader {
		t.Errorf("actor_id = %d, want the person who synced %d", result.Entry.ActorID, uploader)
	}

	var stored settlement_service_models.SettlementLog

	err = db.Where("unique_id = ?", in.UniqueID).First(&stored).Error
	if err != nil {
		t.Fatalf("read the log row: %v", err)
	}

	if stored.SourceType != "extension" || result.Entry.SourceType != "extension" {
		t.Errorf("source_type stored %q / answered %q, want \"extension\"", stored.SourceType, result.Entry.SourceType)
	}
}
