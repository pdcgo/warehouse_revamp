package main

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	expensev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/expense/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	financial_reportv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_report/v1/financial_reportv1connect"
	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	expense_v1 "github.com/pdcgo/warehouse_revamp/backend/services/expense_service/expense_v1"
	financial_account_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	financial_report_service "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service"
	financial_report_v1 "github.com/pdcgo/warehouse_revamp/backend/services/financial_report_service/financial_report_v1"
	inventory_v1 "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_v1"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	product_v1 "github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	selling_v1 "github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	team_v1 "github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// LAPORAN KEUANGAN THROUGH ITS REAL SEAMS (backlog #450): every owning service built as wire_gen.go builds it for these
// reads, the report built over the REAL adapters (financial_report_deps.go) and mounted behind the validator and the
// REAL access interceptor — then each line seeded through the service that OWNS its figure (its handler, its own event
// handler, or its own fixture row, as that service's tests seed it) and read back through the report, by both reads
// where it appears. Never a figure written into another service's table.
//
// THE SEED (fraSeed — ids far from every other test's): Selling S (Shop 1, Account 1), Warehouse W (Account 1), Warehouse
// W2, the admin team, an EMPTY selling team, and the root team (team 1, Account 1). The people are the access matrix's
// (amResolver over these teams). M is this Jakarta month; M−1, M−2, M−3 the three before it.
//
//	S  M−3  Account 1 opened at Rp 1.000.000; Uang masuk lain Rp 70.000                → Laba ditahan's earlier profit
//	   M−2  nothing                                                                    → the period with no movement
//	   M−1  Uang masuk lain Rp 10.000; Listrik Rp 60.000                               → the previous column
//	   M    order O1 placed: sale Rp 500.000, goods Rp 300.000, warehouse fee Rp 1.000 to W (settlement's sale, selling's
//	        order row, liability's ORDER_FEE); on O1 an affiliate fee −20.000, a logistic reimbursement +8.000, an
//	        external ads fee −12.000 (SettlementPost); Biaya: Iklan 150.000, Gaji 200.000, Listrik 50.000, Lainnya
//	        keluar 30.000, Prive 40.000, Setoran modal 100.000, Uang masuk lain 25.000; a transfer's shipping 4.000 paid
//	        from Account 1 (account-only); a Gudang-bayar parcel's courier 3.000 and a restock's courier (INCIDENTAL_FEE)
//	        2.000 owed to W; W2 lost S's goods worth 500; 10 units at Rp 20.000 restocked into W.
//	W  (Jan 1 − 45 days) Account 1 opened at Rp 500.000; 31 Dec last year Listrik 11.000; 1 Jan Gaji 22.000;
//	   M    Stok hilang 9.000; Uang masuk lain 5.000; earns O1's fee and the couriers'.
//	root  M  Account 1 opened at Rp 50.000; Listrik 7.000.

const (
	fraSelling    uint64 = 9_450_301
	fraWarehouse  uint64 = 9_450_302
	fraAdminTeam  uint64 = 9_450_303
	fraEmpty      uint64 = 9_450_304
	fraWarehouse2 uint64 = 9_450_305
)

type fraLine = financial_reportv1.FinancialReportLine

// fraWorld is one run: the owning services, the report behind the real chain, and what each service published.
type fraWorld struct {
	db     *gorm.DB
	teams  amTeams
	client financial_reportv1connect.FinancialReportServiceClient

	expense    *expense_v1.Service
	accounts   *financial_account_v1.Service
	liability  *liability_v1.Service
	settlement *settlement_v1.Service
	inventory  *inventory_v1.Service

	mu               sync.Mutex
	expenseEvents    []*eventsv1.Event
	settlementEvents []*eventsv1.Event
	otherEvents      []*eventsv1.Event

	account map[uint64]uint64 // team → its Account 1
	shop    uint64
}

