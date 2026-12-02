package main

import (
	"bytes"
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"github.com/xuri/excelize/v2"
	"google.golang.org/protobuf/types/known/timestamppb"
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1/financial_accountv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1/sellingv1connect"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1/settlementv1connect"
	settlement_importerv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement_importer/v1/settlement_importerv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	financial_account_service "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_v1"
	selling_service "github.com/pdcgo/warehouse_revamp/backend/services/selling_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/selling_service/selling_v1"
	settlement_importer_service "github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service"
	settlement_importer_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_importer_service/settlement_importer_v1"
	settlement_service "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE SETTLEMENT AREA'S `integration` ACCEPTANCE GIVENS — the ones that cross services: the importer posting through the
// real ledger (settlement_importer.md 3, 4, 12 here; shop_entry.md 4 in shop_entry_acceptance_test.go; report.md 8 in
// settlement_report_acceptance_test.go) and selling's cancel reaching the settlement report (report.md 4). One test per
// id (Test<Area>Acceptance_<id>_…), one subtest per role the given names, each in its own database.
//
// They live here, at the composition root, because the importer reaches settlement by an RPC with no event between them
// (SettlementPost under the uploader's forwarded token) and asks selling for the shop and the orders the same way. So
// every WHEN — and every hop the app makes — is called as the app serves it: selling's, settlement's, the importer's and
// financial_account's registers behind the validator and the REAL access interceptor on ONE server, started first, and
// the importer's production adapters (importerShops, importerOrders, importerLedger, shopPrimary) as Connect clients to it
// forwarding the caller's bearer, as wire_gen.go wires them. The events the services publish are kept and handed to the
// consumers the broker pushes them to in the app — settlement's sale and fold handlers, financial_account's withdrawal
// listener — by deliver().

// THE SEED (each file's ## seed): Selling 1 (owner, admin, CS), Shop 1 on Shopee and Shop 2 on TikTok, each with a
// primary CS; User 1 and User 2, two more CS of the team (report.md).
const (
	ssaSelling1 uint64 = 9_196_501
	ssaUser1    uint64 = 9_196_561
	ssaUser2    uint64 = 9_196_562
)

var ssaAll = []role_basev1.Role{
	role_basev1.Role_ROLE_SELLING_OWNER,
	role_basev1.Role_ROLE_SELLING_ADMIN,
	role_basev1.Role_ROLE_SELLING_CS,
}

var ssaOwnerAdmin = ssaAll[:2]

// ssaPerson is the seed person holding `role` in Selling 1.
func ssaPerson(role role_basev1.Role) uint64 {
	return 9_196_520 + uint64(role)
}

// ssaSeedRoles is the access interceptor's role lookup over the seed: each person holds their one role in Selling 1;
// User 1 and User 2 are its CS.
type ssaSeedRoles struct{}

func (ssaSeedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	if team != ssaSelling1 {
		return access_interceptors.Access{}, nil
	}

	if user == ssaUser1 || user == ssaUser2 {
		return access_interceptors.Access{Role: role_basev1.Role_ROLE_SELLING_CS}, nil
	}

	for _, role := range ssaAll {
		if ssaPerson(role) == user {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (ssaSeedRoles) Invalidate(context.Context, uint64) error { return nil }

// ssaWorld is one run: the four services on one server behind the real chain, the published events, the seed's shops.
type ssaWorld struct {
	db     *gorm.DB
	signer *san_auth.Signer

	selling    *selling_v1.Service
	settlement *settlement_v1.Service
	importer   *settlement_importer_v1.Service
	finance    *financial_account_v1.Service

	imports  settlement_importerv1connect.SettlementImporterServiceClient
	orders   sellingv1connect.OrderServiceClient
	reads    settlementv1connect.SettlementServiceClient
	analytic settlementv1connect.SettlementAnalyticServiceClient
	accounts financial_accountv1connect.FinancialAccountAnalyticServiceClient

	mu               sync.Mutex
	sellingEvents    []*eventsv1.Event
	settlementEvents []*eventsv1.Event

	shop1, shop2 uint64
}

// ssaSeed builds the run; `primary` is Shop 1's primary CS (Shop 2's is the team's CS).
func ssaSeed(t *testing.T, primary uint64) *ssaWorld {
	t.Helper()

	db := san_testdb.DB(t)
	w := &ssaWorld{db: db}

	// THE SERVER FIRST — the adapters below are clients of it, under the caller's own bearer.
	mux := http.NewServeMux()
	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	forward := connect.WithInterceptors(san_auth.ForwardBearer())
	shopClient := sellingv1connect.NewShopServiceClient(server.Client(), server.URL, forward)
	orderClient := sellingv1connect.NewOrderServiceClient(server.Client(), server.URL, forward)
	writeClient := settlementv1connect.NewSettlementWriteServiceClient(server.Client(), server.URL, forward)

	keep := func(list *[]*eventsv1.Event) func(context.Context, *role_basev1.Identity, *eventsv1.Event) error {
		return func(_ context.Context, _ *role_basev1.Identity, event *eventsv1.Event) error {
			w.mu.Lock()
			defer w.mu.Unlock()

			*list = append(*list, event)

			return nil
		}
	}

	w.selling = selling_v1.NewService(db, nil, keep(&w.sellingEvents), nil, nil, runsEveryShop{}, nil, nil, nil, nil, nil)
	w.importer = settlement_importer_v1.NewService(db,
		NewImporterShopChecker(shopClient),
		NewImporterOrderFinder(orderClient),
		&keptStatements{},
		NewImporterLedger(writeClient))
	w.settlement = settlement_v1.NewService(db, keep(&w.settlementEvents), nil, NewShopPrimary(shopClient), nil,
		NewSettlementStatementSources(w.importer), nil)
	w.finance = financial_account_v1.NewService(db, nil, nil, nil)

	w.signer = san_auth.NewSigner("settlement-area-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(w.signer, ssaSeedRoles{}))

	selling_service.NewRegister(mux, w.selling, selling_v1.NewAnalytic(db, nil), chain)()
	settlement_service.NewRegister(mux, w.settlement, chain)()
	settlement_importer_service.NewRegister(mux, w.importer, chain)()
	financial_account_service.NewRegister(mux, w.finance, chain)()

	w.imports = settlement_importerv1connect.NewSettlementImporterServiceClient(server.Client(), server.URL)
	w.orders = sellingv1connect.NewOrderServiceClient(server.Client(), server.URL)
	w.reads = settlementv1connect.NewSettlementServiceClient(server.Client(), server.URL)
	w.analytic = settlementv1connect.NewSettlementAnalyticServiceClient(server.Client(), server.URL)
	w.accounts = financial_accountv1connect.NewFinancialAccountAnalyticServiceClient(server.Client(), server.URL)

	w.shop1 = w.shop(t, "Shop 1", "S1-SSA", "shopee", primary)
	w.shop2 = w.shop(t, "Shop 2", "S2-SSA", "tiktok", ssaPerson(role_basev1.Role_ROLE_SELLING_CS))

	return w
}

// shop is a shop of Selling 1 with its primary CS.
func (w *ssaWorld) shop(t *testing.T, name, code, marketplace string, primary uint64) uint64 {
	t.Helper()

	shop := selling_service_models.Shop{TeamID: ssaSelling1, Name: name, ShopCode: code, Marketplace: marketplace}

	err := w.db.Create(&shop).Error
	if err != nil {
		t.Fatalf("shop %s: %v", name, err)
	}

	err = w.db.Create(&selling_service_models.ShopUser{ShopID: shop.ID, UserID: primary, IsPrimary: true}).Error
	if err != nil {
		t.Fatalf("primary CS of %s: %v", name, err)
	}

	return shop.ID
}

// order is a pending order of Selling 1 on `shopID` carrying `ref`, created by `creator`, with its sale opened in
// settlement — the OrderPlaced selling publishes at create, delivered to settlement's sale handler.
func (w *ssaWorld) order(t *testing.T, shopID uint64, ref string, total float64, creator uint64) uint64 {
	t.Helper()

	order := selling_service_models.Order{
		TeamID: ssaSelling1, ShopID: shopID, Status: "pending", IdempotencyKey: newOrderKey(),
		OrderExternalRefID: ref, PlatformTotal: total, TotalCost: total / 2, CreatedByUserID: creator,
		Address: &selling_service_models.OrderAddress{CustomerName: "Budi"},
	}

	err := w.db.Create(&order).Error
	if err != nil {
		t.Fatalf("order %s: %v", ref, err)
	}

	err = w.settlement.OrderSaleHandler()(context.Background(), &eventsv1.Event{
		EventId:    fmt.Sprintf("order-placed:%d", order.ID),
		OccurredAt: timestamppb.Now(),
		Message: &eventsv1.Event_OrderPlaced{OrderPlaced: &eventsv1.OrderPlaced{
			TeamId: ssaSelling1, ShopId: shopID, OrderId: order.ID, PlatformTotal: total, ActorId: creator,
		}},
	})
	if err != nil {
		t.Fatalf("open the sale of %s: %v", ref, err)
	}

	return order.ID
}

// tokenOf is a seed person's bearer.
func (w *ssaWorld) tokenOf(t *testing.T, person uint64) string {
	t.Helper()

	token, err := w.signer.Sign(&role_basev1.Identity{
		IdentityId:   person,
		Username:     fmt.Sprintf("seed-%d", person),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return token
}

// deliver hands every kept event to the consumers the broker pushes it to in the app, until none is left: selling's
// order events to settlement's sale handler, settlement's rows to its own fold and to financial_account's withdrawal
// listener.
func (w *ssaWorld) deliver(t *testing.T) {
	t.Helper()

	for {
		w.mu.Lock()
		selling, settlement := w.sellingEvents, w.settlementEvents
		w.sellingEvents, w.settlementEvents = nil, nil
		w.mu.Unlock()

		if len(selling) == 0 && len(settlement) == 0 {
			return
		}

		for _, event := range selling {
			err := w.settlement.OrderSaleHandler()(context.Background(), event)
			if err != nil {
				t.Fatalf("settlement's sale handler on %s: %v", event.GetEventId(), err)
			}
		}

		for _, event := range settlement {
			err := w.settlement.FoldHandler()(context.Background(), event)
			if err != nil {
				t.Fatalf("settlement's fold on %s: %v", event.GetEventId(), err)
			}

			err = w.finance.WithdrawalHandler()(context.Background(), event)
			if err != nil {
				t.Fatalf("financial_account's withdrawal listener on %s: %v", event.GetEventId(), err)
			}
		}
	}
}

// importShopee is ShopeeSettlementImport as `person` calls it, read to its end — its last message — and then waits the
// detached import out.
func (w *ssaWorld) importShopee(t *testing.T, person, shopID uint64, content []byte) string {
	t.Helper()

	req := connect.NewRequest(&settlement_importerv1.ShopeeSettlementImportRequest{TeamId: ssaSelling1, ShopId: shopID, FileContent: content})
	req.Header().Set("Authorization", "Bearer "+w.tokenOf(t, person))

	stream, err := w.imports.ShopeeSettlementImport(context.Background(), req)
	if err != nil {
		t.Fatalf("ShopeeSettlementImport: %v", err)
	}
	defer stream.Close()

	last := ""
	for stream.Receive() {
		last = stream.Msg().GetMessage()
	}

	if stream.Err() != nil {
		t.Fatalf("stream: %v", stream.Err())
	}

	w.importer.Wait()

	return last
}

// today is the day the ledger learns a row on — the database's own date, as posted_on's default.
func (w *ssaWorld) today(t *testing.T) string {
	t.Helper()

	var day string

	err := w.db.Raw("SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD')").Scan(&day).Error
	if err != nil {
		t.Fatalf("today: %v", err)
	}

	return day
}

// settlementMetric is settlement's MetricData as `person` reads it over [from, to], grouped by `group`.
func (w *ssaWorld) settlementMetric(
	t *testing.T,
	person uint64,
	from, to string,
	group analytic_basev1.GroupType,
	keys *analytic_basev1.MetricKeys,
) *settlementv1.MetricData {
	t.Helper()

	req := connect.NewRequest(&settlementv1.MetricDataRequest{
		TeamId:  ssaSelling1,
		GroupBy: group,
		Keys:    keys,
		Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
			DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: from, DateMax: to},
		}}},
		MetricIds: []string{"metrics/settlement"},
	})
	req.Header().Set("Authorization", "Bearer "+w.tokenOf(t, person))

	resp, err := w.analytic.MetricData(context.Background(), req)
	if err != nil {
		t.Fatalf("settlement MetricData: %v", err)
	}

	return resp.Msg.GetMetricDatas()[0]
}

// byID is the settlement metric of each asked id (a SHOP or USER group).
func (w *ssaWorld) byID(t *testing.T, person uint64, day string, group analytic_basev1.GroupType, ids ...uint64) map[uint64]*settlementv1.SettlementMetric {
	t.Helper()

	keys := &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: ids}}}

	return w.settlementMetric(t, person, day, day, group, keys).GetSettlementById().GetItems()
}

