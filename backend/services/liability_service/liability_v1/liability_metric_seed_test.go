package liability_v1_test

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"

	analytic_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/analytic_base/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1/liabilityv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service"
	liability_v1 "github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE HUTANG & PIUTANG METRICS' SEED — docs/acceptances/analytic/liability_metric.md `## seed`: the balance files' seed
// (balance_acceptance_seed_test.go — Selling 1, Selling 2, Warehouse 1 and their people) plus Warehouse 2 and the Root
// team's administrator, who reads every team. The WHEN is LiabilityAnalyticService as the app serves it: liability's
// register behind the validator and the REAL access interceptor. What a given sets up before the when — a debt, a
// payment — goes through the service's own posting path (PostEntry, LiabilityPaymentRecord / Confirm), back-dated where
// the given names a past moment (postOn, as liability_daily_test.go does).
const (
	lmWarehouse2 uint64 = 9_196_404
	// lmOther is a team none of the givens name — a third counterparty for the unit tests.
	lmOther uint64 = 9_196_405
)

const (
	lmPayable    = "metrics/liabilities/payable"
	lmReceivable = "metrics/liabilities/receivable"
)

// lmRootAdmin is `root:administrator` — the Root team's Administrator.
var lmRootAdmin = role_basev1.Role_ROLE_ADMINISTRATOR

// zeroTime is "now" to oweAt: the legs keep the moment they were posted.
var zeroTime time.Time

// lmRoles is the access interceptor's role lookup over the seed: the balance seed's people in their own teams, and the
// Root team's administrator — the global bypass (san_auth.RootTeamID).
type lmRoles struct{}

func (lmRoles) Resolve(ctx context.Context, user, team uint64) (access_interceptors.Access, error) {
	if user == balPerson(lmRootAdmin) {
		access := access_interceptors.Access{RootRole: lmRootAdmin}
		if team == san_auth.RootTeamID {
			access.Role = lmRootAdmin
		}

		return access, nil
	}

	return balSeedRoles{}.Resolve(ctx, user, team)
}

func (lmRoles) Invalidate(context.Context, uint64) error { return nil }

// lmWorld is one run: the balance world, its analytic client, and the root team's reads.
type lmWorld struct {
	*balWorld
	analytic liabilityv1connect.LiabilityAnalyticServiceClient
}

func lmSeed(t *testing.T) *lmWorld {
	t.Helper()

	db := san_testdb.DB(t)
	sent := &recordingSender{}
	svc := liability_v1.NewService(db, sent.send, balAccounts{}, balNames())

	signer := san_auth.NewSigner("liability-metric-test", time.Hour)
	chain := connect.WithInterceptors(validate.NewInterceptor(), access_interceptors.NewInterceptor(signer, lmRoles{}))

	mux := http.NewServeMux()
	liability_service.NewRegister(mux, svc, chain)()

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	return &lmWorld{
		balWorld: &balWorld{
			db:       db,
			svc:      svc,
			sent:     sent,
			signer:   signer,
			reads:    liabilityv1connect.NewLiabilityServiceClient(server.Client(), server.URL),
			terms:    liabilityv1connect.NewLiabilityTermsServiceClient(server.Client(), server.URL),
			payments: liabilityv1connect.NewLiabilityPaymentServiceClient(server.Client(), server.URL),
			sourceID: 9_196_800,
		},
		analytic: liabilityv1connect.NewLiabilityAnalyticServiceClient(server.Client(), server.URL),
	}
}

// lmEachRole runs a given once per role it names, each from a fresh seed.
func lmEachRole(t *testing.T, roles []role_basev1.Role, given func(t *testing.T, w *lmWorld, role role_basev1.Role)) {
	t.Helper()

	for _, role := range roles {
		t.Run(role.String(), func(t *testing.T) {
			given(t, lmSeed(t), role)
		})
	}
}

// lmTeamOf is the team a role reads: the root administrator's is the Root team.
func lmTeamOf(role role_basev1.Role) uint64 {
	if role == lmRootAdmin {
		return san_auth.RootTeamID
	}

	return balTeamOf(role)
}

