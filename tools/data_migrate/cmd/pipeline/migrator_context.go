package main

import (
	"context"
	"log/slog"

	"github.com/pdcgo/warehouse_revamp/tools/data_migrate"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/config"
	"github.com/pdcgo/warehouse_revamp/tools/data_migrate/database"
	"github.com/wargasipil/san_btree"
	"gorm.io/gorm"
)

type SeedStatus int

const (
	SeedPending SeedStatus = iota
	SeedCompleted
)

type StatusWatch struct {
	Status SeedStatus
}

func NewStatusWatch() StatusWatch {
	return StatusWatch{
		Status: SeedCompleted,
	}
}

func (s *StatusWatch) Join(status SeedStatus) SeedStatus {
	if status == SeedPending {
		s.Status = status
	}

	return s.Status
}

type Seed struct {
	Status SeedStatus
}

type MigratorContext interface {
	Old() *gorm.DB
	New() *gorm.DB
	SeedStatus(ensure EnsureOps) (*Seed, error)
	Ensure(ensure ...EnsureOps) SeedStatus
	Run(ctx context.Context) error
}

type EnsureOps interface {
	Key() string
	Run(migctx MigratorContext, seed *Seed) (SeedStatus, error)
}

// ----------------- implementation -----------------------------

type migratorContext struct {
	db     *database.MigrationDatabase
	stack  *data_migrate.Stack[EnsureOps]
	opsMap map[string]bool
	index  *san_btree.Index[string, *Seed]
}

// SeedStatus implements [MigratorContext].
func (m *migratorContext) SeedStatus(ensure EnsureOps) (*Seed, error) {

	sed, ok, err := m.index.Get(ensure.Key())
	if err != nil {
		return nil, err
	}

	if !ok {
		sed = &Seed{
			Status: SeedPending,
		}

		err = m.index.Put(ensure.Key(), sed)
		return sed, nil
	}

	return sed, nil
}

// Run implements [MigratorContext].
func (m *migratorContext) Run(ctx context.Context) error {
	var err error
	var key string
	var status SeedStatus
Loop:
	for {
		select {
		case <-ctx.Done():
			break Loop
		default:
			ensure, ok := m.stack.Pop()
			if !ok {
				break Loop
			}

			key = ensure.Key()
			var seed *Seed
			seed, err = m.SeedStatus(ensure)
			if err != nil {
				return err
			}

			if seed.Status == SeedCompleted {
				slog.Info(key, "status", "completed")
				continue
			}

			status, err = ensure.Run(m, seed)
			if err != nil {
				slog.Error(err.Error(), "ensure", key)
				continue
			}

			switch status {
			case SeedCompleted:
				slog.Info(key, "status", "completed")
			case SeedPending:
				slog.Info(key, "status", "still pending")
			}

			seed.Status = status
			err = m.index.Put(key, seed)
			if err != nil {
				return err
			}
		}
	}

	return err
}

// Ensure implements [MigratorContext].
func (m *migratorContext) Ensure(ensures ...EnsureOps) SeedStatus {
	var key string
	sw := NewStatusWatch()

	for _, ensure := range ensures {
		key = ensure.Key()

		seed, ok, _ := m.index.Get(key)
		if !ok {
			sw.Join(SeedPending)
		} else {
			sw.Join(seed.Status)
		}

		_, ok = m.opsMap[key]
		if ok {
			continue
		}

		m.stack.Push(ensure)
		m.opsMap[key] = true
	}

	return sw.Status
}

// New implements [MigratorContext].
func (m *migratorContext) New() *gorm.DB {
	return m.db.New()
}

// Old implements [MigratorContext].
func (m *migratorContext) Old() *gorm.DB {
	return m.db.Old()
}

func NewMigratorContext(
	cfg *config.Config,
	db *database.MigrationDatabase,
) (MigratorContext, error) {

	index, err := san_btree.NewIndex[string, *Seed](cfg.Cache.CacheFile("migrator_track"))

	return &migratorContext{
		db:     db,
		stack:  data_migrate.NewStack[EnsureOps](),
		opsMap: map[string]bool{},
		index:  index,
	}, err
}
