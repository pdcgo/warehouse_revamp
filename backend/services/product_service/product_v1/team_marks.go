package product_v1

import (
	"context"
	"errors"
	"fmt"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	productv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/product/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_service_models"
)

// TeamMarks reads which teams carry the two marks a product's DIVISION hangs on (an-administrator-marks-a-team-prioritas,
// a-research-team-marks-its-research-products): Prioritas — every product of the team is a priority product — and
// research team — only its products can be marked Riset, and they read Riset only while it is one. Both marks are
// team_service's, set by Root and the Administrator; this service never reads its table (HARD RULE 3). The composition
// root answers through TeamList (cmd/app_development/product_team_marks.go), UNCACHED: a mark set on the Teams page reads
// on the very next Discover (HARD RULE 10). Few teams carry either mark, so each whole set is read at once.
//
// A nil reader refuses Discover's division filter and every CHANGE of a product's Riset switch; Discover's other reads
// still answer, their rows with no division.
type TeamMarks interface {
	MarkedTeams(ctx context.Context) (MarkedTeams, error)
}

// MarkedTeams is every live team carrying each mark — Root and the Administrator mark selling teams only.
type MarkedTeams struct {
	Priority []uint64
	Research []uint64
}

var (
	errNoTeamMarks = errors.New("the teams' Prioritas and research marks cannot be read — no division is answered without them")
	// A product's Riset switch changes only while its team is a research team (a-research-team-marks-its-research-products).
	errNotAResearchTeam = errors.New("this team is not a research team — only a research team's products can be marked Riset")
)

// isResearchTeam is whether the team is a research team now.
func (m MarkedTeams) isResearchTeam(teamID uint64) bool {
	for _, id := range m.Research {
		if id == teamID {
			return true
		}
	}

	return false
}

// isPriorityTeam is whether the team is marked Prioritas now.
func (m MarkedTeams) isPriorityTeam(teamID uint64) bool {
	for _, id := range m.Priority {
		if id == teamID {
			return true
		}
	}

	return false
}

// divisionsOf is a product's division(s), as a Discover card shows them: Prioritas while its team is a priority team,
// Riset while its team is a research team AND it is marked — in that order, both when both — and Umum alone when it is
// neither. A marked product of a team that is no longer a research team is Umum (or Prioritas): its mark stays stored and
// reads again when the team is switched back on.
func (m MarkedTeams) divisionsOf(p *product_service_models.Product) []productv1.ProductDivision {
	divisions := make([]productv1.ProductDivision, 0, 2)

	if m.isPriorityTeam(p.TeamID) {
		divisions = append(divisions, productv1.ProductDivision_PRODUCT_DIVISION_PRIORITY)
	}

	if p.Research && m.isResearchTeam(p.TeamID) {
		divisions = append(divisions, productv1.ProductDivision_PRODUCT_DIVISION_RESEARCH)
	}

	if len(divisions) == 0 {
		divisions = append(divisions, productv1.ProductDivision_PRODUCT_DIVISION_GENERAL)
	}

	return divisions
}

// withDivisions fills the PRODUCT slice's rows with each product's division(s) — the slice the page answers, when it was
// asked for. The other slices carry no division.
func withDivisions(items []*productv1.ProductListResponseItem, products []product_service_models.Product, marks MarkedTeams) {
	for _, item := range items {
		rows := item.GetProduct().GetMapData()
		if rows == nil {
			continue
		}

		for i := range products {
			row, ok := rows[products[i].ID]
			if ok {
				row.Divisions = marks.divisionsOf(&products[i])
			}
		}
	}
}

// asksForRows is whether a list request's data types include the PRODUCT slice — an empty list defaults to it.
func asksForRows(types []productv1.ProductListDataType) bool {
	if len(types) == 0 {
		return true
	}

	for _, t := range types {
		if t == productv1.ProductListDataType_PRODUCT_LIST_DATA_TYPE_PRODUCT {
			return true
		}
	}

	return false
}

// discoverMarks reads the team marks once for a Discover call that needs them — a division to narrow by, or rows to
// carry each product's division — and says whether it read them. Without a reader the division filter is refused
// (Internal: ours, not the caller's); rows are still answered, with no division.
func (s *Service) discoverMarks(
	ctx context.Context,
	division productv1.ProductDivision,
	types []productv1.ProductListDataType,
) (MarkedTeams, bool, error) {
	narrows := division != productv1.ProductDivision_PRODUCT_DIVISION_UNSPECIFIED

	if !narrows && !asksForRows(types) {
		return MarkedTeams{}, false, nil
	}

	if s.marks == nil {
		if narrows {
			return MarkedTeams{}, false, connect.NewError(connect.CodeInternal, errNoTeamMarks)
		}

		return MarkedTeams{}, false, nil
	}

	marks, err := s.marks.MarkedTeams(ctx)
	if err != nil {
		return MarkedTeams{}, false, connect.NewError(connect.CodeInternal, fmt.Errorf("read the teams' marks: %w", err))
	}

	return marks, true, nil
}

// narrowByDivision keeps one division of Discover's catalogue (the chips): Prioritas — a priority team's products;
// Riset — a research team's marked products; Umum — every product that is neither, so Umum never overlaps the other two
// and the three together cover Semua. Each team list travels as ONE bigint[] bind, as the category subtree does; an
// empty list matches no team (`= ANY('{}')` is false), so with no priority team Prioritas is empty and Umum keeps
// everything that is not Riset. UNSPECIFIED (Semua) narrows nothing.
func narrowByDivision(query *gorm.DB, division productv1.ProductDivision, marks MarkedTeams) *gorm.DB {
	const (
		ofPriorityTeam = "team_id = ANY(CAST(? AS bigint[]))"
		marked         = "research AND team_id = ANY(CAST(? AS bigint[]))"
	)

	switch division {
	case productv1.ProductDivision_PRODUCT_DIVISION_PRIORITY:
		return query.Where(ofPriorityTeam, idArray(marks.Priority))
	case productv1.ProductDivision_PRODUCT_DIVISION_RESEARCH:
		return query.Where(marked, idArray(marks.Research))
	case productv1.ProductDivision_PRODUCT_DIVISION_GENERAL:
		return query.
			Where("NOT ("+ofPriorityTeam+")", idArray(marks.Priority)).
			Where("NOT ("+marked+")", idArray(marks.Research))
	default:
		return query
	}
}