// shopEntries is ShopSettlementEntryList on one shop as `person` reads it.
func (w *ssaWorld) shopEntries(t *testing.T, person, shopID uint64) *settlementv1.ShopSettlementEntryListResponse {
	t.Helper()

	req := connect.NewRequest(&settlementv1.ShopSettlementEntryListRequest{
		TeamId:      ssaSelling1,
		Filter:      &settlementv1.ShopSettlementEntryListFilter{ShopId: shopID},
		DataRequest: []settlementv1.ShopSettlementEntryListDataType{settlementv1.ShopSettlementEntryListDataType_SHOP_SETTLEMENT_ENTRY_LIST_DATA_TYPE_ENTRY},
		Page:        &commonv1.CommonPagination{Page: 1, Limit: 100},
	})
	req.Header().Set("Authorization", "Bearer "+w.tokenOf(t, person))

	resp, err := w.reads.ShopSettlementEntryList(context.Background(), req)
	if err != nil {
		t.Fatalf("ShopSettlementEntryList: %v", err)
	}

	return resp.Msg
}

// shopRows is the shop rows of a ShopSettlementEntryList page.
func shopRows(res *settlementv1.ShopSettlementEntryListResponse) []*settlementv1.ShopSettlementEntry {
	var out []*settlementv1.ShopSettlementEntry

	for _, item := range res.GetItems() {
		for _, id := range res.GetIds() {
			if entry, ok := item.GetEntry().GetMapData()[id]; ok {
				out = append(out, entry)
			}
		}
	}

	return out
}

