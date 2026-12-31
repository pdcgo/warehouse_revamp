package main

import (
	"context"
	"testing"

	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
)

// The admin team monitors WAREHOUSE and SELLING teams (the-admin-team-monitors-all-and-manages-its-own) — read off
// team_service's `teams.type`. The root team, an admin team and a team that does not exist are not monitored.
func TestTeamKinds_OnlyWarehouseAndSellingTeams(t *testing.T) {
	db := san_testdb.DB(t)
	kinds := NewTeamKinds(db)
	ctx := context.Background()

	ids := map[string]uint64{}

	for i, kind := range []string{"warehouse", "selling", "admin"} {
		team := team_service_models.Team{Type: kind, Name: "kinds " + kind, TeamCode: []string{"KW", "KS", "KA"}[i]}

		err := db.Create(&team).Error
		if err != nil {
			t.Fatalf("team %s: %v", kind, err)
		}

		ids[kind] = team.ID
	}

	for _, c := range []struct {
		name string
		id   uint64
		want bool
	}{
		{"a warehouse", ids["warehouse"], true},
		{"a selling team", ids["selling"], true},
		{"an admin team", ids["admin"], false},
		{"the root team", 1, false},
		{"no such team", 999_999, false},
	} {
		got, err := kinds.Monitorable(ctx, c.id)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}

		if got != c.want {
			t.Fatalf("%s monitorable = %v, want %v", c.name, got, c.want)
		}
	}
}

// THE SAME READER ANSWERS app_service's TeamTypes (root-publishes-apps-and-the-teams-download-them): each team's type as
// the proto names it — the root team included — and none for a team that does not exist. A type is read once: the
// second ask is served from the reader's cache, even after the row is gone.
func TestTeamKinds_TeamType(t *testing.T) {
	db := san_testdb.DB(t)
	kinds := NewTeamKinds(db)
	ctx := context.Background()

	ids := map[string]uint64{}

	for i, kind := range []string{"warehouse", "selling", "admin"} {
		team := team_service_models.Team{Type: kind, Name: "types " + kind, TeamCode: []string{"TW", "TS", "TA"}[i]}

		err := db.Create(&team).Error
		if err != nil {
			t.Fatalf("team %s: %v", kind, err)
		}

		ids[kind] = team.ID
	}

	for _, c := range []struct {
		name string
		id   uint64
		want teamv1.TeamType
	}{
		{"a warehouse", ids["warehouse"], teamv1.TeamType_TEAM_TYPE_WAREHOUSE},
		{"a selling team", ids["selling"], teamv1.TeamType_TEAM_TYPE_SELLING},
		{"an admin team", ids["admin"], teamv1.TeamType_TEAM_TYPE_ADMIN},
		{"the root team", 1, teamv1.TeamType_TEAM_TYPE_ROOT},
		{"no such team", 999_999, teamv1.TeamType_TEAM_TYPE_UNSPECIFIED},
	} {
		got, err := kinds.TeamType(ctx, c.id)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}

		if got != c.want {
			t.Fatalf("%s type = %v, want %v", c.name, got, c.want)
		}
	}

	err := db.Exec(`DELETE FROM teams WHERE id = ?`, ids["selling"]).Error
	if err != nil {
		t.Fatalf("delete the selling team: %v", err)
	}

	got, err := kinds.TeamType(ctx, ids["selling"])
	if err != nil || got != teamv1.TeamType_TEAM_TYPE_SELLING {
		t.Fatalf("the second ask = %v (%v) — want the cached SELLING", got, err)
	}

	monitorable, err := kinds.Monitorable(ctx, ids["selling"])
	if err != nil || !monitorable {
		t.Fatalf("Monitorable after TeamType = %v (%v) — want the shared cache's answer", monitorable, err)
	}
}

// THE ADMIN TEAM WRITES SUPPLIERS IN A SELLING TEAM ALONE (the-admin-team-manages-every-teams-suppliers) — the
// interceptor's step 8c asks the same reader. A warehouse is monitored but no supplier lives there; the root team, an
// admin team and a team that does not exist are neither.
func TestTeamKinds_SellingIsTheSellingTeamAlone(t *testing.T) {
	db := san_testdb.DB(t)
	kinds := NewTeamKinds(db)
	ctx := context.Background()

	ids := map[string]uint64{}

	for i, kind := range []string{"warehouse", "selling", "admin"} {
		team := team_service_models.Team{Type: kind, Name: "selling kinds " + kind, TeamCode: []string{"SW", "SS", "SA"}[i]}

		err := db.Create(&team).Error
		if err != nil {
			t.Fatalf("team %s: %v", kind, err)
		}

		ids[kind] = team.ID
	}

	for _, c := range []struct {
		name string
		id   uint64
		want bool
	}{
		{"a selling team", ids["selling"], true},
		{"a warehouse", ids["warehouse"], false},
		{"an admin team", ids["admin"], false},
		{"the root team", 1, false},
		{"no such team", 999_999, false},
	} {
		got, err := kinds.Selling(ctx, c.id)
		if err != nil {
			t.Fatalf("%s: %v", c.name, err)
		}

		if got != c.want {
			t.Fatalf("%s selling = %v, want %v", c.name, got, c.want)
		}
	}
}
