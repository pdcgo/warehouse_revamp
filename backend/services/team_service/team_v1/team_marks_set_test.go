package team_v1_test

import (
	"context"
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	team_v1 "github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
)

// THE TEAM MARKS (an-administrator-marks-a-team-prioritas, a-research-team-marks-its-research-products): Root and the
// Administrator mark a selling team Prioritas, or turn it into a research team — each through its own call, never through
// the team's own edits. Who may call is the request's policy (read here off the descriptors, and through the real
// interceptor in cmd/app_development/team_marks_test.go); the rest of the rule is the handler's, tested here for BOTH
// calls alike.

// teamMark is one of the two mark calls.
type teamMark struct {
	name   string
	set    func(svc *team_v1.Service, teamID uint64, on bool) (*teamv1.Team, bool, error)
	stored func(team team_service_models.Team) bool
	wire   func(team *teamv1.Team) bool
}

var teamMarks = []teamMark{
	{
		name: "Prioritas",
		set: func(svc *team_v1.Service, teamID uint64, on bool) (*teamv1.Team, bool, error) {
			res, err := svc.TeamPrioritySet(context.Background(),
				connect.NewRequest(&teamv1.TeamPrioritySetRequest{TeamId: teamID, Priority: on}))
			if err != nil {
				return nil, false, err
			}

			return res.Msg.GetTeam(), res.Msg.GetChanged(), nil
		},
		stored: func(team team_service_models.Team) bool { return team.PriorityProduct },
		wire:   func(team *teamv1.Team) bool { return team.GetPriorityProduct() },
	},
	{
		name: "research team",
		set: func(svc *team_v1.Service, teamID uint64, on bool) (*teamv1.Team, bool, error) {
			res, err := svc.TeamResearchSet(context.Background(),
				connect.NewRequest(&teamv1.TeamResearchSetRequest{TeamId: teamID, Research: on}))
			if err != nil {
				return nil, false, err
			}

			return res.Msg.GetTeam(), res.Msg.GetChanged(), nil
		},
		stored: func(team team_service_models.Team) bool { return team.Research },
		wire:   func(team *teamv1.Team) bool { return team.GetResearch() },
	},
}

func storedTeam(t *testing.T, db *gorm.DB, id uint64) team_service_models.Team {
	t.Helper()

	var team team_service_models.Team

	err := db.
		Where("id = ?", id).
		Take(&team).
		Error
	if err != nil {
		t.Fatalf("read team %d: %v", id, err)
	}

	return team
}

// A selling team is marked, the same mark again writes nothing, and the mark comes off — each change moving updated_at
// (the stamp every team edit leaves), the answer and the row agreeing.
func TestTeamMarks_OnAgainAndOff(t *testing.T) {
	for _, mark := range teamMarks {
		t.Run(mark.name, func(t *testing.T) {
			db := san_testdb.DB(t)
			svc := newService(db)
			id := newTeam(t, db, "selling", "MKON")

			old := time.Now().Add(-time.Hour).UTC().Truncate(time.Second)

			err := db.Model(&team_service_models.Team{}).Where("id = ?", id).Update("updated_at", old).Error
			if err != nil {
				t.Fatalf("age the team: %v", err)
			}

			team, changed, err := mark.set(svc, id, true)
			if err != nil {
				t.Fatalf("mark on: %v", err)
			}

			stored := storedTeam(t, db, id)
			if !changed || !mark.wire(team) || !mark.stored(stored) {
				t.Fatalf("mark on: changed=%v answer=%v stored=%v, want all true", changed, mark.wire(team), mark.stored(stored))
			}

			if !stored.UpdatedAt.After(old) {
				t.Errorf("mark on left updated_at at %v — every team edit moves it", stored.UpdatedAt)
			}

			stamped := stored.UpdatedAt

			team, changed, err = mark.set(svc, id, true)
			if err != nil {
				t.Fatalf("mark on again: %v", err)
			}

			if changed || !mark.wire(team) {
				t.Errorf("mark on again: changed=%v answer=%v, want no change and the mark held", changed, mark.wire(team))
			}

			if again := storedTeam(t, db, id).UpdatedAt; !again.Equal(stamped) {
				t.Errorf("the same mark again moved updated_at %v → %v — nothing was to be written", stamped, again)
			}

			team, changed, err = mark.set(svc, id, false)
			if err != nil {
				t.Fatalf("mark off: %v", err)
			}

			if !changed || mark.wire(team) || mark.stored(storedTeam(t, db, id)) {
				t.Errorf("mark off: changed=%v answer=%v stored=%v, want changed and the mark gone", changed, mark.wire(team),
					mark.stored(storedTeam(t, db, id)))
			}
		})
	}
}

