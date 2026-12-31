// Package san_auth holds the GENERIC primitives of the authorization system: identity tokens
// (mint, parse, expiry), reading the (request_policy) / (use_scope) proto options, and the
// startup descriptor check.
//
// It knows nothing about users, roles or teams — it has no user_service coupling, which is why
// it can live in pkgs/. The ENFORCEMENT that uses these primitives (the access interceptor and
// the role resolvers) belongs to user_service, which owns identity and roles:
// services/user_service/access_interceptors.
package san_auth

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"

	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
)

// RootTeamID is the super-admin scope: ROLE_ROOT / ROLE_ADMINISTRATOR *in this team* bypass every
// other check. team_service's migration seeds team 1 as type='root' and constrains
// (type = 'root') = (id = 1), so the constant and the data cannot drift apart.
const RootTeamID uint64 = 1

var (
	ErrNoToken      = errors.New("san_auth: missing token")
	ErrInvalidToken = errors.New("san_auth: invalid token")
	ErrTokenExpired = errors.New("san_auth: token expired")
)

// tokenClaims carries the Identity as a protobuf blob inside a JWT.
//
// RegisteredClaims is populated — notably ExpiresAt. The source embedded it and never filled
// it in, so jwt.ParseWithClaims would happily accept a token expired years ago; expiry
// survived only because a separate check happened to exist.
type tokenClaims struct {
	Data []byte `json:"d"`

	jwt.RegisteredClaims
}

// Signer mints and parses identity tokens.
type Signer struct {
	secret []byte
	ttl    time.Duration
}

func NewSigner(secret string, ttl time.Duration) *Signer {
	return &Signer{secret: []byte(secret), ttl: ttl}
}

// TTL is the token lifetime.
//
// Exposed so a caller can recover a token's ISSUE time (expired_at - ttl). We do not carry
// issued_at on the Identity, and the issue time is what a password reset must be compared
// against: every token minted before the reset must die.
func (s *Signer) TTL() time.Duration {
	return s.ttl
}

// Sign mints a token for the identity, stamping expiry in BOTH places: the JWT's standard
// `exp` (so the library enforces it) and Identity.expired_at (so callers can read it).
func (s *Signer) Sign(identity *role_basev1.Identity, now time.Time) (string, error) {
	expiry := now.Add(s.ttl)

	identity.ExpiredAt = timestamppb.New(expiry)

	data, err := proto.Marshal(identity)
	if err != nil {
		return "", err
	}

	claims := tokenClaims{
		Data: data,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(expiry),
			IssuedAt:  jwt.NewNumericDate(now),
		},
	}

	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(s.secret)
}

// Parse validates the signature and returns the identity.
//
// It does NOT check expiry — Verify does, so that CheckAccess can deliberately parse an
// expired-but-valid token in order to renew it.
func (s *Signer) Parse(token string) (*role_basev1.Identity, error) {
	claims := &tokenClaims{}

	parsed, err := jwt.ParseWithClaims(token, claims, func(t *jwt.Token) (any, error) {
		// Pin the algorithm. Without this, a token signed with "none" — or an RS256 token
		// whose "key" is our public secret — would be accepted.
		_, ok := t.Method.(*jwt.SigningMethodHMAC)
		if !ok {
			return nil, fmt.Errorf("unexpected signing method %v", t.Header["alg"])
		}

		return s.secret, nil
	}, jwt.WithoutClaimsValidation()) // expiry is our call, not the library's
	if err != nil || !parsed.Valid {
		return nil, ErrInvalidToken
	}

	identity := &role_basev1.Identity{}

	err = proto.Unmarshal(claims.Data, identity)
	if err != nil {
		return nil, ErrInvalidToken
	}

	return identity, nil
}

// IsExpired fails CLOSED: an identity with no expiry counts as expired. A missing expiry must
// never mean "never expires".
func IsExpired(identity *role_basev1.Identity, now time.Time) bool {
	expiry := identity.GetExpiredAt()
	if expiry == nil {
		return true
	}

	return now.After(expiry.AsTime())
}

// Verify parses a token and rejects it if expired.
func (s *Signer) Verify(token string, now time.Time) (*role_basev1.Identity, error) {
	identity, err := s.Parse(token)
	if err != nil {
		return nil, err
	}

	if IsExpired(identity, now) {
		return nil, ErrTokenExpired
	}

	return identity, nil
}

// BearerToken extracts the token from an Authorization header.
//
// The scheme check is case-insensitive AND mandatory. The source used a bare
// strings.TrimPrefix(h, "Bearer "), which is a no-op on an unprefixed value — so a raw token
// with no scheme was silently accepted.
func BearerToken(header string) string {
	const scheme = "bearer "

	if len(header) < len(scheme) || !strings.EqualFold(header[:len(scheme)], scheme) {
		return ""
	}

	return strings.TrimSpace(header[len(scheme):])
}

type identityCtxKey struct{}

type scopeCtxKey struct{}

// GetIdentity returns the authenticated caller. It errors on allow_all routes, which never
// populate it.
func GetIdentity(ctx context.Context) (*role_basev1.Identity, error) {
	identity, ok := ctx.Value(identityCtxKey{}).(*role_basev1.Identity)
	if !ok || identity == nil {
		return nil, errors.New("san_auth: no identity in context")
	}

	return identity, nil
}

func WithIdentity(ctx context.Context, identity *role_basev1.Identity) context.Context {
	return context.WithValue(ctx, identityCtxKey{}, identity)
}

