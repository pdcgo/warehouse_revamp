package notification_v1

import (
	"context"
	"errors"
	"time"

	"connectrpc.com/connect"
	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1/notificationv1connect"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_service_models"
)

// Members answers since when a person is a member of a team (the decision's *a new member*: the team's items from before
// they joined read as read). Memberships are user_service's, so this is an interface this service owns, answered
// in-process at the composition root. member=false — Root acting inside a team, the admin team's monitor, anyone who
// holds no role there — makes every item read and the unread count 0.
type Members interface {
	MemberSince(ctx context.Context, teamID, userID uint64) (since time.Time, member bool, err error)
}

// Sender pushes one WRITTEN notification to the receiving team's members' devices
// (the-notifications-are-pushed-through-fcm). Notify calls it AFTER its transaction commits, once per row it actually
// wrote, never inside the write; an error is logged and never fails or undoes the write — the bell still has it.
type Sender interface {
	Send(ctx context.Context, n *notification_service_models.Notification) error
}

// NoopSender sends nothing — for a test or a tool that writes notifications without pushing them. The server wires
// PushSender (push.go).
type NoopSender struct{}

func (NoopSender) Send(context.Context, *notification_service_models.Notification) error {
	return nil
}

// NewNoopSender is a Sender that pushes nothing.
func NewNoopSender() Sender {
	return NoopSender{}
}

// Service is notification_service: the teams' notification feeds (the-bell-is-a-teams-notification-feed) — the in-process
// write its push handlers call (Notify), the four RPCs a member reads and marks through, the four a person registers
// their devices and sets their push switch through (the-notifications-are-pushed-through-fcm), and the daily 3-month
// sweeps of notifications and devices.
type Service struct {
	db      *gorm.DB
	members Members
	sender  Sender
}

var _ notificationv1connect.NotificationServiceHandler = (*Service)(nil)

func NewService(db *gorm.DB, members Members, sender Sender) *Service {
	return &Service{db: db, members: members, sender: sender}
}

// ── Who reads ───────────────────────────────────────────────────────────────────────────────────

// reader is the person reading a team's feed, and from when its items are theirs to read.
type reader struct {
	userID uint64
	// member: they hold a role in the team. A non-member reads every item as read.
	member bool
	// since: their membership's start — an item that happened before it reads as read.
	since time.Time
}

// readerOf is the caller as a reader of the team, asked of the memberships. The admin team's monitor holds no role in a
// team it monitors, so it is never a member — no special case needed.
func (s *Service) readerOf(ctx context.Context, teamID uint64) (reader, error) {
	userID, err := callerID(ctx)
	if err != nil {
		return reader{}, err
	}

	since, member, err := s.members.MemberSince(ctx, teamID, userID)
	if err != nil {
		return reader{}, internal(err)
	}

	return reader{userID: userID, member: member, since: since}, nil
}

// callerID is the person making the call — the interceptor put them in ctx.
func callerID(ctx context.Context) (uint64, error) {
	identity, err := san_auth.GetIdentity(ctx)
	if err != nil {
		return 0, connect.NewError(connect.CodeUnauthenticated, err)
	}

	return identity.GetIdentityId(), nil
}

// readThroughSQL is the person's Tandai semua dibaca mark in the team — 0 when they never ran it. Uncorrelated (its two
// parameters are the team and the person), so the planner runs it ONCE per statement, never per row.
const readThroughSQL = `(SELECT COALESCE(max(m.read_through_seq), 0) FROM notification_read_marks m
	WHERE m.team_id = ? AND m.user_id = ?)`

// readRowSQL is whether the person marked one item read — the primary key's probe.
const readRowSQL = `EXISTS (SELECT 1 FROM notification_reads r WHERE r.notification_id = n.id AND r.user_id = ?)`

// ── Paging ──────────────────────────────────────────────────────────────────────────────────────

// pageOffset is the SQL OFFSET for a 1-based page.
func pageOffset(page *commonv1.CommonPagination) int {
	return int((page.GetPage() - 1) * page.GetLimit())
}

func pageInfo(page *commonv1.CommonPagination, total int64) *commonv1.PageInfo {
	var totalPage uint32

	limit := page.GetLimit()
	if limit > 0 {
		totalPage = uint32((total + int64(limit) - 1) / int64(limit))
	}

	return &commonv1.PageInfo{
		CurrentPage: page.GetPage(),
		TotalPage:   totalPage,
		TotalItems:  uint64(total),
	}
}

// ── Errors ──────────────────────────────────────────────────────────────────────────────────────

func internal(err error) error {
	var connectErr *connect.Error
	if errors.As(err, &connectErr) {
		return err
	}

	return connect.NewError(connect.CodeInternal, err)
}

// isForeignKeyViolation detects a 23503 — a read row naming an item the sweep deleted under it.
func isForeignKeyViolation(err error) bool {
	if errors.Is(err, gorm.ErrForeignKeyViolated) {
		return true
	}

	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		return pgErr.Code == "23503"
	}

	return false
}