// The two marks are independent: one never sets or clears the other, and a team may carry both.
func TestTeamMarks_TheTwoMarksAreIndependent(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(db)
	id := newTeam(t, db, "selling", "MKBOTH")

	_, _, err := teamMarks[0].set(svc, id, true)
	if err != nil {
		t.Fatalf("Prioritas on: %v", err)
	}

	if storedTeam(t, db, id).Research {
		t.Fatal("marking Prioritas made the team a research team")
	}

	team, _, err := teamMarks[1].set(svc, id, true)
	if err != nil {
		t.Fatalf("research on: %v", err)
	}

	if !team.GetPriorityProduct() || !team.GetResearch() {
		t.Fatalf("a team both Prioritas and research reads priority=%v research=%v", team.GetPriorityProduct(), team.GetResearch())
	}

	team, _, err = teamMarks[0].set(svc, id, false)
	if err != nil {
		t.Fatalf("Prioritas off: %v", err)
	}

	if team.GetPriorityProduct() || !team.GetResearch() {
		t.Errorf("taking Prioritas away read priority=%v research=%v, want research kept", team.GetPriorityProduct(), team.GetResearch())
	}
}

// Selling teams only: a warehouse, an admin team and the root team own no product to mark — FailedPrecondition, both
// ways, nothing written.
func TestTeamMarks_SellingTeamsOnly(t *testing.T) {
	for _, mark := range teamMarks {
		t.Run(mark.name, func(t *testing.T) {
			db := san_testdb.DB(t)
			svc := newService(db)

			targets := map[string]uint64{
				"warehouse": newTeam(t, db, "warehouse", "MKWH"),
				"admin":     newTeam(t, db, "admin", "MKADM"),
				"root":      1,
			}

			for kind, id := range targets {
				for _, on := range []bool{true, false} {
					_, _, err := mark.set(svc, id, on)
					wantRefusal(t, err, "mark_not_selling")
					if connect.CodeOf(err) != connect.CodeFailedPrecondition {
						t.Errorf("%s team, mark %v: %v, want FailedPrecondition", kind, on, err)
					}
				}

				if mark.stored(storedTeam(t, db, id)) {
					t.Errorf("%s team carries the mark after a refused call", kind)
				}
			}
		})
	}
}

// An unknown or deleted team is NotFound.
func TestTeamMarks_UnknownOrDeletedTeamIsNotFound(t *testing.T) {
	for _, mark := range teamMarks {
		t.Run(mark.name, func(t *testing.T) {
			db := san_testdb.DB(t)
			svc := newService(db)

			gone := newTeam(t, db, "selling", "MKGONE")

			err := db.Model(&team_service_models.Team{}).Where("id = ?", gone).Update("deleted", true).Error
			if err != nil {
				t.Fatalf("delete: %v", err)
			}

			for name, id := range map[string]uint64{"unknown": 987_654_321, "deleted": gone} {
				_, _, err := mark.set(svc, id, true)
				wantRefusal(t, err, "team_not_found")
				if connect.CodeOf(err) != connect.CodeNotFound {
					t.Errorf("%s team: %v, want NotFound", name, err)
				}
			}

			if mark.stored(storedTeam(t, db, gone)) {
				t.Error("a deleted team took the mark")
			}
		})
	}
}

// The marks read back everywhere a team is read: TeamDetail, TeamByIds' row, TeamList's row.
func TestTeamMarks_ReadBackOnEveryTeamRead(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(db)
	ctx := context.Background()
	id := newTeam(t, db, "selling", "MKREAD")

	for _, mark := range teamMarks {
		_, _, err := mark.set(svc, id, true)
		if err != nil {
			t.Fatalf("%s on: %v", mark.name, err)
		}
	}

	detail, err := svc.TeamDetail(ctx, connect.NewRequest(&teamv1.TeamDetailRequest{TeamId: id}))
	if err != nil {
		t.Fatalf("TeamDetail: %v", err)
	}

	if !detail.Msg.GetTeam().GetPriorityProduct() || !detail.Msg.GetTeam().GetResearch() {
		t.Errorf("TeamDetail reads priority=%v research=%v", detail.Msg.GetTeam().GetPriorityProduct(), detail.Msg.GetTeam().GetResearch())
	}

	byIDs, err := svc.TeamByIds(ctx, connect.NewRequest(&teamv1.TeamByIdsRequest{Filter: &teamv1.TeamByIdsFilter{Ids: []uint64{id}}}))
	if err != nil {
		t.Fatalf("TeamByIds: %v", err)
	}

	row := byIDs.Msg.GetItems()[id].GetItems()[0].GetTeam().GetMapData()[id]
	if !row.GetPriorityProduct() || !row.GetResearch() {
		t.Errorf("TeamByIds' row reads priority=%v research=%v", row.GetPriorityProduct(), row.GetResearch())
	}
}

