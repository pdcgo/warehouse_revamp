package main

import "fmt"

type UserInsert struct {
	ID uint64
}

// Key implements [EnsureOps].
func (u *UserInsert) Key() string {
	return fmt.Sprintf("user_insert/%d", u.ID)
}

// Run implements [EnsureOps].
func (u *UserInsert) Run(migctx MigratorContext, seed *Seed) (SeedStatus, error) {
	return SeedPending, nil
}
