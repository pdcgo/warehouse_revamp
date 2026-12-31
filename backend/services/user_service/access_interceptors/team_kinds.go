package access_interceptors

import "context"

// TeamKinds answers the two questions the admin team's rungs ask of the scoped team's TYPE. team_service owns a team's
// type; the composition root answers it.
type TeamKinds interface {
	// Monitorable: a warehouse or a selling team — the kinds the admin team MONITORS
	// (the-admin-team-monitors-all-and-manages-its-own). Step 8b.
	Monitorable(ctx context.Context, teamID uint64) (bool, error)

	// Selling: a selling team — the one kind whose suppliers the admin team WRITES
	// (the-admin-team-manages-every-teams-suppliers, only-a-selling-team-has-suppliers). Step 8c. An unknown team is false.
	Selling(ctx context.Context, teamID uint64) (bool, error)
}

// WithTeamKinds lets the admin team monitor (step 8b) and write a selling team's suppliers (step 8c). Without it nobody
// does either: the admin team is refused like any outsider — the check fails closed rather than letting it into a team
// of a kind it does not watch.
func WithTeamKinds(kinds TeamKinds) Option {
	return func(i *interceptor) {
		i.kinds = kinds
	}
}

// monitorable is the scoped team's half of step 8b. No reader wired is no monitoring.
func (i *interceptor) monitorable(ctx context.Context, teamID uint64) (bool, error) {
	if i.kinds == nil {
		return false, nil
	}

	return i.kinds.Monitorable(ctx, teamID)
}

// selling is the scoped team's half of step 8c. No reader wired is no supplier write.
func (i *interceptor) selling(ctx context.Context, teamID uint64) (bool, error) {
	if i.kinds == nil {
		return false, nil
	}

	return i.kinds.Selling(ctx, teamID)
}
