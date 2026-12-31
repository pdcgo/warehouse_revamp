package san_auth

import "context"

type adminTeamWriteCtxKey struct{}

// IsAdminTeamWrite answers whether this request is the ADMIN TEAM WRITING a selling team's supplier
// (docs/business/supplier/context_decision.md#the-admin-team-manages-every-teams-suppliers) — the one write the admin
// team makes outside itself: the caller holds ROLE_ADMIN_OWNER or ROLE_ADMIN_ADMINISTRATOR, no role in the scoped
// SELLING team, and the request's policy sets admin_team_manages_selling. GetCallerRole is ROLE_UNSPECIFIED beside it,
// as it is for Root's bypass and for a monitor; this is what tells the three apart — and why IsOverride, which is
// Root's alone, answers false for it.
//
// ⚠ IT IS NOT AN AUTHORIZATION CHECK. The interceptor has already decided; a handler may read this only to NARROW
// (never to admit), exactly as it may read GetCallerRole.
//
// A SERVER STREAM's handler reads it from its StreamScope, filled when its one request is authorized.
func IsAdminTeamWrite(ctx context.Context) bool {
	write, ok := ctx.Value(adminTeamWriteCtxKey{}).(bool)
	if ok {
		return write
	}

	if holder := streamScopeOf(ctx); holder != nil {
		write = holder.adminTeamWriteValue()
	}

	return write
}

// WithAdminTeamWrite marks the request as the admin team's supplier write. The interceptor calls it; handlers read it
// back with IsAdminTeamWrite. The key lives here for the reason WithMonitor's does: setter and getter in different
// packages would compile fine and silently disagree.
func WithAdminTeamWrite(ctx context.Context) context.Context {
	return context.WithValue(ctx, adminTeamWriteCtxKey{}, true)
}
