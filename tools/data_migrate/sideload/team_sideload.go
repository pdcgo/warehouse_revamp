package sideload

import (
	"errors"

	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/config"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/old_model"
	"github.com/wargasipil/san_btree"
	"gorm.io/gorm"
)

type TeamSideload interface {
	GetByID(id uint) (*old_model.Team, error)
}

type teamSideload struct {
	db    *gorm.DB
	index *san_btree.Index[uint, *old_model.Team]
}

// GetByID implements [TeamSideload]: the index on disk first; on a miss, the old database's row, put into the index so
// the next call (this run or a later one) reads it from disk. A team the old database does not have is nil, nil — and
// is not put in the index, so it is looked up again next time.
func (t *teamSideload) GetByID(id uint) (*old_model.Team, error) {
	team, found, err := t.index.Get(id)
	if err != nil {
		return nil, err
	}

	if found {
		return team, nil
	}

	var row old_model.Team

	err = t.db.Where("id = ?", id).Take(&row).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}

	if err != nil {
		return nil, err
	}

	err = t.index.Put(id, &row)
	if err != nil {
		return nil, err
	}

	return &row, nil
}

// NewTeamSideload opens the index; the cleanup closes it at the end of the run (one process may hold the file at a time).
func NewTeamSideload(cfg *config.Config, migrationDB *database.MigrationDatabase) (TeamSideload, func(), error) {
	index, err := san_btree.NewIndex[uint, *old_model.Team](cfg.Cache.SideloadFile("team"))
	if err != nil {
		return nil, nil, err
	}

	return &teamSideload{
		db:    migrationDB.Old(),
		index: index,
	}, func() { _ = index.Close() }, nil
}
