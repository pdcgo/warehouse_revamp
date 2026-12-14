package settlement_importer_v1_test

import (
	"context"
	"strings"
	"testing"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
)

// THE SETTLEMENT REPORT'S `unittest` ACCEPTANCE GIVEN ON THE IMPORTER — docs/acceptances/settlement/report.md id 9
// (TestSettlementReportAcceptance_9_…), one subtest per role the given names (selling:owner, selling:admin), through the
// real access interceptor (settlement_importer_acceptance_test.go's world).

// 9 — selling:owner and selling:admin want to know who carries the gap (withdrawal Rp 300.000 imported as a Shop 1 row ·
// Shop 1 has no primary CS), call ShopeeSettlementImport → the import is refused, nothing counted: one ERROR naming the
// missing primary CS, nothing stored and nothing posted to the ledger, so no figure can count it.
func TestSettlementReportAcceptance_9_AShopWithNoPrimaryCsRefusesTheImport(t *testing.T) {
	for _, role := range []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN} {
		t.Run(role.String(), func(t *testing.T) {
			w := siaSeed(t, role)

			shop := w.shops.shops[siaShop1]
			shop.PrimaryUserID = 0
			w.shops.shops[siaShop1] = shop

			messages := w.shopee(t, context.Background(), siaShop1, shopeeStatement(t,
				shopeeRow{"2026-09-03 09:00:00", "Penarikan Dana", "Penarikan Dana", "-", "Transaksi Keluar", "-300000.00", "Transaksi Selesai", "0.00"},
			))

			if len(messages) != 1 || messages[0].level != settlement_importerv1.LogLevel_LOG_LEVEL_ERROR ||
				!strings.Contains(messages[0].text, "Shop 1 has no primary CS") {
				t.Fatalf("messages = %+v, want one ERROR: Shop 1 has no primary CS", messages)
			}

			if len(w.ledger.posted()) != 0 || len(w.store.stored) != 0 || len(fileRows(t, w.db)) != 0 {
				t.Fatalf("the refused import left posts %+v, stored %v — want nothing", w.ledger.posted(), w.store.stored)
			}
		})
	}
}
