package main

import (
	"fmt"

	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/old_model"
)

type TeamInsert struct {
	ID uint64
}

// Key implements [EnsureOps].
func (t *TeamInsert) Key() string {
	return fmt.Sprintf("team_insert/%d", t.ID)
}

// Run implements [EnsureOps].
func (t *TeamInsert) Run(migctx MigratorContext, seed *Seed) (SeedStatus, error) {
	var told old_model.Team

	err := migctx.Old().First(&told, t.ID).Error
	if err != nil {
		return SeedPending, err
	}

	var count int
	err = migctx.New().Raw("select count(1) from teams t where t.team_code = ?", told.TeamCode).Scan(&count).Error
	if err != nil {
		return SeedPending, err
	}

	// seed if no team
	if count == 0 {
		tnew := team_service_models.Team{
			Type:        team_service_models.TeamType(told.Type),
			Name:        told.Name,
			TeamCode:    told.TeamCode,
			Description: told.Description,
		}

		err = migctx.New().Save(&tnew).Error
		if err != nil {
			return SeedPending, err
		}
	}

	// ensure member
	userTeamRoles := []*UserTeamRoleInsert{}
	err = migctx.Old().Raw("select team_id, user_id from user_team_roles utr where utr.team_id = ?", t.ID).Find(&userTeamRoles).Error
	if err != nil {
		return SeedPending, err
	}

	sw := NewStatusWatch()
	for _, userRole := range userTeamRoles {
		sw.Join(
			migctx.Ensure(userRole),
		)
	}

	return sw.Status, nil
}

type UserTeamRoleInsert struct {
	TeamID uint64
	UserID uint64
}

// Key implements [EnsureOps].
func (u *UserTeamRoleInsert) Key() string {
	return fmt.Sprintf("user_team_roles/%d/%d", u.TeamID, u.UserID)
}

// Run implements [EnsureOps].
func (u *UserTeamRoleInsert) Run(migctx MigratorContext, seed *Seed) (SeedStatus, error) {
	sw := NewStatusWatch()
	sw.Join(
		migctx.Ensure(&UserInsert{ID: u.UserID}),
	)

	return sw.Status, nil
}
