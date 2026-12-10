package team_service_models

import "time"

// Team is a row of `teams`. The schema is owned by goose (db_migrations); GORM only reads and
// writes rows — there is no AutoMigrate, because two sources of schema truth is exactly the
// drift this project exists to avoid.
type Team struct {
	ID          uint64 `gorm:"primaryKey"`
	Type        string
	Name        string
	TeamCode    string
	Description string
	ImageURL    string
	Deleted     bool

	// THE PRIORITY-PRODUCT FEATURE (owner), granted by ROOT and applying to the team's WHOLE
	// catalogue — every product it owns is a priority product to everybody browsing.
	//
	// ⚠ NOT writable through TeamInfoUpdate: that message is callable by ROLE_SELLING_OWNER, and a
	// capability granted by root must not be settable by the team it is granted to. See the migration
	// 00007_team_priority_product.sql for the whole reasoning.
	PriorityProduct bool

	// THE RESEARCH TEAM (a-research-team-marks-its-research-products), switched by Root or the Administrator
	// (TeamResearchSet), selling teams only: only its products can be marked Riset, and they read Riset only while it is
	// one. Not writable through TeamInfoUpdate, for PriorityProduct's reason. See 00012_team_research.sql.
	Research bool

	CreatedAt time.Time
	UpdatedAt time.Time
}

func (Team) TableName() string {
	return "teams"
}

// TeamInfo is a team's transfer/return metadata. 1:1 with a team, enforced by a UNIQUE index
// on team_id — which is what makes the upsert safe.
type TeamInfo struct {
	ID     uint64 `gorm:"primaryKey"`
	TeamID uint64

	// The warehouse this SELLING team ships from by default (#145). NULL = not configured. A pointer
	// because NULL means "unset", which is different from 0. (The return warehouse and return user that sat
	// beside it were dropped in 00009: the-return-warehouse-lives-in-team-return-configurations.)
	DefaultWarehouseID *uint64

	ContactNumber string

	CreatedAt time.Time
	UpdatedAt time.Time
}

func (TeamInfo) TableName() string {
	return "team_infos"
}