// fraSeed builds the run with its teams and nothing else — every fixture step below adds its own.
func fraSeed(t *testing.T) *fraWorld {
	t.Helper()

	db := san_testdb.DB(t)
	w := &fraWorld{
		db:      db,
		teams:   amTeams{selling: fraSelling, warehouse: fraWarehouse, admin: fraAdminTeam, otherSelling: fraEmpty},
		account: map[uint64]uint64{},
	}

	for _, team := range []team_service_models.Team{
		{ID: fraSelling, Type: "selling", Name: "Laporan Selling", TeamCode: "FRA1"},
		{ID: fraWarehouse, Type: "warehouse", Name: "Laporan Gudang", TeamCode: "FRA2"},
		{ID: fraAdminTeam, Type: "admin", Name: "Laporan Admin", TeamCode: "FRA3"},
		{ID: fraEmpty, Type: "selling", Name: "Laporan Kosong", TeamCode: "FRA4"},
		{ID: fraWarehouse2, Type: "warehouse", Name: "Laporan Gudang 2", TeamCode: "FRA5"},
	} {
		err := db.Create(&team).Error
		if err != nil {
			t.Fatalf("seed %s: %v", team.Name, err)
		}
	}

	keep := func(list *[]*eventsv1.Event) func(context.Context, *role_basev1.Identity, *eventsv1.Event) error {
		return func(_ context.Context, _ *role_basev1.Identity, event *eventsv1.Event) error {
			w.mu.Lock()
			defer w.mu.Unlock()

			*list = append(*list, event)

			return nil
		}
	}

	// As wire_gen.go builds each, for what these reads and their seed touch; a dependency neither touches is nil.
	w.accounts = financial_account_v1.NewService(db, nil, nil, nil)
	w.expense = expense_v1.NewService(db, keep(&w.expenseEvents), NewExpensePayingAccounts(w.accounts), NewExpenseTeamSides(db), xaShops{})
	w.liability = liability_v1.NewService(db, keep(&w.otherEvents), nil, NewLiabilityTeamNamer(team_v1.NewService(db, nil, nil)))
	w.settlement = settlement_v1.NewService(db, keep(&w.settlementEvents), nil, nil, nil, nil, nil)
	products := product_v1.NewService(db, NewProductHistory(db), ioiTeamCodes{db: db}, NewProductStockNarrower(db), NewProductCategoryTree(db), nil)
	w.inventory = inventory_v1.NewService(db, &ioiLedger{}, nil, ioiSuppliers{}, nil, NewInventoryProductReader(products), nil, nil,
		NewInventoryReturnOrders(db), ioiPeople{})

	// The real adapters, each behind fraOneAtATime: san_testdb.DB is ONE transaction on ONE connection, and pgx panics
	// when two goroutines read through it at once. The report still fans every source out on its own goroutine (the
	// race detector sees the fan-out); only the database work is taken in turn, as a pool of one connection would take it.
	one := &sync.Mutex{}
	report := financial_report_v1.NewService(
		fraSerialSettlement{one, NewFinancialReportSettlement(w.settlement)},
		fraSerialExpense{one, NewFinancialReportExpense(w.expense)},
		fraSerialLiability{one, NewFinancialReportLiability(w.liability)},
		fraSerialOrders{one, NewFinancialReportOrders(selling_v1.NewAnalytic(db, nil))},
		fraSerialInventory{one, NewFinancialReportInventory(w.inventory)},
		fraSerialAccounts{one, NewFinancialReportAccounts(w.accounts)},
		fraSerialTeams{one, NewFinancialReportTeams(team_v1.NewService(db, nil, nil))},
	)

	kinds := NewTeamKinds(db)
	chain := connect.WithInterceptors(
		validate.NewInterceptor(),
		access_interceptors.NewInterceptor(san_auth.NewSigner(amSecret, time.Hour), frmResolver{amResolver{teams: w.teams}},
			access_interceptors.WithTeamKinds(kinds),
			access_interceptors.WithAgentVerifier(frmAgents{}),
		),
	)

	mux := http.NewServeMux()
	financial_report_service.NewRegister(mux, report, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.client = financial_reportv1connect.NewFinancialReportServiceClient(server.Client(), server.URL)

	return w
}

// ── one source at a time over the one test connection ──────────────────────────────────────────────────────────────

// fraOneAtATime runs one port call while holding the world's one lock.
func fraOneAtATime[T any](mu *sync.Mutex, call func() (T, error)) (T, error) {
	mu.Lock()
	defer mu.Unlock()

	return call()
}

type fraSerialSettlement struct {
	mu   *sync.Mutex
	next financial_report_v1.SettlementReader
}

func (s fraSerialSettlement) SettlementSummary(ctx context.Context, team uint64, w financial_report_v1.Window) (financial_report_v1.SettlementSummary, error) {
	return fraOneAtATime(s.mu, func() (financial_report_v1.SettlementSummary, error) { return s.next.SettlementSummary(ctx, team, w) })
}

func (s fraSerialSettlement) OrderSettlementAwaitingAsOf(ctx context.Context, team uint64, day string) (financial_report_v1.SettlementAwaiting, error) {
	return fraOneAtATime(s.mu, func() (financial_report_v1.SettlementAwaiting, error) {
		return s.next.OrderSettlementAwaitingAsOf(ctx, team, day)
	})
}

type fraSerialExpense struct {
	mu   *sync.Mutex
	next financial_report_v1.ExpenseReader
}

func (s fraSerialExpense) ExpenseDaily(ctx context.Context, team uint64, w financial_report_v1.Window) (financial_report_v1.ExpenseTotals, error) {
	return fraOneAtATime(s.mu, func() (financial_report_v1.ExpenseTotals, error) { return s.next.ExpenseDaily(ctx, team, w) })
}

type fraSerialLiability struct {
	mu   *sync.Mutex
	next financial_report_v1.LiabilityReader
}

func (s fraSerialLiability) LiabilityDaily(ctx context.Context, team uint64, w financial_report_v1.Window) (financial_report_v1.LiabilityTotals, error) {
	return fraOneAtATime(s.mu, func() (financial_report_v1.LiabilityTotals, error) { return s.next.LiabilityDaily(ctx, team, w) })
}

func (s fraSerialLiability) LiabilityPositionAsOf(ctx context.Context, team uint64, day string) (financial_report_v1.LiabilityPosition, error) {
	return fraOneAtATime(s.mu, func() (financial_report_v1.LiabilityPosition, error) {
		return s.next.LiabilityPositionAsOf(ctx, team, day)
	})
}

type fraSerialOrders struct {
	mu   *sync.Mutex
	next financial_report_v1.OrderReader
}

func (s fraSerialOrders) OrderGoods(ctx context.Context, team uint64, w financial_report_v1.Window) (financial_report_v1.OrderGoods, error) {
	return fraOneAtATime(s.mu, func() (financial_report_v1.OrderGoods, error) { return s.next.OrderGoods(ctx, team, w) })
}

type fraSerialInventory struct {
	mu   *sync.Mutex
	next financial_report_v1.InventoryReader
}

func (s fraSerialInventory) InventoryValueAsOf(ctx context.Context, team uint64, day string) (financial_report_v1.InventoryValue, error) {
	return fraOneAtATime(s.mu, func() (financial_report_v1.InventoryValue, error) { return s.next.InventoryValueAsOf(ctx, team, day) })
}

type fraSerialAccounts struct {
	mu   *sync.Mutex
	next financial_report_v1.FinancialAccountReader
}

func (s fraSerialAccounts) AccountSummary(ctx context.Context, team uint64, w financial_report_v1.Window) (financial_report_v1.AccountSummary, error) {
	return fraOneAtATime(s.mu, func() (financial_report_v1.AccountSummary, error) { return s.next.AccountSummary(ctx, team, w) })
}

func (s fraSerialAccounts) FinancialAccountShippingTotal(ctx context.Context, team uint64, w financial_report_v1.Window) (financial_report_v1.AccountShipping, error) {
	return fraOneAtATime(s.mu, func() (financial_report_v1.AccountShipping, error) {
		return s.next.FinancialAccountShippingTotal(ctx, team, w)
	})
}

type fraSerialTeams struct {
	mu   *sync.Mutex
	next financial_report_v1.TeamReader
}

func (s fraSerialTeams) TeamType(ctx context.Context, team uint64) (teamv1.TeamType, error) {
	return fraOneAtATime(s.mu, func() (teamv1.TeamType, error) { return s.next.TeamType(ctx, team) })
}

// ── days ────────────────────────────────────────────────────────────────────────────────────────────────────────────

// fraMonth is the first day of the Jakarta month `back` months before this one.
func fraMonth(back int) time.Time {
	now := time.Now().In(xaWIB)

	return time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, xaWIB).AddDate(0, -back, 0)
}

