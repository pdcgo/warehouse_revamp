package main

import (
	"context"
	"sync"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	financial_reportv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	financial_report_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
	inventory_models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	product_v1 "github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	team_v1 "github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
)

// THE SELLING NERACA ON A CREATED BATCH, THROUGH ITS REAL SEAMS (backlog #560 phase C —
// docs/business/inventory/batch_decision.md#the-selling-owner-creates-a-batch point 3, and the 🔄 Modal line of
// docs/business/financial_report/context_decision.md#a-neraca-that-does-not-balance-shows-its-selisih): goods the Owner
// brings in move no account, so Modal holds every created batch's value at its Terima and the Selisih stays 0.
//
// The report is built over the REAL adapters (financial_report_deps.go) as fraSeed builds it, and inventory posts its
// stock damage into the REAL liability (NewLiabilityPoster, as wire_gen.go wires it) — so a loss raises Piutang antar
// tim and a created batch's claim gives that debt back exactly as in the app. Each step through the service that owns
// it: the account opened (financial_account), the batch created by the selling Owner, received by the warehouse, a loss
// reported at the shelf (inventory). The Neraca is this month's, read at today's end.
//
//	Account 1 opened with Rp 1.000.000                       Kas 1.000.000                     Modal 1.000.000
//	the Owner creates a batch: Kaos 10 at Rp 10.000 (Tiba)  nothing moves
//	the warehouse receives it (Terima)                       Persediaan 100.000                Modal 1.100.000
//	the warehouse loses 2 at the shelf                       Persediaan 80.000, Piutang 20.000
//	a second created batch: Kaos 5 at Rp 15.000 (Tiba)      nothing moves
//	its Terima: 2 claim the loss back, 3 mint                Persediaan 145.000, Piutang 0     Modal 1.145.000

const (
	fcbSelling   uint64 = 9_560_301
	fcbWarehouse uint64 = 9_560_302
)

type fcbWorld struct {
	db        *gorm.DB
	inventory *inventory_v1.Service
	report    *financial_report_v1.Service
	product   uint64
	rack      uint64
}

func fcbSeed(t *testing.T) *fcbWorld {
	t.Helper()

	db := san_testdb.DB(t)
	w := &fcbWorld{db: db}

	for _, team := range []team_service_models.Team{
		{ID: fcbSelling, Type: "selling", Name: "Buat Batch Selling", TeamCode: "FCB1"},
		{ID: fcbWarehouse, Type: "warehouse", Name: "Buat Batch Gudang", TeamCode: "FCB2"},
	} {
		err := db.Create(&team).Error
		if err != nil {
			t.Fatalf("seed %s: %v", team.Name, err)
		}
	}

	// As fraSeed builds each — but inventory's liability is the real one, so the loss and the claim reach the ledger.
	teams := team_v1.NewService(db, nil, nil)
	accounts := financial_account_v1.NewService(db, nil, nil, nil)
	expense := expense_v1.NewService(db, nil, NewExpensePayingAccounts(accounts), NewExpenseTeamSides(db), xaShops{})
	liability := liability_v1.NewService(db, nil, nil, NewLiabilityTeamNamer(teams))
	settlement := settlement_v1.NewService(db, nil, nil, nil, nil, nil, nil)
	products := product_v1.NewService(db, NewProductHistory(db), ioiTeamCodes{db: db}, NewProductStockNarrower(db),
		NewProductCategoryTree(db), nil)
	w.inventory = inventory_v1.NewService(db, NewLiabilityPoster(liability), nil, ioiSuppliers{}, nil,
		NewInventoryProductReader(products), nil, nil, NewInventoryReturnOrders(db), ioiPeople{})

	// One source at a time over the one test connection (fraOneAtATime).
	one := &sync.Mutex{}
	w.report = financial_report_v1.NewService(
		fraSerialSettlement{one, NewFinancialReportSettlement(settlement)},
		fraSerialExpense{one, NewFinancialReportExpense(expense)},
		fraSerialLiability{one, NewFinancialReportLiability(liability)},
		fraSerialOrders{one, NewFinancialReportOrders(selling_v1.NewAnalytic(db, nil))},
		fraSerialInventory{one, NewFinancialReportInventory(w.inventory)},
		fraSerialAccounts{one, NewFinancialReportAccounts(accounts)},
		fraSerialTeams{one, NewFinancialReportTeams(teams)},
	)

	_, err := accounts.FinancialAccountCreate(fraAs(amSellOwner, role_basev1.Role_ROLE_SELLING_OWNER),
		connect.NewRequest(&financial_accountv1.FinancialAccountCreateRequest{
			TeamId:         fcbSelling,
			Type:           financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT,
			Provider:       financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA,
			Name:           "Account 1",
			AccountNumber:  "956030101",
			OpeningBalance: 1_000_000,
			OpeningOn:      fraDay(fraMonth(1)),
		}))
	if err != nil {
		t.Fatalf("open Account 1: %v", err)
	}

	w.product = insertCatalogue(t, db, fcbSelling, "FCB-KAOS", "Kaos", false)
	w.rack = rackAt(t, w.inventory, fcbWarehouse, "FCB-R1")

	return w
}