// ssaRow is one Shopee "Rincian Transaksi" row.
type ssaRow struct {
	at, kind, description, ref, direction, amount, status string
}

func ssaIncome(at, ref, amount string) ssaRow {
	return ssaRow{at, "Penghasilan dari Pesanan", "Penghasilan dari Pesanan #" + ref, ref, "Transaksi Masuk", amount, "Transaksi Selesai"}
}

func ssaWithdrawal(at, amount string) ssaRow {
	return ssaRow{at, "Penarikan Dana", "Penarikan Dana", "-", "Transaksi Keluar", "-" + amount, "Transaksi Selesai"}
}

// ssaStatement is a Shopee Transaction Report of 1–7 Sep 2026 — the preamble, the header on row 18, the rows.
func ssaStatement(t *testing.T, rows ...ssaRow) []byte {
	t.Helper()

	file := excelize.NewFile()
	defer file.Close()

	sheet := file.GetSheetList()[0]

	for cell, value := range map[string]string{
		"A6": "Username (Penjual)", "B6": "shop.satu", "A8": "Dari", "B8": "2026-09-01", "A9": "Ke", "B9": "2026-09-07",
	} {
		err := file.SetCellValue(sheet, cell, value)
		if err != nil {
			t.Fatal(err)
		}
	}

	header := []any{"Tanggal Transaksi", "Tipe Transaksi", "Deskripsi", "No. Pesanan", "Jenis Transaksi", "Jumlah", "Status", "Saldo Akhir"}

	err := file.SetSheetRow(sheet, "A18", &header)
	if err != nil {
		t.Fatal(err)
	}

	for i, r := range rows {
		values := []any{r.at, r.kind, r.description, r.ref, r.direction, r.amount, r.status, "0.00"}

		err := file.SetSheetRow(sheet, fmt.Sprintf("A%d", 19+i), &values)
		if err != nil {
			t.Fatal(err)
		}
	}

	var buf bytes.Buffer

	err = file.Write(&buf)
	if err != nil {
		t.Fatal(err)
	}

	return buf.Bytes()
}

