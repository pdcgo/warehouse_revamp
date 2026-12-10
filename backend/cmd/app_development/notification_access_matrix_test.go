package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	notificationv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/notification/v1/notificationv1connect"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	notification_v1 "github.com/pdcgo/warehouse_revamp/backend/services/notification_service/notification_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/user_service_models"
)

// THE NOTIFICATIONS' ACCESS MATRIX THROUGH THE REAL INTERCEPTOR (the-bell-is-a-teams-notification-feed): every caller ×
// every NotificationService RPC, sent the way the app sends them — a bearer token, the validate interceptor, the REAL
// access interceptor with the real team-type reader (teamKinds over seeded `teams` rows), and the REAL member-since read
// (notificationMembers over seeded `user_team_roles` rows) — each answer's DATA checked, not only its code:
//
//   - Selling owner · admin · CS and warehouse owner · admin · staff: read and mark their own team's items, each with
//     their own read state; a member who joined between two items reads the older one as read.
//   - A member of another team: refused (step 10).
//   - The admin team monitoring the warehouse: reads (both reads are NO_SIDE_EFFECTS) — every item read, a count of 0 —
//     and is refused both marks, nothing written; in its own team refused by the policy.
//   - Root and the root team's Administrator acting inside a team: read every item as read (not members), count 0, and
//     mark in any team.

const nmSecret = "notification-access-matrix-secret"

const (
	nmRoot  uint64 = 1
	nmAdmin uint64 = 3
)

// nmWorld is the server, its teams, its people and the items written for them.
type nmWorld struct {
	client notificationv1connect.NotificationServiceClient
	db     *gorm.DB
	svc    *notification_v1.Service
	pushes *notification_v1.FakePushTransport

	selling, warehouse, admin, other uint64            // the teams
	people                           map[string]uint64 // name → user id
	roles                            map[[2]uint64]role_basev1.Role

	older, newer uint64 // the warehouse's two items (a restock sent, then another)
	sellerItem   uint64 // the selling team's item (its restock was accepted)
}

// nmResolver is user_service's resolver for these people: Root and the Administrator hold their role in the root team
// alone; each member one role in one team; the admin team's owner holds ROLE_ADMIN_OWNER, which lets it monitor.
type nmResolver struct {
	w *nmWorld
}

func (r nmResolver) Resolve(_ context.Context, userID, teamID uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{}

	switch userID {
	case nmRoot:
		access.RootRole = role_basev1.Role_ROLE_ROOT
	case nmAdmin:
		access.RootRole = role_basev1.Role_ROLE_ADMINISTRATOR
	case r.w.people["monitor"]:
		access.AdminTeamRole = role_basev1.Role_ROLE_ADMIN_OWNER
	}

	if teamID == san_auth.RootTeamID || teamID == 0 {
		access.Role = access.RootRole
	}

	if role, ok := r.w.roles[[2]uint64{userID, teamID}]; ok {
		access.Role = role
	}

	return access, nil
}

func (nmResolver) Invalidate(context.Context, uint64) error { return nil }

