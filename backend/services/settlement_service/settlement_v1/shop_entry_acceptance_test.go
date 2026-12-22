package settlement_v1_test

import (
	"context"
	"errors"
	"strings"
	"testing"

	"connectrpc.com/connect"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
)

// THE SHOP ENTRIES' `unittest` ACCEPTANCE GIVENS — docs/acceptances/settlement/shop_entry.md, one test per id
// (TestShopEntryAcceptance_<id>_…), one subtest per role the given names (selling:owner, selling:admin).
//
// The WHEN is called as the app serves it — settlement_service's register behind the validator and the REAL access
// interceptor (order_settlement_acceptance_test.go's world), each role's person in Selling 1. The givens' rows are
// posted in-process as the importer's and the person's posts land, the shop answering for its own rows (ShopPrimary).

// THE SEED: Selling 1 (owner, admin, CS); Shop 1 sells on Shopee, Shop 2 on TikTok, the CS the primary of both.
const seaShop2 uint64 = 9_412

var seaRoles = []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_ADMIN}

// seaShops is the shop's answer: Shop 1 and Shop 2 are Selling 1's, the CS their primary; anything else is not found.
type seaShops struct{}

func (seaShops) PrimaryUser(_ context.Context, teamID, shopID, _ uint64) (uint64, error) {
	if teamID == osaSelling1 && (shopID == osaShop1 || shopID == seaShop2) {
		return osaPerson(role_basev1.Role_ROLE_SELLING_CS), nil
	}

	return 0, connect.NewError(connect.CodeNotFound, errors.New("shop not found"))
}

// shopRow posts one shop-addressed row in-process — an imported line, or a person's — and answers its id.
func (w *osaWorld) shopRow(
	t *testing.T,
	shopID uint64,
	key string,
	settlementType settlementv1.SettlementType,
	change float64,
) uint64 {
	t.Helper()

	res, err := w.svc.PostEntry(context.Background(), settlement_v1.PostInput{
		TeamID:         osaSelling1,
		ShopID:         shopID,
		UniqueID:       key,
		SettlementType: settlementType,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
		Change:         change,
		OccurredOn:     osaDay,
		ActorID:        osaPerson(role_basev1.Role_ROLE_SELLING_CS),
	})
	if err != nil {
		t.Fatalf("shop row %s: %v", key, err)
	}

	return res.Entry.ID
}

// postedDay is the day the ledger learned row `id` — the day the report reads it on.
func (w *osaWorld) postedDay(t *testing.T, id uint64) string {
	t.Helper()

	var day string

	err := w.db.
		Model(&settlement_service_models.SettlementLog{}).
		Select("to_char(posted_on, 'YYYY-MM-DD')").
		Where("id = ?", id).
		Scan(&day).
		Error
	if err != nil || day == "" {
		t.Fatalf("read row %d's posted day: %q, %v", id, day, err)
	}

	return day
}

// rowIDs is the ids the list's page carries.
func rowIDs(res *settlementv1.ShopSettlementEntryListResponse) map[uint64]bool {
	out := map[uint64]bool{}

	for id := range entriesOf(res) {
		out[id] = true
	}

	return out
}

// 3 — selling:owner and selling:admin want to see money not tied to an order (withdrawal Rp 300.000 imported on Shop 1 ·
// shop ads fee Rp 20.000 on Shop 1 · imported row with no order: payout Rp 75.000 on Shop 1), call
// ShopSettlementEntryList → withdrawal counted in withdrawn, not in received.
func TestShopEntryAcceptance_3_AWithdrawalIsWithdrawnNotReceived(t *testing.T) {
	for _, role := range seaRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := osaSeedShops(t, role, seaShops{})

			w.shopRow(t, osaShop1, "shopee:penarikan_dana:3", settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL, -300_000)
			w.shopRow(t, osaShop1, "shopee:ads:3", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, -20_000)
			w.shopRow(t, osaShop1, "shopee:rincian_transaksi:3", settlementv1.SettlementType_SETTLEMENT_TYPE_FUND, 75_000)

			got := w.shopEntries(t, &settlementv1.ShopSettlementEntryListFilter{})

			if len(entriesOf(got)) != 3 {
				t.Fatalf("%d rows, want the 3 shop rows", len(entriesOf(got)))
			}

			if got.GetTotalWithdrawn() != 300_000 || got.GetTotalReceived() != 75_000-20_000 {
				t.Fatalf("withdrawn %v, received %v — want the 300.000 withdrawn and only 55.000 received",
					got.GetTotalWithdrawn(), got.GetTotalReceived())
			}
		})
	}
}