// ── the given's acts ───────────────────────────────────────────────────────────────────────────────────────────────

// oweAt posts what `debtor` owes `creditor` — the fee the event would post, through PostEntry — at `at`: both legs
// back-dated (postOn). A zero `at` is now.
func (w *lmWorld) oweAt(t *testing.T, debtor, creditor uint64, amount float64, at time.Time) {
	t.Helper()

	w.sourceID++

	posting := liability_v1.Posting{
		DebtorTeamID:   debtor,
		CreditorTeamID: creditor,
		Amount:         amount,
		SourceType:     feeOwed(debtor, creditor),
		SourceID:       w.sourceID,
		ActorID:        9_196_499,
	}

	if at.IsZero() {
		_, err := w.svc.PostEntry(context.Background(), w.db, posting)
		if err != nil {
			t.Fatalf("post %v owed by %d to %d: %v", amount, debtor, creditor, err)
		}

		return
	}

	postOn(t, w.db, w.svc, posting, at)
}

// ── days ───────────────────────────────────────────────────────────────────────────────────────────────────────────

// lmDay is the Jakarta day `offset` days from today, YYYY-MM-DD.
func lmDay(offset int) string {
	return time.Now().In(wib).AddDate(0, 0, offset).Format("2006-01-02")
}

// lmYesterdayAt is a moment of yesterday, Jakarta — "at yesterday's end" a debt posted then.
func lmYesterdayAt() time.Time {
	return wibAt(lmDay(-1), 10, 0)
}

func lmWindow(from, to string) []*analytic_basev1.FilterItem {
	return []*analytic_basev1.FilterItem{{F: &analytic_basev1.FilterItem_DateRangeFilter{
		DateRangeFilter: &analytic_basev1.DateRangeFilter{DateMin: from, DateMax: to},
	}}}
}

func lmDays(days ...string) *analytic_basev1.MetricKeys {
	return &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Days{Days: &analytic_basev1.DayList{Days: days}}}
}

func lmIDs(ids ...uint64) *analytic_basev1.MetricKeys {
	return &analytic_basev1.MetricKeys{K: &analytic_basev1.MetricKeys_Ids{Ids: &analytic_basev1.IDList{Ids: ids}}}
}

// ── the reads ──────────────────────────────────────────────────────────────────────────────────────────────────────

// lmRequest is a MetricData request.
func lmRequest(team uint64, group analytic_basev1.GroupType, window []*analytic_basev1.FilterItem, keys *analytic_basev1.MetricKeys, metrics ...string) *liabilityv1.MetricDataRequest {
	return &liabilityv1.MetricDataRequest{TeamId: team, GroupBy: group, Filters: window, Keys: keys, MetricIds: metrics}
}

// dataAs is MetricData as the role calls it, through the app's chain.
func (w *lmWorld) dataAs(t *testing.T, role role_basev1.Role, req *liabilityv1.MetricDataRequest) *liabilityv1.MetricDataResponse {
	t.Helper()

	return balMust(t, w.balWorld, role, w.analytic.MetricData, req)
}

// searchAs is MetricSearch as the role calls it.
func (w *lmWorld) searchAs(t *testing.T, role role_basev1.Role, req *liabilityv1.MetricSearchRequest) *liabilityv1.MetricSearchResponse {
	t.Helper()

	return balMust(t, w.balWorld, role, w.analytic.MetricSearch, req)
}

// data is MetricData straight on the service — the unit tests' read, no role.
func (w *lmWorld) data(t *testing.T, req *liabilityv1.MetricDataRequest) *liabilityv1.MetricDataResponse {
	t.Helper()

	res, err := w.svc.MetricData(context.Background(), connect.NewRequest(req))
	if err != nil {
		t.Fatalf("MetricData(%v): %v", req, err)
	}

	return res.Msg
}

// search is MetricSearch straight on the service.
func (w *lmWorld) search(t *testing.T, req *liabilityv1.MetricSearchRequest) *liabilityv1.MetricSearchResponse {
	t.Helper()

	res, err := w.svc.MetricSearch(context.Background(), connect.NewRequest(req))
	if err != nil {
		t.Fatalf("MetricSearch(%v): %v", req, err)
	}

	return res.Msg
}