func nmSetup(t *testing.T) *nmWorld {
	t.Helper()

	db := san_testdb.DB(t)
	w := &nmWorld{db: db, people: map[string]uint64{}, roles: map[[2]uint64]role_basev1.Role{}}

	for i, kind := range []string{"selling", "warehouse", "admin", "selling"} {
		team := team_service_models.Team{Type: kind, Name: "notification matrix " + kind, TeamCode: []string{"NFS", "NFW", "NFA", "NFO"}[i]}

		err := db.Create(&team).Error
		if err != nil {
			t.Fatalf("team %s: %v", kind, err)
		}

		*[]*uint64{&w.selling, &w.warehouse, &w.admin, &w.other}[i] = team.ID
	}

	now := time.Now()
	longAgo := now.AddDate(-1, 0, 0)

	// Each person and their membership — its start is what the member-since rule reads.
	members := []struct {
		name  string
		team  uint64
		role  role_basev1.Role
		since time.Time
	}{
		{"sellOwner", w.selling, role_basev1.Role_ROLE_SELLING_OWNER, longAgo},
		{"sellAdmin", w.selling, role_basev1.Role_ROLE_SELLING_ADMIN, longAgo},
		{"sellCS", w.selling, role_basev1.Role_ROLE_SELLING_CS, longAgo},
		{"whOwner", w.warehouse, role_basev1.Role_ROLE_WAREHOUSE_OWNER, longAgo},
		{"whAdmin", w.warehouse, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, longAgo},
		// Joined between the warehouse's two items.
		{"whStaff", w.warehouse, role_basev1.Role_ROLE_WAREHOUSE_STAFF, now.Add(-90 * time.Minute)},
		{"monitor", w.admin, role_basev1.Role_ROLE_ADMIN_OWNER, longAgo},
		{"otherOwner", w.other, role_basev1.Role_ROLE_SELLING_OWNER, longAgo},
	}

	for _, m := range members {
		user := user_service_models.User{Name: m.name, Username: "nm-" + m.name, Email: m.name + "@nm.local", Password: "x"}

		err := db.Create(&user).Error
		if err != nil {
			t.Fatalf("user %s: %v", m.name, err)
		}

		err = db.Create(&user_service_models.UserTeamRole{TeamID: m.team, UserID: user.ID, Role: int32(m.role), CreatedAt: m.since, UpdatedAt: m.since}).Error
		if err != nil {
			t.Fatalf("membership %s: %v", m.name, err)
		}

		w.people[m.name] = user.ID
		w.roles[[2]uint64{user.ID, m.team}] = m.role
	}

	kinds := NewTeamKinds(db)

	// The REAL push behind Notify (backlog #334): the members read from the seeded `user_team_roles`, the team's name
	// through TeamByIds, the fake transport recording what would be sent.
	w.pushes = notification_v1.NewFakePushTransport()
	sender := notification_v1.NewPushSender(db, NewNotificationPushTeams(db, NewNotificationTeamNamer(team_v1.NewService(db, nil, nil))), w.pushes)
	svc := notification_v1.NewService(db, NewNotificationMembers(db), sender)
	w.svc = svc

	opts := connect.WithInterceptors(
		validate.NewInterceptor(),
		access_interceptors.NewInterceptor(san_auth.NewSigner(nmSecret, time.Hour), nmResolver{w: w},
			access_interceptors.WithTeamKinds(kinds),
		),
	)

	mux := http.NewServeMux()
	mux.Handle(notificationv1connect.NewNotificationServiceHandler(svc, opts))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.client = notificationv1connect.NewNotificationServiceClient(http.DefaultClient, server.URL)

	// The items, written the way the push handlers will write them (in-process, never an RPC).
	restock := func(event string, team, actor uint64, kind notificationv1.NotificationKind, when time.Time) uint64 {
		written, err := svc.Notify(context.Background(), []notification_v1.NewNotification{{
			EventID: event, TeamID: team, Kind: kind, RecordID: 41,
			ActorTeamID: actor, ActorTeamName: "the actor", OccurredAt: when,
		}})
		if err != nil || len(written) != 1 {
			t.Fatalf("Notify %s: %v (%d written)", event, err, len(written))
		}

		return written[0].ID
	}

	created := notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_CREATED
	w.older = restock("nm-restock-created:1", w.warehouse, w.selling, created, now.Add(-2*time.Hour))
	w.newer = restock("nm-restock-created:2", w.warehouse, w.selling, created, now.Add(-time.Hour))
	w.sellerItem = restock("nm-restock-accepted:1", w.selling, w.warehouse, notificationv1.NotificationKind_NOTIFICATION_KIND_RESTOCK_ACCEPTED, now.Add(-time.Hour))

	return w
}