func fraDay(day time.Time) string {
	return day.Format("2006-01-02")
}

// fraJanuary is 1 January of this Jakarta year.
func fraJanuary() time.Time {
	return time.Date(time.Now().In(xaWIB).Year(), time.January, 1, 0, 0, 0, 0, xaWIB)
}

// ── the seed's steps, each through the service that owns the figure ────────────────────────────────────────────────

// fraAs is a context as the interceptor leaves it for a person acting in their role — for the seed's in-process calls.
func fraAs(person uint64, role role_basev1.Role) context.Context {
	return san_auth.WithCallerRole(san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: person}), role)
}

// fraActor is who acts for each team in the seed.
func (w *fraWorld) fraActor(team uint64) context.Context {
	switch team {
	case fraSelling:
		return fraAs(amSellOwner, role_basev1.Role_ROLE_SELLING_OWNER)
	case fraWarehouse:
		return fraAs(amWhOwner, role_basev1.Role_ROLE_WAREHOUSE_OWNER)
	}

	return fraAs(amRoot, role_basev1.Role_ROLE_ROOT)
}

// open is the team's Account 1, opened on `on` with `opening` in it (FinancialAccountCreate).
func (w *fraWorld) open(t *testing.T, team uint64, opening float64, on time.Time) {
	t.Helper()

	res, err := w.accounts.FinancialAccountCreate(w.fraActor(team), connect.NewRequest(&financial_accountv1.FinancialAccountCreateRequest{
		TeamId:         team,
		Type:           financial_accountv1.FinancialAccountType_FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT,
		Provider:       financial_accountv1.FinancialAccountProvider_FINANCIAL_ACCOUNT_PROVIDER_BCA,
		Name:           "Account 1",
		AccountNumber:  fmt.Sprintf("%d01", team),
		OpeningBalance: opening,
		OpeningOn:      fraDay(on),
	}))
	if err != nil {
		t.Fatalf("open %d's Account 1: %v", team, err)
	}

	w.account[team] = res.Msg.GetAccount().GetId()
}

// spend is a Biaya row of `typ` on `on`, paid from (or into) the team's Account 1 (ExpenseCreate) — its payment
// delivered to the account.
func (w *fraWorld) spend(t *testing.T, team uint64, typ expensev1.ExpenseType, amount float64, on time.Time) {
	t.Helper()

	_, err := w.expense.ExpenseCreate(w.fraActor(team), connect.NewRequest(&expensev1.ExpenseCreateRequest{
		TeamId:           team,
		Type:             typ,
		Amount:           amount,
		OccurredAt:       fraDay(on),
		Note:             typ.String(),
		FinanceAccountId: w.account[team],
	}))
	if err != nil {
		t.Fatalf("%d records %s %v on %s: %v", team, typ, amount, fraDay(on), err)
	}

	w.deliver(t)
}

// deliver hands what the services published to the consumers the app's broker pushes it to: an expense's payment to the
// accounts, settlement's own rows to its fold.
func (w *fraWorld) deliver(t *testing.T) {
	t.Helper()

	for {
		w.mu.Lock()
		expenses, settlements := w.expenseEvents, w.settlementEvents
		w.expenseEvents, w.settlementEvents = nil, nil
		w.mu.Unlock()

		if len(expenses) == 0 && len(settlements) == 0 {
			return
		}

		for _, event := range expenses {
			err := w.accounts.ExpensePaymentHandler()(context.Background(), event)
			if err != nil {
				t.Fatalf("financial_account's expense listener on %s: %v", event.GetEventId(), err)
			}
		}

		for _, event := range settlements {
			err := w.settlement.FoldHandler()(context.Background(), event)
			if err != nil {
				t.Fatalf("settlement's fold on %s: %v", event.GetEventId(), err)
			}
		}
	}
}