// 3 — selling:all wants to record the platform's payouts (Shop 1 Shopee statement · refs on 2 orders of Shop 1, each
// sold Rp 100.000 · payouts Rp 85.000 and Rp 90.000), calls ShopeeSettlementImport → report recorded by shop and period ·
// recorded in settlement analytic metric: Shop 1's row of the day the ledger learned them carries the two sales and the
// two payouts, a day the statement is not in carries nothing, and the shop's metric reads received 175.000, gap 25.000.
func TestSettlementImporterAcceptance_3_TheImportIsRecordedByShopAndPeriod(t *testing.T) {
	for _, role := range ssaAll {
		t.Run(role.String(), func(t *testing.T) {
			w := ssaSeed(t, ssaPerson(role_basev1.Role_ROLE_SELLING_CS))
			person := ssaPerson(role)

			w.order(t, w.shop1, "2609SSA3A", 100_000, person)
			w.order(t, w.shop1, "2609SSA3B", 100_000, person)

			end := w.importShopee(t, person, w.shop1, ssaStatement(t,
				ssaIncome("2026-09-02 10:00:00", "2609SSA3A", "85000.00"),
				ssaIncome("2026-09-02 11:00:00", "2609SSA3B", "90000.00"),
			))
			if end != "Done — 2 posted, 0 already there, 0 held, 0 skipped" {
				t.Fatalf("the import ended %q", end)
			}

			w.deliver(t)

			today := w.today(t)
			shop := w.byID(t, person, today, analytic_basev1.GroupType_GROUP_TYPE_SHOP, w.shop1)[w.shop1]

			if shop.GetSales() != 200_000 || shop.GetReceived() != 175_000 || shop.GetGap() != 25_000 {
				t.Fatalf("Shop 1 on %s reads %+v — want sales 200.000, received 175.000, gap 25.000", today, shop)
			}

			yesterday, err := time.Parse(time.DateOnly, today)
			if err != nil {
				t.Fatal(err)
			}

			before := w.byID(t, person, yesterday.AddDate(0, 0, -1).Format(time.DateOnly), analytic_basev1.GroupType_GROUP_TYPE_SHOP, w.shop1)[w.shop1]
			if before.GetSales() != 0 || before.GetReceived() != 0 {
				t.Fatalf("Shop 1 the day before reads %+v — a period the import is not in carries nothing", before)
			}
		})
	}
}