func nmReq[T any](t *testing.T, userID uint64, msg *T) *connect.Request[T] {
	t.Helper()

	token, err := san_auth.NewSigner(nmSecret, time.Hour).Sign(&role_basev1.Identity{
		IdentityId:   userID,
		Username:     "notification-access-matrix",
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+token)

	return req
}

// nmView is what the reads answer one caller: the items newest first with their `read`, and the count.
type nmView struct {
	ids   []uint64
	read  []bool
	count uint64
}

func (w *nmWorld) view(t *testing.T, userID, team uint64) (nmView, error) {
	t.Helper()

	ctx := context.Background()

	list, err := w.client.NotificationList(ctx, nmReq(t, userID, &notificationv1.NotificationListRequest{
		TeamId: team, Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
	}))
	if err != nil {
		return nmView{}, err
	}

	unread, err := w.client.NotificationUnreadCount(ctx, nmReq(t, userID, &notificationv1.NotificationUnreadCountRequest{TeamId: team}))
	if err != nil {
		return nmView{}, err
	}

	v := nmView{count: unread.Msg.GetCount()}

	for _, item := range list.Msg.GetItems() {
		v.ids = append(v.ids, item.GetId())
		v.read = append(v.read, item.GetRead())

		if item.GetActorTeamName() != "the actor" || item.GetRecordId() != 41 {
			t.Errorf("an item answered %+v", item)
		}
	}

	return v, nil
}

func (w *nmWorld) markRead(t *testing.T, userID, team uint64, ids ...uint64) error {
	t.Helper()

	_, err := w.client.NotificationMarkRead(context.Background(), nmReq(t, userID, &notificationv1.NotificationMarkReadRequest{
		TeamId: team, NotificationIds: ids,
	}))

	return err
}

func (w *nmWorld) markAll(t *testing.T, userID, team uint64) error {
	t.Helper()

	_, err := w.client.NotificationMarkAllRead(context.Background(), nmReq(t, userID, &notificationv1.NotificationMarkAllReadRequest{TeamId: team}))

	return err
}

// THE READS, every caller — before anyone marks anything.
func TestNotificationAccessMatrix_Reads(t *testing.T) {
	w := nmSetup(t)

	warehouseItems := []uint64{w.newer, w.older}
	allUnread, allRead := []bool{false, false}, []bool{true, true}

	cases := []struct {
		who     string
		userID  uint64
		team    uint64
		ids     []uint64
		read    []bool
		count   uint64
		refused bool
	}{
		{"a selling owner", w.people["sellOwner"], w.selling, []uint64{w.sellerItem}, []bool{false}, 1, false},
		{"a selling admin", w.people["sellAdmin"], w.selling, []uint64{w.sellerItem}, []bool{false}, 1, false},
		{"a selling CS", w.people["sellCS"], w.selling, []uint64{w.sellerItem}, []bool{false}, 1, false},
		{"a warehouse owner", w.people["whOwner"], w.warehouse, warehouseItems, allUnread, 2, false},
		{"a warehouse admin", w.people["whAdmin"], w.warehouse, warehouseItems, allUnread, 2, false},
		{"warehouse staff who joined between the two", w.people["whStaff"], w.warehouse, warehouseItems, []bool{false, true}, 1, false},
		{"the admin team monitoring the warehouse", w.people["monitor"], w.warehouse, warehouseItems, allRead, 0, false},
		{"Root acting inside the warehouse", nmRoot, w.warehouse, warehouseItems, allRead, 0, false},
		{"the root team's Administrator inside the warehouse", nmAdmin, w.warehouse, warehouseItems, allRead, 0, false},
		{"Root acting inside the selling team", nmRoot, w.selling, []uint64{w.sellerItem}, []bool{true}, 0, false},
		{"a member of another team", w.people["otherOwner"], w.warehouse, nil, nil, 0, true},
		{"a warehouse member in the selling team", w.people["whOwner"], w.selling, nil, nil, 0, true},
		{"the admin team in its own team", w.people["monitor"], w.admin, nil, nil, 0, true},
	}

	for _, c := range cases {
		got, err := w.view(t, c.userID, c.team)

		if c.refused {
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Errorf("%s: %v, want PERMISSION_DENIED", c.who, err)
			}

			continue
		}

		if err != nil {
			t.Errorf("%s: %v", c.who, err)

			continue
		}

		if !slices.Equal(got.ids, c.ids) || !slices.Equal(got.read, c.read) || got.count != c.count {
			t.Errorf("%s sees %v read %v count %d, want %v read %v count %d", c.who, got.ids, got.read, got.count, c.ids, c.read, c.count)
		}
	}
}

