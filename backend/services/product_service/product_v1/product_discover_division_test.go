package product_v1_test

import (
	"context"
	"errors"
	"slices"
	"sync"
	"testing"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
)

// DISCOVER'S DIVISION (an-administrator-marks-a-team-prioritas, a-research-team-marks-its-research-products): Prioritas
// is every product of a priority team, Riset a research team's MARKED product, Umum every product that is neither — a
// product both Prioritas and Riset is under both chips, Umum never beside another. The teams' marks are team_service's,
// handed over by the TeamMarks seam (here a fake; the real one is cmd/app_development/product_team_marks.go).

// fakeMarks is team_service's answer: which teams are Prioritas, which are research teams. It counts the asks.
type fakeMarks struct {
	mu    sync.Mutex
	marks product_v1.MarkedTeams
	err   error
	asked int
}

func (f *fakeMarks) MarkedTeams(context.Context) (product_v1.MarkedTeams, error) {
	f.mu.Lock()
	defer f.mu.Unlock()

	f.asked++

	return product_v1.MarkedTeams{
		Priority: slices.Clone(f.marks.Priority),
		Research: slices.Clone(f.marks.Research),
	}, f.err
}

func (f *fakeMarks) setResearch(teams ...uint64) {
	f.mu.Lock()
	defer f.mu.Unlock()

	f.marks.Research = teams
}

func (f *fakeMarks) asks() int {
	f.mu.Lock()
	defer f.mu.Unlock()

	return f.asked
}

// The division's teams: Prioritas, research, neither, and both — ids far from every other test's.
const (
	dvPriority uint64 = 934_201
	dvResearch uint64 = 934_202
	dvNeither  uint64 = 934_203
	dvBoth     uint64 = 934_204
	dvCaller   uint64 = 934_209
)

var dvTeams = []uint64{dvPriority, dvResearch, dvNeither, dvBoth}

// dvWorld is the division's seed: a1 of the priority team; r1 (marked) and r2 of the research team; c1 (marked — a stored
// mark its team cannot show) and c2 of a team that is neither; d1 (marked) and d2 of a team both Prioritas and research.
type dvWorld struct {
	svc                        *product_v1.Service
	marks                      *fakeMarks
	a1, r1, r2, c1, c2, d1, d2 uint64
}

func dvSeed(t *testing.T, db *gorm.DB) *dvWorld {
	t.Helper()

	marks := &fakeMarks{marks: product_v1.MarkedTeams{
		Priority: []uint64{dvPriority, dvBoth},
		Research: []uint64{dvResearch, dvBoth},
	}}

	w := &dvWorld{svc: product_v1.NewService(db, history, teamCodes, nil, categories, marks), marks: marks}

	seed := func(team uint64, code string, research bool) uint64 {
		p := product_service_models.Product{TeamID: team, ProductCode: code, Name: code, Research: research}

		err := db.Create(&p).Error
		if err != nil {
			t.Fatalf("seed %s: %v", code, err)
		}

		return p.ID
	}

	w.a1 = seed(dvPriority, "DV-A1", false)
	w.r1 = seed(dvResearch, "DV-R1", true)
	w.r2 = seed(dvResearch, "DV-R2", false)
	w.c1 = seed(dvNeither, "DV-C1", true)
	w.c2 = seed(dvNeither, "DV-C2", false)
	w.d1 = seed(dvBoth, "DV-D1", true)
	w.d2 = seed(dvBoth, "DV-D2", false)

	return w
}

// discover is the caller's Discover over the seed's four teams (owner_team_ids keeps other tests' rows out; it
// intersects with the division as the picker's tabs do) — the ids, sorted, the count, and each row's divisions.
func (w *dvWorld) discover(t *testing.T, set func(*productv1.ProductDiscoverRequest)) ([]uint64, uint64, map[uint64][]productv1.ProductDivision) {
	t.Helper()

	req := &productv1.ProductDiscoverRequest{
		TeamId:       dvCaller,
		OwnerTeamIds: dvTeams,
		Page:         &commonv1.CommonPagination{Page: 1, Limit: 50},
	}
	if set != nil {
		set(req)
	}

	resp, err := w.svc.ProductDiscover(context.Background(), connect.NewRequest(req))
	if err != nil {
		t.Fatalf("ProductDiscover: %v", err)
	}

	ids := slices.Clone(resp.Msg.GetIds())
	slices.Sort(ids)

	divisions := map[uint64][]productv1.ProductDivision{}
	for id, row := range listRows(resp.Msg.GetItems()) {
		divisions[id] = row.GetDivisions()
	}

	return ids, resp.Msg.GetPageInfo().GetTotalItems(), divisions
}

func division(d productv1.ProductDivision) func(*productv1.ProductDiscoverRequest) {
	return func(r *productv1.ProductDiscoverRequest) { r.Division = d }
}