// 4 — selling:all wants to record the platform's payouts (Shop 1 Shopee statement · payout Rp 60.000 on a ref with no
// order), calls ShopeeSettlementImport → row posted to the shop: Shop 1's entries hold one imported payout of 60.000, no
// order, keeping its ref.
func TestSettlementImporterAcceptance_4_ARefWithNoOrderPostsToTheShop(t *testing.T) {
	for _, role := range ssaAll {
		t.Run(role.String(), func(t *testing.T) {
			w := ssaSeed(t, ssaPerson(role_basev1.Role_ROLE_SELLING_CS))
			person := ssaPerson(role)

			end := w.importShopee(t, person, w.shop1, ssaStatement(t, ssaIncome("2026-09-02 10:00:00", "2609NOORDER", "60000.00")))
			if end != "Done — 1 posted, 0 already there, 0 held, 0 skipped" {
				t.Fatalf("the import ended %q", end)
			}

			rows := shopRows(w.shopEntries(t, person, w.shop1))
			if len(rows) != 1 {
				t.Fatalf("Shop 1 holds %d entries, want the one row", len(rows))
			}

			entry := rows[0].GetEntry()
			if entry.GetOrderId() != 0 || entry.GetShopId() != w.shop1 || entry.GetChange() != 60_000 ||
				entry.GetSettlementType() != settlementv1.SettlementType_SETTLEMENT_TYPE_FUND ||
				entry.GetSourceType() != settlementv1.SourceType_SOURCE_TYPE_IMPORTER {
				t.Fatalf("the row = %+v, want an imported 60.000 payout on Shop 1 with no order", entry)
			}

			if rows[0].GetStatement().GetOrderRef() != "2609NOORDER" ||
				rows[0].GetStatement().GetReason() != settlementv1.ShopEntryStatementReason_SHOP_ENTRY_STATEMENT_REASON_NO_ORDER {
				t.Fatalf("the row's statement = %+v, want its ref and no order", rows[0].GetStatement())
			}
		})
	}
}