// create is the selling Owner's created batch of Kaos at the warehouse — at Tiba, waiting for Terima.
func (w *fcbWorld) create(t *testing.T, count int64, price float64) *inventoryv1.RestockRequest {
	t.Helper()

	res, err := w.inventory.RestockRequestCreate(fraAs(amSellOwner, role_basev1.Role_ROLE_SELLING_OWNER),
		connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
			TeamId: fcbSelling, WarehouseId: fcbWarehouse, Kind: inventoryv1.RestockKind_RESTOCK_KIND_CREATE_BATCH,
			Items: []*inventoryv1.RestockRequestItem{{
				ProductId: w.product, ProductCode: "FCB-KAOS", Name: "Kaos", Count: count, PriceUnit: price,
			}},
		}))
	if err != nil {
		t.Fatalf("the Owner creates a batch of %d at %v: %v", count, price, err)
	}

	return res.Msg.GetRequest()
}

// accept is the warehouse's Terima: every unit good, on the one rack.
func (w *fcbWorld) accept(t *testing.T, rr *inventoryv1.RestockRequest) {
	t.Helper()

	item := rr.GetItems()[0]

	_, err := w.inventory.RestockRequestAccept(fraAs(amWhOwner, role_basev1.Role_ROLE_WAREHOUSE_OWNER),
		connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
			TeamId: fcbWarehouse, RequestId: rr.GetId(),
			Lines: []*inventoryv1.RestockRequestReceivedLine{{
				ItemId: item.GetId(), ReceivedCount: item.GetCount(),
				Placements: []*inventoryv1.RestockPlacement{spot(w.rack, item.GetCount())},
			}},
		}))
	if err != nil {
		t.Fatalf("Terima of created batch %d: %v", rr.GetId(), err)
	}
}

// lose is the warehouse Admin reporting n units of the first batch lost at the shelf (Stock Adjust) — the warehouse
// owes the team for them.
func (w *fcbWorld) lose(t *testing.T, n int64) {
	t.Helper()

	var batch inventory_models.Batch

	err := w.db.
		Where("team_id = ? AND product_id = ?", fcbSelling, w.product).
		Order("id").
		First(&batch).
		Error
	if err != nil {
		t.Fatalf("the batch to lose from: %v", err)
	}

	_, err = w.inventory.StockAdjust(fraAs(amWhAdmin, role_basev1.Role_ROLE_WAREHOUSE_ADMIN),
		connect.NewRequest(&inventoryv1.StockAdjustRequest{
			WarehouseId: fcbWarehouse, ProductId: w.product, Place: &inventoryv1.StockAdjustRequest_RackId{RackId: w.rack},
			ReasonType: inventoryv1.StockAdjustReason_STOCK_ADJUST_REASON_LOST, BatchId: batch.ID, Quantity: n,
			Reason: "hilang dari rak",
		}))
	if err != nil {
		t.Fatalf("lose %d: %v", n, err)
	}
}

// neraca is this month's selling Neraca, its current column (today's end), by line.
func (w *fcbWorld) neraca(t *testing.T) map[fraLine]float64 {
	t.Helper()

	res, err := w.report.FinancialReportBalanceSheet(context.Background(),
		connect.NewRequest(&financial_reportv1.FinancialReportBalanceSheetRequest{
			TeamId: fcbSelling, GroupBy: frMonthly, From: fraDay(fraMonth(0)),
		}))
	if err != nil {
		t.Fatalf("the Neraca: %v", err)
	}

	return fraFigures(res.Msg.GetCurrent())
}