// 7 — selling:owner and selling:admin want to find a shop's entries (Shop 1: withdrawal Rp 100.000, ads fees Rp 20.000 and
// Rp 7.000, payout Rp 60.000 · Shop 2: ads fee Rp 30.000, withdrawal Rp 50.000 · filter shop: Shop 1 · filter kind: ads
// fee), call ShopSettlementEntryList → cards total only the filtered rows.
func TestShopEntryAcceptance_7_TheCardsTotalOnlyTheFilteredRows(t *testing.T) {
	for _, role := range seaRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := osaSeedShops(t, role, seaShops{})

			w.shopRow(t, osaShop1, "s1-withdrawal", settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL, -100_000)
			fee20 := w.shopRow(t, osaShop1, "s1-ads-20", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, -20_000)
			fee7 := w.shopRow(t, osaShop1, "s1-ads-7", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, -7_000)
			w.shopRow(t, osaShop1, "s1-payout", settlementv1.SettlementType_SETTLEMENT_TYPE_FUND, 60_000)
			w.shopRow(t, seaShop2, "s2-ads-30", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, -30_000)
			w.shopRow(t, seaShop2, "s2-withdrawal", settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL, -50_000)

			got := w.shopEntries(t, &settlementv1.ShopSettlementEntryListFilter{
				ShopId:          osaShop1,
				SettlementTypes: []settlementv1.SettlementType{settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE},
			})

			ids := rowIDs(got)
			if len(ids) != 2 || !ids[fee20] || !ids[fee7] {
				t.Fatalf("rows %v, want only Shop 1's two ads fees (%d, %d)", ids, fee20, fee7)
			}

			if got.GetTotalReceived() != -27_000 || got.GetTotalWithdrawn() != 0 {
				t.Fatalf("received %v, withdrawn %v — want the filtered −27.000 and no withdrawal",
					got.GetTotalReceived(), got.GetTotalWithdrawn())
			}
		})
	}
}

