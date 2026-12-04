package main

import (
	app_v1 "github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_v1"
	user_v1 "github.com/pdcgo/warehouse_revamp/backend/services/user_service/user_v1"
)

// app_service's two other outside questions (root-publishes-apps-and-the-teams-download-them), answered in-process:
//
//   - the scoped team's TYPE, which decides the apps it sees — teamKinds' read of `teams.type` (team_kinds.go), the one
//     reader the interceptor's Monitorable uses too, bound to app_v1.TeamTypes in wire.go;
//   - the names of who uploaded each version — UserByIDs, through the same adapter Shop Entries uses
//     (settlement_shop_entries.go): one ask per page.

// NewAppUserNames answers app_service's UserNames from UserByIDs, in-process.
func NewAppUserNames(users *user_v1.Service) app_v1.UserNames {
	return &settlementUserNames{users: users}
}