// expect checks the Neraca's lines a created batch moves — and that it balances: Selisih 0.
func (w *fcbWorld) expect(t *testing.T, step string, kas, persediaan, piutang, modal float64) {
	t.Helper()

	got := w.neraca(t)

	want := map[string]float64{
		"KAS_BANK": kas, "PERSEDIAAN": persediaan, "PIUTANG_ANTAR_TIM": piutang, "MODAL": modal,
		"JUMLAH_ASET": kas + persediaan + piutang, "SELISIH": 0, "LABA_PERIODE_INI": 0, "LABA_DITAHAN": 0,
	}

	for name, amount := range want {
		if got[fl(name)] != amount {
			t.Errorf("%s: %s = %v, want %v", step, name, got[fl(name)], amount)
		}
	}
}

func TestFinancialReportCreatedBatch_TheNeracaBalancesBeforeAndAfterTerima(t *testing.T) {
	w := fcbSeed(t)

	w.expect(t, "the account alone", 1_000_000, 0, 0, 1_000_000)

	opening := w.create(t, 10, 10_000)
	w.expect(t, "created, before Terima: Persediaan and Modal unchanged", 1_000_000, 0, 0, 1_000_000)

	w.accept(t, opening)
	w.expect(t, "after Terima: Persediaan + 100.000, Modal + 100.000", 1_000_000, 100_000, 0, 1_100_000)

	w.lose(t, 2)
	w.expect(t, "2 lost at the shelf: the warehouse owes them", 1_000_000, 80_000, 20_000, 1_100_000)

	fallback := w.create(t, 5, 15_000)
	w.expect(t, "the second, before Terima", 1_000_000, 80_000, 20_000, 1_100_000)

	w.accept(t, fallback)
	w.expect(t, "its Terima claims 2 back and mints 3: Modal + the minted 45.000 only", 1_000_000, 145_000, 0, 1_145_000)
}

// correct is the warehouse Owner's Koreksi Jumlah Terima of the created batch's one line, from → to, on the one rack.
func (w *fcbWorld) correct(t *testing.T, rr *inventoryv1.RestockRequest, from, to int64) {
	t.Helper()

	_, err := w.inventory.RestockReceivedCountCorrect(fraAs(amWhOwner, role_basev1.Role_ROLE_WAREHOUSE_OWNER),
		connect.NewRequest(&inventoryv1.RestockReceivedCountCorrectRequest{
			TeamId: fcbWarehouse, RequestId: rr.GetId(), Reason: "Salah hitung saat terima",
			Lines: []*inventoryv1.ReceivedCountLine{{
				ItemId: rr.GetItems()[0].GetId(), ExpectedReceivedCount: from, ReceivedCount: to, PlacementId: w.rack,
			}},
		}))
	if err != nil {
		t.Fatalf("correct created batch %d from %d to %d: %v", rr.GetId(), from, to, err)
	}
}

// A KOREKSI JUMLAH TERIMA of a created batch fixes its Terima's own count, so the value at Terima — Modal's part — moves
// with Persediaan and the Selisih stays 0 (the parent's reading of "value at its Terima", #560).
//
//	Account 1 opened with Rp 1.000.000                       Kas 1.000.000                     Modal 1.000.000
//	the Owner creates Kaos 10 at Rp 10.000, Terima 10        Persediaan 100.000                Modal 1.100.000
//	the warehouse corrects 10 → 8                            Persediaan 80.000                 Modal 1.080.000
//	and 8 → 9                                                Persediaan 90.000                 Modal 1.090.000
func TestFinancialReportCreatedBatch_ACorrectionMovesModalWithPersediaan(t *testing.T) {
	w := fcbSeed(t)

	rr := w.create(t, 10, 10_000)
	w.accept(t, rr)
	w.expect(t, "after Terima", 1_000_000, 100_000, 0, 1_100_000)

	w.correct(t, rr, 10, 8)
	w.expect(t, "corrected 10 → 8: Persediaan and Modal − 20.000", 1_000_000, 80_000, 0, 1_080_000)

	w.correct(t, rr, 8, 9)
	w.expect(t, "corrected 8 → 9: Persediaan and Modal + 10.000", 1_000_000, 90_000, 0, 1_090_000)
}