// seedSelling is S's story (see THE SEED).
func (w *fraWorld) seedSelling(t *testing.T) {
	t.Helper()

	ctx := w.fraActor(fraSelling)
	today := time.Now().In(xaWIB)

	w.open(t, fraSelling, 1_000_000, fraMonth(3))
	w.spend(t, fraSelling, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_IN, 70_000, fraMonth(3).AddDate(0, 0, 9))
	w.spend(t, fraSelling, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_IN, 10_000, fraMonth(1).AddDate(0, 0, 9))
	w.spend(t, fraSelling, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 60_000, fraMonth(1).AddDate(0, 0, 9))

	for _, e := range []struct {
		typ    expensev1.ExpenseType
		amount float64
	}{
		{expensev1.ExpenseType_EXPENSE_TYPE_ADS_MARKETPLACE, 150_000},
		{expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, 200_000},
		{expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 50_000},
		{expensev1.ExpenseType_EXPENSE_TYPE_OTHER_OUT, 30_000},
		{expensev1.ExpenseType_EXPENSE_TYPE_PRIVE, 40_000},
		{expensev1.ExpenseType_EXPENSE_TYPE_CAPITAL_DEPOSIT, 100_000},
		{expensev1.ExpenseType_EXPENSE_TYPE_OTHER_IN, 25_000},
	} {
		w.spend(t, fraSelling, e.typ, e.amount, today)
	}

	// Order O1 — selling's own row (as selling's and settlement's tests seed it), its goods and its fee frozen; then what
	// its OrderPlaced does in settlement (the sale) and in liability (the fee owed to W).
	shop := selling_service_models.Shop{TeamID: fraSelling, Name: "Shop 1", ShopCode: "FRA-S1", Marketplace: "shopee"}

	err := w.db.Create(&shop).Error
	if err != nil {
		t.Fatalf("Shop 1: %v", err)
	}

	w.shop = shop.ID
	fee := 1_000.0
	order := selling_service_models.Order{
		TeamID: fraSelling, ShopID: shop.ID, WarehouseID: fraWarehouse, Status: "pending", IdempotencyKey: newOrderKey(),
		OrderExternalRefID: "FRA-O1", PlatformTotal: 500_000, GoodsCost: 300_000, WarehouseFee: &fee, TotalCost: 301_000,
		CreatedByUserID: amSellOwner, Address: &selling_service_models.OrderAddress{CustomerName: "Budi"},
	}

	err = w.db.Create(&order).Error
	if err != nil {
		t.Fatalf("order O1: %v", err)
	}

	err = w.settlement.OrderSaleHandler()(context.Background(), &eventsv1.Event{
		EventId:    fmt.Sprintf("order-placed:%d", order.ID),
		OccurredAt: timestamppb.Now(),
		Message: &eventsv1.Event_OrderPlaced{OrderPlaced: &eventsv1.OrderPlaced{
			TeamId: fraSelling, ShopId: shop.ID, OrderId: order.ID, PlatformTotal: 500_000, ActorId: amSellOwner,
		}},
	})
	if err != nil {
		t.Fatalf("settlement opens O1's sale: %v", err)
	}

	err = w.liability.ChargeOrder(context.Background(), liability_v1.PlacedOrder{
		TeamID: fraSelling, WarehouseID: fraWarehouse, OrderID: order.ID, ActorID: amSellOwner, WarehouseFee: &fee,
	})
	if err != nil {
		t.Fatalf("liability charges O1's fee: %v", err)
	}

	for i, row := range []struct {
		typ    settlementv1.SettlementType
		change float64
	}{
		{settlementv1.SettlementType_SETTLEMENT_TYPE_AFFILIATE_FEE, -20_000},
		{settlementv1.SettlementType_SETTLEMENT_TYPE_LOGISTIC_REIMBURSEMENT, 8_000},
		{settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE, -12_000},
	} {
		_, err = w.settlement.SettlementPost(ctx, connect.NewRequest(&settlementv1.SettlementPostRequest{
			TeamId: fraSelling, OrderId: order.ID, ShopId: shop.ID, UniqueId: fmt.Sprintf("fra-o1-%d", i),
			SettlementType: row.typ, SourceType: settlementv1.SourceType_SOURCE_TYPE_MANUAL, Change: row.change,
			OccurredOn: fraDay(today),
		}))
		if err != nil {
			t.Fatalf("post %s on O1: %v", row.typ, err)
		}
	}

	w.deliver(t)

	// A transfer's shipping paid from Account 1 — no Biaya record (financial_account's own listener).
	err = w.accounts.TransferShippingHandler()(context.Background(), &eventsv1.Event{
		EventId:    "fra-transfer-1-created",
		OccurredAt: timestamppb.Now(),
		Message: &eventsv1.Event_WarehouseTransferCreated{WarehouseTransferCreated: &eventsv1.WarehouseTransferCreated{
			TransferId: 9_450_311, TeamId: fraSelling, FromWarehouseId: fraWarehouse, ToWarehouseId: fraWarehouse2,
			FinanceAccountId: w.account[fraSelling], Amount: 4_000, ActorId: amSellOwner, CreatedAtUnix: time.Now().Unix(),
		}},
	})
	if err != nil {
		t.Fatalf("a transfer's shipping on Account 1: %v", err)
	}

	// The couriers' asks W paid at its door: a Gudang-bayar parcel's (counted in Ongkos kirim) and a restock's
	// INCIDENTAL_FEE (in the goods' landed price — never Ongkos kirim). Then W2 loses goods of S's worth 500.
	err = w.liability.ChargeCustomShipmentCourier(context.Background(), liability_v1.CustomShipmentCourierCharge{
		CustomShipmentID: 9_450_312, SellingTeamID: fraSelling, WarehouseID: fraWarehouse, Amount: 3_000, ActorID: amWhOwner,
	})
	if err != nil {
		t.Fatalf("the parcel's courier: %v", err)
	}

	err = w.liability.ChargeRestockCourier(context.Background(), liability_v1.CourierCharge{
		RestockID: 9_450_313, SellingTeamID: fraSelling, WarehouseID: fraWarehouse, Amount: 2_000, ActorID: amWhOwner,
	})
	if err != nil {
		t.Fatalf("the restock's courier: %v", err)
	}

	err = NewLiabilityPoster(w.liability).PostStockDamage(context.Background(), w.db, fraSelling, fraWarehouse2, 9_450_314, amWhOwner,
		500, inventory_v1.StockDamageLost)
	if err != nil {
		t.Fatalf("W2 loses S's goods: %v", err)
	}

	// 10 units at Rp 20.000 received into W (inventory's restock create + accept).
	w.restock(t, 10, 20_000)
}

// restock is S's goods received into W, one batch on one rack.
func (w *fraWorld) restock(t *testing.T, count int64, unit float64) {
	t.Helper()

	product := insertCatalogue(t, w.db, fraSelling, "FRA-P1", "Barang Laporan", false)
	rack := rackAt(t, w.inventory, fraWarehouse, "FRA-R1")

	created, err := w.inventory.RestockRequestCreate(context.Background(), connect.NewRequest(&inventoryv1.RestockRequestCreateRequest{
		TeamId: fraSelling, WarehouseId: fraWarehouse, FinanceAccountId: 1,
		Items: []*inventoryv1.RestockRequestItem{{
			ProductId: product, ProductCode: "FRA-P1", Name: "Barang Laporan", Count: count, Total: float64(count) * unit,
			SupplierId: ioiSupplier1,
		}},
	}))
	if err != nil {
		t.Fatalf("restock create: %v", err)
	}

	item := created.Msg.GetRequest().GetItems()[0]

	_, err = w.inventory.RestockRequestAccept(context.Background(), connect.NewRequest(&inventoryv1.RestockRequestAcceptRequest{
		TeamId: fraWarehouse, RequestId: created.Msg.GetRequest().GetId(),
		Lines: []*inventoryv1.RestockRequestReceivedLine{{
			ItemId: item.GetId(), ReceivedCount: count, Placements: []*inventoryv1.RestockPlacement{spot(rack, count)},
		}},
	}))
	if err != nil {
		t.Fatalf("restock accept: %v", err)
	}
}