var (
	dvPrioritas = productv1.ProductDivision_PRODUCT_DIVISION_PRIORITY
	dvRiset     = productv1.ProductDivision_PRODUCT_DIVISION_RESEARCH
	dvUmum      = productv1.ProductDivision_PRODUCT_DIVISION_GENERAL
	dvSemua     = productv1.ProductDivision_PRODUCT_DIVISION_UNSPECIFIED
)

// Each chip keeps its own: Prioritas every product of a priority team, Riset a research team's marked products, Umum
// every product that is neither, Semua all — the count describing the narrowed list.
func TestProductDiscover_DivisionNarrows(t *testing.T) {
	w := dvSeed(t, san_testdb.DB(t))

	for _, c := range []struct {
		name     string
		division productv1.ProductDivision
		want     []uint64
	}{
		{"Prioritas", dvPrioritas, sorted(w.a1, w.d1, w.d2)},
		{"Riset", dvRiset, sorted(w.r1, w.d1)},
		{"Umum", dvUmum, sorted(w.r2, w.c1, w.c2)},
		{"Semua", dvSemua, sorted(w.a1, w.r1, w.r2, w.c1, w.c2, w.d1, w.d2)},
	} {
		ids, total, _ := w.discover(t, division(c.division))
		if !slices.Equal(ids, c.want) || total != uint64(len(c.want)) {
			t.Errorf("%s = %v (total %d), want %v", c.name, ids, total, c.want)
		}
	}
}

// Umum never overlaps Prioritas or Riset, and the three cover Semua; a product both Prioritas and Riset is under both.
func TestProductDiscover_UmumNeverOverlaps(t *testing.T) {
	w := dvSeed(t, san_testdb.DB(t))

	priority, _, _ := w.discover(t, division(dvPrioritas))
	research, _, _ := w.discover(t, division(dvRiset))
	general, _, _ := w.discover(t, division(dvUmum))
	all, _, _ := w.discover(t, division(dvSemua))

	for _, id := range general {
		if slices.Contains(priority, id) || slices.Contains(research, id) {
			t.Errorf("product %d is Umum and also Prioritas or Riset", id)
		}
	}

	union := sorted(slices.Concat(priority, research, general)...)
	union = slices.Compact(union)

	if !slices.Equal(union, all) {
		t.Errorf("Prioritas ∪ Riset ∪ Umum = %v, want Semua %v", union, all)
	}

	if !slices.Contains(priority, w.d1) || !slices.Contains(research, w.d1) {
		t.Errorf("d1 (a both team's marked product) is under Prioritas %v / Riset %v, want both",
			slices.Contains(priority, w.d1), slices.Contains(research, w.d1))
	}
}

// Every row answers its division(s): Prioritas then Riset, both when both, Umum alone when neither.
func TestProductDiscover_EachRowAnswersItsDivisions(t *testing.T) {
	w := dvSeed(t, san_testdb.DB(t))

	_, _, got := w.discover(t, nil)

	want := map[uint64][]productv1.ProductDivision{
		w.a1: {dvPrioritas},
		w.r1: {dvRiset},
		w.r2: {dvUmum},
		w.c1: {dvUmum}, // marked, but its team is not a research team
		w.c2: {dvUmum},
		w.d1: {dvPrioritas, dvRiset},
		w.d2: {dvPrioritas},
	}

	for id, divisions := range want {
		if !slices.Equal(got[id], divisions) {
			t.Errorf("product %d's divisions = %v, want %v", id, got[id], divisions)
		}
	}
}

// A research team switched off: its products keep their marks stored, none reads Riset — not under the chip, its badge
// Umum — and switched back on, the mark reads again.
func TestProductDiscover_ATeamSwitchedOffHidesTheMark(t *testing.T) {
	db := san_testdb.DB(t)
	w := dvSeed(t, db)

	w.marks.setResearch(dvBoth)

	research, _, _ := w.discover(t, division(dvRiset))
	general, _, divisions := w.discover(t, division(dvUmum))

	if slices.Contains(research, w.r1) || !slices.Contains(general, w.r1) || !slices.Equal(divisions[w.r1], []productv1.ProductDivision{dvUmum}) {
		t.Errorf("r1 with its team switched off: Riset %v, Umum %v, badges %v — want Umum only",
			slices.Contains(research, w.r1), slices.Contains(general, w.r1), divisions[w.r1])
	}

	var stored product_service_models.Product

	err := db.Where("id = ?", w.r1).Take(&stored).Error
	if err != nil {
		t.Fatalf("read r1: %v", err)
	}

	if !stored.Research {
		t.Error("switching the team off cleared r1's stored mark — it must stay, to read again when switched back on")
	}

	w.marks.setResearch(dvResearch, dvBoth)

	research, _, _ = w.discover(t, division(dvRiset))
	if !slices.Contains(research, w.r1) {
		t.Errorf("r1 with its team switched back on: Riset = %v, want it there", research)
	}
}