// lmSearchRequest ranks a page of `limit` keys by one field.
func lmSearchRequest(team uint64, group analytic_basev1.GroupType, window []*analytic_basev1.FilterItem, metric, field string, asc bool, limit int32) *liabilityv1.MetricSearchRequest {
	sortType := analytic_basev1.SortType_SORT_TYPE_DESC
	if asc {
		sortType = analytic_basev1.SortType_SORT_TYPE_ASC
	}

	return &liabilityv1.MetricSearchRequest{
		TeamId:  team,
		GroupBy: group,
		Filters: window,
		Sort:    &analytic_basev1.MetricSort{MetricId: metric, Field: field, SortType: sortType},
		Page:    &analytic_basev1.PaginationFilter{Limit: limit},
	}
}

// figures is one key's three numbers, whichever the metric: Awal, Akhir, Perubahan.
type figures struct {
	opening, closing, change float64
}

func payableFigures(m *liabilityv1.PayableMetric) figures {
	return figures{m.GetPayableOpening(), m.GetPayableClosing(), m.GetPayableChange()}
}

func receivableFigures(m *liabilityv1.ReceivableMetric) figures {
	return figures{m.GetReceivableOpening(), m.GetReceivableClosing(), m.GetReceivableChange()}
}

// byDay reads the i-th answer's period row, whichever metric it is. A missing key fails: every asked key comes back.
func byDay(t *testing.T, res *liabilityv1.MetricDataResponse, i int, day string) figures {
	t.Helper()

	answer := res.GetMetricDatas()[i]

	if items := answer.GetPayableByDay().GetItems(); items != nil {
		row, ok := items[day]
		if !ok {
			t.Fatalf("answer %d has no row %s: %v", i, day, items)
		}

		return payableFigures(row)
	}

	row, ok := answer.GetReceivableByDay().GetItems()[day]
	if !ok {
		t.Fatalf("answer %d has no row %s: %v", i, day, answer)
	}

	return receivableFigures(row)
}

// byID reads the i-th answer's COUNTERPARTY row.
func byID(t *testing.T, res *liabilityv1.MetricDataResponse, i int, id uint64) figures {
	t.Helper()

	answer := res.GetMetricDatas()[i]

	if items := answer.GetPayableById().GetItems(); items != nil {
		row, ok := items[id]
		if !ok {
			t.Fatalf("answer %d has no row %d: %v", i, id, items)
		}

		return payableFigures(row)
	}

	row, ok := answer.GetReceivableById().GetItems()[id]
	if !ok {
		t.Fatalf("answer %d has no row %d: %v", i, id, answer)
	}

	return receivableFigures(row)
}

// summaryOf reads the i-th answer's headline.
func summaryOf(res *liabilityv1.MetricDataResponse, i int) figures {
	answer := res.GetMetricDatas()[i]

	if m := answer.GetPayableSummary(); m != nil {
		return payableFigures(m)
	}

	return receivableFigures(answer.GetReceivableSummary())
}

// wantFigures checks Awal, Akhir and Perubahan to the rupiah (san_money.Equal).
func wantFigures(t *testing.T, label string, got figures, opening, closing, change float64) {
	t.Helper()

	if !san_money.Equal(got.opening, opening) || !san_money.Equal(got.closing, closing) || !san_money.Equal(got.change, change) {
		t.Errorf("%s: Awal %v · Akhir %v · Perubahan %v — want %v · %v · %v",
			label, got.opening, got.closing, got.change, opening, closing, change)
	}
}

// searchedIDs is a search's id keys.
func searchedIDs(res *liabilityv1.MetricSearchResponse) []uint64 {
	return res.GetKeys().GetIds().GetIds()
}

// searchedDays is a search's day keys.
func searchedDays(res *liabilityv1.MetricSearchResponse) []string {
	return res.GetKeys().GetDays().GetDays()
}