// seedWarehouse is W's story (see THE SEED).
func (w *fraWorld) seedWarehouse(t *testing.T) {
	t.Helper()

	january := fraJanuary()

	w.open(t, fraWarehouse, 500_000, january.AddDate(0, 0, -45))
	w.spend(t, fraWarehouse, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 11_000, january.AddDate(0, 0, -1))
	w.spend(t, fraWarehouse, expensev1.ExpenseType_EXPENSE_TYPE_BASIC_SALARY, 22_000, january)
	w.spend(t, fraWarehouse, expensev1.ExpenseType_EXPENSE_TYPE_OTHER_IN, 5_000, time.Now().In(xaWIB))

	// Stok hilang is a kind with no type and no account — inventory's write-off (expensePoster).
	err := NewExpensePoster(w.expense).PostStockLoss(w.fraActor(fraWarehouse), fraWarehouse, 9_000, "Barang hilang")
	if err != nil {
		t.Fatalf("W's stock write-off: %v", err)
	}

	w.deliver(t)
}

// seedRoot is the root team's story (see THE SEED).
func (w *fraWorld) seedRoot(t *testing.T) {
	t.Helper()

	today := time.Now().In(xaWIB)

	w.open(t, san_auth.RootTeamID, 50_000, today)
	w.spend(t, san_auth.RootTeamID, expensev1.ExpenseType_EXPENSE_TYPE_ELECTRICITY, 7_000, today)
}

// ── the reads ───────────────────────────────────────────────────────────────────────────────────────────────────────

// incomeAs is the Laba Rugi as `person` asks it of the app.
func (w *fraWorld) incomeAs(t *testing.T, person, team uint64, group analytic_basev1.GroupType, from time.Time) *financial_reportv1.FinancialReportIncomeStatementResponse {
	t.Helper()

	res, err := w.client.FinancialReportIncomeStatement(context.Background(), amReq(t, person, &financial_reportv1.FinancialReportIncomeStatementRequest{
		TeamId: team, GroupBy: group, From: fraDay(from),
	}))
	if err != nil {
		t.Fatalf("FinancialReportIncomeStatement(team %d, %s, %s) as %d: %v", team, group, fraDay(from), person, err)
	}

	return res.Msg
}

// balanceAs is the Neraca as `person` asks it of the app.
func (w *fraWorld) balanceAs(t *testing.T, person, team uint64, group analytic_basev1.GroupType, from time.Time) *financial_reportv1.FinancialReportBalanceSheetResponse {
	t.Helper()

	res, err := w.client.FinancialReportBalanceSheet(context.Background(), amReq(t, person, &financial_reportv1.FinancialReportBalanceSheetRequest{
		TeamId: team, GroupBy: group, From: fraDay(from),
	}))
	if err != nil {
		t.Fatalf("FinancialReportBalanceSheet(team %d, %s, %s) as %d: %v", team, group, fraDay(from), person, err)
	}

	return res.Msg
}

// fraFigures is a period's figures by line.
func fraFigures(p *financial_reportv1.FinancialReportPeriod) map[fraLine]float64 {
	out := map[fraLine]float64{}
	for _, f := range p.GetFigures() {
		out[f.GetLine()] = f.GetAmount()
	}

	return out
}

// fraExpect checks each wanted line's figure in the period — and that the line is drawn at all.
func fraExpect(t *testing.T, what string, p *financial_reportv1.FinancialReportPeriod, want map[fraLine]float64) {
	t.Helper()

	got := map[fraLine]*financial_reportv1.FinancialReportFigure{}
	for _, f := range p.GetFigures() {
		got[f.GetLine()] = f
	}

	for line, amount := range want {
		figure, ok := got[line]
		if !ok {
			t.Errorf("%s: %s is not among the rows %v", what, line, fraFigures(p))
			continue
		}

		if figure.GetAmount() != amount {
			t.Errorf("%s: %s = %v, want %v", what, line, figure.GetAmount(), amount)
		}
	}
}

// fraAllZero checks a period is not recorded and every figure is 0.
func fraAllZero(t *testing.T, what string, p *financial_reportv1.FinancialReportPeriod) {
	t.Helper()

	if p.GetRecorded() {
		t.Errorf("%s: recorded = true, want false", what)
	}

	if len(p.GetFigures()) == 0 {
		t.Errorf("%s: no rows at all", what)
	}

	for _, f := range p.GetFigures() {
		if f.GetAmount() != 0 {
			t.Errorf("%s: %s = %v, want 0", what, f.GetLine(), f.GetAmount())
		}
	}
}

const (
	frMonthly = analytic_basev1.GroupType_GROUP_TYPE_MONTHLY
	frYearly  = analytic_basev1.GroupType_GROUP_TYPE_YEARLY
)

// fl is a line by its short name.
func fl(name string) fraLine {
	return fraLine(financial_reportv1.FinancialReportLine_value["FINANCIAL_REPORT_LINE_"+name])
}

// ── the acceptance ───────────────────────────────────────────────────────────────────────────────────────────────────