// 12 — selling:all wants to record the platform's payouts (Shop 1 Shopee statement · successful withdrawal Rp 150.000),
// calls ShopeeSettlementImport → withdrawal recorded to the shop · withdrawal recorded in finance analytic metric: Shop
// 1's entries hold the withdrawal (withdrawn 150.000), and the finance metric over the statement's week reads a
// withdrawal of 150.000 arriving in the account the shop withdraws into.
func TestSettlementImporterAcceptance_12_AWithdrawalReachesTheShopAndTheFinanceMetric(t *testing.T) {
	for _, role := range ssaAll {
		t.Run(role.String(), func(t *testing.T) {
			w := ssaSeed(t, ssaPerson(role_basev1.Role_ROLE_SELLING_CS))
			person := ssaPerson(role)

			end := w.importShopee(t, person, w.shop1, ssaStatement(t, ssaWithdrawal("2026-09-03 09:00:00", "150000.00")))
			if end != "Done — 1 posted, 0 already there, 0 held, 0 skipped" {
				t.Fatalf("the import ended %q", end)
			}

			w.deliver(t)

			list := w.shopEntries(t, person, w.shop1)
			rows := shopRows(list)

			if len(rows) != 1 || rows[0].GetEntry().GetSettlementType() != settlementv1.SettlementType_SETTLEMENT_TYPE_WITHDRAWAL ||
				rows[0].GetEntry().GetChange() != -150_000 || list.GetTotalWithdrawn() != 150_000 {
				t.Fatalf("Shop 1's entries = %+v (withdrawn %v), want the one 150.000 withdrawal", rows, list.GetTotalWithdrawn())
			}

			req := connect.NewRequest(&financial_accountv1.MetricDataRequest{
				TeamId:  ssaSelling1,
				GroupBy: analytic_basev1.GroupType_GROUP_TYPE_SUMMARY,
				Filters: []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
					DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: "2026-09-01", DateMax: "2026-09-07"},
				}}},
				MetricIds: []string{"metrics/financial_accounts"},
			})
			req.Header().Set("Authorization", "Bearer "+w.tokenOf(t, person))

			resp, err := w.accounts.MetricData(context.Background(), req)
			if err != nil {
				t.Fatalf("finance MetricData: %v", err)
			}

			finance := resp.Msg.GetMetricDatas()[0].GetChangesSummary()
			if finance.GetWithdrawal() != 150_000 {
				t.Fatalf("the finance metric reads %+v — want a withdrawal of 150.000", finance)
			}
		})
	}
}
