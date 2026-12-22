package settlement_v1_test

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
	"gorm.io/gorm"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	eventsv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/events/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1/settlementv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
	settlement_v1 "github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE ORDER SETTLEMENT'S `unittest` ACCEPTANCE GIVENS ON THE SALE FIGURE — docs/acceptances/settlement/order_settlement.md,
// one test per id (TestOrderSettlementAcceptance_<id>_…), one subtest per role.
//
// The WHEN is called as the app serves it: settlement_service's register behind the validator and the REAL access
// interceptor, the caller's role resolved in their own team — so a role's run proves the request_policy lets it in as
// well as the handler's answer (initial-total-is-postable-by-cs-and-owners: the selling owner and CS may add the sale
// figure, the selling admin may not, and may still post every other type and reverse a row).

// THE SEED: Selling 1 (owner, admin, CS; Shop 1 and Shop 2), and User 1, a fourth member, its admin. Ids far from every
// other test's.
const (
	osaSelling1 uint64 = 9_401
	osaShop1    uint64 = 9_411
	osaOrder    uint64 = 9_451 // the case's order, on Shop 1

	osaEstimate float64 = 100_000 // "estimate Rp 100.000"
	osaRight    float64 = 90_000  // "right estimate Rp 90.000"
	osaPayout   float64 = 60_000  // "payout Rp 60.000, reached us"
	osaDay              = "2026-08-28"
)

var osaRoles = []role_basev1.Role{
	role_basev1.Role_ROLE_SELLING_OWNER,
	role_basev1.Role_ROLE_SELLING_ADMIN,
	role_basev1.Role_ROLE_SELLING_CS,
}

// osaPerson is the seed person holding a role in Selling 1 — one per role.
func osaPerson(role role_basev1.Role) uint64 {
	return 9_420 + uint64(role)
}

// osaSeedRoles is the access interceptor's role lookup over the seed: each person holds their one role in Selling 1,
// and none anywhere else.
type osaSeedRoles struct{}