// A SELLING TEAM, THIS MONTH: every Laba Rugi line from its owning service, the Neraca's positions, Laba ditahan from
// the earlier months, Laba periode ini equal to the Laba Rugi's Laba bersih, a Selisih — and the previous column.
func TestFinancialReportAcceptance_SellingTeamThisMonth(t *testing.T) {
	w := fraSeed(t)
	w.seedSelling(t)

	income := w.incomeAs(t, amSellOwner, fraSelling, frMonthly, fraMonth(0))

	if income.GetTeamType() != teamv1.TeamType_TEAM_TYPE_SELLING {
		t.Fatalf("team type = %v", income.GetTeamType())
	}

	fraExpect(t, "Laba Rugi, this month", income.GetCurrent(), map[fraLine]float64{
		fl("PENJUALAN"):         500_000, // settlement: O1's sale
		fl("PENDAPATAN_LAIN"):   33_000,  // expense's money in 25.000 + settlement's logistic reimbursement 8.000
		fl("JUMLAH_PENDAPATAN"): 533_000,
		fl("HPP"):               300_000, // selling: O1's GOODS cost — its Rp 1.000 fee is Biaya gudang alone
		fl("LABA_KOTOR"):        233_000,
		fl("BIAYA_MARKETPLACE"): 20_000, // settlement: the affiliate fee, kept by the platform
		fl("ADMIN_KOMISI"):      0,
		fl("IKLAN"):             162_000, // expense's Iklan 150.000 + settlement's external ads fee 12.000
		fl("ONGKOS_KIRIM"):      7_000,   // the account-only shipping 4.000 + the parcel's courier 3.000 — never the restock's 2.000
		fl("BIAYA_GUDANG"):      1_000,   // liability: O1's ORDER_FEE
		fl("GAJI"):              200_000,
		fl("OPERASIONAL"):       50_000,
		fl("LAINNYA"):           30_000, // Lainnya keluar alone — Prive and Setoran modal are Modal
		fl("JUMLAH_BEBAN"):      470_000,
		fl("LABA_BERSIH"):       -237_000,
	})

	if !income.GetCurrent().GetRecorded() || !income.GetPrevious().GetRecorded() {
		t.Errorf("recorded = %v / %v, want both", income.GetCurrent().GetRecorded(), income.GetPrevious().GetRecorded())
	}

	for _, f := range income.GetCurrent().GetFigures() {
		if f.GetNoSource() != (f.GetLine() == fl("ADMIN_KOMISI")) {
			t.Errorf("%s no_source = %v", f.GetLine(), f.GetNoSource())
		}
	}

	if _, drawn := fraFigures(income.GetCurrent())[fl("JASA_GUDANG")]; drawn {
		t.Errorf("a selling team's Laba Rugi draws Jasa gudang")
	}

	// The previous column: last month's money in and electricity alone.
	fraExpect(t, "Laba Rugi, last month", income.GetPrevious(), map[fraLine]float64{
		fl("PENJUALAN"): 0, fl("PENDAPATAN_LAIN"): 10_000, fl("OPERASIONAL"): 60_000, fl("HPP"): 0, fl("LABA_BERSIH"): -50_000,
	})

	if income.GetPrevious().GetFrom() != fraDay(fraMonth(1)) || income.GetPrevious().GetTo() != fraDay(fraMonth(0).AddDate(0, 0, -1)) {
		t.Errorf("previous = %s..%s, want last month", income.GetPrevious().GetFrom(), income.GetPrevious().GetTo())
	}

	balance := w.balanceAs(t, amSellOwner, fraSelling, frMonthly, fraMonth(0))

	fraExpect(t, "Neraca, this month", balance.GetCurrent(), map[fraLine]float64{
		// 1.000.000 opened + 70.000 + 10.000 − 60.000 − 150.000 − 200.000 − 50.000 − 30.000 − 40.000 + 100.000 + 25.000 − 4.000
		fl("KAS_BANK"):                 671_000,
		fl("SALDO_MARKETPLACE"):        0,
		fl("PIUTANG_ANTAR_TIM"):        500,     // W2 owes S for the goods it lost
		fl("PIUTANG_MARKETPLACE"):      500_000, // O1 sold, not paid out
		fl("PERSEDIAAN"):               200_000, // 10 × 20.000 held in W
		fl("JUMLAH_ASET"):              1_371_500,
		fl("UTANG_ANTAR_TIM"):          6_000, // O1's fee 1.000 + the parcel's 3.000 + the restock's courier 2.000, owed to W
		fl("JUMLAH_KEWAJIBAN"):         6_000,
		fl("MODAL"):                    1_060_000, // the opening 1.000.000 + Setoran 100.000 − Prive 40.000
		fl("LABA_DITAHAN"):             20_000,    // M−3's 70.000 + M−1's −50.000
		fl("LABA_PERIODE_INI"):         -237_000,  // the Laba Rugi's Laba bersih
		fl("JUMLAH_EKUITAS"):           843_000,
		fl("SELISIH"):                  522_500,
		fl("JUMLAH_KEWAJIBAN_EKUITAS"): 1_371_500,
	})

	// Last month's end: the account, Modal and the earlier profit — and nothing the month's moves brought.
	fraExpect(t, "Neraca, last month", balance.GetPrevious(), map[fraLine]float64{
		fl("KAS_BANK"): 1_020_000, fl("PIUTANG_MARKETPLACE"): 0, fl("PERSEDIAAN"): 0, fl("UTANG_ANTAR_TIM"): 0,
		fl("MODAL"): 1_000_000, fl("LABA_DITAHAN"): 70_000, fl("LABA_PERIODE_INI"): -50_000, fl("SELISIH"): 0,
	})
}

// A PERIOD WITH NO MOVEMENT: S's M−2 — the Laba Rugi all 0 but recorded (the account held its rows), the Neraca's
// positions carried from M−3, the previous column M−3's profit.
func TestFinancialReportAcceptance_APeriodWithNoMovement(t *testing.T) {
	w := fraSeed(t)
	w.seedSelling(t)

	income := w.incomeAs(t, amSellOwner, fraSelling, frMonthly, fraMonth(2))

	if !income.GetCurrent().GetRecorded() {
		t.Errorf("M−2 recorded = false — the account held rows by then")
	}

	for _, f := range income.GetCurrent().GetFigures() {
		if f.GetAmount() != 0 {
			t.Errorf("M−2's Laba Rugi: %s = %v, want 0", f.GetLine(), f.GetAmount())
		}
	}

	fraExpect(t, "Laba Rugi M−3", income.GetPrevious(), map[fraLine]float64{fl("PENDAPATAN_LAIN"): 70_000, fl("LABA_BERSIH"): 70_000})

	balance := w.balanceAs(t, amSellOwner, fraSelling, frMonthly, fraMonth(2))

	fraExpect(t, "Neraca M−2", balance.GetCurrent(), map[fraLine]float64{
		fl("KAS_BANK"): 1_070_000, fl("MODAL"): 1_000_000, fl("LABA_DITAHAN"): 70_000, fl("LABA_PERIODE_INI"): 0,
		fl("PIUTANG_MARKETPLACE"): 0, fl("PERSEDIAAN"): 0, fl("UTANG_ANTAR_TIM"): 0, fl("SELISIH"): 0,
	})

	fraExpect(t, "Neraca M−3", balance.GetPrevious(), map[fraLine]float64{
		fl("KAS_BANK"): 1_070_000, fl("MODAL"): 1_000_000, fl("LABA_DITAHAN"): 0, fl("LABA_PERIODE_INI"): 70_000,
	})
}

