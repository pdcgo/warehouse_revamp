package notification_v1_test

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_service_models"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
)

// The teams the tests write for — no foreign key to `teams`, so plain ids no other package uses — and the people.
const (
	sellingTeam  uint64 = 9_331_001 // the selling team: sends restocks and transfers
	warehouseA   uint64 = 9_331_002 // a warehouse: receives restocks, sends a transfer
	warehouseB   uint64 = 9_331_003 // another warehouse: receives the transfer
	otherSelling uint64 = 9_331_004 // a selling team nothing here concerns

	ani      uint64 = 331_011 // warehouse A's staff, a member since long ago
	budi     uint64 = 331_012 // warehouse A's admin, a member since long ago
	citra    uint64 = 331_013 // warehouse A's newest member — joined at `joined`
	rootUser uint64 = 1       // Root: a member of the root team only
)

var testTeams = []uint64{sellingTeam, warehouseA, warehouseB, otherSelling}

// The clock the tests write on: every act happened at base + n minutes.
var (
	base   = time.Date(2026, 12, 1, 8, 0, 0, 0, time.UTC)
	joined = base.Add(30 * time.Minute)
)

func at(minutes int) time.Time {
	return base.Add(time.Duration(minutes) * time.Minute)
}

// fakeMembers is the memberships: who is a member of which team, since when. Anyone else is not a member.
type fakeMembers struct {
	mu    sync.Mutex
	since map[[2]uint64]time.Time // (team, user) → membership start
	err   error
}

func newFakeMembers() *fakeMembers {
	longAgo := base.AddDate(-1, 0, 0)

	return &fakeMembers{since: map[[2]uint64]time.Time{
		{warehouseA, ani}:   longAgo,
		{warehouseA, budi}:  longAgo,
		{warehouseA, citra}: joined,
		{sellingTeam, ani}:  longAgo, // ani is in two teams — each feed is its own
	}}
}

func (f *fakeMembers) MemberSince(_ context.Context, teamID, userID uint64) (time.Time, bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()

	if f.err != nil {
		return time.Time{}, false, f.err
	}

	since, ok := f.since[[2]uint64{teamID, userID}]

	return since, ok, nil
}

// recordingSender records every row it is handed; fail makes it answer an error (the push service is down); onSend runs
// first, for a test that looks at the database from inside the push.
type recordingSender struct {
	mu     sync.Mutex
	sent   []notification_service_models.Notification
	fail   error
	onSend func(n *notification_service_models.Notification)
}

func (r *recordingSender) Send(_ context.Context, n *notification_service_models.Notification) error {
	if r.onSend != nil {
		r.onSend(n)
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	r.sent = append(r.sent, *n)

	return r.fail
}

func (r *recordingSender) count() int {
	r.mu.Lock()
	defer r.mu.Unlock()

	return len(r.sent)
}

// world is one test's service and its fakes.
type world struct {
	db      *gorm.DB
	svc     *notification_v1.Service
	members *fakeMembers
	sender  *recordingSender
}

// newWorld builds the service on db. The test teams start EMPTY (inside the test's transaction — rolled back with it).
func newWorld(t *testing.T, db *gorm.DB) *world {
	t.Helper()

	emptyTeams(t, db)

	w := &world{db: db, members: newFakeMembers(), sender: &recordingSender{}}
	w.svc = notification_v1.NewService(db, w.members, w.sender)

	return w
}

// emptyTeams deletes the test teams' notifications (their read rows with them), heads and marks.
func emptyTeams(t *testing.T, db *gorm.DB) {
	t.Helper()

	for _, sql := range []string{
		`DELETE FROM notifications WHERE team_id IN ?`,
		`DELETE FROM notification_heads WHERE team_id IN ?`,
		`DELETE FROM notification_read_marks WHERE team_id IN ?`,
	} {
		err := db.Exec(sql, testTeams).Error
		if err != nil {
			t.Fatalf("emptying the test teams: %v", err)
		}
	}
}

// ── Callers ─────────────────────────────────────────────────────────────────────────────────────

// as is a caller the way the interceptor leaves the ctx: the person, the scope and their role there.
func as(userID, scope uint64, role role_basev1.Role) context.Context {
	ctx := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: userID})
	ctx = san_auth.WithScope(ctx, scope)

	return san_auth.WithCallerRole(ctx, role)
}

// member is a member of warehouse A reading its feed.
func member(userID uint64) context.Context {
	return as(userID, warehouseA, role_basev1.Role_ROLE_WAREHOUSE_STAFF)
}

// rootIn is Root acting inside a team it holds no role in (the interceptor's root-team bypass).
func rootIn(scope uint64) context.Context {
	return as(rootUser, scope, role_basev1.Role_ROLE_UNSPECIFIED)
}