// GetScope returns the team id the request was scoped to, or 0.
func GetScope(ctx context.Context) uint64 {
	scope, ok := ctx.Value(scopeCtxKey{}).(uint64)
	if ok {
		return scope
	}

	// A server stream's handler: the scope arrives in the holder once its request is authorized (StreamScope).
	if holder := streamScopeOf(ctx); holder != nil {
		scope, _, _ = holder.values()
	}

	return scope
}

func WithScope(ctx context.Context, teamID uint64) context.Context {
	return context.WithValue(ctx, scopeCtxKey{}, teamID)
}

type bearerCtxKey struct{}

// GetBearer returns the caller's raw token, so a handler can FORWARD it when calling another
// service on the caller's behalf.
//
// Forwarding the caller's own token — rather than a service credential — means the downstream
// service applies the caller's permissions, not ours. A service that calls another with its own
// privileges is a confused deputy.
func GetBearer(ctx context.Context) string {
	token, _ := ctx.Value(bearerCtxKey{}).(string)

	return token
}

// WithBearer stores the caller's raw token. The interceptor calls this; handlers read it back
// via GetBearer.
//
// The key lives HERE, not in the interceptor's package, so that setter and getter cannot drift
// into different context keys — a mismatch that would compile fine and silently return "".
func WithBearer(ctx context.Context, token string) context.Context {
	return context.WithValue(ctx, bearerCtxKey{}, token)
}

type callerRoleCtxKey struct{}

// GetCallerRole returns the caller's role IN THE TEAM THE REQUEST WAS SCOPED TO, or
// ROLE_UNSPECIFIED when they hold none there (including when nothing set it — a direct domain call
// in a test).
//
// ⚠ IT IS NOT AN AUTHORIZATION CHECK, and must never be used as one. The interceptor has already
// decided whether the call is allowed by the time a handler can read this; what it answers is a
// different question — *on whose behalf* was the call allowed. A handler re-deriving permission from
// it would be a second, drifting copy of the policy the proto already declares.
//
// THE ONE OTHER USE: NARROWING what the proto cannot say. A policy lists roles; it cannot say "only
// your own". A handler may refuse a call the policy let in — never admit one it refused — on a rule
// the proto has no words for: BundleUpdate and BundleDelete let a SELLING_CS change only a bundle
// she created (product_v1.mayChangeBundle, the-creator-or-an-admin-edits-a-bundle). That is not a
// copy of the policy, so it cannot drift from it.
//
// ⚠ ROLE_UNSPECIFIED HERE MEANS "OUTSIDE THE TEAM", which is the useful signal: the request got in,
// so it was authorized, and holding no role in the scoped team means it was authorized by the
// root-team bypass instead. That is precisely the definition of an OVERRIDE in
// docs/business/balance/context_decision.md#terms-are-team-scoped-root-is-global — a write by
// somebody outside the creditor team.
//
// It is derived by the server, never sent by the caller: whether a write was an override is a fact
// about who made it, and the caller is the one party that cannot be trusted to report it.
func GetCallerRole(ctx context.Context) role_basev1.Role {
	role, ok := ctx.Value(callerRoleCtxKey{}).(role_basev1.Role)
	if ok {
		return role
	}

	if holder := streamScopeOf(ctx); holder != nil {
		_, role, _ = holder.values()
	}

	return role
}

// WithCallerRole stores the role resolved for this request's scope. The interceptor calls it;
// handlers read it back with GetCallerRole.
//
// The key lives HERE for the same reason WithBearer's does: setter and getter in different packages
// would compile fine and silently disagree.
func WithCallerRole(ctx context.Context, role role_basev1.Role) context.Context {
	return context.WithValue(ctx, callerRoleCtxKey{}, role)
}

// IsOverride answers whether this request is Root or the Administrator writing inside a team they hold no role in —
// in through the root-team bypass, not a membership, nor a monitor, nor the admin team's supplier write
// (docs/business/user/context_decision.md
// #an-override-is-stamped-in-every-service). A service stamps its answer on the row that records who acted.
//
// It is TRUE only when all three hold:
//
//   - a PERSON is calling (an identity the interceptor put there). An event consumer, a worker or a backfill has none,
//     so this answers false for it. A consumer writing a row that names the event's actor stamps the event's
//     `actor_is_override` instead — the publisher's answer to this question, carried;
//   - the request was SCOPED to a team (GetScope != 0). An unscoped call reaches into no team, so there is nothing to
//     override;
//   - the caller holds NO ROLE in that team (GetCallerRole == ROLE_UNSPECIFIED). The request got in, so it was
//     authorized, and holding no role in the scoped team means the root-team bypass authorized it. A Root who IS a
//     member of the team acts as that member, and is not an override.
//
// ⚠ It answers one fact about the caller and decides nothing — whether to stamp, and where, is the service's.
func IsOverride(ctx context.Context) bool {
	_, err := GetIdentity(ctx)
	if err != nil {
		return false
	}

	if GetScope(ctx) == 0 {
		return false
	}

	// A MONITOR (the admin team reading a team it is not in) holds no role there either — but it reaches reads only, and
	// reading is not acting. The ADMIN TEAM WRITING a selling team's supplier holds none either, and is no Root: it got in
	// by its own rung (IsAdminTeamWrite), not the root-team bypass, so it is no override — the owner picked no mark for
	// its changes (the-admin-team-manages-every-teams-suppliers, Q2 B).
	return GetCallerRole(ctx) == role_basev1.Role_ROLE_UNSPECIFIED && !IsMonitor(ctx) && !IsAdminTeamWrite(ctx)
}