// A WAREHOUSE: Jasa gudang from the ledger, Stok hilang from Biaya, its positions — and the previous column across
// January (MONTHLY) and a year back (YEARLY).
func TestFinancialReportAcceptance_Warehouse(t *testing.T) {
	w := fraSeed(t)
	w.seedSelling(t)
	w.seedWarehouse(t)

	income := w.incomeAs(t, amWhOwner, fraWarehouse, frMonthly, fraMonth(0))

	if income.GetTeamType() != teamv1.TeamType_TEAM_TYPE_WAREHOUSE {
		t.Fatalf("team type = %v", income.GetTeamType())
	}

	fraExpect(t, "W's Laba Rugi, this month", income.GetCurrent(), map[fraLine]float64{
		fl("JASA_GUDANG"):     1_000, // O1's fee, earned
		fl("PENDAPATAN_LAIN"): 5_000,
		fl("STOK_HILANG"):     9_000,
		fl("LAINNYA"):         0,
	})

	for _, l := range []string{"PENJUALAN", "HPP", "ONGKOS_KIRIM", "BIAYA_GUDANG", "IKLAN"} {
		if _, drawn := fraFigures(income.GetCurrent())[fl(l)]; drawn {
			t.Errorf("a warehouse's Laba Rugi draws %s", l)
		}
	}

	balance := w.balanceAs(t, amWhOwner, fraWarehouse, frMonthly, fraMonth(0))

	fraExpect(t, "W's Neraca, this month", balance.GetCurrent(), map[fraLine]float64{
		fl("KAS_BANK"):               472_000, // 500.000 − 11.000 − 22.000 + 5.000 (the write-off moves no account)
		fl("PIUTANG_ANTAR_TIM"):      6_000,   // what S owes it
		fl("UTANG_ANTAR_TIM_BARANG"): 0,
		fl("MODAL"):                  500_000,
	})

	// W2 owes for the goods it lost — the warehouse's Utang antar tim (barang).
	fraExpect(t, "W2's Neraca", w.balanceAs(t, amRoot, fraWarehouse2, frMonthly, fraMonth(0)).GetCurrent(),
		map[fraLine]float64{fl("UTANG_ANTAR_TIM_BARANG"): 500, fl("PIUTANG_ANTAR_TIM"): 0})

	january := fraJanuary()

	monthly := w.incomeAs(t, amWhOwner, fraWarehouse, frMonthly, january)
	if monthly.GetPrevious().GetFrom() != fraDay(january.AddDate(0, -1, 0)) || monthly.GetPrevious().GetTo() != fraDay(january.AddDate(0, 0, -1)) {
		t.Errorf("January's previous = %s..%s, want last December", monthly.GetPrevious().GetFrom(), monthly.GetPrevious().GetTo())
	}

	fraExpect(t, "W, January", monthly.GetCurrent(), map[fraLine]float64{fl("GAJI"): 22_000})
	fraExpect(t, "W, last December", monthly.GetPrevious(), map[fraLine]float64{fl("OPERASIONAL"): 11_000, fl("GAJI"): 0})

	yearly := w.incomeAs(t, amWhOwner, fraWarehouse, frYearly, january)
	if yearly.GetCurrent().GetTo() != fraDay(january.AddDate(1, 0, -1)) || yearly.GetPrevious().GetFrom() != fraDay(january.AddDate(-1, 0, 0)) {
		t.Errorf("YEARLY = %s..%s, previous from %s", yearly.GetCurrent().GetFrom(), yearly.GetCurrent().GetTo(), yearly.GetPrevious().GetFrom())
	}

	fraExpect(t, "W, this year", yearly.GetCurrent(), map[fraLine]float64{
		fl("GAJI"): 22_000, fl("JASA_GUDANG"): 1_000, fl("STOK_HILANG"): 9_000, fl("PENDAPATAN_LAIN"): 5_000,
	})
	fraExpect(t, "W, last year", yearly.GetPrevious(), map[fraLine]float64{
		fl("OPERASIONAL"): 11_000, fl("GAJI"): 0, fl("JASA_GUDANG"): 0, fl("LABA_BERSIH"): -11_000,
	})

	yearEnd := w.balanceAs(t, amWhOwner, fraWarehouse, frYearly, january)
	fraExpect(t, "W's Neraca at last year's end", yearEnd.GetPrevious(), map[fraLine]float64{
		fl("KAS_BANK"): 489_000, fl("MODAL"): 500_000, fl("LABA_PERIODE_INI"): -11_000, fl("LABA_DITAHAN"): 0,
	})
}

// THE ROOT TEAM: the warehouse's Laba Rugi without Jasa gudang, the warehouse's Neraca — read by Root.
func TestFinancialReportAcceptance_RootTeam(t *testing.T) {
	w := fraSeed(t)
	w.seedRoot(t)

	income := w.incomeAs(t, amRoot, san_auth.RootTeamID, frMonthly, fraMonth(0))

	if income.GetTeamType() != teamv1.TeamType_TEAM_TYPE_ROOT {
		t.Fatalf("team type = %v", income.GetTeamType())
	}

	lines := []fraLine{}
	for _, f := range income.GetCurrent().GetFigures() {
		lines = append(lines, f.GetLine())
	}

	want := []fraLine{
		fl("PENDAPATAN_LAIN"), fl("JUMLAH_PENDAPATAN"), fl("GAJI"), fl("OPERASIONAL"), fl("LAINNYA"), fl("STOK_HILANG"),
		fl("JUMLAH_BEBAN"), fl("LABA_BERSIH"),
	}
	if fmt.Sprint(lines) != fmt.Sprint(want) {
		t.Errorf("root's Laba Rugi rows = %v\nwant %v", lines, want)
	}

	fraExpect(t, "root's Laba Rugi", income.GetCurrent(), map[fraLine]float64{fl("OPERASIONAL"): 7_000, fl("LABA_BERSIH"): -7_000})

	balance := w.balanceAs(t, amRoot, san_auth.RootTeamID, frMonthly, fraMonth(0))

	fraExpect(t, "root's Neraca", balance.GetCurrent(), map[fraLine]float64{
		fl("KAS_BANK"): 43_000, fl("PIUTANG_ANTAR_TIM"): 0, fl("UTANG_ANTAR_TIM_BARANG"): 0, fl("MODAL"): 50_000,
		fl("LABA_PERIODE_INI"): -7_000,
	})

	if _, drawn := fraFigures(balance.GetCurrent())[fl("PERSEDIAAN")]; drawn {
		t.Errorf("root's Neraca draws Persediaan")
	}
}

