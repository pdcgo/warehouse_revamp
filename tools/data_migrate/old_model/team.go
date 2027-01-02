package old_model

// Team is a row of the old system's public.teams.
type Team struct {
	ID          uint   `gorm:"primarykey"`
	Type        string // admin, selling, warehouse
	Name        string
	TeamCode    string
	Description string
	Deleted     bool
}