// 9 — selling:owner and selling:admin want to undo a wrong shop entry (payout Rp 60.000 on Shop 2 · ads fee Rp 25.000
// imported on Shop 2, the wrong shop), call SettlementPost with its reversal → received back to before · settlement
// analytic metric back to before.
func TestShopEntryAcceptance_9_AReversalPutsReceivedAndTheMetricBack(t *testing.T) {
	for _, role := range seaRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := osaSeedShops(t, role, seaShops{})

			payout := w.shopRow(t, seaShop2, "s2-payout-9", settlementv1.SettlementType_SETTLEMENT_TYPE_FUND, 60_000)
			day := w.postedDay(t, payout)
			w.fold(t)

			onShop2 := &settlementv1.ShopSettlementEntryListFilter{ShopId: seaShop2}
			byShop := func() *settlementv1.SettlementMetric {
				return w.metric(t, day, analytic_basev1.GroupType_GROUP_TYPE_SHOP, idKeys(seaShop2)).
					GetSettlementById().GetItems()[seaShop2]
			}

			receivedBefore := w.shopEntries(t, onShop2).GetTotalReceived()
			metricBefore := byShop()

			if receivedBefore != 60_000 || metricBefore.GetReceived() != 60_000 {
				t.Fatalf("before the wrong fee: list received %v, metric %+v — want 60.000 on both", receivedBefore, metricBefore)
			}

			wrong := w.shopRow(t, seaShop2, "s2-ads-25-9", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, -25_000)
			w.fold(t)

			if w.shopEntries(t, onShop2).GetTotalReceived() != 35_000 {
				t.Fatalf("the wrong fee did not land: received %v", w.shopEntries(t, onShop2).GetTotalReceived())
			}

			reversal, err := w.send(w.token, &settlementv1.SettlementPostRequest{
				TeamId:         osaSelling1,
				ShopId:         seaShop2,
				UniqueId:       "reverse-9",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE,
				SourceType:     settlementv1.SourceType_SOURCE_TYPE_MANUAL,
				Change:         25_000,
				OccurredOn:     osaDay,
				ReversesId:     wrong,
			})
			if err != nil {
				t.Fatalf("%s's reversal: %v", role, err)
			}

			if reversal.GetEntry().GetShopId() != seaShop2 || reversal.GetEntry().GetOrderId() != 0 {
				t.Fatalf("the reversal = %+v, want a row on Shop 2 with no order", reversal.GetEntry())
			}

			w.fold(t)

			if got := w.shopEntries(t, onShop2).GetTotalReceived(); got != receivedBefore {
				t.Errorf("after the reversal the list's received is %v, want %v as before", got, receivedBefore)
			}

			metricAfter := byShop()
			if metricAfter.GetReceived() != metricBefore.GetReceived() || metricAfter.GetPositionToDate() != metricBefore.GetPositionToDate() {
				t.Errorf("after the reversal Shop 2's metric reads %+v, want %+v as before", metricAfter, metricBefore)
			}
		})
	}
}

// 11 — selling:owner and selling:admin want to undo a wrong shop entry (ads fee Rp 18.000 on Shop 1 · reversed by 2
// people at once), call SettlementPost → reversed once: the owner and the admin each send a reversal under their own key;
// whichever lands second — run both ways round — is refused as already reversed, and one row reverses the fee.
//
// ⚠ The test database is one transaction on one connection, so the two calls cannot overlap here; the same rule under
// real concurrency (8 racers on committed connections, the account's row lock) is TestRace_SettlementPost_AShopEntryIsReversedOnce.
func TestShopEntryAcceptance_11_TwoPeopleReverseItOnce(t *testing.T) {
	for _, order := range [][]role_basev1.Role{seaRoles, {seaRoles[1], seaRoles[0]}} {
		t.Run(order[0].String()+"_first", func(t *testing.T) {
			w := osaSeedShops(t, order[0], seaShops{})

			fee := w.shopRow(t, osaShop1, "s1-ads-18", settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, -18_000)

			errs := make([]error, len(order))

			for i, role := range order {
				_, errs[i] = w.send(w.tokenOf(t, role), &settlementv1.SettlementPostRequest{
					TeamId:         osaSelling1,
					ShopId:         osaShop1,
					UniqueId:       "reverse-11-" + role.String(),
					SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE,
					SourceType:     settlementv1.SourceType_SOURCE_TYPE_MANUAL,
					Change:         18_000,
					OccurredOn:     osaDay,
					ReversesId:     fee,
				})
			}

			if errs[0] != nil {
				t.Fatalf("%s's reversal, the first: %v", order[0], errs[0])
			}

			if connect.CodeOf(errs[1]) != connect.CodeFailedPrecondition || !strings.Contains(errs[1].Error(), "already reversed") {
				t.Fatalf("%s's reversal, the second, answered %v — want failed_precondition, already reversed", order[1], errs[1])
			}

			wantRefusal(t, errs[1], "already_reversed")

			var reversals int64

			err := w.db.
				Model(&settlement_service_models.SettlementLog{}).
				Where("reverses_id = ?", fee).
				Count(&reversals).
				Error
			if err != nil {
				t.Fatalf("count the reversals: %v", err)
			}

			if reversals != 1 {
				t.Fatalf("the fee is reversed by %d rows, want once", reversals)
			}
		})
	}
}