// AN EMPTY TEAM: both periods not recorded, every figure 0 — on both reads, while the other teams hold money.
func TestFinancialReportAcceptance_AnEmptyTeam(t *testing.T) {
	w := fraSeed(t)
	w.seedSelling(t)

	income := w.incomeAs(t, amRoot, fraEmpty, frMonthly, fraMonth(0))
	fraAllZero(t, "Laba Rugi current", income.GetCurrent())
	fraAllZero(t, "Laba Rugi previous", income.GetPrevious())

	balance := w.balanceAs(t, amRoot, fraEmpty, frMonthly, fraMonth(0))
	fraAllZero(t, "Neraca current", balance.GetCurrent())
	fraAllZero(t, "Neraca previous", balance.GetPrevious())
}

// fraPlacedWithDeductions is an order's placement as selling emits it once the order carries the marketplace's
// breakdown (#495): the buyer paid 105.000; Subtotal Pesanan 100.000, Biaya Platform −8.000, Biaya Layanan −6.000,
// Voucher & Subsidi +2.000 — the marketplace will pay out 88.000 (an-order-carries-its-marketplace-deductions).
func fraPlacedWithDeductions(orderID uint64) *eventsv1.Event {
	return &eventsv1.Event{
		EventId:    fmt.Sprintf("order-placed:%d", orderID),
		OccurredAt: timestamppb.Now(),
		Message: &eventsv1.Event_OrderPlaced{OrderPlaced: &eventsv1.OrderPlaced{
			TeamId: fraSelling, ShopId: 9_450_330, OrderId: orderID, PlatformTotal: 105_000, ActorId: amSellOwner,
			IncomeBreakdown: &eventsv1.OrderPlacedIncome{
				SubTotal: 100_000,
				Deductions: []*eventsv1.OrderPlacedIncomeDeduction{
					{Name: "Biaya Platform", Code: "PLATFORM_FEES", Amount: -8_000},
					{Name: "Biaya Layanan", Code: "SERVICE_FEES", Amount: -6_000},
					{Name: "Voucher & Subsidi", Code: "REBATE_AND_VOUCHER", Amount: 2_000},
				},
				Total: 88_000,
			},
		}},
	}
}

// AN ORDER WITH ITS DEDUCTIONS (#504, owner A): Penjualan counts its subtotal and Biaya marketplace takes what the
// marketplace named it keeps, so the profit is what it pays out — Order C: Penjualan 100.000, Biaya marketplace 12.000,
// Laba bersih 88.000 = its Dana cair. An order with a breakdown placed and cancelled in the period adds nothing to
// either line. The same on a day (Harian), and in the Neraca's Laba periode ini.
func TestFinancialReportAcceptance_AnOrderWithItsDeductions(t *testing.T) {
	w := fraSeed(t)
	ctx := w.fraActor(fraSelling)

	for _, event := range []*eventsv1.Event{
		fraPlacedWithDeductions(9_450_331), // Order C
		fraPlacedWithDeductions(9_450_332), // Order D, cancelled below
		{
			EventId:    "order-cancelled:9450332",
			OccurredAt: timestamppb.Now(),
			Message: &eventsv1.Event_OrderCancelled{OrderCancelled: &eventsv1.OrderCancelled{
				TeamId: fraSelling, ShopId: 9_450_330, OrderId: 9_450_332, ActorId: amSellOwner,
			}},
		},
	} {
		err := w.settlement.OrderSaleHandler()(context.Background(), event)
		if err != nil {
			t.Fatalf("settlement on %s: %v", event.GetEventId(), err)
		}
	}

	// Order C's payout: exactly what the marketplace said it would pay.
	_, err := w.settlement.SettlementPost(ctx, connect.NewRequest(&settlementv1.SettlementPostRequest{
		TeamId: fraSelling, OrderId: 9_450_331, ShopId: 9_450_330, UniqueId: "fra-c-payout",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND, SourceType: settlementv1.SourceType_SOURCE_TYPE_MANUAL,
		Change: 88_000, OccurredOn: fraDay(time.Now().In(xaWIB)),
	}))
	if err != nil {
		t.Fatalf("Order C's payout: %v", err)
	}

	w.deliver(t)

	want := map[fraLine]float64{
		fl("PENJUALAN"):         100_000, // Order C's subtotal; D's sale taken back by its cancel
		fl("HPP"):               0,
		fl("BIAYA_MARKETPLACE"): 12_000, // Order C's deductions 8.000 + 6.000 − 2.000; D's netted by its cancel
		fl("JUMLAH_BEBAN"):      12_000,
		fl("LABA_BERSIH"):       88_000, // = the payout
	}

	income := w.incomeAs(t, amSellOwner, fraSelling, frMonthly, fraMonth(0))
	fraExpect(t, "Laba Rugi, this month", income.GetCurrent(), want)

	day := w.incomeAs(t, amSellOwner, fraSelling, analytic_basev1.GroupType_GROUP_TYPE_DAILY, time.Now().In(xaWIB))
	fraExpect(t, "Laba Rugi, today", day.GetCurrent(), want)

	balance := w.balanceAs(t, amSellOwner, fraSelling, frMonthly, fraMonth(0))
	fraExpect(t, "Neraca, this month", balance.GetCurrent(), map[fraLine]float64{fl("LABA_PERIODE_INI"): 88_000})
}
