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

// THE SETTLEMENT METRICS' `unittest` ACCEPTANCE GIVEN — docs/acceptances/analytic/settlement_metric.md 2, one subtest per
// role the given names (`selling:all` = the selling owner, admin and CS), each from the file's `## seed` in a database
// of its own (settlement folds its OWN SettlementLogPosted, so a `unittest`).
//
// The WHEN is called as the app serves it: settlement_service's register behind the validator and the REAL access
// interceptor, the caller's role resolved in Selling 1 — so a role's run proves SettlementAnalyticService/MetricData's
// request_policy lets it in as well as the read's answer. The case's rows are written in-process (PostEntry, as the
// order event and the import write them) and their published SettlementLogPosted handed to settlement's own fold.

// THE SEED: Selling 1 (owner, admin, CS; Shop 1, Shop 2). Ids far from every other test's.
const (
	smaSelling1 uint64 = 9_196_701
	smaShop1    uint64 = 9_196_711
	smaShop2    uint64 = 9_196_712
)

var smaSellingAll = []role_basev1.Role{
	role_basev1.Role_ROLE_SELLING_OWNER,
	role_basev1.Role_ROLE_SELLING_ADMIN,
	role_basev1.Role_ROLE_SELLING_CS,
}

func smaPerson(role role_basev1.Role) uint64 {
	return 9_196_720 + uint64(role)
}

// smaRoles is the access interceptor's role lookup over the seed: each person holds their one role in Selling 1.
type smaRoles struct{}

func (smaRoles) Resolve(_ context.Context, user, team uint64) (access_interceptors.Access, error) {
	for _, role := range smaSellingAll {
		if smaPerson(role) == user && team == smaSelling1 {
			return access_interceptors.Access{Role: role}, nil
		}
	}

	return access_interceptors.Access{}, nil
}

func (smaRoles) Invalidate(context.Context, uint64) error { return nil }

// smaWorld is one role's run: the seed in its own database, the app's handler chain, and that role's bearer.
type smaWorld struct {
	db       *gorm.DB
	svc      *settlement_v1.Service
	analytic settlementv1connect.SettlementAnalyticServiceClient
	token    string
	role     role_basev1.Role

	mu     sync.Mutex
	events []*eventsv1.Event
}

func smaSeed(t *testing.T, role role_basev1.Role) *smaWorld {
	t.Helper()

	w := &smaWorld{db: san_testdb.DB(t), role: role}

	record := func(_ context.Context, _ *role_basev1.Identity, event *eventsv1.Event) error {
		w.mu.Lock()
		defer w.mu.Unlock()

		w.events = append(w.events, event)

		return nil
	}

	w.svc = settlement_v1.NewService(w.db, record, nil, nil, nil, nil, nil)

	signer := san_auth.NewSigner("settlement-metric-acceptance-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, smaRoles{}))

	mux := http.NewServeMux()
	settlement_service.NewRegister(mux, w.svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.analytic = settlementv1connect.NewSettlementAnalyticServiceClient(server.Client(), server.URL)

	token, err := signer.Sign(&role_basev1.Identity{
		IdentityId:   smaPerson(role),
		Username:     fmt.Sprintf("seed-%d", smaPerson(role)),
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	w.token = token

	return w
}

// sale is one order on a shop: its sale opened by the order event, then the platform's payout imported.
func (w *smaWorld) sale(t *testing.T, order, shop uint64, sale, payout float64) {
	t.Helper()

	for _, row := range []settlement_v1.PostInput{
		{
			UniqueID: fmt.Sprintf("order-placed:%d", order), SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_INITIAL_TOTAL,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_ORDER, Change: -sale,
		},
		{
			UniqueID: fmt.Sprintf("import-payout:%d", order), SettlementType: settlementv1.SettlementType_SETTLEMENT_TYPE_FUND,
			SourceType: settlementv1.SourceType_SOURCE_TYPE_IMPORTER, Change: payout,
		},
	} {
		row.TeamID, row.ShopID, row.OrderID = smaSelling1, shop, order
		row.OccurredOn = time.Now().In(time.FixedZone("WIB", 7*60*60)).Format(time.DateOnly)

		_, err := w.svc.PostEntry(context.Background(), row)
		if err != nil {
			t.Fatalf("post %s: %v", row.UniqueID, err)
		}
	}
}

// fold hands every SettlementLogPosted the ledger published to settlement's own fold handler.
func (w *smaWorld) fold(t *testing.T) {
	t.Helper()

	w.mu.Lock()
	pending := w.events
	w.events = nil
	w.mu.Unlock()

	handler := w.svc.FoldHandler()

	for _, event := range pending {
		err := handler(context.Background(), event)
		if err != nil {
			t.Fatalf("fold %s: %v", event.GetEventId(), err)
		}
	}
}

// postedDay is the day the ledger learned the case's rows — what the metric's window reads them on.
func (w *smaWorld) postedDay(t *testing.T) string {
	t.Helper()

	var day string

	err := w.db.
		Model(&settlement_service_models.SettlementLog{}).
		Select("to_char(MAX(posted_on), 'YYYY-MM-DD')").
		Where("team_id = ?", smaSelling1).
		Scan(&day).
		Error
	if err != nil || day == "" {
		t.Fatalf("read the posted day: %q, %v", day, err)
	}

	return day
}

// 2 — selling:all want to see statistics (group shop, settlement; Shop 1: sale Rp 1.000.000, payout Rp 900.000 ·
// Shop 2: sale Rp 500.000, payout Rp 450.000), call SettlementAnalyticService/MetricData → each shop's position shown:
// Shop 1 Rp 100.000 and Shop 2 Rp 50.000 still with the platform (position to date = what buyers paid less what the
// platform moved), each on its own row.
func TestSettlementMetricAcceptance_2_EachShopsPositionShown(t *testing.T) {
	for _, role := range smaSellingAll {
		t.Run(role.String(), func(t *testing.T) {
			w := smaSeed(t, role)

			w.sale(t, 9_196_751, smaShop1, 1_000_000, 900_000)
			w.sale(t, 9_196_752, smaShop2, 500_000, 450_000)
			w.fold(t)

			day := w.postedDay(t)

			req := connect.NewRequest(&settlementv1.MetricDataRequest{
				TeamId:    smaSelling1,
				GroupBy:   analytic_basev1.GroupType_GROUP_TYPE_SHOP,
				Keys:      &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: []uint64{smaShop1, smaShop2}}}},
				Filters:   []*analytic_basev1.FilterItem{window(day, day)},
				MetricIds: []string{metricSettlement},
			})
			req.Header().Set("Authorization", "Bearer "+w.token)

			res, err := w.analytic.MetricData(context.Background(), req)
			if err != nil {
				if connect.CodeOf(err) == connect.CodePermissionDenied {
					t.Fatalf("APP BUG — %s is refused a call its given names it for: %v", role, err)
				}

				t.Fatalf("%s's MetricData: %v", role, err)
			}

			shops := res.Msg.GetMetricDatas()[0].GetSettlementById().GetItems()

			for _, want := range []struct {
				name     string
				shop     uint64
				position float64
			}{{"Shop 1", smaShop1, 100_000}, {"Shop 2", smaShop2, 50_000}} {
				if got := shops[want.shop].GetPositionToDate(); got != want.position {
					t.Errorf("each shop's position shown — %s: %v, want Rp %v (all: %v)", want.name, got, want.position, shops[want.shop])
				}
			}
		})
	}
}