// monitor is the admin team monitoring a team it is not in (the interceptor's step 8b).
func monitor(scope uint64) context.Context {
	return san_auth.WithMonitor(as(331_099, scope, role_basev1.Role_ROLE_UNSPECIFIED))
}

// ── Writing through the service ─────────────────────────────────────────────────────────────────

// restockTo is a restock-created notification for the warehouse: the selling team sent restock `record` at `when`.
func restockTo(eventID string, warehouse, record uint64, when time.Time) notification_v1.NewNotification {
	return notification_v1.NewNotification{
		EventID:       eventID,
		TeamID:        warehouse,
		Kind:          notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CREATED,
		RecordID:      record,
		ActorTeamID:   sellingTeam,
		ActorTeamName: "Toko Melati",
		OccurredAt:    when,
	}
}

func (w *world) notify(t *testing.T, items ...notification_v1.NewNotification) []notification_service_models.Notification {
	t.Helper()

	written, err := w.svc.Notify(context.Background(), items)
	if err != nil {
		t.Fatalf("Notify: %v", err)
	}

	return written
}

// seedA writes n restocks for warehouse A, the i-th at minute i*10 (i from 1) — the newest last — and answers their ids.
func (w *world) seedA(t *testing.T, n int) []uint64 {
	t.Helper()

	ids := make([]uint64, 0, n)

	for i := 1; i <= n; i++ {
		written := w.notify(t, restockTo(eventID("restock-created", i), warehouseA, uint64(100+i), at(i*10)))
		if len(written) != 1 {
			t.Fatalf("seed %d wrote %d rows", i, len(written))
		}

		ids = append(ids, written[0].ID)
	}

	return ids
}

func eventID(topic string, n int) string {
	return fmt.Sprintf("%s:%d", topic, n)
}

// ── Reading through the service ─────────────────────────────────────────────────────────────────

func (w *world) list(t *testing.T, ctx context.Context, page, limit uint32) *notificationv1.NotificationListResponse {
	t.Helper()

	res, err := w.svc.NotificationList(ctx, connect.NewRequest(&notificationv1.NotificationListRequest{
		TeamId: san_auth.GetScope(ctx), Page: &commonv1.CommonPagination{Page: page, Limit: limit},
	}))
	if err != nil {
		t.Fatalf("NotificationList: %v", err)
	}

	return res.Msg
}

// readOf is each listed item's `read`, by id, for the caller — the first page of 100.
func (w *world) readOf(t *testing.T, ctx context.Context) map[uint64]bool {
	t.Helper()

	out := map[uint64]bool{}
	for _, item := range w.list(t, ctx, 1, 100).GetItems() {
		out[item.GetId()] = item.GetRead()
	}

	return out
}

func (w *world) unread(t *testing.T, ctx context.Context) uint64 {
	t.Helper()

	res, err := w.svc.NotificationUnreadCount(ctx, connect.NewRequest(&notificationv1.NotificationUnreadCountRequest{
		TeamId: san_auth.GetScope(ctx),
	}))
	if err != nil {
		t.Fatalf("NotificationUnreadCount: %v", err)
	}

	return res.Msg.GetCount()
}

func (w *world) markRead(t *testing.T, ctx context.Context, ids ...uint64) {
	t.Helper()

	_, err := w.svc.NotificationMarkRead(ctx, connect.NewRequest(&notificationv1.NotificationMarkReadRequest{
		TeamId: san_auth.GetScope(ctx), NotificationIds: ids,
	}))
	if err != nil {
		t.Fatalf("NotificationMarkRead: %v", err)
	}
}

func (w *world) markAll(t *testing.T, ctx context.Context) {
	t.Helper()

	_, err := w.svc.NotificationMarkAllRead(ctx, connect.NewRequest(&notificationv1.NotificationMarkAllReadRequest{
		TeamId: san_auth.GetScope(ctx),
	}))
	if err != nil {
		t.Fatalf("NotificationMarkAllRead: %v", err)
	}
}

// count reads one number straight from the database.
func count(t *testing.T, db *gorm.DB, sql string, args ...any) int64 {
	t.Helper()

	var n int64

	err := db.Raw(sql, args...).Scan(&n).Error
	if err != nil {
		t.Fatalf("%s: %v", sql, err)
	}

	return n
}

func wantCode(t *testing.T, what string, err error, code connect.Code) {
	t.Helper()

	if connect.CodeOf(err) != code {
		t.Fatalf("%s: %v, want %v", what, err, code)
	}
}

var errPushDown = errors.New("the push service is down")
