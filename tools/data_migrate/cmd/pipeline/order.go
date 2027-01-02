package main

import (
	"fmt"
)

//------------------------------------------

type OrderInsert struct {
	ID uint64
}

// Key implements [EnsureOps].
func (o *OrderInsert) Key() string {
	return fmt.Sprintf("order_insert/%d", o.ID)
}

func (o *OrderInsert) Run(migctx MigratorContext, seed *Seed) (SeedStatus, error) {
	var err error
	db := migctx.Old()

	team := &TeamInsert{}
	err = db.Raw("select team_id as id from orders o where o.id = ?", o.ID).Scan(&team).Error
	if err != nil {
		return SeedPending, err
	}

	migctx.Ensure(team)

	return SeedPending, nil
}
