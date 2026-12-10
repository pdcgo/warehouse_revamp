package main

import (
	"context"

	"connectrpc.com/connect"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1/teamv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/product_service/product_v1"
)

// productTeamMarks answers product_service's question about the teams' marks — which teams are Prioritas, which are
// research teams (an-administrator-marks-a-team-prioritas, a-research-team-marks-its-research-products) — with TeamList,
// asked AS THE CALLER (san_auth.ForwardBearer): TeamList is allow_only_authenticated and a READ (NO_SIDE_EFFECTS), so a
// Discover by an agent's credential or the admin team's monitor reaches it too. Two lists, one per mark, each read whole
// (`priority_product_only`, `research_only` — the same filter the product picker's Priority tab reads).
//
// Not cached: the marks are set on the Teams page and must read on the very next Discover (HARD RULE 10), and a product's
// Riset switch is refused or let through on what they say AT the write. Few teams carry either mark, so each read is one
// page of an index holding only the marked rows (idx_teams_priority_product, idx_teams_research).
type productTeamMarks struct {
	teams teamv1connect.TeamServiceClient
}

func NewProductTeamMarks(cfg *Config, client *internalHTTPClient) product_v1.TeamMarks {
	return &productTeamMarks{
		teams: teamv1connect.NewTeamServiceClient(client, cfg.InternalBaseURL,
			connect.WithInterceptors(san_auth.ForwardBearer())),
	}
}

// teamMarksPage is TeamList's largest page (common.v1.PageFilter's limit). A var so a test can page with a small one.
var teamMarksPage uint32 = 200

func (m *productTeamMarks) MarkedTeams(ctx context.Context) (product_v1.MarkedTeams, error) {
	priority, err := m.teamIDs(ctx, &teamv1.TeamListFilter{PriorityProductOnly: true})
	if err != nil {
		return product_v1.MarkedTeams{}, err
	}

	research, err := m.teamIDs(ctx, &teamv1.TeamListFilter{ResearchOnly: true})
	if err != nil {
		return product_v1.MarkedTeams{}, err
	}

	return product_v1.MarkedTeams{Priority: priority, Research: research}, nil
}

// teamIDs is every live team the filter keeps — paged through to the end, sorted by id so a page boundary never moves.
func (m *productTeamMarks) teamIDs(ctx context.Context, filter *teamv1.TeamListFilter) ([]uint64, error) {
	ids := []uint64{}
	byID := &teamv1.TeamListFilterSort{
		SortType: commonv1.CommonSortType_COMMON_SORT_TYPE_ASC,
		S:        &teamv1.TeamListFilterSort_Team{Team: teamv1.TeamRowSort_TEAM_ROW_SORT_ID},
	}

	for page := uint32(1); ; page++ {
		resp, err := m.teams.TeamList(ctx, connect.NewRequest(&teamv1.TeamListRequest{
			Filter:      filter,
			Sort:        byID,
			DataRequest: []teamv1.TeamListDataType{teamv1.TeamListDataType_TEAM_LIST_DATA_TYPE_GENERAL},
			Page:        &commonv1.CommonPagination{Page: page, Limit: teamMarksPage},
		}))
		if err != nil {
			return nil, err
		}

		ids = append(ids, resp.Msg.GetIds()...)

		if page >= resp.Msg.GetPageInfo().GetTotalPage() {
			return ids, nil
		}
	}
}
