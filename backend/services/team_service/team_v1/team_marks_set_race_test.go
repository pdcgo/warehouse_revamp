//go:build raceaudit

package team_v1

import (
	"context"
	"fmt"
	"testing"
	"time"

	"connectrpc.com/connect"

	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_race"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
)

// The concurrency audit of the team marks (an-administrator-marks-a-team-prioritas,
// a-research-team-marks-its-research-products). No row lock is taken: the write is one conditional UPDATE
// (`WHERE <mark> <> <value>`), and Postgres re-checks that condition on the row a concurrent writer committed — so of
// two administrators setting the same mark at the same second exactly one reports `changed`, and the stamp moves once.

// raceTeam is a selling team of its own, removed afterwards (`teams` holds the root team every other package needs).
func raceTeam(t *testing.T, s *Service) uint64 {
	t.Helper()

	team := team_service_models.Team{
		Type: "selling", Name: "Race Marks", TeamCode: fmt.Sprintf("RM%d", time.Now().UnixNano()%100_000_000),
	}

	err := s.db.Create(&team).Error
	if err != nil {
		t.Fatalf("seed team: %v", err)
	}

	t.Cleanup(func() {
		s.db.Where("id = ?", team.ID).Delete(&team_service_models.Team{})
	})

	return team.ID
}

// Two administrators mark one team Prioritas at the same second: both succeed, exactly one says it changed anything.
func TestRace_TeamPrioritySet_OneMarkTwice(t *testing.T) {
	h := san_race.New(t)
	s := NewService(h.DB(), nil, nil)
	id := raceTeam(t, s)

	for round := 0; round < 40; round++ {
		on := round%2 == 0
		changed := make([]bool, 2)

		res := h.Race(t, 2, func(i int) error {
			out, err := s.TeamPrioritySet(context.Background(), connect.NewRequest(&teamv1.TeamPrioritySetRequest{TeamId: id, Priority: on}))
			if err != nil {
				return err
			}

			changed[i] = out.Msg.GetChanged()

			return nil
		})

		if round == 0 {
			res.Report(t)
		}

		if res.Failed() != 0 {
			res.Report(t)
			t.Fatalf("round %d: a mark call failed", round)
		}

		if changed[0] == changed[1] {
			t.Fatalf("round %d (mark %v): changed = %v, want exactly one change", round, on, changed)
		}

		var team team_service_models.Team

		err := s.db.Where("id = ?", id).Take(&team).Error
		if err != nil {
			t.Fatalf("read: %v", err)
		}

		if team.PriorityProduct != on {
			t.Fatalf("round %d: the team reads priority %v, want %v", round, team.PriorityProduct, on)
		}
	}
}

// One administrator marks Prioritas while another switches the research team on, at the same second: each mark lands,
// neither write undoes the other (each UPDATE sets its own column only).
func TestRace_TeamMarks_TwoMarksAtOnce(t *testing.T) {
	h := san_race.New(t)
	s := NewService(h.DB(), nil, nil)

	for round := 0; round < 40; round++ {
		id := raceTeam(t, s)

		res := h.Race(t, 2, func(i int) error {
			var err error

			if i == 0 {
				_, err = s.TeamPrioritySet(context.Background(), connect.NewRequest(&teamv1.TeamPrioritySetRequest{TeamId: id, Priority: true}))
			} else {
				_, err = s.TeamResearchSet(context.Background(), connect.NewRequest(&teamv1.TeamResearchSetRequest{TeamId: id, Research: true}))
			}

			return err
		})

		if res.Failed() != 0 {
			res.Report(t)
			t.Fatalf("round %d: a mark call failed", round)
		}

		var team team_service_models.Team

		err := s.db.Where("id = ?", id).Take(&team).Error
		if err != nil {
			t.Fatalf("read: %v", err)
		}

		if !team.PriorityProduct || !team.Research {
			t.Fatalf("round %d: priority=%v research=%v, want both marks", round, team.PriorityProduct, team.Research)
		}
	}
}