func (osaSeedRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range osaRoles {
		if osaPerson(role) == user && team == osaSelling1 {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (osaSeedRoles) Invalidate(context.Context, uint64) error { return nil }

// osaWorld is one role's run: the seed in its own database, the app's handler chain, and that role's bearer.
type osaWorld struct {
	db       *gorm.DB
	svc      *settlement_v1.Service
	client   settlementv1connect.SettlementWriteServiceClient
	reads    settlementv1connect.SettlementServiceClient
	analytic settlementv1connect.SettlementAnalyticServiceClient
	signer   *san_auth.Signer
	token    string
	role     role_basev1.Role

	// Every SettlementLogPosted the ledger published, oldest first; fold() hands the new ones to settlement's own fold,
	// as the broker pushes them to FoldSubscription in the app.
	mu     sync.Mutex
	events []*eventsv1.Event
	folded int
}

func osaSeed(t *testing.T, role role_basev1.Role) *osaWorld {
	t.Helper()

	return osaSeedShops(t, role, nil)
}

// osaSeedShops is osaSeed with the shop's own answer wired (ShopPrimary) — every shop-addressed row asks it first.
func osaSeedShops(t *testing.T, role role_basev1.Role, shops settlement_v1.ShopPrimary) *osaWorld {
	t.Helper()

	db := san_testdb.DB(t)
	w := &osaWorld{db: db, role: role}

	// The ledger's publish, kept — what the app's sender hands the broker.
	record := func(_ context.Context, _ *role_basev1.Identity, event *eventsv1.Event) error {
		w.mu.Lock()
		defer w.mu.Unlock()

		w.events = append(w.events, event)

		return nil
	}

	w.svc = settlement_v1.NewService(db, record, nil, shops, nil, nil, nil)

	w.signer = san_auth.NewSigner("order-settlement-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(w.signer, osaSeedRoles{}))

	mux := http.NewServeMux()
	settlement_service.NewRegister(mux, w.svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.client = settlementv1connect.NewSettlementWriteServiceClient(server.Client(), server.URL)
	w.reads = settlementv1connect.NewSettlementServiceClient(server.Client(), server.URL)
	w.analytic = settlementv1connect.NewSettlementAnalyticServiceClient(server.Client(), server.URL)
	w.token = w.tokenOf(t, role)

	return w
}

// tokenOf is the bearer of the seed person holding `role` in Selling 1.
func (w *osaWorld) tokenOf(t *testing.T, role role_basev1.Role) string {
	t.Helper()

	token, err := w.signer.Sign(&role_basev1.Identity{
		IdentityId:   osaPerson(role),
		Username:     fmt.Sprintf("seed-%d", osaPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return token
}

// send is SettlementPost as the app serves it, under `token`, the request as given.
func (w *osaWorld) send(token string, msg *settlementv1.SettlementPostRequest) (*settlementv1.SettlementPostResponse, error) {
	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	resp, err := w.client.SettlementPost(context.Background(), req)
	if err != nil {
		return nil, err
	}

	return resp.Msg, nil
}

// fold hands every SettlementLogPosted published since the last fold to settlement's own fold handler.
func (w *osaWorld) fold(t *testing.T) {
	t.Helper()

	w.mu.Lock()
	pending := append([]*eventsv1.Event{}, w.events[w.folded:]...)
	w.folded = len(w.events)
	w.mu.Unlock()

	handler := w.svc.FoldHandler()

	for _, event := range pending {
		err := handler(context.Background(), event)
		if err != nil {
			t.Fatalf("fold %s: %v", event.GetEventId(), err)
		}
	}
}

// metric is MetricData's settlement metric as the role's person reads it, over one day — the headline (group
// SUMMARY, no keys) or the asked ids of a SHOP / USER group.
func (w *osaWorld) metric(
	t *testing.T,
	day string,
	group analytic_basev1.GroupType,
	keys *analytic_basev1.MetricKeys,
) *settlementv1.MetricData {
	t.Helper()

	req := connect.NewRequest(&settlementv1.MetricDataRequest{
		TeamId:    osaSelling1,
		GroupBy:   group,
		Keys:      keys,
		Filters:   []*analytic_basev1.FilterItem{window(day, day)},
		MetricIds: []string{metricSettlement},
	})
	req.Header().Set("Authorization", "Bearer "+w.token)

	resp, err := w.analytic.MetricData(context.Background(), req)
	if err != nil {
		t.Fatalf("%s's MetricData: %v", w.role, err)
	}

	datas := resp.Msg.GetMetricDatas()
	if len(datas) != 1 {
		t.Fatalf("%d metric answers, want 1", len(datas))
	}

	return datas[0]
}

// summary is the settlement headline of one day, as the role's person reads it.
func (w *osaWorld) summary(t *testing.T, day string) *settlementv1.SettlementMetric {
	t.Helper()

	return w.metric(t, day, analytic_basev1.GroupType_GROUP_TYPE_SUMMARY, nil).GetSettlementSummary()
}

// detail is OrderSettlementDetail of the case's order, as the role's person reads it.
func (w *osaWorld) detail(t *testing.T) *settlementv1.OrderSettlementDetailResponse {
	t.Helper()

	req := connect.NewRequest(&settlementv1.OrderSettlementDetailRequest{TeamId: osaSelling1, OrderId: osaOrder})
	req.Header().Set("Authorization", "Bearer "+w.token)

	resp, err := w.reads.OrderSettlementDetail(context.Background(), req)
	if err != nil {
		t.Fatalf("%s's OrderSettlementDetail: %v", w.role, err)
	}

	return resp.Msg
}

// shopEntries is ShopSettlementEntryList as the role's person reads it — every page row in one page of 100.
func (w *osaWorld) shopEntries(t *testing.T, filter *settlementv1.ShopSettlementEntryListFilter) *settlementv1.ShopSettlementEntryListResponse {
	t.Helper()

	req := connect.NewRequest(&settlementv1.ShopSettlementEntryListRequest{
		TeamId:      osaSelling1,
		Filter:      filter,
		DataRequest: []settlementv1.ShopSettlementEntryListDataType{settlementv1.ShopSettlementEntryListDataType_SHOP_SETTLEMENT_ENTRY_LIST_DATA_TYPE_ENTRY},
		Page:        &commonv1.CommonPagination{Page: 1, Limit: 100},
	})
	req.Header().Set("Authorization", "Bearer "+w.token)

	resp, err := w.reads.ShopSettlementEntryList(context.Background(), req)
	if err != nil {
		t.Fatalf("%s's ShopSettlementEntryList: %v", w.role, err)
	}

	return resp.Msg
}

// post is SettlementPost as the app serves it, called by the role's person — a hand entry on the case's order.
func (w *osaWorld) post(msg *settlementv1.SettlementPostRequest) (*settlementv1.SettlementPostResponse, error) {
	msg.TeamId = osaSelling1
	msg.OrderId = osaOrder
	msg.ShopId = osaShop1
	msg.SourceType = settlementv1.SourceType_SOURCE_TYPE_MANUAL
	msg.OccurredOn = osaDay

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+w.token)

	resp, err := w.client.SettlementPost(context.Background(), req)
	if err != nil {
		return nil, err
	}

	return resp.Msg, nil
}

// estimate is the request that adds a sale figure: `initial_total`, its sign flipped (positive is money toward us, and
// the platform owes us the sale).
func osaEstimateRequest(uniqueID string, amount float64) *settlementv1.SettlementPostRequest {
	return &settlementv1.SettlementPostRequest{
		UniqueId:       uniqueID,
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
		Change:         -amount,
	}
}

// openEstimate writes the order's own opening row in-process, as the order event does — no caller, no role.
func (w *osaWorld) openEstimate(t *testing.T, amount float64) uint64 {
	t.Helper()

	res, err := w.svc.PostEntry(context.Background(), settlement_v1.PostInput{
		TeamID:         osaSelling1,
		ShopID:         osaShop1,
		OrderID:        osaOrder,
		UniqueID:       "order-placed:9451",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
		SourceType:     settlementv1.SourceType_SOURCE_TYPE_ORDER,
		Change:         -amount,
		OccurredOn:     osaDay,
	})
	if err != nil {
		t.Fatalf("open the estimate: %v", err)
	}

	return res.Entry.ID
}

// rows is how many ledger rows the case's order holds.
func (w *osaWorld) rows(t *testing.T) int64 {
	t.Helper()

	var n int64

	err := w.db.
		Model(&settlement_service_models.SettlementLog{}).
		Where("order_id = ?", osaOrder).
		Count(&n).
		Error
	if err != nil {
		t.Fatalf("count the order's rows: %v", err)
	}

	return n
}

// 12 — selling:admin wants to record a missing sale (order on Shop 1 with no estimate · estimate Rp 100.000), calls
// SettlementPost → cannot add an estimate. Beside it, the roles its neighbours let author the sale (11 the owner, 14 the
// owner and CS) add the same estimate, and the admin still posts what selling:all may (6/8: a payout) — the refusal is
// the sale figure's alone.
func TestOrderSettlementAcceptance_12_SellingAdminCannotAddAnEstimate(t *testing.T) {
	for _, role := range osaRoles {
		t.Run(role.String(), func(t *testing.T) {
			w := osaSeed(t, role)

			got, err := w.post(osaEstimateRequest("manual-estimate-12", osaEstimate))

			if role == role_basev1.Role_ROLE_SELLING_ADMIN {
				if connect.CodeOf(err) != connect.CodePermissionDenied {
					t.Fatalf("the admin's estimate answered %v, want permission_denied", err)
				}

				if n := w.rows(t); n != 0 {
					t.Errorf("the refused estimate left %d rows on the order, want 0", n)
				}

				// …and every other type stays the admin's: a payout lands.
				payout, err := w.post(&settlementv1.SettlementPostRequest{
					UniqueId:       "manual-payout-12",
					SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
					Change:         osaPayout,
				})
				if err != nil {
					t.Fatalf("the admin's payout: %v", err)
				}

				if !payout.GetCreated() || payout.GetSettlement().GetInitialTotal() != 0 {
					t.Errorf("the admin's payout: created %v, initial_total %v — want created, no estimate",
						payout.GetCreated(), payout.GetSettlement().GetInitialTotal())
				}

				return
			}

			if err != nil {
				t.Fatalf("%s's estimate: %v", role, err)
			}

			if got.GetSettlement().GetInitialTotal() != osaEstimate {
				t.Errorf("%s's estimate: initial_total %v, want %v", role, got.GetSettlement().GetInitialTotal(), osaEstimate)
			}

			if got.GetEntry().GetActorId() != osaPerson(role) {
				t.Errorf("%s's estimate names actor %d, want %d", role, got.GetEntry().GetActorId(), osaPerson(role))
			}
		})
	}
}

// 12, the undo beside it — a reversal is not a new figure: the admin reverses an order's estimate (every posting role may
// reverse a row; the screen offers it), and the account's sale goes to 0.
func TestOrderSettlementAcceptance_12_SellingAdminStillReversesAnEstimate(t *testing.T) {
	w := osaSeed(t, role_basev1.Role_ROLE_SELLING_ADMIN)
	wrong := w.openEstimate(t, osaEstimate)

	got, err := w.post(&settlementv1.SettlementPostRequest{
		UniqueId:       "manual-reverse-12",
		SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
		Change:         osaEstimate,
		ReversesId:     wrong,
	})
	if err != nil {
		t.Fatalf("the admin's reversal of the estimate: %v", err)
	}

	if got.GetSettlement().GetInitialTotal() != 0 {
		t.Errorf("after the reversal initial_total is %v, want 0", got.GetSettlement().GetInitialTotal())
	}
}

// 14 — selling:owner and selling:cs want to fix a wrong estimate (order on Shop 1, estimate Rp 100.000 reversed · right
// estimate Rp 90.000), call SettlementPost → new estimate recorded on the order.
func TestOrderSettlementAcceptance_14_OwnerAndCsRecordTheRightEstimate(t *testing.T) {
	for _, role := range []role_basev1.Role{role_basev1.Role_ROLE_SELLING_OWNER, role_basev1.Role_ROLE_SELLING_CS} {
		t.Run(role.String(), func(t *testing.T) {
			w := osaSeed(t, role)
			wrong := w.openEstimate(t, osaEstimate)

			_, err := w.svc.PostEntry(context.Background(), settlement_v1.PostInput{
				TeamID:         osaSelling1,
				ShopID:         osaShop1,
				OrderID:        osaOrder,
				UniqueID:       "reverse-the-wrong-estimate",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
				SourceType:     settlementv1.SourceType_SOURCE_TYPE_MANUAL,
				Change:         osaEstimate,
				OccurredOn:     osaDay,
				ReversesID:     wrong,
			})
			if err != nil {
				t.Fatalf("reverse the wrong estimate: %v", err)
			}

			got, err := w.post(osaEstimateRequest("manual-estimate-14", osaRight))
			if err != nil {
				t.Fatalf("%s's right estimate: %v", role, err)
			}

			if got.GetSettlement().GetInitialTotal() != osaRight {
				t.Errorf("%s's right estimate: initial_total %v, want %v", role, got.GetSettlement().GetInitialTotal(), osaRight)
			}
		})
	}
}

// THE `selling:all` WRITE THENS — every role the given names (owner, admin, CS), each in its own database.
var osaAll = osaRoles

// openSale is the case's order with its sale opened by the order event (sale Rp 100.000), and the day the ledger learned
// it — the day every row of the case is posted on, so the report reads them on that day.
func (w *osaWorld) openSale(t *testing.T) (uint64, string) {
	t.Helper()

	id := w.openEstimate(t, osaEstimate)

	var day string

	err := w.db.
		Model(&settlement_service_models.SettlementLog{}).
		Select("to_char(posted_on, 'YYYY-MM-DD')").
		Where("id = ?", id).
		Scan(&day).
		Error
	if err != nil || day == "" {
		t.Fatalf("read the sale's posted day: %q, %v", day, err)
	}

	return id, day
}

// 6 — selling:all wants to record money on an order (order on Shop 1, sale Rp 100.000 · payout Rp 60.000, reached us),
// calls SettlementPost → recorded in settlement analytic metric: the day's received goes from 0 to 60.000 and the gap
// from the whole sale to the 40.000 still out.
func TestOrderSettlementAcceptance_6_APayoutIsRecordedInTheSettlementMetric(t *testing.T) {
	for _, role := range osaAll {
		t.Run(role.String(), func(t *testing.T) {
			w := osaSeed(t, role)
			_, day := w.openSale(t)
			w.fold(t)

			before := w.summary(t, day)
			if before.GetSales() != osaEstimate || before.GetReceived() != 0 {
				t.Fatalf("before the payout the day reads %+v, want sales %v and nothing received", before, osaEstimate)
			}

			_, err := w.post(&settlementv1.SettlementPostRequest{
				UniqueId:       "manual-payout-6",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
				Change:         osaPayout,
			})
			if err != nil {
				t.Fatalf("%s's payout: %v", role, err)
			}

			w.fold(t)

			after := w.summary(t, day)
			if after.GetReceived() != osaPayout || after.GetSales() != osaEstimate || after.GetGap() != osaEstimate-osaPayout {
				t.Fatalf("after the payout the day reads %+v, want received %v, sales %v, gap %v",
					after, osaPayout, osaEstimate, osaEstimate-osaPayout)
			}
		})
	}
}

// 8 — selling:all wants to record money on an order (sale Rp 100.000 · ads fee Rp 5.000, taken from us), calls
// SettlementPost → row added as manual: the row the order's detail lists is MANUAL, the ads fee, −5.000, named for the
// person who posted it. (Beside it, the go_only half of frontend 7: the order's balance drops by the 5.000.)
func TestOrderSettlementAcceptance_8_AnAdsFeeIsAddedAsManual(t *testing.T) {
	for _, role := range osaAll {
		t.Run(role.String(), func(t *testing.T) {
			w := osaSeed(t, role)
			w.openSale(t)

			got, err := w.post(&settlementv1.SettlementPostRequest{
				UniqueId:       "manual-ads-fee-8",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE,
				Change:         -5_000,
			})
			if err != nil {
				t.Fatalf("%s's ads fee: %v", role, err)
			}

			if !got.GetCreated() {
				t.Fatalf("%s's ads fee was not created", role)
			}

			var row *settlementv1.SettlementEntry

			for _, entry := range w.detail(t).GetEntries() {
				if entry.GetId() == got.GetEntry().GetId() {
					row = entry
				}
			}

			if row == nil {
				t.Fatalf("the order's detail does not list the posted row %d", got.GetEntry().GetId())
			}

			if row.GetSourceType() != settlementv1.SourceType_SOURCE_TYPE_MANUAL ||
				row.GetSettlementType() != settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE ||
				row.GetChange() != -5_000 || row.GetActorId() != osaPerson(role) {
				t.Errorf("the row = %+v, want a MANUAL ads fee of −5.000 by %d", row, osaPerson(role))
			}

			if got.GetSettlement().GetLastBalance() != -osaEstimate-5_000 {
				t.Errorf("the order's balance is %v, want %v — down by the fee", got.GetSettlement().GetLastBalance(), -osaEstimate-5_000)
			}
		})
	}
}

// 9 — selling:all wants to record money on an order (sale Rp 100.000 · ads fee returned Rp 3.000, reached us), calls
// SettlementPost → order balance increases by the amount.
func TestOrderSettlementAcceptance_9_AReturnedAdsFeeRaisesTheBalance(t *testing.T) {
	for _, role := range osaAll {
		t.Run(role.String(), func(t *testing.T) {
			w := osaSeed(t, role)
			w.openSale(t)

			got, err := w.post(&settlementv1.SettlementPostRequest{
				UniqueId:       "manual-ads-fee-returned-9",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_EXTERNAL_ADS_FEE,
				Change:         3_000,
			})
			if err != nil {
				t.Fatalf("%s's returned ads fee: %v", role, err)
			}

			if got.GetSettlement().GetLastBalance() != -osaEstimate+3_000 {
				t.Fatalf("the order's balance is %v, want %v — up by the 3.000", got.GetSettlement().GetLastBalance(), -osaEstimate+3_000)
			}

			if w.detail(t).GetSettlement().GetLastBalance() != -osaEstimate+3_000 {
				t.Errorf("the order's detail reads a balance of %v, want %v", w.detail(t).GetSettlement().GetLastBalance(), -osaEstimate+3_000)
			}
		})
	}
}

// 16 — selling:all wants to undo a wrong entry (sale Rp 100.000 · manual payout Rp 65.000 with wrong amount), calls
// SettlementPost with its reversal → order balance back to before · settlement analytic metric back to before.
func TestOrderSettlementAcceptance_16_AReversalPutsTheBalanceAndTheMetricBack(t *testing.T) {
	for _, role := range osaAll {
		t.Run(role.String(), func(t *testing.T) {
			w := osaSeed(t, role)
			_, day := w.openSale(t)
			w.fold(t)

			balanceBefore := w.detail(t).GetSettlement().GetLastBalance()
			metricBefore := w.summary(t, day)

			wrong, err := w.post(&settlementv1.SettlementPostRequest{
				UniqueId:       "manual-payout-16",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
				Change:         65_000,
			})
			if err != nil {
				t.Fatalf("%s's wrong payout: %v", role, err)
			}

			w.fold(t)

			if w.summary(t, day).GetReceived() != 65_000 {
				t.Fatalf("the wrong payout did not reach the metric: %+v", w.summary(t, day))
			}

			_, err = w.post(&settlementv1.SettlementPostRequest{
				UniqueId:       "reverse-16",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
				Change:         -65_000,
				ReversesId:     wrong.GetEntry().GetId(),
			})
			if err != nil {
				t.Fatalf("%s's reversal: %v", role, err)
			}

			w.fold(t)

			if got := w.detail(t).GetSettlement().GetLastBalance(); got != balanceBefore {
				t.Errorf("after the reversal the balance is %v, want %v as before", got, balanceBefore)
			}

			metricAfter := w.summary(t, day)
			if metricAfter.GetReceived() != metricBefore.GetReceived() || metricAfter.GetSales() != metricBefore.GetSales() ||
				metricAfter.GetGap() != metricBefore.GetGap() || metricAfter.GetPositionToDate() != metricBefore.GetPositionToDate() {
				t.Errorf("after the reversal the metric reads %+v, want %+v as before", metricAfter, metricBefore)
			}
		})
	}
}

// 17 — selling:all wants to undo a wrong entry (sale Rp 100.000 · payout Rp 85.000 imported on the wrong order), calls
// SettlementPost with its reversal → reversing row added · original shown as reversed: the order's detail lists the
// imported payout and a manual row of −85.000 pointing back at it (what the screen marks the original by), and the
// original cannot be reversed a second time.
func TestOrderSettlementAcceptance_17_AnImportedPayoutIsReversed(t *testing.T) {
	for _, role := range osaAll {
		t.Run(role.String(), func(t *testing.T) {
			w := osaSeed(t, role)
			w.openSale(t)

			imported, err := w.svc.PostEntry(context.Background(), settlement_v1.PostInput{
				TeamID:         osaSelling1,
				ShopID:         osaShop1,
				OrderID:        osaOrder,
				UniqueID:       "shopee:rincian_transaksi:17",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
				SourceType:     settlementv1.SourceType_SOURCE_TYPE_IMPORTER,
				Change:         85_000,
				OccurredOn:     osaDay,
				ActorID:        osaPerson(role_basev1.Role_ROLE_SELLING_CS),
			})
			if err != nil {
				t.Fatalf("the imported payout: %v", err)
			}

			reversal, err := w.post(&settlementv1.SettlementPostRequest{
				UniqueId:       "reverse-17",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
				Change:         -85_000,
				ReversesId:     imported.Entry.ID,
			})
			if err != nil {
				t.Fatalf("%s's reversal of the imported payout: %v", role, err)
			}

			if !reversal.GetCreated() || reversal.GetEntry().GetReversesId() != imported.Entry.ID {
				t.Fatalf("the reversal = %+v, want a new row reversing %d", reversal.GetEntry(), imported.Entry.ID)
			}

			var original, reversing *settlementv1.SettlementEntry

			for _, entry := range w.detail(t).GetEntries() {
				switch entry.GetId() {
				case imported.Entry.ID:
					original = entry
				case reversal.GetEntry().GetId():
					reversing = entry
				}
			}

			if original == nil || original.GetSourceType() != settlementv1.SourceType_SOURCE_TYPE_IMPORTER || original.GetChange() != 85_000 {
				t.Fatalf("the original = %+v, want the imported 85.000 kept as it was", original)
			}

			if reversing == nil || reversing.GetReversesId() != original.GetId() || reversing.GetChange() != -85_000 ||
				reversing.GetSourceType() != settlementv1.SourceType_SOURCE_TYPE_MANUAL || reversing.GetActorId() != osaPerson(role) {
				t.Fatalf("the reversing row = %+v, want a manual −85.000 by %d reversing %d", reversing, osaPerson(role), original.GetId())
			}

			_, err = w.post(&settlementv1.SettlementPostRequest{
				UniqueId:       "reverse-17-again",
				SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
				Change:         -85_000,
				ReversesId:     imported.Entry.ID,
			})
			if connect.CodeOf(err) != connect.CodeFailedPrecondition {
				t.Errorf("a second reversal of the reversed original answered %v, want failed_precondition (already reversed)", err)
			}

			wantRefusal(t, err, "already_reversed")
		})
	}
}