// research_only keeps the research teams; with priority_product_only beside it, a team must be both.
func TestTeamList_ResearchOnly(t *testing.T) {
	db := san_testdb.DB(t)
	svc := newService(db)
	ctx := context.Background()

	research := newTeam(t, db, "selling", "LRES")
	both := newTeam(t, db, "selling", "LBOTH")
	priority := newTeam(t, db, "selling", "LPRIO")
	newTeam(t, db, "selling", "LNONE")

	for _, id := range []uint64{research, both} {
		_, _, err := teamMarks[1].set(svc, id, true)
		if err != nil {
			t.Fatalf("research on: %v", err)
		}
	}

	for _, id := range []uint64{both, priority} {
		_, _, err := teamMarks[0].set(svc, id, true)
		if err != nil {
			t.Fatalf("Prioritas on: %v", err)
		}
	}

	list := func(filter *teamv1.TeamListFilter) map[string]bool {
		res, err := svc.TeamList(ctx, connect.NewRequest(&teamv1.TeamListRequest{
			Filter: filter,
			Page:   &commonv1.CommonPagination{Page: 1, Limit: 200},
		}))
		if err != nil {
			t.Fatalf("TeamList: %v", err)
		}

		return listCodes(res)
	}

	got := list(&teamv1.TeamListFilter{ResearchOnly: true})
	if !got["LRES"] || !got["LBOTH"] || got["LPRIO"] || got["LNONE"] {
		t.Errorf("research_only = %v, want LRES and LBOTH only", got)
	}

	got = list(&teamv1.TeamListFilter{ResearchOnly: true, PriorityProductOnly: true})
	if !got["LBOTH"] || got["LRES"] || got["LPRIO"] || got["LNONE"] {
		t.Errorf("research_only + priority_product_only = %v, want LBOTH only", got)
	}
}

// WHO: Root and the Administrator only, UNSCOPED (evaluated in the root team, as TeamDelete) — so no team's own role,
// selling or other, can set a mark on its own team. And neither mark is in the team's own edits.
func TestTeamMarks_PolicyIsRootAndAdministratorUnscoped(t *testing.T) {
	want := []role_basev1.Role{role_basev1.Role_ROLE_ROOT, role_basev1.Role_ROLE_ADMINISTRATOR}

	for _, msg := range []proto.Message{&teamv1.TeamPrioritySetRequest{}, &teamv1.TeamResearchSetRequest{}} {
		desc := msg.ProtoReflect().Descriptor()

		policy, ok := proto.GetExtension(desc.Options(), role_basev1.E_RequestPolicy).(*role_basev1.RequestPolicy)
		if !ok || policy == nil {
			t.Fatalf("%s carries no request_policy — denied to everyone", desc.Name())
		}

		if !slices.Equal(policy.GetRoles(), want) || policy.GetAllowOnlyAuthenticated() {
			t.Errorf("%s's policy = %v, want exactly Root and the Administrator", desc.Name(), policy)
		}

		fields := desc.Fields()
		for i := range fields.Len() {
			if scoped, _ := proto.GetExtension(fields.Get(i).Options(), role_basev1.E_UseScope).(bool); scoped {
				t.Errorf("%s.%s is use_scope — a team's own roles would be judged in that team", desc.Name(), fields.Get(i).Name())
			}
		}
	}

	for _, msg := range []proto.Message{&teamv1.TeamInfoUpdateRequest{}, &teamv1.TeamUpdateRequest{}} {
		desc := msg.ProtoReflect().Descriptor()

		for _, name := range []protoreflect.Name{"priority", "priority_product", "research"} {
			if desc.Fields().ByName(name) != nil {
				t.Errorf("%s carries %s — a team's own Owner could set its own mark", desc.Name(), name)
			}
		}
	}
}