// THE MARKS, every caller: a member marks for themselves only; the monitor and an outsider are refused and write nothing;
// Root marks in any team.
func TestNotificationAccessMatrix_Marks(t *testing.T) {
	w := nmSetup(t)

	denied := connect.CodePermissionDenied

	// Every member: the tap clears one item for them alone, then Tandai semua dibaca the rest.
	for _, m := range []struct {
		name  string
		team  uint64
		item  uint64
		total uint64
	}{
		{"sellOwner", w.selling, w.sellerItem, 1},
		{"sellAdmin", w.selling, w.sellerItem, 1},
		{"sellCS", w.selling, w.sellerItem, 1},
		{"whOwner", w.warehouse, w.newer, 2},
		{"whAdmin", w.warehouse, w.newer, 2},
	} {
		userID := w.people[m.name]

		err := w.markRead(t, userID, m.team, m.item)
		if err != nil {
			t.Fatalf("%s · NotificationMarkRead: %v", m.name, err)
		}

		got, err := w.view(t, userID, m.team)
		if err != nil || got.count != m.total-1 {
			t.Fatalf("%s after the tap: count %d (%v), want %d", m.name, got.count, err, m.total-1)
		}

		err = w.markAll(t, userID, m.team)
		if err != nil {
			t.Fatalf("%s · NotificationMarkAllRead: %v", m.name, err)
		}

		got, err = w.view(t, userID, m.team)
		if err != nil || got.count != 0 {
			t.Fatalf("%s after mark-all: count %d (%v), want 0", m.name, got.count, err)
		}
	}

	// The staff who joined between the two items still has the newer one unread: the others' marks are theirs.
	staff, err := w.view(t, w.people["whStaff"], w.warehouse)
	if err != nil || staff.count != 1 {
		t.Fatalf("whStaff's count %d (%v), want 1 — another member's marks cleared it", staff.count, err)
	}

	// A member naming another team's item through their own team: answered, never written.
	err = w.markRead(t, w.people["whStaff"], w.warehouse, w.sellerItem)
	if err != nil {
		t.Fatalf("whStaff naming the selling team's item: %v", err)
	}

	// The refused: the monitor (a read-only seat), an outsider, the admin team in its own team.
	for _, r := range []struct {
		who    string
		userID uint64
		team   uint64
	}{
		{"the admin team monitoring the warehouse", w.people["monitor"], w.warehouse},
		{"a member of another team", w.people["otherOwner"], w.warehouse},
		{"the admin team in its own team", w.people["monitor"], w.admin},
	} {
		err = w.markRead(t, r.userID, r.team, w.newer)
		if connect.CodeOf(err) != denied {
			t.Errorf("%s · NotificationMarkRead: %v, want PERMISSION_DENIED", r.who, err)
		}

		err = w.markAll(t, r.userID, r.team)
		if connect.CodeOf(err) != denied {
			t.Errorf("%s · NotificationMarkAllRead: %v, want PERMISSION_DENIED", r.who, err)
		}
	}

	var written int64

	err = w.db.Raw(`SELECT (SELECT count(*) FROM notification_reads WHERE user_id IN ? OR (notification_id = ? AND user_id = ?))
		+ (SELECT count(*) FROM notification_read_marks WHERE user_id IN ?)`,
		[]uint64{w.people["monitor"], w.people["otherOwner"]}, w.sellerItem, w.people["whStaff"],
		[]uint64{w.people["monitor"], w.people["otherOwner"]}).
		Scan(&written).
		Error
	if err != nil || written != 0 {
		t.Fatalf("the refused marks and the cross-team id wrote %d rows (%v)", written, err)
	}

	// Root and the Administrator mark in any team.
	for _, r := range []struct {
		who    string
		userID uint64
		team   uint64
		item   uint64
	}{
		{"Root inside the warehouse", nmRoot, w.warehouse, w.older},
		{"Root inside the selling team", nmRoot, w.selling, w.sellerItem},
		{"the Administrator inside the warehouse", nmAdmin, w.warehouse, w.older},
	} {
		err = w.markRead(t, r.userID, r.team, r.item)
		if err != nil {
			t.Errorf("%s · NotificationMarkRead: %v", r.who, err)
		}

		err = w.markAll(t, r.userID, r.team)
		if err != nil {
			t.Errorf("%s · NotificationMarkAllRead: %v", r.who, err)
		}
	}
}