// The division intersects every other narrowing (here the picker's owner team and Hide own), as the filters above do.
func TestProductDiscover_DivisionIntersectsTheOtherFilters(t *testing.T) {
	w := dvSeed(t, san_testdb.DB(t))

	ids, total, _ := w.discover(t, func(r *productv1.ProductDiscoverRequest) {
		r.Division = dvPrioritas
		r.OwnerTeamId = dvBoth
	})
	if !slices.Equal(ids, sorted(w.d1, w.d2)) || total != 2 {
		t.Errorf("Prioritas of team both = %v (total %d), want d1, d2", ids, total)
	}

	ids, _, _ = w.discover(t, func(r *productv1.ProductDiscoverRequest) {
		r.Division = dvRiset
		r.TeamId = dvResearch
		r.ExcludeOwnTeam = true
	})
	if !slices.Equal(ids, []uint64{w.d1}) {
		t.Errorf("Riset with the research team's own hidden = %v, want d1 only", ids)
	}
}

// No team marked at all: Prioritas and Riset are empty, Umum is everything — an empty team list matches no team.
func TestProductDiscover_NoMarkedTeamLeavesEverythingUmum(t *testing.T) {
	w := dvSeed(t, san_testdb.DB(t))
	w.marks.marks = product_v1.MarkedTeams{}

	for _, d := range []productv1.ProductDivision{dvPrioritas, dvRiset} {
		ids, total, _ := w.discover(t, division(d))
		if len(ids) != 0 || total != 0 {
			t.Errorf("%v with no marked team = %v (total %d), want none", d, ids, total)
		}
	}

	ids, _, _ := w.discover(t, division(dvUmum))
	if len(ids) != 7 {
		t.Errorf("Umum with no marked team = %v, want all 7", ids)
	}
}

// The marks are read once a call — and only when the call needs them: a division to narrow, or rows to carry it.
func TestProductDiscover_TheMarksAreReadOnlyWhenNeeded(t *testing.T) {
	w := dvSeed(t, san_testdb.DB(t))

	w.discover(t, division(dvUmum))

	if n := w.marks.asks(); n != 1 {
		t.Errorf("one Discover asked the marks %d times, want once", n)
	}

	w.discover(t, func(r *productv1.ProductDiscoverRequest) {
		r.DataRequest = []productv1.ProductListDataType{productv1.ProductListDataType_PRODUCT_LIST_DATA_TYPE_GENERAL}
	})

	if n := w.marks.asks(); n != 1 {
		t.Errorf("a Discover with no division and no rows asked the marks (%d asks)", n)
	}
}

// No reader: the division filter is refused (ours — Internal), every other Discover answers, its rows with no division;
// a reader that fails refuses the call.
func TestProductDiscover_TheDivisionNeedsTheReader(t *testing.T) {
	db := san_testdb.DB(t)
	w := dvSeed(t, db)
	bare := product_v1.NewService(db, history, teamCodes, nil, categories, nil)

	_, err := bare.ProductDiscover(context.Background(), connect.NewRequest(&productv1.ProductDiscoverRequest{
		TeamId: dvCaller, OwnerTeamIds: dvTeams, Division: dvRiset, Page: &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if connect.CodeOf(err) != connect.CodeInternal {
		t.Errorf("Riset with no reader: %v, want Internal", err)
	}

	resp, err := bare.ProductDiscover(context.Background(), connect.NewRequest(&productv1.ProductDiscoverRequest{
		TeamId: dvCaller, OwnerTeamIds: dvTeams, Page: &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("Semua with no reader: %v", err)
	}

	for id, row := range listRows(resp.Msg.GetItems()) {
		if len(row.GetDivisions()) != 0 {
			t.Errorf("product %d answers divisions %v with no reader", id, row.GetDivisions())
		}
	}

	w.marks.err = errors.New("team_service down")

	_, err = w.svc.ProductDiscover(context.Background(), connect.NewRequest(&productv1.ProductDiscoverRequest{
		TeamId: dvCaller, Page: &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if connect.CodeOf(err) != connect.CodeInternal {
		t.Errorf("a failing reader: %v, want Internal", err)
	}
}

// The division is Discover's: the team's own list and the by-ids rows carry none.
func TestProductList_CarriesNoDivision(t *testing.T) {
	w := dvSeed(t, san_testdb.DB(t))

	resp, err := w.svc.ProductList(context.Background(), connect.NewRequest(&productv1.ProductListRequest{
		TeamId: dvBoth, Page: &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("ProductList: %v", err)
	}

	for id, row := range listRows(resp.Msg.GetItems()) {
		if len(row.GetDivisions()) != 0 {
			t.Errorf("ProductList's product %d answers divisions %v", id, row.GetDivisions())
		}
	}

	if n := w.marks.asks(); n != 0 {
		t.Errorf("ProductList asked the marks %d times", n)
	}
}
